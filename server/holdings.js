/* Item 216: on the real-money site, a member's profile shows their holdings as percentages only (never dollar
   amounts or share counts), combined across their Alpaca account and, if they allow it, linked brokerages.
   Who sees them follows their choice: Public, Followers or Only me. Members who joined before this existed
   stay hidden until they choose. People copying them can always see. */
const vis = require('./visibility');
const copyrules = require('./copyrules');
const cache = new Map();
async function compute(q, userId, linked){
  const by = {};
  const add = (sym, v) => { if (sym && v > 0) by[sym] = (by[sym] || 0) + v; };
  const a = (await q(`SELECT * FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [userId])).rows[0];
  let n = 0;
  if (a){ try { for (const p of (await require('./alpaca').positions(a.alpaca_id)) || []) add(p.symbol, Math.abs(Number(p.market_value) || 0)); n++; } catch (e){} }
  if (linked) for (const r of (await q(`SELECT positions FROM snap_accounts WHERE user_id = $1`, [userId]).catch(() => ({ rows: [] }))).rows){
    n++; for (const p of r.positions || []){ if (p.cash) continue; add(p.kind === 'crypto' ? p.sym + ' (crypto)' : p.sym, Math.abs((Number(p.qty) || 0) * (Number(p.price) || 0))); } }
  const total = Object.values(by).reduce((t, v) => t + v, 0);
  if (!(total > 0)) return { top: [], sectors: [], accounts: n };
  const list = Object.entries(by).sort((x, y) => y[1] - x[1]);
  const sec = {};
  for (const [s, v] of list){ const k = / \(crypto\)$/.test(s) ? 'Crypto' : (await copyrules.sectorOf(q, s)) || 'Other'; sec[k] = (sec[k] || 0) + v; }
  const pct = v => Math.round(v / total * 1000) / 10;
  return { top: list.slice(0, 10).map(([s, v]) => ({ sym: s, pct: pct(v) })), sectors: Object.entries(sec).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ name: k, pct: pct(v) })), accounts: n, count: list.length };
}
/* Item 184: "Verified by Pocket". Holdings come straight from the member's brokerage connections, and returns
   from their Alpaca account's own history (which leaves out deposits and withdrawals). */
const vcache = new Map();
async function verifiedFor(q, userId){
  const c = vcache.get(userId); if (c && Date.now() - c.ts < 30 * 60000) return c.data;
  const sources = [], a = (await q(`SELECT * FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [userId])).rows[0];
  let returns = null, since = null;
  if (a){
    sources.push('Alpaca');
    try {
      const h = await require('./alpaca').portfolioHistory(a.alpaca_id), ts = h.timestamp || [], plp = h.profit_loss_pct || [], eq = h.equity || [];
      const first = eq.findIndex(v => Number(v) > 0);
      if (first >= 0 && ts.length > first + 1){
        const n = ts.length - 1, at = days => { const cut = ts[n] - days * 86400; let i = ts.findIndex(t => t >= cut); if (i < first) i = first; return i; };
        const r = i => (1 + Number(plp[n] || 0)) / (1 + Number(plp[i] || 0)) - 1, spanDays = (ts[n] - ts[first]) / 86400;
        returns = { m1: spanDays >= 28 ? r(at(30)) : null, m3: spanDays >= 85 ? r(at(91)) : null, y1: spanDays >= 360 ? r(at(365)) : null, all: r(first), days: Math.round(spanDays) };
        since = ts[first] * 1000;
      }
    } catch (e){}
  }
  for (const r of (await q(`SELECT DISTINCT institution FROM snap_accounts WHERE user_id = $1`, [userId]).catch(() => ({ rows: [] }))).rows) if (r.institution && !sources.includes(r.institution)) sources.push(r.institution);
  const data = { verified: sources.length > 0, sources, returns, since };
  vcache.set(userId, { ts: Date.now(), data }); if (vcache.size > 2000) vcache.clear();
  return data;
}
/* Linked brokerages have no history of their own; keep a daily value so returns can be shown for them later. */
async function snapshotDaily(q){
  await q(`CREATE TABLE IF NOT EXISTS account_values (user_id text NOT NULL, day date NOT NULL, source text NOT NULL, total numeric, PRIMARY KEY (user_id, day, source))`);
  await q(`INSERT INTO account_values (user_id, day, source, total) SELECT user_id, current_date, 'snap:' || id, total FROM snap_accounts WHERE total IS NOT NULL ON CONFLICT DO NOTHING`).catch(() => {});
}
function mount(app, { q, wrap, ok, bad, currentUser, isAdmin, realMoney }){
  if (realMoney){ setTimeout(() => snapshotDaily(q).catch(() => {}), 90000); setInterval(() => snapshotDaily(q).catch(() => {}), 6 * 3600000); }
  app.get('/api/holdings/:pid', wrap(async (req, res) => {
    if (!realMoney) return ok(res, { top: [], sectors: [], off: true });
    const owner = String(req.params.pid || ''); if (!/^u_[A-Za-z0-9_-]+$/.test(owner)) return bad(res, 'Member not found.', 404);
    const u = await currentUser(req), me = u ? 'u_' + u.id : null, pr = vis.privacyOf(owner);
    const level = pr.needsChoice && !pr.chosenTs ? 'private' : (vis.LEVELS.includes(pr.holdings) ? pr.holdings : 'public');
    const verified = await verifiedFor(q, owner.slice(2)).catch(() => ({ verified: false }));
    if (!vis.allowed({ pid: me, isAdmin: isAdmin(u) }, owner, level)) return ok(res, { hidden: true, level, verified: { verified: verified.verified, sources: verified.sources } });
    const key = owner + '|' + (pr.holdingsLinked !== false), c = cache.get(key);
    if (c && Date.now() - c.ts < 5 * 60000) return ok(res, Object.assign({ level, verified }, c.data));
    const data = await compute(q, owner.slice(2), pr.holdingsLinked !== false);
    cache.set(key, { ts: Date.now(), data }); if (cache.size > 2000) cache.clear();
    ok(res, Object.assign({ level, verified }, data));
  }));
}
module.exports = { mount, compute, verifiedFor };
