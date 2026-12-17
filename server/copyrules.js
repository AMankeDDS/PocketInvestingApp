/* Item 197: copy controls, per investor you copy and per group you're in.
   - maxUsd: the most a single copied buy can be, in dollars (the request is sized down to fit).
   - pct: how big your copies are compared with the leader's, as a share of your account (10% to 100%).
   - exclude / excludeSectors: stocks or sectors you never copy (buys or sells).
   - paused: no new copy requests until you resume.
   Applied to practice copies (logic.js) and real-money copies (realcopy.js). */
const SECTORS = ['Technology', 'Communication', 'Consumer', 'Consumer staples', 'Financials', 'Energy', 'Health care', 'Industrials', 'Real estate', 'Utilities', 'Materials', 'Broad market ETF', 'Dividend ETF'];
let STATIC = {}; try { STATIC = require('./statements').SECTOR || {}; } catch (e){}
const norm = s => String(s || '').trim().toLowerCase();
function clean(o){
  const out = {};
  const m = Number(o.maxUsd); out.maxUsd = Number.isFinite(m) && m >= 1 ? Math.min(1e7, Math.round(m * 100) / 100) : null;
  const p = Number(o.pct); out.copyPct = Number.isFinite(p) && p > 0 ? Math.max(0.1, Math.min(1, Math.round(p * 100) / 100)) : undefined;
  out.exclude = [...new Set((Array.isArray(o.exclude) ? o.exclude : String(o.exclude || '').split(/[\s,]+/)).map(x => String(x).toUpperCase().replace(/[^A-Z.]/g, '')).filter(x => /^[A-Z][A-Z.]{0,5}$/.test(x)))].slice(0, 50);
  out.excludeSectors = [...new Set((Array.isArray(o.excludeSectors) ? o.excludeSectors : []).map(x => SECTORS.find(s => norm(s) === norm(x))).filter(Boolean))];
  if (typeof o.paused === 'boolean') out.copyPaused = o.paused;
  return out;
}
/* query: (sql, params) => promise of { rows } */
async function sectorOf(query, sym){
  try { const r = (await query('SELECT sector FROM company_info WHERE sym = $1', [sym])).rows[0]; if (r && r.sector) return r.sector; } catch (e){}
  return STATIC[sym] || null;
}
/* Why this trade isn't copied for this rule, or null. */
async function skipReason(rule, sym, query){
  if (!rule) return null;
  if ((rule.exclude || []).includes(sym)) return `You don't copy ${sym}`;
  if ((rule.excludeSectors || []).length){ const sec = await sectorOf(query, sym); if (sec && rule.excludeSectors.some(x => norm(x) === norm(sec))) return `You don't copy ${sec} stocks`; }
  return null;
}
/* Shares after the per-trade limit (buys only). */
function cap(rule, shares, price, side, places = 3){
  if (side !== 'buy' || !rule || !(rule.maxUsd > 0) || !(price > 0)) return shares;
  const k = Math.pow(10, places); return Math.min(shares, Math.floor(rule.maxUsd / price * k) / k);
}
module.exports = { SECTORS, clean, skipReason, cap, sectorOf };
