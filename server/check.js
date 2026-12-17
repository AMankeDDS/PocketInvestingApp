/* Item 187: free portfolio check. Facts about the member's own accounts, not advice:
   concentration, fund fees, overlap between funds and stocks, estimated dividend income, and how the
   portfolio has done next to the S&P 500. Practice site: the practice portfolio. Real-money site: the
   Alpaca account plus linked brokerages. */
const config = require('./config');
const Market = require('./market');
/* Published expense ratios (annual %). Check each fund's page for the latest. */
const FUNDS = { SPY: 0.0945, VOO: 0.03, IVV: 0.03, SPLG: 0.02, VTI: 0.03, ITOT: 0.03, SCHB: 0.03, QQQ: 0.20, QQQM: 0.15, SCHD: 0.06, VYM: 0.06, DIA: 0.16, IWM: 0.19,
  VUG: 0.04, VGT: 0.09, ARKK: 0.75, GLD: 0.40, JEPI: 0.35, BND: 0.03 };
const SAME_INDEX = [['S&P 500', ['SPY', 'VOO', 'IVV', 'SPLG']], ['the whole US market', ['VTI', 'ITOT', 'SCHB']], ['the Nasdaq-100', ['QQQ', 'QQQM']]];
/* Companies that are among the largest holdings of these funds. */
const BIG_US = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'GOOGL', 'GOOG', 'AVGO', 'TSLA'];
const TOPS = { SPY: BIG_US, VOO: BIG_US, IVV: BIG_US, SPLG: BIG_US, VTI: BIG_US, ITOT: BIG_US, SCHB: BIG_US, QQQ: BIG_US.concat(['COST', 'NFLX']), QQQM: BIG_US.concat(['COST', 'NFLX']), VUG: BIG_US, VGT: ['AAPL', 'MSFT', 'NVDA', 'AVGO'] };
async function positionsFor(q, userId){
  const out = []; let label = 'Practice portfolio', sinceTs = null, ret = null;
  if (config.realMoney){
    const a = (await q(`SELECT * FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [userId])).rows[0];
    if (a){ try { for (const p of (await require('./alpaca').positions(a.alpaca_id)) || []) out.push({ sym: p.symbol, value: Math.abs(Number(p.market_value) || 0), where: 'Alpaca' }); } catch (e){} }
    for (const r of (await q(`SELECT institution, positions FROM snap_accounts WHERE user_id = $1`, [userId]).catch(() => ({ rows: [] }))).rows)
      for (const p of r.positions || []) if (!p.cash && p.kind !== 'crypto') out.push({ sym: p.sym, value: Math.abs((Number(p.qty) || 0) * (Number(p.price) || 0)), where: r.institution || 'Linked account' });
    label = 'All your accounts';
    const v = await require('./holdings').verifiedFor(q, userId).catch(() => null);
    if (v && v.returns && v.returns.all != null){ ret = v.returns.all; sinceTs = v.since; }
  } else {
    const pf = ((await q('SELECT data FROM doc_portfolios WHERE id = $1', ['u_' + userId])).rows[0] || {}).data || {};
    for (const [s, x] of Object.entries(pf.positions || {})) out.push({ sym: s, value: x.shares * Market.price(s), where: 'Practice' });
    const tot = out.reduce((t, x) => t + x.value, 0) + (pf.cash || 0), prof = ((await q('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + userId])).rows[0] || {}).data || {};
    if (tot > 0){ ret = tot / (pf.startValue || 100000) - 1; sinceTs = prof.createdTs || null; }
  }
  return { list: out.filter(x => x.value > 0), label, ret, sinceTs };
}
async function check(q, userId){
  const { list, label, ret, sinceTs } = await positionsFor(q, userId);
  const by = {}; for (const p of list){ by[p.sym] = by[p.sym] || { sym: p.sym, value: 0, where: [] }; by[p.sym].value += p.value; if (!by[p.sym].where.includes(p.where)) by[p.sym].where.push(p.where); }
  const rows = Object.values(by).sort((a, b) => b.value - a.value), total = rows.reduce((t, x) => t + x.value, 0);
  if (!(total > 0)) return { empty: true, label };
  rows.forEach(r => { r.pct = r.value / total; });
  const top3 = rows.slice(0, 3).reduce((t, x) => t + x.pct, 0);
  /* fees */
  const funds = rows.filter(r => FUNDS[r.sym] != null).map(r => ({ sym: r.sym, er: FUNDS[r.sym], value: r.value, cost: r.value * FUNDS[r.sym] / 100 }));
  const otherFunds = rows.filter(r => FUNDS[r.sym] == null && Market.MAP[r.sym] && /ETF|Fund|Trust|Index/i.test(Market.MAP[r.sym].n || '')).map(r => r.sym);
  const fundValue = funds.reduce((t, f) => t + f.value, 0), yearlyFees = funds.reduce((t, f) => t + f.cost, 0);
  /* overlap */
  const held = new Set(rows.map(r => r.sym)), overlap = [];
  for (const [name, list2] of SAME_INDEX){ const both = list2.filter(s => held.has(s)); if (both.length > 1) overlap.push({ kind: 'index', text: `${both.join(' and ')} all track ${name}, so they hold nearly the same companies.` }); }
  for (const r of rows){ if (FUNDS[r.sym] != null) continue; const via = Object.keys(TOPS).filter(f => held.has(f) && TOPS[f].includes(r.sym)); if (via.length) overlap.push({ kind: 'stock', sym: r.sym, text: `You also own ${r.sym} through ${via.join(' and ')}, where it's one of the largest holdings. Your real share of ${r.sym} is more than the ${(r.pct * 100).toFixed(1)}% you hold directly.` }); }
  /* dividends (estimated) */
  const { YIELDS } = require('./dividends');
  const divs = rows.filter(r => YIELDS[r.sym]).map(r => ({ sym: r.sym, yield: YIELDS[r.sym], perYear: r.value * YIELDS[r.sym] })), income = divs.reduce((t, d) => t + d.perYear, 0);
  /* next to the S&P 500 */
  let spy = null;
  if (ret != null && sinceTs){ const a = Market.price('SPY', sinceTs), b = Market.price('SPY'); if (a > 0 && b > 0 && Date.now() - sinceTs > 7 * 86400000) spy = b / a - 1; }
  return { label, total, count: rows.length, top: rows.slice(0, 10).map(r => ({ sym: r.sym, pct: r.pct, where: r.where })), concentration: { top1: rows[0].pct, top1Sym: rows[0].sym, top3 },
    fees: { funds, otherFunds, fundValue, yearlyFees, weighted: fundValue ? yearlyFees / fundValue * 100 : null }, overlap, dividends: { list: divs, income, yield: income / total },
    performance: ret != null ? { ret, spy, sinceTs } : null };
}
function mount(app, { q, wrap, ok, needUser }){
  app.get('/api/check', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; ok(res, await check(q, u.id)); }));
}
module.exports = { mount, check, FUNDS };
