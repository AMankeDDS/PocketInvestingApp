/* Batch 5, money views across every account a member has on Pocket:
   - #159 analysis: value, sectors, top holdings and gains by account (Pro; free members see the total)
   - #200 idle cash: uninvested cash per account, and the rate each brokerage pays if Pocket has it on file
   - #195 dividend income: estimated yearly income and a 12-month payment calendar
   - #199 tax lots and realized gains, first in, first out
   - #162 year-end gains report and CSV
   - #198 possible wash sales across brokerages (no single brokerage can see these)
   On the real-money site the accounts are the member's Alpaca account and linked brokerages; on the practice
   site, the practice portfolio. Facts about the member's own accounts, not tax or investment advice. */
const config = require('./config');
const Market = require('./market');
const copyrules = require('./copyrules');
const dividends = require('./dividends');
const DAY = 86400000;
let d = null;
const fail = (m, code) => Object.assign(new Error(m), { userFacing: true, status: code || 400 });

async function isPro(uid){
  if (config.demoSite) return true;
  const p = ((await d.q('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + uid])).rows[0] || {}).data || {};
  return p.kind === 'demo' || p.plan === 'pro';
}

/* ---------- holdings in each account ---------- */
async function accountsOf(uid){
  const out = [];
  if (config.realMoney){
    const a = (await d.q(`SELECT * FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [uid])).rows[0];
    if (a){
      const A = require('./alpaca'); let pos = [], acct = null;
      try { pos = (await A.positions(a.alpaca_id)) || []; } catch (e){}
      try { acct = await A.tradingAccount(a.alpaca_id); } catch (e){}
      const holdings = pos.map(p => ({ sym: p.symbol, qty: Number(p.qty) || 0, value: Math.abs(Number(p.market_value) || 0), cost: p.cost_basis != null ? Number(p.cost_basis) : (Number(p.avg_entry_price) || 0) * (Number(p.qty) || 0) || null }));
      const cash = acct ? Number(acct.cash) || 0 : 0;
      out.push({ key: 'alpaca', label: 'Alpaca', institution: 'Alpaca', cash, holdings, value: holdings.reduce((t, h) => t + h.value, 0) + cash });
    }
    for (const r of (await d.q('SELECT id, institution, name, last4, total, cash, positions FROM snap_accounts WHERE user_id = $1', [uid]).catch(() => ({ rows: [] }))).rows){
      const holdings = (r.positions || []).filter(p => !p.cash && p.kind !== 'crypto').map(p => { const qty = Number(p.qty) || 0, px = Number(p.price) || 0; return { sym: p.sym, qty, value: Math.abs(qty * px), cost: p.avg != null ? Math.abs(qty * Number(p.avg)) : null }; });
      const cash = Number(r.cash) || 0;
      out.push({ key: 'snap:' + r.id, label: `${r.institution || 'Brokerage'}${r.last4 ? ' ••' + r.last4 : ''}`, institution: r.institution || 'Brokerage', cash, holdings, value: r.total != null ? Number(r.total) : holdings.reduce((t, h) => t + h.value, 0) + cash });
    }
  } else {
    const pids = ['u_' + uid].concat((await d.q(`SELECT id FROM doc_portfolios WHERE id LIKE $1`, ['xp_' + uid + '_%'])).rows.map(r => r.id));
    for (const pid of pids){
      const pf = ((await d.q('SELECT data FROM doc_portfolios WHERE id = $1', [pid])).rows[0] || {}).data; if (!pf) continue;
      const holdings = Object.entries(pf.positions || {}).map(([s, p]) => ({ sym: s, qty: p.shares, value: p.shares * Market.price(s), cost: p.cost != null ? p.cost : null }));
      out.push({ key: pid === 'u_' + uid ? 'practice' : pid, label: pid === 'u_' + uid ? 'Practice portfolio' : (pf.name || 'Practice strategy'), institution: 'Practice', cash: pf.cash || 0, holdings, value: holdings.reduce((t, h) => t + h.value, 0) + (pf.cash || 0) });
    }
  }
  return out;
}
async function cashRates(){ return (await d.getSetting('cashRates', {})) || {}; }

async function analysis(uid){
  const accts = await accountsOf(uid), total = accts.reduce((t, a) => t + a.value, 0), pro = await isPro(uid);
  const base = { site: config.realMoney ? 'real' : 'practice', total, accounts: accts.length };
  if (!pro) return Object.assign(base, { locked: true });
  const rates = await cashRates(), by = {};
  for (const a of accts) for (const h of a.holdings){ const x = by[h.sym] || (by[h.sym] = { sym: h.sym, value: 0, cost: 0, costKnown: true, accounts: [] }); x.value += h.value; if (h.cost == null) x.costKnown = false; else x.cost += h.cost; if (!x.accounts.includes(a.label)) x.accounts.push(a.label); }
  const top = Object.values(by).sort((x, y) => y.value - x.value);
  const sec = {}; for (const h of top){ const k = (await copyrules.sectorOf(d.q, h.sym)) || 'Other'; sec[k] = (sec[k] || 0) + h.value; }
  const invested = top.reduce((t, h) => t + h.value, 0);
  const accounts = accts.map(a => { const known = a.holdings.filter(h => h.cost != null), r = rates[String(a.institution || '').toLowerCase()];
    return { key: a.key, label: a.label, value: a.value, cash: a.cash, cashPct: a.value ? a.cash / a.value : 0, holdings: a.holdings.length,
      gain: known.length ? known.reduce((t, h) => t + h.value - h.cost, 0) : null, gainCost: known.reduce((t, h) => t + h.cost, 0), costMissing: a.holdings.length - known.length,
      rate: r ? { pct: Number(r.pct), asOf: r.asOf || null, note: r.note || null } : null }; });
  return Object.assign(base, { accounts, sectors: Object.entries(sec).sort((x, y) => y[1] - x[1]).map(([name, v]) => ({ name, value: v, pct: invested ? v / invested : 0 })),
    top: top.slice(0, 15).map(h => ({ sym: h.sym, value: h.value, pct: total ? h.value / total : 0, gain: h.costKnown && h.cost ? h.value - h.cost : null, gainPct: h.costKnown && h.cost ? h.value / h.cost - 1 : null, accounts: h.accounts })),
    cash: accts.reduce((t, a) => t + a.cash, 0), income: income(top) });
}

/* ---------- #195 dividend income (estimates) ---------- */
function income(holdings){
  const now = new Date(), months = [];
  for (let m = 0; m < 12; m++){ const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + m, 1)); months.push({ month: t.toISOString().slice(0, 7), amount: 0, items: [] }); }
  let yearly = 0, covered = 0;
  for (const h of holdings){
    const I = dividends.info(h.sym); if (!I) continue; covered++;
    const per = h.value * I.yield / I.perYear; yearly += h.value * I.yield;
    for (const M of months){ const day = M.month + '-15'; if (dividends.paysOn(h.sym, day) && Date.parse(day) >= Date.now() - DAY) { M.amount += per; M.items.push({ sym: h.sym, amount: per, date: day }); } }
  }
  return { yearly, monthlyAvg: yearly / 12, months, covered, holdings: holdings.length };
}

/* ---------- trades in every account ---------- */
const ledgerCache = new Map();
async function ledger(uid, force){
  const c = ledgerCache.get(uid); if (!force && c && Date.now() - c.at < 10 * 60000) return c.v;
  const out = [], labels = {};
  if (config.realMoney){
    const a = (await d.q(`SELECT * FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [uid])).rows[0];
    if (a){ labels.alpaca = 'Alpaca';
      try { for (const f of (await require('./alpaca').fills(a.alpaca_id, new Date(Date.now() - 800 * DAY).toISOString())) || []){
        const qty = Math.abs(Number(f.qty) || 0), px = Number(f.price); if (!f.symbol || !(qty > 0) || !(px > 0)) continue;
        out.push({ id: 'alp:' + (f.id || f.order_id + ':' + f.transaction_time), acct: 'alpaca', sym: f.symbol, side: /sell/.test(f.side) ? 'sell' : 'buy', qty, price: px, ts: new Date(f.transaction_time).getTime() }); } } catch (e){}
    }
    const snap = require('./snaptrade');
    if (snap.activities){ try { for (const r of await snap.activities(uid, force)){ const key = 'snap:' + r.account_id; labels[key] = labels[key] || r.institution || 'Brokerage';
      out.push({ id: 'snap:' + r.id, acct: key, sym: r.sym, side: r.side, qty: Number(r.units), price: Number(r.price), fee: Number(r.fee) || 0, ts: new Date(r.ts).getTime() }); } } catch (e){} }
    for (const r of (await d.q('SELECT id, institution, last4 FROM snap_accounts WHERE user_id = $1', [uid]).catch(() => ({ rows: [] }))).rows) labels['snap:' + r.id] = `${r.institution || 'Brokerage'}${r.last4 ? ' ••' + r.last4 : ''}`;
  } else {
    const pids = ['u_' + uid].concat((await d.q(`SELECT id FROM doc_portfolios WHERE id LIKE $1`, ['xp_' + uid + '_%'])).rows.map(r => r.id));
    for (const pid of pids){
      const pf = ((await d.q('SELECT data FROM doc_portfolios WHERE id = $1', [pid])).rows[0] || {}).data || {}, key = pid === 'u_' + uid ? 'practice' : pid;
      labels[key] = key === 'practice' ? 'Practice portfolio' : (pf.name || 'Practice strategy');
      for (const r of (await d.q(`SELECT id, data FROM doc_trades WHERE data->>'pid' = $1`, [pid])).rows){ const t = r.data;
        if (!(t.shares > 0)) continue; out.push({ id: 'pr:' + r.id, acct: key, sym: t.sym, side: t.side, qty: t.shares, price: t.price, ts: t.ts }); }
    }
  }
  out.sort((a, b) => a.ts - b.ts || (a.side === 'buy' ? -1 : 1));
  const v = { trades: out, labels }; ledgerCache.set(uid, { at: Date.now(), v }); if (ledgerCache.size > 500) ledgerCache.delete(ledgerCache.keys().next().value);
  return v;
}

/* ---------- #199 lots and realized gains (FIFO per account) ---------- */
function lotsOf(trades){
  const open = {}, sales = [];
  for (const t of trades){
    const k = t.acct + '|' + t.sym, L = open[k] || (open[k] = []);
    if (t.side === 'buy'){ L.push({ id: t.id, acct: t.acct, sym: t.sym, qty: t.qty, price: t.price + (t.fee || 0) / t.qty, ts: t.ts }); continue; }
    let left = t.qty; const net = t.price - (t.fee || 0) / t.qty;
    while (left > 1e-9 && L.length){ const lot = L[0], use = Math.min(lot.qty, left);
      sales.push({ acct: t.acct, sym: t.sym, qty: use, acquired: lot.ts, sold: t.ts, proceeds: use * net, cost: use * lot.price, gain: use * (net - lot.price), term: t.ts - lot.ts > 365 * DAY ? 'long' : 'short', buyId: lot.id, saleId: t.id });
      lot.qty -= use; left -= use; if (lot.qty < 1e-9) L.shift(); }
    if (left > 1e-9) sales.push({ acct: t.acct, sym: t.sym, qty: left, acquired: null, sold: t.ts, proceeds: left * net, cost: null, gain: null, term: null, buyId: null, saleId: t.id });
  }
  const lots = Object.values(open).flat().filter(l => l.qty > 1e-9);
  return { lots, sales };
}
/* ---------- #198 possible wash sales: a loss sale with a purchase of the same stock 30 days before or after, in any account ---------- */
function washSales(trades, sales){
  const out = [];
  for (const s of sales){
    if (!(s.gain < -0.005)) continue;
    const buys = trades.filter(b => b.side === 'buy' && b.sym === s.sym && b.id !== s.buyId && Math.abs(b.ts - s.sold) <= 30 * DAY && !(b.acct === s.acct && b.ts <= s.acquired));
    if (!buys.length) continue;
    const prev = out.find(w => w.saleId === s.saleId);
    if (prev){ prev.loss += s.gain; continue; }
    out.push({ saleId: s.saleId, sym: s.sym, acct: s.acct, sold: s.sold, loss: s.gain, buys: buys.slice(0, 5).map(b => ({ acct: b.acct, ts: b.ts, qty: b.qty, price: b.price })), crossAccount: buys.some(b => b.acct !== s.acct) });
  }
  return out;
}
async function taxes(uid, year){
  if (!(await isPro(uid))) return { locked: true };
  const { trades, labels } = await ledger(uid), { lots, sales } = lotsOf(trades), now = Date.now();
  const years = [...new Set(sales.map(s => new Date(s.sold).getUTCFullYear()))].sort((a, b) => b - a), y = Number(year) || new Date().getUTCFullYear();
  const inYear = sales.filter(s => new Date(s.sold).getUTCFullYear() === y);
  const sum = (arr, term) => arr.filter(s => s.term === term && s.gain != null).reduce((t, s) => t + s.gain, 0);
  const wash = washSales(trades, sales).filter(w => now - w.sold < 400 * DAY);
  const L = k => labels[k] || k;
  return { year: y, years: years.includes(y) ? years : [y].concat(years), labels,
    realized: { short: sum(inYear, 'short'), long: sum(inYear, 'long'), unknown: inYear.filter(s => s.gain == null).length, count: inYear.length,
      sales: inYear.sort((a, b) => b.sold - a.sold).map(s => Object.assign({}, s, { account: L(s.acct) })) },
    lots: lots.map(l => { const px = Market.price(l.sym), held = (now - l.ts) / DAY; return { account: L(l.acct), sym: l.sym, qty: l.qty, acquired: l.ts, costPer: l.price, cost: l.qty * l.price, value: l.qty * px, gain: l.qty * (px - l.price), term: held > 365 ? 'long' : 'short', longInDays: held > 365 ? 0 : Math.ceil(365 - held) }; })
      .sort((a, b) => a.sym.localeCompare(b.sym) || a.acquired - b.acquired),
    wash: wash.map(w => Object.assign({}, w, { account: L(w.acct), buys: w.buys.map(b => Object.assign({}, b, { account: L(b.acct) })) })),
    trades: trades.length, practice: !config.realMoney };
}
function csv(T){
  const e = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const day = t => t ? new Date(t).toISOString().slice(0, 10) : 'Unknown', m = v => v == null ? '' : (Math.round(v * 100) / 100).toFixed(2);
  const rows = [['Pocket Investing realized gains ' + T.year + (T.practice ? ' (practice money)' : '')], ['For your information only. Not a tax form. Your brokerage 1099-B is the official record; it may differ (wash-sale adjustments, fees, lots chosen).'], [],
    ['Account', 'Symbol', 'Quantity', 'Date acquired', 'Date sold', 'Proceeds', 'Cost basis', 'Gain or loss', 'Term', 'Possible wash sale']];
  const washIds = new Set(T.wash.map(w => w.saleId));
  for (const s of T.realized.sales) rows.push([s.account, s.sym, +s.qty.toFixed(6), day(s.acquired), day(s.sold), m(s.proceeds), m(s.cost), m(s.gain), s.term === 'long' ? 'Long-term' : s.term === 'short' ? 'Short-term' : 'Unknown', washIds.has(s.saleId) ? 'Yes' : '']);
  rows.push([], ['Short-term total', '', '', '', '', '', '', m(T.realized.short)], ['Long-term total', '', '', '', '', '', '', m(T.realized.long)]);
  return rows.map(r => r.map(e).join(',')).join('\r\n') + '\r\n';
}
/* For the order screen: would this trade be part of a possible wash sale? (Pro) */
async function washCheck(uid, sym, side, acct){
  if (!(await isPro(uid))) return { warn: null };
  const { trades, labels } = await ledger(uid), { sales, lots } = lotsOf(trades), now = Date.now(), L = k => labels[k] || k;
  if (side === 'buy'){
    const s = sales.filter(x => x.sym === sym && x.gain < -0.005 && now - x.sold <= 30 * DAY).sort((a, b) => b.sold - a.sold)[0];
    return { warn: s ? { kind: 'buyAfterLoss', sym, account: L(s.acct), sold: s.sold, loss: sales.filter(x => x.saleId === s.saleId).reduce((t, x) => t + x.gain, 0), until: s.sold + 31 * DAY } : null };
  }
  const px = Market.price(sym), atLoss = lots.filter(l => l.sym === sym && (!acct || l.acct === acct) && l.price > px);
  if (!atLoss.length) return { warn: null };
  const b = trades.filter(t => t.side === 'buy' && t.sym === sym && now - t.ts <= 30 * DAY && !atLoss.some(l => l.id === t.id)).sort((a, b) => b.ts - a.ts)[0];
  return { warn: b ? { kind: 'sellAfterBuy', sym, account: L(b.acct), bought: b.ts } : null };
}

function mount(app, deps){
  d = deps; const { wrap, ok, bad, needUser, needAdmin } = deps;
  const go = fn => wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return;
    const st = require('./features').stateOf('moneyTools'); if (st === false) return bad(res, "Money tools are paused for now. Try again later.", 403); if (st === 'pro' && !(await isPro(u.id))) return bad(res, 'Money tools are in early access for Pro members.', 403);
    try { await fn(req, res, u); } catch (e){ if (e.userFacing) return bad(res, e.message, e.status); throw e; } });
  app.get('/api/money/analysis', go(async (req, res, u) => ok(res, await analysis(u.id))));
  app.get('/api/money/taxes', go(async (req, res, u) => { if (req.query.refresh) ledgerCache.delete(u.id); ok(res, await taxes(u.id, req.query.year)); }));
  app.get('/api/money/taxes.csv', go(async (req, res, u) => { const T = await taxes(u.id, req.query.year); if (T.locked) return bad(res, 'The gains report is part of Pro.', 403);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="pocket-realized-gains-${T.year}.csv"`, 'Cache-Control': 'no-store' }).send(csv(T)); }));
  app.get('/api/money/washcheck', go(async (req, res, u) => ok(res, await washCheck(u.id, String(req.query.sym || '').toUpperCase(), req.query.side === 'sell' ? 'sell' : 'buy', req.query.acct ? String(req.query.acct) : null))));
  /* item 204: which stocks fall in each values category, for the app's lists */
  let vmap = null, vmapAt = 0;
  app.get('/api/values/map', wrap(async (req, res) => { if (!vmap || Date.now() - vmapAt > 3600000){ vmap = await require('./values').map(d.q); vmapAt = Date.now(); }
    res.set('Cache-Control', 'public, max-age=3600'); ok(res, { map: vmap, labels: require('./values').labels }); }));
  app.get('/api/admin/cash-rates', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; ok(res, { rates: await cashRates() }); }));
  app.post('/api/admin/cash-rates', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return;
    const out = {}; for (const [k, v] of Object.entries((req.body && req.body.rates) || {}).slice(0, 60)){ const pct = Number(v && v.pct); if (!k.trim() || !(pct >= 0 && pct <= 20)) continue;
      out[k.trim().toLowerCase().slice(0, 60)] = { pct: Math.round(pct * 100) / 100, asOf: /^\d{4}-\d{2}-\d{2}$/.test(v.asOf || '') ? v.asOf : new Date().toISOString().slice(0, 10), note: String(v.note || '').slice(0, 120) || null }; }
    await deps.setSetting('cashRates', out); ok(res, { rates: out }); }));
}
module.exports = { mount, accountsOf, lotsOf, washSales, csv, income, _ledgerCache: ledgerCache };
