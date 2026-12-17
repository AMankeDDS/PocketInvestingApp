/* Item 204: personal values filters. A member can leave out companies in categories they choose. Pocket uses
   its own lists: a company's industry code (SIC, from SEC EDGAR) where we have it, plus well-known names. This is
   not a certified screen (for example, it isn't a halal or ESG certification), and funds are checked as the fund
   itself, not by what they hold. Applied to copied buys (practice and real money) and to stock lists in the app. */
const CATS = {
  tobacco: { label: 'Tobacco', sic: [[2100, 2199]], syms: ['MO', 'PM', 'BTI', 'IMBBY', 'VGR', 'TPB', 'UVV'] },
  alcohol: { label: 'Alcohol', sic: [[2082, 2085]], syms: ['BUD', 'STZ', 'DEO', 'TAP', 'SAM', 'BF.B', 'BF.A', 'MGPI'] },
  gambling: { label: 'Gambling', sic: [[7990, 7999]], syms: ['LVS', 'WYNN', 'MGM', 'CZR', 'PENN', 'DKNG', 'CHDN', 'RSI', 'BYD', 'FLUT', 'MLCO', 'RRR', 'GDEN'] },
  weapons: { label: 'Weapons and defense', sic: [[3480, 3489], [3760, 3769], [3795, 3795]], syms: ['LMT', 'RTX', 'NOC', 'GD', 'LHX', 'HII', 'AXON', 'SWBI', 'RGR', 'AOUT', 'KTOS', 'LDOS', 'BWXT'] },
  fossil: { label: 'Fossil fuels', sic: [[1220, 1241], [1311, 1389], [2911, 2911], [2990, 2999], [4922, 4924]], syms: ['XOM', 'CVX', 'COP', 'OXY', 'EOG', 'SLB', 'HAL', 'PSX', 'MPC', 'VLO', 'BTU', 'DVN', 'FANG', 'HES', 'BKR', 'KMI', 'WMB', 'OKE', 'XLE'] },
  lenders: { label: 'Conventional banks and lenders', sic: [[6020, 6036], [6140, 6199]], syms: ['JPM', 'BAC', 'WFC', 'C', 'GS', 'MS', 'USB', 'PNC', 'TFC', 'COF', 'AXP', 'SYF', 'ALLY', 'DFS', 'SOFI', 'XLF'] }
};
const KEYS = Object.keys(CATS);
const clean = list => [...new Set((Array.isArray(list) ? list : []).filter(k => CATS[k]))];
const cache = new Map();
async function catsOf(query, sym){
  sym = String(sym || '').toUpperCase(); if (cache.has(sym) && Date.now() - cache.get(sym).at < 3600000) return cache.get(sym).v;
  const out = KEYS.filter(k => CATS[k].syms.includes(sym));
  try { const r = (await query('SELECT sic FROM company_info WHERE sym = $1', [sym])).rows[0]; const sic = r && Number(r.sic);
    if (sic) for (const k of KEYS) if (!out.includes(k) && CATS[k].sic.some(([a, b]) => sic >= a && sic <= b)) out.push(k); } catch (e){}
  cache.set(sym, { at: Date.now(), v: out }); if (cache.size > 5000) cache.clear();
  return out;
}
/* Why a copied buy is skipped for this member, or null. Sells always go through, so members can get out. */
async function skipReason(values, sym, side, query){
  const ex = clean(values && values.exclude); if (!ex.length || side !== 'buy') return null;
  const hit = (await catsOf(query, sym)).filter(k => ex.includes(k));
  return hit.length ? `Outside your values (${hit.map(k => CATS[k].label).join(', ')})` : null;
}
/* Every stock Pocket puts in a category, for the app's lists. */
async function map(query){
  const out = {}; for (const k of KEYS) for (const s of CATS[k].syms) (out[s] = out[s] || []).push(k);
  try { for (const r of (await query(`SELECT sym, sic FROM company_info WHERE sic IS NOT NULL`)).rows){ const sic = Number(r.sic);
    for (const k of KEYS) if (CATS[k].sic.some(([a, b]) => sic >= a && sic <= b)){ const l = out[r.sym] = out[r.sym] || []; if (!l.includes(k)) l.push(k); } } } catch (e){}
  return out;
}
module.exports = { CATS, KEYS, clean, catsOf, skipReason, map, labels: Object.fromEntries(KEYS.map(k => [k, CATS[k].label])) };
