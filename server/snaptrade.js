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
  await q(`CREATE TABLE IF NOT EXISTS snap_log (id bigserial PRIMARY KEY, method text, path text, status int, message text, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`ALTER TABLE real_copy_requests ADD COLUMN IF NOT EXISTS account_ref text`).catch(() => {});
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
      const sym = symOf(p.instrument); return sym ? { sym, qty: num(p.units) || 0, price: num(p.price), avg: num(p.cost_basis), cash: !!p.cash_equivalent } : null; }).filter(Boolean);
    const list = /\/holdings$/.test(path) ? (d && d.positions) || [] : Array.isArray(d) ? d : [];
    return list.map(p => { const sym = symOf(p.symbol); return sym ? { sym, qty: num(p.units) || num(p.fractional_units) || 0, price: num(p.price), avg: num(p.average_purchase_price), cash: !!p.cash_equivalent } : null; }).filter(Boolean);
  }
  function balanceFrom(path, d){
    if (/\/balances\/v2$/.test(path)){ const c = (d && Array.isArray(d.cash) ? d.cash : []); const usd = c.find(x => curOf(x.currency) === 'USD') || c[0];
      return { cash: usd ? num(usd.amount) : null, total: d && d.net_value ? num(d.net_value.amount) : null, currency: (d && d.net_value && curOf(d.net_value.currency)) || (usd && curOf(usd.currency)) || 'USD' }; }
    if (/\/holdings$/.test(path)) return { cash: d && d.balances && d.balances[0] ? num(d.balances[0].cash) : null, total: d && d.total_value ? num(d.total_value.value) : null, currency: 'USD' };
    const list = Array.isArray(d) ? d : []; const usd = list.find(x => curOf(x.currency) === 'USD') || list[0];
    return { cash: usd ? num(usd.cash) : null, total: null, currency: (usd && curOf(usd.currency)) || 'USD' };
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
      await q(`INSERT INTO snap_accounts (id, user_id, connection_id, institution, name, last4, total, cash, currency, positions, synced_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::jsonb, '[]'), now())
        ON CONFLICT (id) DO UPDATE SET connection_id = $3, institution = $4, name = $5, last4 = $6, total = coalesce($7, snap_accounts.total), cash = coalesce($8, snap_accounts.cash), currency = $9, positions = coalesce($10::jsonb, snap_accounts.positions), synced_at = now() WHERE snap_accounts.user_id = $2`,
        [a.id, uid, connId, institution, a.display_name || a.name || null, last4 || null, total, bal ? bal.cash : null, currency, positions ? JSON.stringify(positions) : null]);
    }
    await q('DELETE FROM snap_accounts WHERE user_id = $1 AND NOT (id = ANY($2))', [uid, [...seenAcct]]);
    if (Array.isArray(auths)) await q('DELETE FROM snap_connections WHERE user_id = $1 AND NOT (id = ANY($2))', [uid, [...seenConn]]);
  }
  /* What the member sees. Only the member: holdings in linked accounts are private. */
  async function view(uid){
    const conns = (await q('SELECT * FROM snap_connections WHERE user_id = $1 ORDER BY created_at', [uid])).rows;
    const accts = (await q('SELECT * FROM snap_accounts WHERE user_id = $1 ORDER BY created_at', [uid])).rows;
    return { on: on(), connections: conns.map(c => ({ id: c.id, broker: c.broker, trading: c.trading, disabled: c.disabled, connectedAt: c.created_at,
      accounts: accts.filter(a => a.connection_id === c.id).map(a => ({ id: a.id, institution: a.institution, name: a.name, last4: a.last4, total: a.total == null ? null : +a.total, cash: a.cash == null ? null : +a.cash, currency: a.currency,
        positions: a.positions || [], asOf: a.synced_at })) })),
      orphanAccounts: accts.filter(a => !conns.find(c => c.id === a.connection_id)).map(a => ({ id: a.id, institution: a.institution, last4: a.last4, total: a.total == null ? null : +a.total, positions: a.positions || [], asOf: a.synced_at })) };
  }
  /* A trade-enabled linked account (for trading and copy requests). */
  async function tradeAccount(uid, accountId){
    const r = (await q(`SELECT a.*, c.trading, c.disabled FROM snap_accounts a JOIN snap_connections c ON c.id = a.connection_id WHERE a.user_id = $1 ${accountId ? 'AND a.id = $2' : ''} AND c.trading AND NOT c.disabled ORDER BY a.created_at LIMIT 1`, accountId ? [uid, accountId] : [uid])).rows[0];
    return r || null;
  }
  async function placeOrder(uid, accountId, o){
    const su = await userOf(uid); if (!su) throw new SnapError('Connect a brokerage first.', 400);
    const acc = await tradeAccount(uid, accountId);
    if (!acc){ const any = (await q(`SELECT c.disabled, c.trading FROM snap_accounts a JOIN snap_connections c ON c.id = a.connection_id WHERE a.user_id = $1 AND a.id = $2`, [uid, accountId])).rows[0];
      throw new SnapError(any && any.disabled ? 'This brokerage connection needs reconnecting. Reconnect it from Portfolio.' : any ? 'This account is view-only in Pocket. Your brokerage doesn\'t let apps place trades.' : 'That account isn\'t connected.', 400); }
    const id = newId();
    await q(`INSERT INTO snap_orders (id, user_id, account_id, sym, side, units, notional, status, source, ref) VALUES ($1, $2, $3, $4, $5, $6, $7, 'sending', $8, $9)`, [id, uid, acc.id, o.sym, o.side, o.units || null, o.notional || null, o.source || 'personal', o.ref || null]);
    try {
      const body = { account_id: acc.id, action: o.side === 'sell' ? 'SELL' : 'BUY', symbol: o.sym, order_type: 'Market', time_in_force: 'Day', client_order_id: id };
      if (o.units) body.units = +o.units; else body.notional_value = +o.notional;
      const r = await call('POST', '/trade/place', { query: creds(su), body });
      await q('UPDATE snap_orders SET status = $2, brokerage_order_id = $3 WHERE id = $1', [id, String((r && r.status) || 'placed').toLowerCase(), r && (r.brokerage_order_id || r.id) || null]);
      sync(uid).catch(() => {});
      return { id, status: String((r && r.status) || 'placed').toLowerCase(), institution: acc.institution };
    } catch (e){ await q(`UPDATE snap_orders SET status = 'failed', message = $2 WHERE id = $1`, [id, e.message]); throw e; }
  }
  async function removeUserAtSnap(uid){
    const su = await userOf(uid); if (!su) return;
    try { await call('DELETE', '/snapTrade/deleteUser', { query: { userId: su.snap_user_id } }); } catch (e){ console.error('snaptrade delete user', e.message); }
    await q('DELETE FROM snap_users WHERE user_id = $1', [uid]);
  }
  d.snap = { on, view, tradeAccount, placeOrder, sync, removeUserAtSnap };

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
    if (!(await isTwofaReady(u))) return bad(res, 'Turn on two-step sign-in first.');
    if (d.getSetting && await d.getSetting('realPaused', false)) return bad(res, 'Trading is paused right now. Please try again later.');
    const sym = String(req.body.sym || '').toUpperCase(), side = req.body.side === 'sell' ? 'sell' : 'buy';
    if (!/^[A-Z][A-Z.]{0,9}$/.test(sym)) return bad(res, 'Pick a stock or ETF.');
    const units = num(req.body.qty), notional = num(req.body.notional);
    if (!(units > 0) && !(notional >= 1)) return bad(res, 'Enter an amount of at least $1, or a number of shares.');
    try { ok(res, { order: await placeOrder(u.id, String(req.body.accountId || ''), { sym, side, units: units > 0 ? units : null, notional: units > 0 ? null : notional }) }); }
    catch (e){ bad(res, e.message, e.status === 400 ? 400 : 502); }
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

module.exports = { migrate, mount, on, SnapError, _sign: { sortKeys } };
