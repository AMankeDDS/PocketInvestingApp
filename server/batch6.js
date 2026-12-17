/* Batch 6:
   - #188 auto-invest and rebalancing (Pro): scheduled buys in a real-money account, and a target mix with drift
     checks. Rebalancing either asks the member to review the orders (default) or places them, as the member chose.
     Behind the "autoInvest" switch, Off until the lawyer review is done. Practice scheduled buys already existed.
   - #191 trending on Pocket: most bought, watched and discussed this week, counted by distinct members (3 or more)
   - #192 household view: two members see their accounts together; each chooses Off, Totals or Totals and holdings
   - #158 partner brokerage cards: managed by admins, listed fairly, clicks and sign-ups counted
   - #209 group document vault: folders and files for full members, plus draft templates (in the app) */
const crypto = require('crypto');
const config = require('./config');
const Market = require('./market');
const features = require('./features');
const DAY = 86400000;
let d = null;
const fail = (m, code) => Object.assign(new Error(m), { userFacing: true, status: code || 400 });
const newId = () => crypto.randomBytes(10).toString('hex');
async function profileOf(uid){ return ((await d.q('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + uid])).rows[0] || {}).data || {}; }
async function isPro(uid){ const p = await profileOf(uid); return p.plan === 'pro' || p.kind === 'demo'; }
async function gate(uid, key){ const st = features.stateOf(key); if (st === false) throw fail("That's switched off on Pocket right now.", 403); if (st === 'pro' && !(await isPro(uid))) throw fail('This is in early access for Pro members.', 403); }

async function migrate(q){
  await q(`CREATE TABLE IF NOT EXISTS auto_plans (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind text NOT NULL, account text NOT NULL, name text, sym text, amount numeric, freq text,
    targets jsonb, drift numeric, mode text NOT NULL DEFAULT 'review', next_ts timestamptz NOT NULL, paused boolean NOT NULL DEFAULT false, last_run timestamptz, last_result text, proposal jsonb, runs int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS households (id text PRIMARY KEY, a_user text NOT NULL REFERENCES users(id) ON DELETE CASCADE, b_user text NOT NULL REFERENCES users(id) ON DELETE CASCADE, status text NOT NULL,
    a_share text NOT NULL DEFAULT 'totals', b_share text NOT NULL DEFAULT 'totals', created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz)`);
  await q(`CREATE TABLE IF NOT EXISTS partner_clicks (id bigserial PRIMARY KEY, user_id text, partner text NOT NULL, place text, ts timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS partner_signups (user_id text NOT NULL, partner text NOT NULL, institution text, ts timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, partner))`);
  await q(`CREATE TABLE IF NOT EXISTS vault_files (id text PRIMARY KEY, gid text NOT NULL, folder text NOT NULL, name text NOT NULL, mime text NOT NULL, size int NOT NULL, bytes bytea NOT NULL, note text, uploaded_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE INDEX IF NOT EXISTS vault_files_gid ON vault_files (gid)`);
}

/* ---------- #188 auto-invest and rebalancing ---------- */
const FREQ = { weekly: 7, biweekly: 14, monthly: 30, quarterly: 91 };
const nextFrom = (t, freq) => new Date(new Date(t).getTime() + FREQ[freq] * DAY);
async function accountsFor(uid){
  /* Accounts a plan can use: practice (practice site), Alpaca and linked accounts that can trade (real-money site). */
  const out = [];
  if (!config.realMoney){ const pf = ((await d.q('SELECT data FROM doc_portfolios WHERE id = $1', ['u_' + uid])).rows[0] || {}).data; if (pf) out.push({ key: 'practice', label: 'Practice portfolio' }); return out; }
  const a = (await d.q(`SELECT * FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [uid])).rows[0]; if (a) out.push({ key: 'alpaca', label: 'Alpaca' });
  for (const r of (await d.q(`SELECT a.id, a.institution, a.last4 FROM snap_accounts a JOIN snap_connections c ON c.id = a.connection_id WHERE a.user_id = $1 AND c.trading AND NOT c.disabled`, [uid]).catch(() => ({ rows: [] }))).rows)
    out.push({ key: 'snap:' + r.id, label: `${r.institution || 'Brokerage'}${r.last4 ? ' ••' + r.last4 : ''}` });
  return out;
}
/* Holdings and cash in one account, in dollars. */
async function holdingsIn(uid, account){
  if (account === 'practice'){ const pf = ((await d.q('SELECT data FROM doc_portfolios WHERE id = $1', ['u_' + uid])).rows[0] || {}).data || {};
    return { cash: pf.cash || 0, pos: Object.fromEntries(Object.entries(pf.positions || {}).map(([s, p]) => [s, { qty: p.shares, value: p.shares * Market.price(s) }])) }; }
  if (account === 'alpaca'){ const a = (await d.q(`SELECT alpaca_id FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [uid])).rows[0]; if (!a) throw fail('Your Alpaca account is not active.');
    const A = require('./alpaca'), acct = await A.tradingAccount(a.alpaca_id), pos = (await A.positions(a.alpaca_id)) || [];
    return { cash: Number(acct.cash) || 0, pos: Object.fromEntries(pos.map(p => [p.symbol, { qty: Number(p.qty), value: Math.abs(Number(p.market_value) || 0) }])) }; }
  const r = (await d.q('SELECT cash, buying_power, positions FROM snap_accounts WHERE user_id = $1 AND id = $2', [uid, account.slice(5)])).rows[0]; if (!r) throw fail('That account is not linked.');
  return { cash: Number(r.buying_power != null ? r.buying_power : r.cash) || 0, pos: Object.fromEntries((r.positions || []).filter(p => !p.cash && p.kind !== 'crypto').map(p => [p.sym, { qty: Number(p.qty), value: Math.abs(Number(p.qty) * Number(p.price)) }])) };
}
/* Orders that bring an account back to its target mix: sells of overweight holdings first, then buys with the cash. */
function rebalanceOrders(h, targets, drift){
  /* Holdings that aren't in the mix are left alone and don't count toward it. */
  const want = Object.fromEntries(targets.map(t => [t.sym, t.pct])), syms = Object.keys(want);
  const total = syms.reduce((t, s) => t + (h.pos[s] ? h.pos[s].value : 0), 0) + h.cash; if (!(total > 0)) return { orders: [], drifts: [], total };
  const drifts = syms.map(s => ({ sym: s, now: (h.pos[s] ? h.pos[s].value : 0) / total, target: want[s] || 0 })).map(x => Object.assign(x, { off: x.now - x.target }));
  if (!drifts.some(x => Math.abs(x.off) >= drift)) return { orders: [], drifts, total };
  const sells = [], buys = []; let cash = h.cash;
  for (const x of drifts){ const diff = (x.target - x.now) * total; if (diff < -1){ const v = Math.min(-diff, h.pos[x.sym].value); sells.push({ sym: x.sym, side: 'sell', dollars: Math.floor(v * 100) / 100 }); cash += v; } }
  for (const x of drifts){ const diff = (x.target - x.now) * total; if (diff > 1){ const v = Math.min(diff, cash); if (v >= 1){ buys.push({ sym: x.sym, side: 'buy', dollars: Math.floor(v * 100) / 100 }); cash -= v; } } }
  return { orders: sells.concat(buys), drifts, total };
}
/* Place one order in the plan's account. Auto-invest orders are private (no feed post) and never copied. */
async function placeOne(uid, account, o){
  if (account === 'practice'){
    const { changes, out } = await d.db.withTx(tx => d.logic.actions.trade(tx, { pid: 'u_' + uid, isAdmin: false }, { sym: o.sym, side: o.side, shares: Math.floor(o.dollars / Market.price(o.sym) * 1000) / 1000, audience: 'private' }));
    d.broadcast(changes); return { ok: true, ref: out && out.id };
  }
  if (account === 'alpaca'){
    const a = (await d.q(`SELECT * FROM broker_accounts WHERE user_id = $1 AND status = 'ACTIVE'`, [uid])).rows[0]; if (!a) throw fail('Your Alpaca account is not active.');
    if (await d.getSetting('realPaused', false)) throw fail('Trading is paused right now.');
    if (o.dollars > config.maxOrderUsd) throw fail(`Orders are limited to $${config.maxOrderUsd.toLocaleString('en-US')} during the beta.`);
    const id = newId(), body = { symbol: o.sym, side: o.side, type: 'market', time_in_force: 'day', client_order_id: id, notional: o.dollars.toFixed(2) };
    await d.q(`INSERT INTO real_orders (id, user_id, sym, side, qty, notional, status, source, ref, audience) VALUES ($1, $2, $3, $4, null, $5, 'sending', 'auto', $6, 'private')`, [id, uid, o.sym, o.side, o.dollars, o.plan || null]);
    try { const r = await require('./alpaca').createOrder(a.alpaca_id, body);
      await d.q('UPDATE real_orders SET alpaca_order_id = $1, status = $2, filled_qty = $3, filled_avg_price = $4, updated_at = now() WHERE id = $5', [r.id, r.status || 'new', r.filled_qty || 0, r.filled_avg_price || null, id]);
    } catch (e){ await d.q(`UPDATE real_orders SET status = 'rejected', message = $1, updated_at = now() WHERE id = $2`, [e.message, id]); throw e; }
    return { ok: true, ref: id };
  }
  if (!d.snap) throw fail('Linked accounts are not set up on this site.');
  const r = await d.snap.placeOrder(uid, account.slice(5), { sym: o.sym, side: o.side, notional: o.dollars, price: Market.price(o.sym), source: 'auto', ref: o.plan || null, audience: 'private' });
  return { ok: true, ref: r.id };
}
async function runPlan(p, force){
  const uid = p.user_id; let result;
  try {
    if (features.stateOf('autoInvest') === false) throw fail('Auto-invest is switched off on Pocket right now.');
    if (!(await isPro(uid))) throw fail('Auto-invest is part of Pro.');
    if (p.kind === 'recurring'){
      const h = await holdingsIn(uid, p.account); if (h.cash < Number(p.amount)) throw fail('Not enough cash in the account.');
      await placeOne(uid, p.account, { sym: p.sym, side: 'buy', dollars: Number(p.amount), plan: p.id }); result = `Bought $${Number(p.amount).toFixed(2)} of ${p.sym}`;
    } else {
      const R = rebalanceOrders(await holdingsIn(uid, p.account), p.targets || [], Number(p.drift) || 0.05);
      if (!R.orders.length) result = 'On target';
      else if (p.mode === 'auto'){ const done = []; for (const o of R.orders){ try { await placeOne(uid, p.account, Object.assign({ plan: p.id }, o)); done.push(o); } catch (e){ if (!e.userFacing) throw e; } } result = `Placed ${done.length} of ${R.orders.length} rebalancing orders`; }
      else { await d.q('UPDATE auto_plans SET proposal = $2 WHERE id = $1', [p.id, JSON.stringify({ orders: R.orders, drifts: R.drifts, ts: Date.now() })]);
        await d.push.send(d.pool, ['u_' + uid], { title: 'Your mix drifted', body: `${p.name || 'Your target mix'}: ${R.orders.length} order${R.orders.length === 1 ? '' : 's'} would bring it back. Review them in Auto-invest.`, url: '/#/autoinvest', tag: 'auto-' + p.id }, 'alerts').catch(() => {});
        result = `Ready to review: ${R.orders.length} order${R.orders.length === 1 ? '' : 's'}`; }
    }
    await d.q('UPDATE auto_plans SET last_run = now(), last_result = $2, runs = runs + 1, next_ts = $3 WHERE id = $1', [p.id, result, force ? p.next_ts : nextFrom(p.next_ts, p.freq)]);
  } catch (e){
    result = e.userFacing ? e.message : "Couldn't run this time"; if (!e.userFacing) console.error('auto plan', e.message);
    await d.q('UPDATE auto_plans SET last_run = now(), last_result = $2, next_ts = $3 WHERE id = $1', [p.id, 'Skipped: ' + result, force ? p.next_ts : nextFrom(p.next_ts, p.freq)]);
    await d.push.send(d.pool, ['u_' + uid], { title: 'Auto-invest skipped', body: `${p.name || p.sym || 'A plan'}: ${result}`, url: '/#/autoinvest', tag: 'auto-' + p.id }, 'alerts').catch(() => {});
  }
  return result;
}
async function autoJob(){
  if (features.stateOf('autoInvest') === false) return 0;
  if (!Market.canFillNow(await d.getSetting('clock', 'live'))) return 0;
  let n = 0; for (const p of (await d.q(`SELECT * FROM auto_plans WHERE NOT paused AND next_ts <= now() ORDER BY next_ts LIMIT 200`)).rows){ await runPlan(p); n++; }
  return n;
}
const planView = p => ({ id: p.id, kind: p.kind, account: p.account, name: p.name, sym: p.sym, amount: p.amount == null ? null : Number(p.amount), freq: p.freq, targets: p.targets, drift: p.drift == null ? null : Number(p.drift),
  mode: p.mode, next: p.next_ts, paused: p.paused, lastRun: p.last_run, lastResult: p.last_result, proposal: p.proposal, runs: p.runs });
async function savePlan(uid, b){
  await gate(uid, 'autoInvest'); if (!(await isPro(uid))) throw fail('Auto-invest is part of Pro.');
  const accts = await accountsFor(uid), account = String(b.account || ''); if (!accts.some(a => a.key === account)) throw fail('Pick one of your accounts that can trade.');
  if (!FREQ[b.freq]) throw fail('Pick how often.');
  const mine = (await d.q('SELECT id FROM auto_plans WHERE user_id = $1', [uid])).rows; if (!b.id && mine.length >= 10) throw fail('You can have up to 10 plans.');
  const start = b.start && Date.parse(b.start + 'T15:00:00Z') > Date.now() - DAY ? new Date(b.start + 'T15:00:00Z') : new Date();
  let row;
  if (b.kind === 'rebalance'){
    const targets = (Array.isArray(b.targets) ? b.targets : []).map(t => ({ sym: String(t.sym || '').toUpperCase().trim(), pct: Math.round(Number(t.pct) * 10) / 1000 })).filter(t => t.sym && t.pct > 0);
    if (!targets.length) throw fail('Add at least one stock or fund with a target %.');
    if (targets.some(t => !Market.MAP[t.sym])) throw fail(`${targets.find(t => !Market.MAP[t.sym]).sym} isn't available on Pocket.`);
    if (new Set(targets.map(t => t.sym)).size !== targets.length) throw fail('Each stock can appear once.');
    const sum = targets.reduce((t, x) => t + x.pct, 0); if (sum > 1.0001) throw fail(`Targets add up to ${Math.round(sum * 100)}%. Keep them at 100% or less; the rest stays in cash.`);
    const drift = [0.03, 0.05, 0.1].includes(Number(b.drift)) ? Number(b.drift) : 0.05, mode = b.mode === 'auto' ? 'auto' : 'review';
    row = { kind: 'rebalance', name: String(b.name || 'Target mix').slice(0, 40), targets: JSON.stringify(targets), drift, mode, sym: null, amount: null };
  } else {
    const sym = String(b.sym || '').toUpperCase().trim(); if (!Market.MAP[sym]) throw fail("That isn't a stock or ETF on Pocket.");
    const amount = Math.round(Number(b.amount) * 100) / 100; if (!(amount >= 5) || amount > config.maxOrderUsd) throw fail(`Enter an amount from $5 to $${config.maxOrderUsd.toLocaleString('en-US')}.`);
    row = { kind: 'recurring', name: String(b.name || `Buy ${sym}`).slice(0, 40), sym, amount, targets: null, drift: null, mode: 'auto' };
  }
  if (b.id){ const r = await d.q(`UPDATE auto_plans SET name = $3, account = $4, sym = $5, amount = $6, freq = $7, targets = $8, drift = $9, mode = $10, proposal = null WHERE id = $1 AND user_id = $2 RETURNING id`,
      [b.id, uid, row.name, account, row.sym, row.amount, b.freq, row.targets, row.drift, row.mode]); if (!r.rows.length) throw fail('Plan not found.'); return b.id; }
  const id = newId();
  await d.q(`INSERT INTO auto_plans (id, user_id, kind, account, name, sym, amount, freq, targets, drift, mode, next_ts) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, [id, uid, row.kind, account, row.name, row.sym, row.amount, b.freq, row.targets, row.drift, row.mode, start]);
  return id;
}

/* ---------- #191 trending ---------- */
let trendCache = null;
async function trending(){
  if (trendCache && Date.now() - trendCache.at < 10 * 60000) return trendCache.v;
  const since = Date.now() - 7 * DAY, MIN = 3, top = rows => rows.filter(r => r.n >= MIN && Market.MAP[r.sym]).slice(0, 8);
  const bought = (await d.q(`SELECT data->>'sym' AS sym, count(DISTINCT data->>'pid')::int AS n FROM doc_trades WHERE (data->>'ts')::bigint > $1 AND data->>'side' = 'buy' AND data->>'pid' LIKE 'u_%'
    AND coalesce(data->>'audience', 'public') <> 'private' AND coalesce(data->>'copyOf', '') NOT LIKE 'league:%' AND coalesce(data->>'copyOf', '') NOT LIKE 'challenge:%' GROUP BY 1 ORDER BY 2 DESC LIMIT 30`, [since])).rows;
  if (config.realMoney){ for (const r of (await d.q(`SELECT sym, count(DISTINCT user_id)::int AS n FROM real_orders WHERE side = 'buy' AND status = 'filled' AND created_at > now() - interval '7 days' AND coalesce(audience, 'public') <> 'private' GROUP BY 1`).catch(() => ({ rows: [] }))).rows){
    const x = bought.find(b => b.sym === r.sym); if (x) x.n += r.n; else bought.push(r); } bought.sort((a, b) => b.n - a.n); }
  const watched = (await d.q(`SELECT w AS sym, count(*)::int AS n FROM doc_profiles, jsonb_array_elements_text(coalesce(data->'watchlist', '[]'::jsonb)) AS w WHERE coalesce(data->>'kind', '') <> 'demo' GROUP BY 1 ORDER BY 2 DESC LIMIT 30`)).rows;
  const talk = {}; for (const r of (await d.q(`SELECT data->>'pid' AS pid, data->>'text' AS t FROM doc_posts WHERE (data->>'ts')::bigint > $1 AND data->>'groupId' IS NULL AND NOT coalesce((data->>'removed')::boolean, false)`, [since])).rows)
    for (const s of new Set(((r.t || '').match(/\$([A-Z]{1,5}(?:\.[A-Z])?)\b/g) || []).map(x => x.slice(1)))) (talk[s] = talk[s] || new Set()).add(r.pid);
  const discussed = Object.entries(talk).map(([sym, set]) => ({ sym, n: set.size })).sort((a, b) => b.n - a.n);
  const v = { bought: top(bought), watched: top(watched), discussed: top(discussed), min: MIN, since };
  trendCache = { at: Date.now(), v }; return v;
}

/* ---------- #192 household ---------- */
async function householdOf(uid){ return (await d.q(`SELECT * FROM households WHERE (a_user = $1 OR b_user = $1) AND status IN ('pending', 'active') ORDER BY created_at DESC LIMIT 1`, [uid])).rows[0]; }
const nameOf = async uid => ((await d.q('SELECT display_name, username FROM users WHERE id = $1', [uid])).rows[0] || {});
async function householdView(uid){
  const h = await householdOf(uid); if (!h) return { none: true };
  const me = h.a_user === uid ? 'a' : 'b', other = me === 'a' ? h.b_user : h.a_user, o = await nameOf(other);
  const base = { id: h.id, status: h.status, iInvited: me === 'a', partner: { name: o.display_name, username: o.username }, myShare: h[me + '_share'], theirShare: h[(me === 'a' ? 'b' : 'a') + '_share'] };
  if (h.status !== 'active') return base;
  const money = require('./money'), side = async (u, share) => { if (share === 'off') return { hidden: true };
    const acc = await money.accountsOf(u); return { total: acc.reduce((t, a) => t + a.value, 0), accounts: acc.map(a => Object.assign({ label: a.label, value: a.value }, share === 'holdings' ? { cash: a.cash, holdings: a.holdings.map(x => ({ sym: x.sym, value: x.value })).sort((x, y) => y.value - x.value) } : {})) }; };
  const mine = await side(uid, 'holdings'), theirs = await side(other, base.theirShare);
  return Object.assign(base, { mine, theirs, combined: (mine.total || 0) + (theirs.hidden ? 0 : theirs.total || 0) });
}

/* ---------- #158 partner brokerages ---------- */
async function partners(){ return ((await d.getSetting('partners', [])) || []).filter(p => p && p.id && p.name && p.url); }
async function partnersFor(uid){
  if (!features.isOn('partners')) return { list: [] };
  const today = new Date().toISOString().slice(0, 10), list = (await partners()).filter(p => p.active !== false);
  /* fair order: brokerages members can trade from Pocket first, then alphabetical; never by payout */
  list.sort((a, b) => (!!b.tradable - !!a.tradable) || a.name.localeCompare(b.name));
  const out = list.map(p => ({ id: p.id, name: p.name, blurb: p.blurb || '', offer: p.offer && (!p.offerEnds || p.offerEnds >= today) ? p.offer : null, offerEnds: p.offer && p.offerEnds >= today ? p.offerEnds : null, disclosure: p.disclosure || '', tradable: !!p.tradable }));
  let show = true;
  if (uid && !config.realMoney){ /* practice and demo: only after a milestone, so new members aren't worn out */
    const n = Number((await d.q(`SELECT count(*)::int AS n FROM doc_trades WHERE data->>'pid' = $1`, ['u_' + uid])).rows[0].n), p = await profileOf(uid);
    show = n >= 5 || Date.now() - (p.createdTs || Date.now()) > 30 * DAY;
  }
  return { list: out, show, note: 'Pocket may be paid when you open an account with a partner. Payments don\u2019t change the order partners are listed in. Partners have their own terms and privacy policies.' };
}

/* ---------- #209 vault ---------- */
const VAULT_FOLDERS = ['Agreements', 'Minutes', 'Tax', 'Bank and brokerage', 'Other'];
const VAULT_TYPES = { 'application/pdf': [0x25, 0x50], 'image/png': [0x89, 0x50], 'image/jpeg': [0xFF, 0xD8], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [0x50, 0x4B], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [0x50, 0x4B], 'text/plain': null, 'text/csv': null };
const VAULT_EDIT = ['owner', 'admin', 'treasurer', 'asstTreasurer'];
async function vaultRole(uid, gid){ const m = ((await d.q('SELECT data FROM doc_memberships WHERE id = $1', [gid + '__u_' + uid])).rows[0] || {}).data; return m ? m.role : null; }

function mount(app, deps){
  d = deps; const { wrap, ok, bad, needUser, needAdmin, q } = deps;
  const go = fn => wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; try { await fn(req, res, u); } catch (e){ if (e.userFacing) return bad(res, e.message, e.status); throw e; } });
  /* auto-invest */
  app.get('/api/auto', go(async (req, res, u) => ok(res, { state: features.stateOf('autoInvest'), pro: await isPro(u.id), accounts: await accountsFor(u.id), plans: (await q('SELECT * FROM auto_plans WHERE user_id = $1 ORDER BY created_at', [u.id])).rows.map(planView), maxOrder: config.maxOrderUsd })));
  app.post('/api/auto/plan', go(async (req, res, u) => ok(res, { id: await savePlan(u.id, req.body || {}) })));
  app.post('/api/auto/pause', go(async (req, res, u) => { const r = await q('UPDATE auto_plans SET paused = $3 WHERE id = $1 AND user_id = $2 RETURNING next_ts', [req.body.id, u.id, !!req.body.paused]); if (!r.rows.length) throw fail('Plan not found.');
    if (!req.body.paused && new Date(r.rows[0].next_ts) < new Date()) await q('UPDATE auto_plans SET next_ts = now() + interval \'1 hour\' WHERE id = $1', [req.body.id]); ok(res); }));
  app.post('/api/auto/delete', go(async (req, res, u) => { await q('DELETE FROM auto_plans WHERE id = $1 AND user_id = $2', [req.body.id, u.id]); ok(res); }));
  app.post('/api/auto/check', go(async (req, res, u) => { await gate(u.id, 'autoInvest'); const p = (await q('SELECT * FROM auto_plans WHERE id = $1 AND user_id = $2', [req.body.id, u.id])).rows[0]; if (!p) throw fail('Plan not found.');
    if (p.kind !== 'rebalance') throw fail('Only target-mix plans can be checked.');
    const R = rebalanceOrders(await holdingsIn(u.id, p.account), p.targets || [], Number(p.drift) || 0.05);
    await q('UPDATE auto_plans SET proposal = $2 WHERE id = $1', [p.id, JSON.stringify({ orders: R.orders, drifts: R.drifts, ts: Date.now() })]); ok(res, { orders: R.orders, drifts: R.drifts, total: R.total }); }));
  app.post('/api/auto/place', go(async (req, res, u) => { await gate(u.id, 'autoInvest'); if (!(await isPro(u.id))) throw fail('Auto-invest is part of Pro.');
    const p = (await q('SELECT * FROM auto_plans WHERE id = $1 AND user_id = $2', [req.body.id, u.id])).rows[0]; if (!p || !p.proposal || !(p.proposal.orders || []).length) throw fail('Nothing to place. Check the mix first.');
    if (Date.now() - p.proposal.ts > 3600000) throw fail('These orders are more than an hour old. Check the mix again.');
    if (!Market.canFillNow(await d.getSetting('clock', 'live'))) throw fail('Markets are closed. Place these during market hours.');
    const done = [], failed = []; for (const o of p.proposal.orders){ try { await placeOne(u.id, p.account, Object.assign({ plan: p.id }, o)); done.push(o); } catch (e){ if (!e.userFacing) throw e; failed.push({ sym: o.sym, error: e.message }); } }
    await q('UPDATE auto_plans SET proposal = null, last_run = now(), last_result = $2, runs = runs + 1 WHERE id = $1', [p.id, `You placed ${done.length} of ${p.proposal.orders.length} rebalancing orders`]);
    ok(res, { placed: done.length, failed }); }));
  app.post('/api/admin/auto/run', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return;
    if (req.body && req.body.id){ const p = (await q('SELECT * FROM auto_plans WHERE id = $1', [req.body.id])).rows[0]; if (!p) return bad(res, 'Plan not found.'); return ok(res, { result: await runPlan(p, true) }); }
    ok(res, { ran: await autoJob() }); }));
  setInterval(() => autoJob().catch(e => console.error('auto-invest', e.message)), 5 * 60000);
  /* trending */
  app.get('/api/trending', wrap(async (req, res) => { res.set('Cache-Control', 'private, max-age=300'); ok(res, await trending()); }));
  app.post('/api/admin/trending/refresh', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; trendCache = null; ok(res, await trending()); }));
  /* household */
  app.get('/api/household', go(async (req, res, u) => ok(res, await householdView(u.id))));
  app.post('/api/household/invite', go(async (req, res, u) => { await gate(u.id, 'household');
    if (await householdOf(u.id)) throw fail('You already have a household. End it first to invite someone else.');
    const t = (await q('SELECT id, display_name FROM users WHERE lower(username) = $1', [String(req.body.username || '').toLowerCase().replace(/^@/, '').trim()])).rows[0];
    if (!t || t.id === u.id) throw fail('No member with that username.');
    if (await householdOf(t.id)) throw fail('That member is already in a household.');
    const id = newId(); await q(`INSERT INTO households (id, a_user, b_user, status) VALUES ($1, $2, $3, 'pending')`, [id, u.id, t.id]);
    const me = await nameOf(u.id); await d.push.send(d.pool, ['u_' + t.id], { title: `${me.display_name || 'A member'} invited you to a household`, body: 'See your accounts together. Each of you chooses what to share.', url: '/#/household', tag: 'house-' + id }, 'social').catch(() => {});
    ok(res, { id }); }));
  app.post('/api/household/answer', go(async (req, res, u) => { const h = await householdOf(u.id); if (!h || h.status !== 'pending' || h.b_user !== u.id) throw fail('No invitation to answer.');
    if (req.body.accept){ await q(`UPDATE households SET status = 'active', accepted_at = now() WHERE id = $1`, [h.id]); } else await q(`UPDATE households SET status = 'declined' WHERE id = $1`, [h.id]);
    ok(res, await householdView(u.id)); }));
  app.post('/api/household/share', go(async (req, res, u) => { const h = await householdOf(u.id); if (!h) throw fail('No household.'); const v = ['off', 'totals', 'holdings'].includes(req.body.share) ? req.body.share : 'totals';
    await q(`UPDATE households SET ${h.a_user === u.id ? 'a_share' : 'b_share'} = $2 WHERE id = $1`, [h.id, v]); ok(res, await householdView(u.id)); }));
  app.post('/api/household/end', go(async (req, res, u) => { const h = await householdOf(u.id); if (h) await q(`UPDATE households SET status = 'ended' WHERE id = $1`, [h.id]); ok(res, { none: true }); }));
  /* partners */
  app.get('/api/partners', wrap(async (req, res) => { const u = await d.currentUser(req); ok(res, await partnersFor(u && u.id)); }));
  app.get('/go/partner/:id', wrap(async (req, res) => { const p = (await partners()).find(x => x.id === req.params.id && x.active !== false); if (!p || !features.isOn('partners')) return res.redirect(302, '/');
    const u = await d.currentUser(req); await q('INSERT INTO partner_clicks (user_id, partner, place) VALUES ($1, $2, $3)', [u ? u.id : null, p.id, String(req.query.from || '').slice(0, 30)]);
    if (!/^https:\/\//.test(p.url)) return res.redirect(302, '/'); res.redirect(302, p.url); }));
  app.get('/api/admin/partners', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return;
    const clicks = Object.fromEntries((await q(`SELECT partner, count(*)::int n, count(DISTINCT user_id)::int u FROM partner_clicks WHERE ts > now() - interval '90 days' GROUP BY 1`)).rows.map(r => [r.partner, { clicks: r.n, people: r.u }]));
    const signups = Object.fromEntries((await q(`SELECT partner, count(*)::int n FROM partner_signups GROUP BY 1`)).rows.map(r => [r.partner, r.n]));
    ok(res, { partners: await partners(), clicks, signups }); }));
  app.post('/api/admin/partners', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return;
    const list = (Array.isArray(req.body.partners) ? req.body.partners : []).slice(0, 30).map(p => ({ id: String(p.id || p.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30), name: String(p.name || '').slice(0, 60).trim(),
      url: String(p.url || '').trim().slice(0, 500), blurb: String(p.blurb || '').slice(0, 200), offer: String(p.offer || '').slice(0, 120) || null, offerEnds: /^\d{4}-\d{2}-\d{2}$/.test(p.offerEnds || '') ? p.offerEnds : null,
      disclosure: String(p.disclosure || '').slice(0, 400), tradable: !!p.tradable, active: p.active !== false })).filter(p => p.id && p.name);
    const badUrl = list.find(p => !/^https:\/\//.test(p.url)); if (badUrl) return bad(res, `${badUrl.name}: the link has to start with https://`);
    await deps.setSetting('partners', list); ok(res, { partners: list }); }));
  /* vault */
  app.get('/api/vault/:gid', go(async (req, res, u) => { await gate(u.id, 'vault'); const role = await vaultRole(u.id, req.params.gid); if (!role || role === 'observer') throw fail('The vault is for full members of this group.', 403);
    const rows = (await q('SELECT v.id, v.folder, v.name, v.mime, v.size, v.note, v.uploaded_by, v.created_at FROM vault_files v WHERE gid = $1 ORDER BY folder, created_at DESC', [req.params.gid])).rows;
    ok(res, { folders: VAULT_FOLDERS, canEdit: VAULT_EDIT.includes(role), files: rows.map(r => ({ id: r.id, folder: r.folder, name: r.name, mime: r.mime, size: r.size, note: r.note, by: r.uploaded_by, ts: r.created_at, url: `/api/vault/${req.params.gid}/file/${r.id}` })), used: rows.reduce((t, r) => t + r.size, 0), limit: 200 * 1024 * 1024 }); }));
  app.post('/api/vault/:gid', go(async (req, res, u) => { await gate(u.id, 'vault'); const gid = req.params.gid, role = await vaultRole(u.id, gid); if (!VAULT_EDIT.includes(role)) throw fail('Owners, Admins and Treasurers add files to the vault.', 403);
    const folder = VAULT_FOLDERS.includes(req.body.folder) ? req.body.folder : 'Other', f = req.body.file || {}, mime = String(f.type || '');
    if (!(mime in VAULT_TYPES)) throw fail('Upload a PDF, Word or Excel file, an image, or a text or CSV file.');
    const buf = Buffer.from(String(f.data || ''), 'base64'); if (!buf.length || buf.length > 10 * 1024 * 1024) throw fail('Files can be up to 10 MB.');
    const sig = VAULT_TYPES[mime]; if (sig && (buf[0] !== sig[0] || buf[1] !== sig[1])) throw fail("That file's contents don't match its type.");
    const used = Number((await q('SELECT coalesce(sum(size), 0)::bigint AS s FROM vault_files WHERE gid = $1', [gid])).rows[0].s); if (used + buf.length > 200 * 1024 * 1024) throw fail('This group\u2019s vault is full (200 MB). Remove old files first.');
    const id = newId(); await q('INSERT INTO vault_files (id, gid, folder, name, mime, size, bytes, note, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [id, gid, folder, String(f.name || 'file').replace(/[^\w. ()-]/g, '_').slice(0, 120), mime, buf.length, buf, String(req.body.note || '').slice(0, 200) || null, 'u_' + u.id]);
    ok(res, { id }); }));
  app.post('/api/vault/:gid/delete', go(async (req, res, u) => { const role = await vaultRole(u.id, req.params.gid); if (!VAULT_EDIT.includes(role)) throw fail('Owners, Admins and Treasurers manage the vault.', 403);
    await q('DELETE FROM vault_files WHERE id = $1 AND gid = $2', [req.body.id, req.params.gid]); ok(res); }));
  app.get('/api/vault/:gid/file/:id', go(async (req, res, u) => { const role = await vaultRole(u.id, req.params.gid); if (!role || role === 'observer') throw fail('The vault is for full members of this group.', 403);
    const f = (await q('SELECT name, mime, bytes FROM vault_files WHERE id = $1 AND gid = $2', [req.params.id, req.params.gid])).rows[0]; if (!f) throw fail('File not found.', 404);
    res.set({ 'Content-Type': f.mime, 'Content-Disposition': (/^image\//.test(f.mime) ? 'inline' : 'attachment') + '; filename="' + f.name.replace(/"/g, '') + '"', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; sandbox", 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(f.bytes); }));
}
/* A linked account that appears after a partner click counts as a sign-up for that partner (Pocket's own count; the
   partner's report is the official one). Called after a SnapTrade sync. */
async function partnerSignup(uid){
  const L = await partners(); if (!L.length) return;
  for (const r of (await d.q(`SELECT DISTINCT institution FROM snap_accounts WHERE user_id = $1`, [uid]).catch(() => ({ rows: [] }))).rows){
    if (!r.institution) continue; const p = L.find(x => String(r.institution || '').toLowerCase().includes(x.name.toLowerCase()) || x.name.toLowerCase().includes(String(r.institution || '').toLowerCase())); if (!p) continue;
    const click = (await d.q(`SELECT 1 FROM partner_clicks WHERE user_id = $1 AND partner = $2 AND ts > now() - interval '30 days' LIMIT 1`, [uid, p.id])).rows.length; if (!click) continue;
    await d.q('INSERT INTO partner_signups (user_id, partner, institution) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [uid, p.id, r.institution]);
  }
}
module.exports = { migrate, mount, rebalanceOrders, partnerSignup, VAULT_FOLDERS };
