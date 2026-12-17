/* Alpaca Broker API client. Every call to Alpaca goes through here.
   Personal data (SSN, date of birth) is passed straight through and never stored or logged. */
const config = require('./config');

class BrokerError extends Error { constructor(msg, status, detail){ super(msg); this.userFacing = true; this.status = status; this.detail = detail; } }
/* Sign-in: newer Alpaca credentials (Client ID + Client Secret) are exchanged for a
   15-minute access token, reused until shortly before it expires. Older key pairs
   (ALPACA_AUTH_MODE=legacy) are sent directly. */
let token = null, tokenExp = 0, tokenPending = null;
async function getToken(force){
  if (!force && token && Date.now() < tokenExp - 60000) return token;
  if (tokenPending) return tokenPending;
  tokenPending = (async () => {
    const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: config.alpaca.key, client_secret: config.alpaca.secret });
    let r, j = null;
    try { r = await fetch(config.alpaca.authUrl + '/v1/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body, signal: AbortSignal.timeout(15000) }); j = await r.json().catch(() => null); }
    catch (e){ if (logFn) logFn({ method: 'POST', path: '/v1/oauth2/token', status: 0, message: e.message }); throw new BrokerError("We couldn't reach the brokerage. Try again in a moment.", 0); }
    if (!r.ok || !j || !j.access_token){ if (logFn) logFn({ method: 'POST', path: '/v1/oauth2/token', status: r.status, message: String((j && (j.error_description || j.error || j.message)) || 'token request failed').slice(0, 300) }); throw new BrokerError('The brokerage connection could not sign in. Check the Alpaca keys.', r.status); }
    token = j.access_token; tokenExp = Date.now() + (Number(j.expires_in) || 900) * 1000;
    return token;
  })().finally(() => { tokenPending = null; });
  return tokenPending;
}
async function auth(force){
  if (config.alpaca.authMode === 'legacy') return 'Basic ' + Buffer.from(config.alpaca.key + ':' + config.alpaca.secret).toString('base64');
  return 'Bearer ' + await getToken(force);
}
let logFn = null;
const setLogger = fn => { logFn = fn; };

/* Which credentials a request uses:
   - a member's own Alpaca Connect token (opt.token), against the Trading API;
   - Pocket's market data key (ALPACA_DATA_KEY), for market data and the stock list when set;
   - otherwise Pocket's Broker API credentials. */
const dataKeyOn = () => !!(config.alpaca.dataKey && config.alpaca.dataSecret);
const brokerOn = () => !!(config.alpaca.key && config.alpaca.secret);
async function call(method, path, body, opt = {}){
  const useData = !opt.token && (opt.data || opt.ref) && dataKeyOn();
  if (!opt.token && !useData && !brokerOn()) throw new BrokerError('The brokerage connection is not set up yet.', 503);
  const base = opt.token ? config.alpaca.connect.tradingUrl : useData ? (opt.data ? config.alpaca.dataUrl : config.alpaca.connect.tradingUrl) : (opt.data ? config.alpaca.dataUrl : config.alpaca.baseUrl);
  const url = base + (useData && opt.ref ? opt.ref : path);
  let r, text;
  try {
    const hdr = async force => opt.token ? { Authorization: 'Bearer ' + opt.token } : useData ? { 'APCA-API-KEY-ID': config.alpaca.dataKey, 'APCA-API-SECRET-KEY': config.alpaca.dataSecret } : { Authorization: await auth(force) };
    const go = async force => fetch(url, { method, headers: Object.assign(await hdr(force), { 'Content-Type': 'application/json', Accept: 'application/json' }), body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(opt.timeout || 15000) });
    r = await go(false);
    if (r.status === 401 && !opt.token && !useData && config.alpaca.authMode !== 'legacy') r = await go(true); /* token expired early: sign in again once */
    text = await r.text();
  } catch (e){
    if (e.userFacing) throw e;
    if (logFn) logFn({ method, path, status: 0, message: e.message });
    throw new BrokerError("We couldn't reach the brokerage. Try again in a moment.", 0);
  }
  let json = null; try { json = text ? JSON.parse(text) : null; } catch (e){}
  if (!r.ok){
    const msg = (json && (json.message || json.error)) || text || ('HTTP ' + r.status);
    if (logFn) logFn({ method: method + (opt.token ? ' (connect)' : ''), path: path.replace(/\/accounts\/[^/]+/, '/accounts/:id'), status: r.status, message: String(msg).slice(0, 500) });
    if (opt.token && r.status === 401){ /* the member removed Pocket's access in Alpaca */
      if (rejectedFn && opt.acct) try { rejectedFn(opt.acct); } catch (e){}
      throw Object.assign(new BrokerError('Your Alpaca connection stopped working. Reconnect your Alpaca account in Settings.', r.status, msg), { reconnect: true });
    }
    throw new BrokerError(friendly(r.status, msg), r.status, msg);
  }
  return json;
}
function friendly(status, msg){
  const m = String(msg || '').toLowerCase();
  if (m.includes('insufficient') || m.includes('buying power')) return 'Not enough buying power for this order.';
  if (m.includes('not fractionable')) return "This stock can't be bought in fractions. Use whole shares.";
  if (m.includes('market') && m.includes('closed')) return 'The market is closed for this order type.';
  if (status === 422 || status === 400) return 'The brokerage rejected this request: ' + String(msg).slice(0, 160);
  if (status === 403) return 'The brokerage refused this request.';
  if (status === 429) return 'Too many requests to the brokerage. Try again shortly.';
  return 'The brokerage returned an error. Try again.';
}

/* Connected accounts: the account's Alpaca id maps to the member's own token, looked up through real.js. */
let tokenFn = async () => null, rejectedFn = null;
const setTokenLookup = fn => { tokenFn = fn; };
const setTokenRejected = fn => { rejectedFn = fn; };
const tok = async id => (config.alpaca.connect && config.alpaca.connect.on && id ? await tokenFn(id) : null);
const manageInAlpaca = () => { throw new BrokerError('This is managed in your Alpaca account. Pocket can\'t move money for a connected account.', 400); };
const tradingCall = (method, path, body, t, id) => call(method, path, body, { token: t, acct: id });

const B = {
  /* accounts */
  createAccount: body => call('POST', '/v1/accounts', body),
  getAccount: id => call('GET', `/v1/accounts/${id}`),
  closeAccount: id => call('POST', `/v1/accounts/${id}/actions/close`),
  tradingAccount: id => call('GET', `/v1/trading/accounts/${id}/account`),
  positions: id => call('GET', `/v1/trading/accounts/${id}/positions`),
  /* orders */
  createOrder: (id, o) => call('POST', `/v1/trading/accounts/${id}/orders`, o),
  getOrder: (id, orderId) => call('GET', `/v1/trading/accounts/${id}/orders/${orderId}`),
  listOrders: (id, status = 'all', limit = 50) => call('GET', `/v1/trading/accounts/${id}/orders?status=${status}&limit=${limit}&direction=desc`),
  cancelOrder: (id, orderId) => call('DELETE', `/v1/trading/accounts/${id}/orders/${orderId}`),
  /* funding */
  createAch: (id, body) => call('POST', `/v1/accounts/${id}/ach_relationships`, body),
  listAch: id => call('GET', `/v1/accounts/${id}/ach_relationships`),
  deleteAch: (id, relId) => call('DELETE', `/v1/accounts/${id}/ach_relationships/${relId}`),
  createTransfer: (id, body) => call('POST', `/v1/accounts/${id}/transfers`, body),
  listTransfers: id => call('GET', `/v1/accounts/${id}/transfers`),
  journal: body => call('POST', '/v1/journals', body),
  /* documents */
  listDocuments: id => call('GET', `/v1/accounts/${id}/documents`),
  documentUrl: (id, docId) => `${config.alpaca.baseUrl}/v1/accounts/${id}/documents/${docId}/download`,
  downloadDocument: async (id, docId) => fetch(`${config.alpaca.baseUrl}/v1/accounts/${id}/documents/${docId}/download`, { headers: { Authorization: await auth() }, redirect: 'follow', signal: AbortSignal.timeout(20000) }),
  /* market data and reference data */
  snapshots: symbols => call('GET', `/v2/stocks/snapshots?symbols=${encodeURIComponent(symbols.join(','))}`, null, { data: true }),
  bars: (sym, timeframe, startIso, limit = 400, feed = null, endIso = null) => call('GET', `/v2/stocks/${encodeURIComponent(sym)}/bars?timeframe=${timeframe}&start=${encodeURIComponent(startIso)}&limit=${limit}&adjustment=split${feed ? '&feed=' + feed : ''}${endIso ? '&end=' + encodeURIComponent(endIso) : ''}`, null, { data: true }),
  news: (symbols, limit = 50) => call('GET', `/v1beta1/news?limit=${limit}&sort=desc${symbols && symbols.length ? '&symbols=' + encodeURIComponent(symbols.join(',')) : ''}`, null, { data: true }),
  assets: () => call('GET', '/v1/assets?status=active&asset_class=us_equity', null, { timeout: 60000, ref: '/v2/assets?status=active&asset_class=us_equity' }),
  asset: sym => call('GET', `/v1/assets/${encodeURIComponent(sym)}`, null, { ref: `/v2/assets/${encodeURIComponent(sym)}` })
};

const A = Object.assign({}, B, {
  /* trading calls go to the member's own account when it's connected through Alpaca Connect */
  getAccount: async id => { const t = await tok(id); if (!t) return B.getAccount(id); const r = await tradingCall('GET', '/v2/account', null, t, id); return { id: r.id, status: r.status, account_number: r.account_number }; },
  tradingAccount: async id => { const t = await tok(id); return t ? tradingCall('GET', '/v2/account', null, t, id) : B.tradingAccount(id); },
  positions: async id => { const t = await tok(id); return t ? tradingCall('GET', '/v2/positions', null, t, id) : B.positions(id); },
  /* Item 184: daily account value and profit or loss over the last year (deposits and withdrawals don't count as gains) */
  /* Batch 5: the account's fills (buys and sells), newest pages first, up to 1,000. */
  fills: async (id, after) => { const t = await tok(id), out = []; let pt = null;
    for (let i = 0; i < 10; i++){
      const qs = '?page_size=100&direction=desc' + (after ? '&after=' + encodeURIComponent(after) : '') + (pt ? '&page_token=' + encodeURIComponent(pt) : '');
      const list = t ? await tradingCall('GET', '/v2/account/activities/FILL' + qs, null, t, id) : await call('GET', '/v1/accounts/activities/FILL' + qs + '&account_id=' + encodeURIComponent(id));
      if (!Array.isArray(list) || !list.length) break; out.push(...list); if (list.length < 100) break; pt = list[list.length - 1].id;
    }
    return out; },
  portfolioHistory: async id => { const t = await tok(id), qs = '?period=1A&timeframe=1D'; return t ? tradingCall('GET', '/v2/account/portfolio/history' + qs, null, t, id) : call('GET', `/v1/trading/accounts/${id}/account/portfolio/history` + qs); },
  createOrder: async (id, o) => { const t = await tok(id); return t ? tradingCall('POST', '/v2/orders', o, t, id) : B.createOrder(id, o); },
  getOrder: async (id, orderId) => { const t = await tok(id); return t ? tradingCall('GET', `/v2/orders/${orderId}`, null, t, id) : B.getOrder(id, orderId); },
  listOrders: async (id, status = 'all', limit = 50) => { const t = await tok(id); return t ? tradingCall('GET', `/v2/orders?status=${status}&limit=${limit}&direction=desc`, null, t, id) : B.listOrders(id, status, limit); },
  cancelOrder: async (id, orderId) => { const t = await tok(id); return t ? tradingCall('DELETE', `/v2/orders/${orderId}`, null, t, id) : B.cancelOrder(id, orderId); },
  /* money movement, bank links and documents stay in the member's Alpaca account */
  listAch: async id => (await tok(id)) ? [] : B.listAch(id),
  listTransfers: async id => (await tok(id)) ? [] : B.listTransfers(id),
  listDocuments: async id => (await tok(id)) ? [] : B.listDocuments(id),
  createAch: async (id, body) => (await tok(id)) ? manageInAlpaca() : B.createAch(id, body),
  deleteAch: async (id, relId) => (await tok(id)) ? manageInAlpaca() : B.deleteAch(id, relId),
  createTransfer: async (id, body) => (await tok(id)) ? manageInAlpaca() : B.createTransfer(id, body),
  closeAccount: async id => (await tok(id)) ? manageInAlpaca() : B.closeAccount(id),
  downloadDocument: async (id, docId) => (await tok(id)) ? manageInAlpaca() : B.downloadDocument(id, docId),
  journal: async body => ((await tok(body && body.from_account)) || (await tok(body && body.to_account))) ? manageInAlpaca() : B.journal(body),
  /* Alpaca Connect sign-in: swap the one-time code for the member's token, then read their account with it */
  exchangeCode: async (code, redirectUri) => {
    const c = config.alpaca.connect;
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: redirectUri });
    let r, j = null;
    try { r = await fetch(c.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body, signal: AbortSignal.timeout(15000) }); j = await r.json().catch(() => null); }
    catch (e){ if (logFn) logFn({ method: 'POST', path: '/oauth/token', status: 0, message: e.message }); throw new BrokerError("We couldn't reach Alpaca. Try again in a moment.", 0); }
    if (!r.ok || !j || !j.access_token){ if (logFn) logFn({ method: 'POST', path: '/oauth/token', status: r.status, message: String((j && (j.error_description || j.error || j.message)) || 'code exchange failed').slice(0, 300) }); throw new BrokerError('Alpaca didn\'t accept the connection. Please try connecting again.', r.status); }
    return { token: j.access_token, scope: String(j.scope || '') };
  },
  accountWithToken: t => call('GET', '/v2/account', null, { token: t })
});
module.exports = Object.assign(A, { BrokerError, setLogger, setTokenLookup, setTokenRejected, getToken, configured: () => brokerOn() || (config.alpaca.connect && config.alpaca.connect.on && dataKeyOn()), brokerConfigured: brokerOn,
  connectReady: () => !!(config.alpaca.connect && config.alpaca.connect.on && config.alpaca.connect.clientId && config.alpaca.connect.clientSecret) });
