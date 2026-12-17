/* Item 130: connect a brokerage account a member already has (Webull, Public, E*TRADE, tastytrade, Robinhood, Fidelity,
   Schwab, Vanguard and others) through SnapTrade. Off until SNAPTRADE_CLIENT_ID and SNAPTRADE_CONSUMER_KEY are set.
   - The SnapTrade user is created only when a member first connects, and deleted when their last connection is removed.
   - Each connection is "Trading on" or "View only", as the brokerage allows. Holdings are private to the member.
   - Balances and holdings are refreshed on connect, when the member asks, and every few hours, with an "as of" time.
   - The per-member SnapTrade secret is stored encrypted with APP_SECRET. */
const crypto = require('crypto');
const config = require('./config');
const totp = require('./totp');

const SNAP = {
  clientId: String(process.env.SNAPTRADE_CLIENT_ID || '').trim(),
  consumerKey: String(process.env.SNAPTRADE_CONSUMER_KEY || '').trim(),
  url: (process.env.SNAPTRADE_URL || 'https://api.snaptrade.com').replace(/\/+$/, '')
};
const on = () => !!(config.realMoney && SNAP.clientId && SNAP.consumerKey);

/* SnapTrade's signed requests: clientId and timestamp in the query, and an HMAC-SHA256 (base64) of the canonical JSON
   {content, path, query} in the Signature header. */
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
class SnapError extends Error { constructor(msg, status, detail){ super(msg); this.status = status; this.detail = detail; } }
let logFn = null;
async function call(method, path, { query = {}, body } = {}){
  const qs = new URLSearchParams(Object.assign({ clientId: SNAP.clientId, timestamp: String(Math.floor(Date.now() / 1000)) }, query)).toString();
  const content = body && Object.keys(body).length ? body : null;
  const sig = crypto.createHmac('sha256', encodeURI(SNAP.consumerKey)).update(JSON.stringify(sortKeys({ content, path, query: qs }))).digest('base64');
  let r, text;
  try { r = await fetch(SNAP.url + path + '?' + qs, { method, headers: { Signature: sig, 'Content-Type': 'application/json', Accept: 'application/json' }, body: content ? JSON.stringify(content) : undefined, signal: AbortSignal.timeout(20000) }); text = await r.text(); }
  catch (e){ if (logFn) logFn({ method, path, status: 0, message: e.message }); throw new SnapError("We couldn't reach the brokerage connection service. Try again in a moment.", 0); }
  let j = null; try { j = text ? JSON.parse(text) : null; } catch (e){}
  if (!r.ok){
    const msg = (j && (j.detail || j.message || j.error)) || text || ('HTTP ' + r.status);
    if (logFn) logFn({ method, path, status: r.status, message: String(msg).slice(0, 400) });
    throw new SnapError(r.status === 401 || r.status === 403 ? 'Your brokerage connection needs attention. Try reconnecting it.' : r.status >= 500 ? 'The brokerage connection service is having trouble. Try again soon.' : String(msg).slice(0, 200), r.status, msg);
  }
  return j;
}

async function migrate(q){
  await q(`CREATE TABLE IF NOT EXISTS snap_users (user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, snap_user_id text UNIQUE NOT NULL, secret_enc text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS snap_connections (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, broker text, trading boolean NOT NULL DEFAULT false,
    disabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS snap_accounts (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, connection_id text, institution text, name text, last4 text,
    total numeric, cash numeric, currency text, positions jsonb NOT NULL DEFAULT '[]', synced_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS snap_orders (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, account_id text NOT NULL, sym text NOT NULL, side text NOT NULL,
    units numeric, notional numeric, status text NOT NULL, brokerage_order_id text, source text NOT NULL DEFAULT 'personal', ref text, message text, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`ALTER TABLE snap_orders ADD COLUMN IF NOT EXISTS audience text`).catch(() => {}); /* item 216: who sees the post about this trade */
  await q(`CREATE TABLE IF NOT EXISTS snap_activities (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, account_id text NOT NULL, institution text, sym text NOT NULL, side text NOT NULL, units numeric NOT NULL, price numeric NOT NULL, fee numeric NOT NULL DEFAULT 0, ts timestamptz NOT NULL)`);
  await q(`CREATE INDEX IF NOT EXISTS snap_activities_user ON snap_activities (user_id, ts)`);
  await q(`CREATE TABLE IF NOT EXISTS snap_activities_sync (user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, account_id text NOT NULL, synced_at timestamptz NOT NULL, PRIMARY KEY (user_id, account_id))`);
  await q(`CREATE TABLE IF NOT EXISTS snap_log (id bigserial PRIMARY KEY, method text, path text, status int, message text, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`ALTER TABLE real_copy_requests ADD COLUMN IF NOT EXISTS account_ref text`).catch(() => {});
  /* Items 144-152: buying power, brokerages that don't take dollar amounts, order tracking, and the default trading account. */
  await q(`ALTER TABLE snap_accounts ADD COLUMN IF NOT EXISTS buying_power numeric`);
  await q(`ALTER TABLE snap_connections ADD COLUMN IF NOT EXISTS no_notional boolean NOT NULL DEFAULT false`);
  for (const c of ['filled_qty numeric', 'fill_price numeric', 'order_type text', 'limit_price numeric', 'tif text', 'est_price numeric', 'updated_at timestamptz']) await q(`ALTER TABLE snap_orders ADD COLUMN IF NOT EXISTS ${c}`);
  await q(`CREATE TABLE IF NOT EXISTS trade_prefs (user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, default_acct text NOT NULL DEFAULT 'last', last_acct text, updated_at timestamptz NOT NULL DEFAULT now())`);
}

function mount(app, d){
  const { q, wrap, ok, bad, needUser, needAdmin, sendTo, newId } = d;
  logFn = e => q('INSERT INTO snap_log (method, path, status, message) VALUES ($1, $2, $3, $4)', [e.method, e.path, e.status, e.message]).catch(() => {});
  const userOf = async uid => (await q('SELECT * FROM snap_users WHERE user_id = $1', [uid])).rows[0];
  const creds = su => ({ userId: su.snap_user_id, userSecret: totp.open(su.secret_enc, config.appSecret) });
  const num = v => (v == null || v === '' || isNaN(+v)) ? null : +v;

  /* Pull connections, accounts, balances and positions from SnapTrade into Pocket. Item 142: uses SnapTrade's current
     account endpoints (/accounts/all, /positions/all, /balances/v2). The older ones (/accounts, /holdings) return 410 for
     customers who signed up after May 2026, so they're only a fallback. One account or call failing doesn't stop the rest. */
  const gone = e => e && (e.status === 404 || e.status === 405 || e.status === 410);
  async function tryPaths(paths, c){
    let last;
    for (const p of paths){ try { return { path: p, data: await call('GET', p, { query: c }) }; } catch (e){ last = e; if (!gone(e)) break; } }
    throw last;
  }
  const symOf = v => { const s = v && typeof v === 'object' ? (v.symbol && typeof v.symbol === 'object' ? (v.symbol.symbol || v.symbol.raw_symbol) : (v.symbol || v.raw_symbol)) : v;
    return s && typeof s === 'string' ? s.toUpperCase().slice(0, 12) : null; };
  const curOf = v => typeof v === 'string' ? v : v && v.code || null;
  function positionsFrom(path, d){
    if (/\/positions\/all$/.test(path)) return ((d && d.results) || []).filter(p => !p.instrument || !['option', 'future_option'].includes(p.instrument.kind)).map(p => {
      const sym = symOf(p.instrument); return sym ? { sym, kind: String(p.instrument && p.instrument.kind || 'stock'), qty: num(p.units) || 0, price: num(p.price), avg: num(p.cost_basis), cash: !!p.cash_equivalent } : null; }).filter(Boolean);
    const list = /\/holdings$/.test(path) ? (d && d.positions) || [] : Array.isArray(d) ? d : [];
    return list.map(p => { const sym = symOf(p.symbol), t = p.symbol && p.symbol.symbol && p.symbol.symbol.type, code = String(t && (t.code || t) || '').toLowerCase(); return sym ? { sym, kind: /crypto/.test(code) ? 'crypto' : code === 'et' || code === 'etf' ? 'etf' : 'stock', qty: num(p.units) || num(p.fractional_units) || 0, price: num(p.price), avg: num(p.average_purchase_price), cash: !!p.cash_equivalent } : null; }).filter(Boolean);
  }
  function balanceFrom(path, d){
    if (/\/balances\/v2$/.test(path)){ const c = (d && Array.isArray(d.cash) ? d.cash : []); const usd = c.find(x => curOf(x.currency) === 'USD') || c[0];
      const bps = (d && Array.isArray(d.buying_power) ? d.buying_power : []), bp = bps.find(x => curOf(x.currency) === 'USD') || bps[0];
      return { cash: usd ? num(usd.amount) : null, bp: bp ? num(bp.amount) : null, total: d && d.net_value ? num(d.net_value.amount) : null, currency: (d && d.net_value && curOf(d.net_value.currency)) || (usd && curOf(usd.currency)) || 'USD' }; }
    if (/\/holdings$/.test(path)) return { cash: d && d.balances && d.balances[0] ? num(d.balances[0].cash) : null, bp: d && d.balances && d.balances[0] ? num(d.balances[0].buying_power) : null, total: d && d.total_value ? num(d.total_value.value) : null, currency: 'USD' };
    const list = Array.isArray(d) ? d : []; const usd = list.find(x => curOf(x.currency) === 'USD') || list[0];
    return { cash: usd ? num(usd.cash) : null, bp: usd ? num(usd.buying_power) : null, total: null, currency: (usd && curOf(usd.currency)) || 'USD' };
  }
  async function sync(uid){
    const su = await userOf(uid); if (!su) return;
    const c = creds(su);
    /* Accounts first: if this fails nothing else can work, so the member sees a plain message (details go to the log). */
    let A;
    try { A = await tryPaths(['/accounts/all', '/accounts'], c); }
    catch (e){ throw new SnapError(e.status === 0 || e.status >= 500 ? e.message : e.status === 401 || e.status === 403 ? e.message : "We couldn't load your brokerage accounts right now. Try Refresh in a minute.", e.status || 0); }
    const accts = (A.path === '/accounts/all' ? (A.data && A.data.results) : A.data) || [];
    let auths = null;
    try { auths = await call('GET', '/authorizations', { query: c }); } catch (e){ auths = null; }
    const seenConn = new Set(), seenAcct = new Set();
    if (Array.isArray(auths)) for (const a of auths){
      if (!a.id) continue; seenConn.add(a.id);
      await q(`INSERT INTO snap_connections (id, user_id, broker, trading, disabled) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO UPDATE SET broker = $3, trading = $4, disabled = $5, updated_at = now() WHERE snap_connections.user_id = $2`,
        [a.id, uid, (a.brokerage && (a.brokerage.display_name || a.brokerage.name)) || a.name || 'Brokerage', String(a.type || '').toLowerCase() === 'trade', !!a.disabled]);
    }
    const brokerOf = async id => id ? ((await q('SELECT broker FROM snap_connections WHERE id = $1 AND user_id = $2', [id, uid])).rows[0] || {}).broker : null;
    for (const a of accts){
      if (!a.id) continue; seenAcct.add(a.id);
      const connId = a.connection_id || a.brokerage_authorization || null;
      /* Without the connection list, keep connections we already know and add any new one as view-only until the next refresh. */
      if (connId && !Array.isArray(auths)){ seenConn.add(connId); await q(`INSERT INTO snap_connections (id, user_id, broker, trading, disabled) VALUES ($1, $2, $3, false, false) ON CONFLICT (id) DO NOTHING`, [connId, uid, a.institution_name || 'Brokerage']); }
      const id = encodeURIComponent(a.id);
      let positions = null, bal = null;
      try { const P = await tryPaths([`/accounts/${id}/positions/all`, `/accounts/${id}/positions`, `/accounts/${id}/holdings`], c); positions = positionsFrom(P.path, P.data);
        if (/\/holdings$/.test(P.path)) bal = balanceFrom(P.path, P.data); } catch (e){ /* keep what we had */ }
      if (!bal) try { const B = await tryPaths([`/accounts/${id}/balances/v2`, `/accounts/${id}/balances`], c); bal = balanceFrom(B.path, B.data); } catch (e){ /* keep what we had */ }
      const listed = a.net_value ? num(a.net_value.amount) : a.balance && a.balance.total ? num(a.balance.total.amount) : null;
      const posVal = positions ? positions.reduce((t, p) => t + (p.qty || 0) * (p.price || 0), 0) : null;
      const total = bal && bal.total != null ? bal.total : listed != null ? listed : (posVal != null && bal && bal.cash != null ? posVal + bal.cash : null);
      const last4 = String(a.masked_account_number || a.number || '').replace(/\D/g, '').slice(-4);
      const institution = a.institution_name || await brokerOf(connId) || 'Brokerage';
      const currency = (bal && bal.currency) || (a.net_value && curOf(a.net_value.currency)) || (a.balance && a.balance.total && a.balance.total.currency) || 'USD';
      await q(`INSERT INTO snap_accounts (id, user_id, connection_id, institution, name, last4, total, cash, currency, positions, buying_power, synced_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::jsonb, '[]'), $11, now())
        ON CONFLICT (id) DO UPDATE SET connection_id = $3, institution = $4, name = $5, last4 = $6, total = coalesce($7, snap_accounts.total), cash = coalesce($8, snap_accounts.cash), currency = $9, positions = coalesce($10::jsonb, snap_accounts.positions), buying_power = coalesce($11, snap_accounts.buying_power), synced_at = now() WHERE snap_accounts.user_id = $2`,
        [a.id, uid, connId, institution, a.display_name || a.name || null, last4 || null, total, bal ? bal.cash : null, currency, positions ? JSON.stringify(positions) : null, bal && bal.bp != null ? bal.bp : bal ? bal.cash : null]);
    }
    await q('DELETE FROM snap_accounts WHERE user_id = $1 AND NOT (id = ANY($2))', [uid, [...seenAcct]]);
    if (Array.isArray(auths)) await q('DELETE FROM snap_connections WHERE user_id = $1 AND NOT (id = ANY($2))', [uid, [...seenConn]]);
    if (d.partnerSignup) d.partnerSignup(uid).catch(() => {}); /* item 158 */
  }
  /* Batch 5 (items 162, 198, 199): buys and sells in linked accounts, for realized gains, tax lots and wash-sale
     warnings across brokerages. Cached for 6 hours per member; up to about 2 years back. */
  async function activities(uid, force){
    const su = await userOf(uid); if (!su) return [];
    const fresh = (await q(`SELECT min(synced_at) AS t FROM snap_activities_sync WHERE user_id = $1`, [uid])).rows[0];
    const accts = (await q('SELECT id, institution FROM snap_accounts WHERE user_id = $1', [uid])).rows;
    const stale = force || !fresh || !fresh.t || Date.now() - new Date(fresh.t).getTime() > 6 * 3600000 || (await q('SELECT count(*)::int n FROM snap_activities_sync WHERE user_id = $1', [uid])).rows[0].n < accts.length;
    if (stale){
      const c = creds(su), start = new Date(Date.now() - 730 * 86400000).toISOString().slice(0, 10), end = new Date().toISOString().slice(0, 10);
      for (const a of accts){
        try {
          const rows = []; let offset = 0;
          for (let page = 0; page < 10; page++){
            const d = await call('GET', `/accounts/${encodeURIComponent(a.id)}/activities`, { query: Object.assign({ startDate: start, endDate: end, type: 'BUY,SELL', offset: String(offset), limit: '500' }, c) });
            const list = Array.isArray(d) ? d : (d && d.data) || []; rows.push(...list); offset += list.length;
            if (list.length < 500 || !(d && d.pagination && d.pagination.total > offset)) break;
          }
          await q('DELETE FROM snap_activities WHERE user_id = $1 AND account_id = $2', [uid, a.id]);
          for (const x of rows){
            const type = String(x.type || '').toUpperCase(), sym = symOf(x.symbol || x.option_symbol), units = Math.abs(num(x.units) || 0), price = num(x.price);
            if (!['BUY', 'SELL'].includes(type) || !sym || !(units > 0) || price == null || x.option_symbol) continue;
            await q(`INSERT INTO snap_activities (id, user_id, account_id, institution, sym, side, units, price, fee, ts) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO NOTHING`,
              [String(x.id || [a.id, sym, x.trade_date, units, price].join('|')), uid, a.id, a.institution, sym, type === 'BUY' ? 'buy' : 'sell', units, price, Math.abs(num(x.fee) || 0), new Date(x.trade_date || x.settlement_date || Date.now())]);
          }
          await q(`INSERT INTO snap_activities_sync (user_id, account_id, synced_at) VALUES ($1, $2, now()) ON CONFLICT (user_id, account_id) DO UPDATE SET synced_at = now()`, [uid, a.id]);
        } catch (e){ /* keep what we had; the log has details */ }
      }
    }
    return (await q('SELECT * FROM snap_activities WHERE user_id = $1 ORDER BY ts', [uid])).rows;
  }
  module.exports.activities = activities;

  /* What the member sees. Only the member: holdings in linked accounts are private. */
  const OPEN_SNAP = ['sending', 'placed', 'open', 'partial'];
  const orderView = o => ({ id: o.id, accountId: o.account_id, sym: o.sym, side: o.side, units: o.units == null ? null : +o.units, notional: o.notional == null ? null : +o.notional, status: o.status, source: o.source,
    type: o.order_type || 'market', limitPrice: o.limit_price == null ? null : +o.limit_price, filledQty: o.filled_qty == null ? null : +o.filled_qty, fillPrice: o.fill_price == null ? null : +o.fill_price, message: o.message, ts: new Date(o.created_at).getTime() });
  async function prefsOf(uid){ const r = (await q('SELECT default_acct, last_acct FROM trade_prefs WHERE user_id = $1', [uid])).rows[0]; return { defaultAcct: (r && r.default_acct) || 'last', lastAcct: (r && r.last_acct) || null }; }
  async function view(uid){
    const conns = (await q('SELECT * FROM snap_connections WHERE user_id = $1 ORDER BY created_at', [uid])).rows;
    const accts = (await q('SELECT * FROM snap_accounts WHERE user_id = $1 ORDER BY created_at', [uid])).rows;
    const orders = (await q(`SELECT * FROM snap_orders WHERE user_id = $1 AND created_at > now() - interval '30 days' ORDER BY created_at DESC LIMIT 60`, [uid])).rows;
    const acctView = a => ({ id: a.id, institution: a.institution, name: a.name, last4: a.last4, total: a.total == null ? null : +a.total, cash: a.cash == null ? null : +a.cash, buyingPower: a.buying_power == null ? (a.cash == null ? null : +a.cash) : +a.buying_power, currency: a.currency,
      positions: a.positions || [], asOf: a.synced_at, orders: orders.filter(o => o.account_id === a.id).slice(0, 8).map(orderView) });
    return { on: on(), prefs: await prefsOf(uid), connections: conns.map(c => ({ id: c.id, broker: c.broker, trading: c.trading, disabled: c.disabled, noNotional: !!c.no_notional, connectedAt: c.created_at,
      accounts: accts.filter(a => a.connection_id === c.id).map(acctView) })),
      orphanAccounts: accts.filter(a => !conns.find(c => c.id === a.connection_id)).map(acctView) };
  }
  /* A trade-enabled linked account (for trading and copy requests). */
  async function tradeAccount(uid, accountId){
    const r = (await q(`SELECT a.*, c.trading, c.disabled FROM snap_accounts a JOIN snap_connections c ON c.id = a.connection_id WHERE a.user_id = $1 ${accountId ? 'AND a.id = $2' : ''} AND c.trading AND NOT c.disabled ORDER BY a.created_at LIMIT 1`, accountId ? [uid, accountId] : [uid])).rows[0];
    return r || null;
  }
  /* Place an order in a linked account. Checks buying power and holdings first (item 150), supports limit orders, and when a
     brokerage doesn't take dollar amounts it says so and suggests whole shares (item 149). The order is then tracked to a
     fill (item 148), which can create copy requests for followers (item 152). */
  const usd = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const NOTIONAL_RE = /notional|fraction|dollar|whole share|not support|unsupported/i;
  const mapStatus = s => { s = String(s || '').toUpperCase();
    return s === 'EXECUTED' ? 'filled' : s === 'PARTIALLY_EXECUTED' || s === 'PARTIAL' ? 'partial' : s === 'REJECTED' || s === 'FAILED' ? 'rejected' : ['CANCELED', 'CANCELLED', 'PARTIAL_CANCELED'].includes(s) ? 'canceled' : s === 'EXPIRED' ? 'expired' : 'open'; };
  async function placeOrder(uid, accountId, o){
    const su = await userOf(uid); if (!su) throw new SnapError('Connect a brokerage first.', 400);
    const acc = await tradeAccount(uid, accountId);
    if (!acc){ const any = (await q(`SELECT c.disabled, c.trading FROM snap_accounts a JOIN snap_connections c ON c.id = a.connection_id WHERE a.user_id = $1 AND a.id = $2`, [uid, accountId])).rows[0];
      throw new SnapError(any && any.disabled ? 'This brokerage connection needs reconnecting. Reconnect it from Portfolio.' : any ? 'This account is view-only in Pocket. Your brokerage doesn\'t let apps place trades.' : 'That account isn\'t connected.', 400); }
    const label = (acc.institution || 'your brokerage') + (acc.last4 ? ' ••' + acc.last4 : '');
    const type = o.type === 'limit' ? 'limit' : 'market', tif = type === 'limit' && o.tif === 'gtc' ? 'gtc' : 'day', lim = type === 'limit' ? num(o.limitPrice) : null;
    if (type === 'limit' && !(lim > 0)) throw new SnapError('Enter a limit price.', 400);
    if (o.notional && type === 'limit') throw new SnapError('Limit orders are placed in shares.', 400);
    const px = lim || num(o.price) || null;
    const held = Number(((acc.positions || []).find(p => p.sym === o.sym) || {}).qty || 0);
    const conn = (await q('SELECT no_notional FROM snap_connections WHERE id = $1', [acc.connection_id])).rows[0] || {};
    const wholeFor = n => px > 0 ? Math.floor(n / px) : 0;
    if (o.notional && conn.no_notional) throw Object.assign(new SnapError(`${acc.institution || 'This brokerage'} doesn't take dollar amounts. Use whole shares instead.`, 400), { code: 'notional', shares: wholeFor(o.notional), price: px });
    if (o.side === 'buy'){
      const bp = acc.buying_power != null ? +acc.buying_power : acc.cash != null ? +acc.cash : null, need = o.notional ? +o.notional : (px ? +o.units * px : null);
      if (bp != null && need != null && need > bp + 0.01) throw Object.assign(new SnapError(`Not enough buying power in ${label}. This order needs about ${usd(need)} and the account has ${usd(Math.max(0, bp))}.`, 400), { code: 'bp' });
    } else {
      const want = o.units ? +o.units : (px ? +o.notional / px : null);
      if (!(held > 0)) throw new SnapError(`You don't own any ${o.sym} in ${label}.`, 400);
      if (want != null && want > held + 1e-6) throw new SnapError(`You own ${+held.toFixed(6)} shares of ${o.sym} in ${label}. Lower the amount.`, 400);
    }
    const id = newId();
    await q(`INSERT INTO snap_orders (id, user_id, account_id, sym, side, units, notional, status, source, ref, order_type, limit_price, tif, est_price, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 'sending', $8, $9, $10, $11, $12, $13, now())`,
      [id, uid, acc.id, o.sym, o.side, o.units || null, o.notional || null, o.source || 'personal', o.ref || null, type, lim, tif, px]);
    if (['public', 'followers', 'private'].includes(o.audience)) await q('UPDATE snap_orders SET audience = $2 WHERE id = $1', [id, o.audience]);
    try {
      const body = { account_id: acc.id, action: o.side === 'sell' ? 'SELL' : 'BUY', symbol: o.sym, order_type: type === 'limit' ? 'Limit' : 'Market', time_in_force: tif === 'gtc' ? 'GTC' : 'Day', client_order_id: id };
      if (type === 'limit') body.price = lim;
      if (o.units) body.units = +o.units; else body.notional_value = +o.notional;
      let r;
      try { r = await call('POST', '/trade/place', { query: creds(su), body }); }
      catch (e){
        if (o.notional && e.status && e.status < 500 && NOTIONAL_RE.test(String(e.detail || e.message))){
          await q('UPDATE snap_connections SET no_notional = true WHERE id = $1', [acc.connection_id]).catch(() => {});
          throw Object.assign(new SnapError(`${acc.institution || 'This brokerage'} doesn't take dollar amounts. Use whole shares instead.`, 400), { code: 'notional', shares: wholeFor(o.notional), price: px });
        }
        throw e;
      }
      const status = mapStatus(r && r.status), fq = num(r && r.filled_quantity), fp = num(r && r.execution_price);
      await q('UPDATE snap_orders SET status = $2, brokerage_order_id = $3, filled_qty = $4, fill_price = $5, updated_at = now() WHERE id = $1', [id, status === 'open' ? 'placed' : status, r && (r.brokerage_order_id || r.id) || null, fq, fp]);
      if (status === 'filled') await orderDone((await q('SELECT * FROM snap_orders WHERE id = $1', [id])).rows[0], 'filled', fq || +o.units || null, fp || px, true);
      else if (status !== 'open') await orderDone((await q('SELECT * FROM snap_orders WHERE id = $1', [id])).rows[0], status, null, null, true);
      else sync(uid).catch(() => {});
      return { id, status: status === 'open' ? 'placed' : status, institution: acc.institution, label };
    } catch (e){ /* a dollar amount the brokerage won't take isn't an order the member needs to see; they're offered whole shares instead */
      if (e.code === 'notional') await q('DELETE FROM snap_orders WHERE id = $1', [id]); else await q(`UPDATE snap_orders SET status = 'failed', message = $2, updated_at = now() WHERE id = $1`, [id, e.message]); throw e; }
  }
  /* An order reached a final state (or partly filled): update the copy request it came from, tell the member, refresh the
     account, and for a leader's own fill, send copy requests to followers. */
  async function orderDone(o, status, fq, fp, quiet){
    if (!o) return;
    await q('UPDATE snap_orders SET status = $2, filled_qty = coalesce($3, filled_qty), fill_price = coalesce($4, fill_price), updated_at = now() WHERE id = $1', [o.id, status, fq, fp]);
    if (o.source === 'copy' && o.ref){
      if (status === 'filled') await q(`UPDATE real_copy_requests SET status = 'filled', filled_qty = $2, fill_price = $3 WHERE id = $1`, [o.ref, fq, fp]).catch(() => {});
      else if (['rejected', 'canceled', 'expired'].includes(status)) await q(`UPDATE real_copy_requests SET status = 'failed', reason = $2 WHERE id = $1`, [o.ref, 'The brokerage ' + status + ' the order.']).catch(() => {});
      sendTo(o.user_id, { type: 'real', what: 'copyreq' });
    }
    await sync(o.user_id).catch(() => {});
    const acc = (await q('SELECT institution, last4, total, positions FROM snap_accounts WHERE id = $1', [o.account_id])).rows[0] || {};
    const where = (acc.institution || 'your brokerage') + (acc.last4 ? ' ••' + acc.last4 : '');
    if (!quiet) sendTo(o.user_id, { type: 'real', what: 'order', id: o.id, status, sym: o.sym, side: o.side, filledQty: fq, filledPrice: fp, where });
    sendTo(o.user_id, { type: 'real', what: 'linked' });
    if (!quiet || status !== 'filled'){
      const prof = ((await q('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + o.user_id])).rows[0] || {}).data;
      if (d.push) d.push.send(d.pool, ['u_' + o.user_id], status === 'filled'
        ? { title: `Filled: ${o.side === 'buy' ? 'bought' : 'sold'} ${o.sym}`, body: `${fq != null ? +(+fq).toFixed(6) + ' at ' + usd(fp) : 'Your order filled'} in ${where}.`, url: '/#/portfolio', tag: 'snaporder-' + o.id }
        : { title: `Your ${o.sym} order was ${status}`, body: `In ${where}. Check your brokerage for details.`, url: '/#/portfolio', tag: 'snaporder-' + o.id }, 'account').catch(() => {});
    }
    if (status === 'filled' && (o.source || 'personal') === 'personal' && d.leaderFilled && fq > 0 && fp > 0){
      const held = Number(((acc.positions || []).find(p => p.sym === o.sym) || {}).qty || 0);
      try { await d.leaderFilled({ id: o.id, user_id: o.user_id, sym: o.sym, side: o.side, source: 'personal', audience: o.audience }, +fq, +fp, { equity: Number(acc.total || 0), heldAfter: held }); } catch (e){ console.error('linked copy hook', e.message); }
    }
  }
  /* Item 148: follow open orders until they fill, are rejected, canceled or expire. */
  let tracking = false;
  async function trackOrders(){
    if (tracking) return; tracking = true;
    try {
      const rows = (await q(`SELECT * FROM snap_orders WHERE status = ANY($1) AND brokerage_order_id IS NOT NULL AND created_at > now() - interval '7 days' ORDER BY updated_at NULLS FIRST LIMIT 40`, [OPEN_SNAP])).rows;
      for (const o of rows){
        const su = await userOf(o.user_id); if (!su) continue;
        let r; try { r = await call('GET', `/accounts/${encodeURIComponent(o.account_id)}/orders/${encodeURIComponent(o.brokerage_order_id)}`, { query: creds(su) }); }
        catch (e){ await q('UPDATE snap_orders SET updated_at = now() WHERE id = $1', [o.id]); continue; }
        const st = mapStatus(r && r.status), fq = num(r && r.filled_quantity), fp = num(r && r.execution_price);
        if (st === 'open'){ await q('UPDATE snap_orders SET status = $2, updated_at = now() WHERE id = $1', [o.id, o.status === 'sending' ? 'placed' : o.status]); continue; }
        if (st === 'partial'){ if (o.status !== 'partial' || String(fq) !== String(o.filled_qty)) await q(`UPDATE snap_orders SET status = 'partial', filled_qty = $2, fill_price = $3, updated_at = now() WHERE id = $1`, [o.id, fq, fp]); else await q('UPDATE snap_orders SET updated_at = now() WHERE id = $1', [o.id]); continue; }
        await orderDone(o, st, fq, fp);
      }
    } catch (e){ console.error('snaptrade order tracking', e.message); } finally { tracking = false; }
  }
  async function removeUserAtSnap(uid){
    const su = await userOf(uid); if (!su) return;
    try { await call('DELETE', '/snapTrade/deleteUser', { query: { userId: su.snap_user_id } }); } catch (e){ console.error('snaptrade delete user', e.message); }
    await q('DELETE FROM snap_users WHERE user_id = $1', [uid]);
  }
  d.snap = { on, view, tradeAccount, placeOrder, sync, removeUserAtSnap, prefsOf };
  if (on()) setInterval(() => trackOrders(), Number(process.env.SNAP_TRACK_MS) || 60000).unref();

  const needOn = (res) => { if (!on()){ bad(res, "Connecting other brokerages isn't switched on yet.", 404); return false; } return true; };
  const isTwofaReady = async u => !config.require2fa || (u.is_test && config.alpaca.env === 'sandbox') || !!(await q('SELECT totp_enabled FROM users WHERE id = $1', [u.id])).rows[0].totp_enabled;

  const emptyTry = new Map();
  app.get('/api/real/linked', wrap(async (req, res) => {
    const u = await needUser(req, res); if (!u) return;
    if (!on()) return ok(res, { on: false, connections: [], orphanAccounts: [] });
    const v = await view(u.id);
    /* refresh in the background if it's been a while */
    let stale = (await q(`SELECT 1 FROM snap_accounts WHERE user_id = $1 AND (synced_at IS NULL OR synced_at < now() - interval '15 minutes') LIMIT 1`, [u.id])).rows.length;
    /* Linked at SnapTrade but nothing here yet (for example a sync that failed earlier): try again, at most once a minute. */
    if (!stale && !v.connections.length && !v.orphanAccounts.length && Date.now() - (emptyTry.get(u.id) || 0) > 60000 && await userOf(u.id)){ emptyTry.set(u.id, Date.now()); stale = 1; }
    if (stale) sync(u.id).then(() => sendTo(u.id, { type: 'real', what: 'linked' })).catch(() => {});
    ok(res, v);
  }));
  /* Start: create the member's SnapTrade user if needed, then send them to SnapTrade's connection page. */
  app.post('/api/real/linked/connect', wrap(async (req, res) => {
    const u = await needUser(req, res); if (!u || !needOn(res)) return;
    if (!require('./features').isOn('linkedBrokerages')) return bad(res, 'Linking brokerages is paused for now. Try again later.');
    if (u.acting_admin) return bad(res, "A brokerage can't be connected while acting as a member.", 403);
    if (!(await isTwofaReady(u))) return bad(res, 'Turn on two-step sign-in first. Brokerage connections need it.');
    let su = await userOf(u.id);
    if (!su){
      const snapId = 'pocket-' + u.id;
      const r = await call('POST', '/snapTrade/registerUser', { body: { userId: snapId } });
      if (!r || !r.userSecret) return bad(res, "We couldn't start the connection. Please try again.");
      await q('INSERT INTO snap_users (user_id, snap_user_id, secret_enc) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING', [u.id, r.userId || snapId, totp.seal(r.userSecret, config.appSecret)]);
      su = await userOf(u.id);
    }
    const body = { customRedirect: config.appUrl + '/#/linked/done', immediateRedirect: true, connectionType: req.body.viewOnly ? 'read' : 'trade', showCloseButton: true };
    if (req.body.reconnect && /^[\w-]{4,80}$/.test(String(req.body.reconnect))) body.reconnect = String(req.body.reconnect);
    const r = await call('POST', '/snapTrade/login', { query: creds(su), body });
    const url = r && (r.redirectURI || r.loginRedirectURI);
    if (!url || !/^https:\/\//.test(url) && !/^http:\/\/localhost/.test(url)) return bad(res, "We couldn't open the connection page. Please try again.");
    ok(res, { url });
  }));
  app.post('/api/real/linked/sync', wrap(async (req, res) => {
    const u = await needUser(req, res); if (!u || !needOn(res)) return;
    if (!(await userOf(u.id))) return ok(res, await view(u.id));
    try { await sync(u.id); } catch (e){ return bad(res, e.message); }
    const v = await view(u.id);
    if (req.body.afterConnect && v.connections.length && d.securityEvent) d.securityEvent(req, u.id, 'brokerage', 'Brokerage account connected', "A brokerage account was connected to Pocket Investing. If this wasn't you, disconnect it in Settings and change your password.");
    ok(res, v);
  }));
  app.post('/api/real/linked/disconnect', wrap(async (req, res) => {
    const u = await needUser(req, res); if (!u || !needOn(res)) return;
    const c = (await q('SELECT * FROM snap_connections WHERE id = $1 AND user_id = $2', [String(req.body.id || ''), u.id])).rows[0];
    if (!c) return bad(res, 'That connection is no longer here.');
    const su = await userOf(u.id);
    if (su) try { await call('DELETE', `/authorizations/${encodeURIComponent(c.id)}`, { query: creds(su) }); } catch (e){ if (e.status !== 404) return bad(res, e.message); }
    await q('DELETE FROM snap_accounts WHERE user_id = $1 AND connection_id = $2', [u.id, c.id]);
    await q('DELETE FROM snap_connections WHERE id = $1', [c.id]);
    await q(`UPDATE real_copy_requests SET status = 'expired', reason = 'Brokerage disconnected' WHERE follower_user = $1 AND status = 'pending' AND account_ref LIKE 'snap:%' AND NOT EXISTS (SELECT 1 FROM snap_accounts a WHERE 'snap:' || a.id = account_ref)`, [u.id]).catch(() => {});
    if (!(await q('SELECT 1 FROM snap_connections WHERE user_id = $1 LIMIT 1', [u.id])).rows.length) await removeUserAtSnap(u.id);
    if (d.securityEvent) d.securityEvent(req, u.id, 'brokerage', 'Brokerage account disconnected', `${c.broker || 'A brokerage'} was disconnected from Pocket Investing.`);
    ok(res);
  }));
  app.post('/api/real/linked/order', wrap(async (req, res) => {
    const u = await needUser(req, res); if (!u || !needOn(res)) return;
    if (u.acting_admin) return bad(res, "Orders can't be placed while acting as a member.", 403);
    if (!require('./features').isOn('linkedTrading')) return bad(res, 'Trading in linked accounts is paused for now. Try again later.');
    /* Item 155: viewing linked accounts is free; trading in them is part of Pro. */
    if (d.isPro && !(await d.isPro('u_' + u.id))) return res.status(403).json({ error: 'Trading in linked accounts is part of Pro.', code: 'pro' });
    if (!(await isTwofaReady(u))) return bad(res, 'Turn on two-step sign-in first.');
    if (d.getSetting && await d.getSetting('realPaused', false)) return bad(res, 'Trading is paused right now. Please try again later.');
    const sym = String(req.body.sym || '').toUpperCase(), side = req.body.side === 'sell' ? 'sell' : 'buy';
    if (!/^[A-Z][A-Z.]{0,9}$/.test(sym)) return bad(res, 'Pick a stock or ETF.');
    const units = num(req.body.qty), notional = num(req.body.notional);
    if (!(units > 0) && !(notional >= 1)) return bad(res, 'Enter an amount of at least $1, or a number of shares.');
    try { const order = await placeOrder(u.id, String(req.body.accountId || ''), { audience: req.body.audience, sym, side, units: units > 0 ? units : null, notional: units > 0 ? null : notional,
        type: req.body.type, limitPrice: req.body.limitPrice, tif: req.body.tif, price: req.body.price });
      await q(`INSERT INTO trade_prefs (user_id, last_acct) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET last_acct = $2, updated_at = now()`, [u.id, 'snap:' + String(req.body.accountId || '')]).catch(() => {});
      ok(res, { order }); }
    catch (e){ res.status(e.status === 400 ? 400 : 502).json({ error: e.message, code: e.code || null, shares: e.shares != null ? e.shares : undefined, price: e.price != null ? e.price : undefined }); }
  }));
  /* Item 151: the account the trade screen opens on: "last" (last used), "alpaca" or "snap:<account id>". */
  app.post('/api/real/trade-pref', wrap(async (req, res) => {
    const u = await needUser(req, res); if (!u) return;
    const set = v => v === 'last' || v === 'alpaca' || /^snap:[\w-]{4,80}$/.test(String(v || ''));
    const def = req.body.defaultAcct, last = req.body.lastAcct;
    if (def !== undefined && !set(def)) return bad(res, 'Pick an account.');
    if (last !== undefined && !(last === 'alpaca' || /^snap:[\w-]{4,80}$/.test(String(last || '')))) return bad(res, 'Pick an account.');
    if (def && def.startsWith('snap:') && !(await q('SELECT 1 FROM snap_accounts WHERE id = $1 AND user_id = $2', [def.slice(5), u.id])).rows.length) return bad(res, 'That account isn\'t linked.');
    await q(`INSERT INTO trade_prefs (user_id, default_acct, last_acct) VALUES ($1, coalesce($2, 'last'), $3) ON CONFLICT (user_id) DO UPDATE SET default_acct = coalesce($2, trade_prefs.default_acct), last_acct = coalesce($3, trade_prefs.last_acct), updated_at = now()`, [u.id, def || null, last || null]);
    ok(res, { prefs: await prefsOf(u.id) });
  }));
  app.get('/api/admin/real/linked', wrap(async (req, res) => {
    if (!(await needAdmin(req, res))) return;
    const c = (await q(`SELECT count(DISTINCT user_id)::int members, count(*)::int connections, count(*) FILTER (WHERE trading)::int trading, count(*) FILTER (WHERE disabled)::int disabled FROM snap_connections`)).rows[0];
    const brokers = (await q(`SELECT broker, count(*)::int n FROM snap_connections GROUP BY broker ORDER BY n DESC LIMIT 12`)).rows;
    const log = (await q(`SELECT method, path, status, message, created_at FROM snap_log ORDER BY id DESC LIMIT 15`)).rows;
    ok(res, { on: on(), counts: c, brokers, log });
  }));

  /* Refresh every few hours so the "as of" time stays recent. */
  if (on()) setInterval(async () => {
    const users = (await q(`SELECT DISTINCT a.user_id FROM snap_accounts a WHERE a.synced_at IS NULL OR a.synced_at < now() - interval '6 hours' LIMIT 50`).catch(() => ({ rows: [] }))).rows;
    for (const r of users) await sync(r.user_id).catch(() => {});
  }, 30 * 60000).unref();
}

module.exports = Object.assign(module.exports, { migrate, mount, on, SnapError, _sign: { sortKeys } });
