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

  /* Pull connections, accounts, balances and holdings from SnapTrade into Pocket. */
  async function sync(uid){
    const su = await userOf(uid); if (!su) return;
    const c = creds(su);
    const auths = await call('GET', '/authorizations', { query: c });
    const accts = await call('GET', '/accounts', { query: c });
    const seenConn = new Set(), seenAcct = new Set();
    for (const a of auths || []){
      if (!a.id) continue; seenConn.add(a.id);
      await q(`INSERT INTO snap_connections (id, user_id, broker, trading, disabled) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO UPDATE SET broker = $3, trading = $4, disabled = $5, updated_at = now() WHERE snap_connections.user_id = $2`,
        [a.id, uid, (a.brokerage && (a.brokerage.display_name || a.brokerage.name)) || a.name || 'Brokerage', String(a.type || '').toLowerCase() === 'trade', !!a.disabled]);
    }
    for (const a of accts || []){
      if (!a.id) continue; seenAcct.add(a.id);
      let positions = [], cash = null, hv = null;
      try {
        const h = await call('GET', `/accounts/${encodeURIComponent(a.id)}/holdings`, { query: c }) || {};
        cash = h.balances && h.balances[0] ? num(h.balances[0].cash) : null; hv = h.total_value ? num(h.total_value.value) : null;
        positions = (h.positions || []).map(p => { const s = p.symbol && (p.symbol.symbol || p.symbol); const sym = s && (s.symbol || s.raw_symbol || (typeof s === 'string' ? s : null));
          return sym ? { sym: String(sym).toUpperCase().slice(0, 12), qty: num(p.units) || num(p.fractional_units) || 0, price: num(p.price), avg: num(p.average_purchase_price), cash: !!p.cash_equivalent } : null; }).filter(Boolean);
      } catch (e){ /* keep what we had */ positions = null; }
      const bal = a.balance || {}, total = bal.total || {};
      const num4 = String(a.number || '').replace(/\D/g, '').slice(-4);
      await q(`INSERT INTO snap_accounts (id, user_id, connection_id, institution, name, last4, total, cash, currency, positions, synced_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::jsonb, '[]'), now())
        ON CONFLICT (id) DO UPDATE SET connection_id = $3, institution = $4, name = $5, last4 = $6, total = $7, cash = coalesce($8, snap_accounts.cash), currency = $9, positions = coalesce($10::jsonb, snap_accounts.positions), synced_at = now() WHERE snap_accounts.user_id = $2`,
        [a.id, uid, a.brokerage_authorization || null, a.institution_name || 'Brokerage', a.name || null, num4 || null, hv != null ? hv : num(total.amount), cash, total.currency || 'USD', positions ? JSON.stringify(positions) : null]);
    }
    await q('DELETE FROM snap_accounts WHERE user_id = $1 AND NOT (id = ANY($2))', [uid, [...seenAcct]]);
    await q('DELETE FROM snap_connections WHERE user_id = $1 AND NOT (id = ANY($2))', [uid, [...seenConn]]);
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

  app.get('/api/real/linked', wrap(async (req, res) => {
    const u = await needUser(req, res); if (!u) return;
    if (!on()) return ok(res, { on: false, connections: [], orphanAccounts: [] });
    const v = await view(u.id);
    /* refresh in the background if it's been a while */
    const stale = (await q(`SELECT 1 FROM snap_accounts WHERE user_id = $1 AND (synced_at IS NULL OR synced_at < now() - interval '15 minutes') LIMIT 1`, [u.id])).rows.length;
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
