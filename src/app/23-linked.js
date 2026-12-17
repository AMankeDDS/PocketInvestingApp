/* Item 130: brokerage accounts a member already has, connected through SnapTrade.
   Each holding shows which brokerage it's in; the same stock across accounts is combined with a breakdown;
   connections are "Trading on" or "View only"; holdings are private to the member. */
/* Item 143: SnapTrade sends members back with ?status=…&connection_id=… in the address; Pocket doesn't need it after that. */
try { if (/[?&](status|connection_id|authorizationId)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash); } catch (e){}
function linkedOn(){ return !!(Store.site.realMoney && Store.site.linkedBrokerages && Store.signedIn); }
function loadLinked(force){
  if (!linkedOn() || (ui.linkedLoading && !force)) return;
  ui.linkedLoading = true;
  Store.real.linked().then(r => { ui.linked = r; ui.linkedLoading = false; render(); }, () => { ui.linked = { connections: [], orphanAccounts: [] }; ui.linkedLoading = false; });
}
function linkedAccounts(){ const L = ui.linked; if (!L) return []; return L.connections.flatMap(c => c.accounts.map(a => Object.assign({ trading: c.trading && !c.disabled, viewOnly: !c.trading, disabled: c.disabled, noNotional: !!c.noNotional, broker: c.broker, conn: c.id }, a))); }
const acctLabel = a => `${esc(a.institution || a.broker || 'Brokerage')}${a.last4 ? ' ••' + esc(a.last4) : ''}`;
const asOf = t => t ? 'as of ' + new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'not synced yet';
function linkedTag(c){ return c.disabled ? '<span class="tag ember">Needs reconnecting</span>' : `<span class="tag ${c.trading ? 'blue' : ''}">${c.trading ? 'Trading on' : 'View only'}</span>`; }
/* Item 147: crypto is counted in coins, not shares. */
const unitsOf = (q, kind, sym) => kind === 'crypto' ? `${shs(q)} ${esc(sym)}` : `${shs(q)} share${Math.abs(q - 1) < 1e-9 ? '' : 's'}`;
const ORD_LABEL = { sending: 'Sending', placed: 'Open', open: 'Open', partial: 'Partly filled', filled: 'Filled', rejected: 'Rejected', canceled: 'Canceled', expired: 'Expired', failed: "Couldn't place" };
function linkedOrderRow(o){
  const what = `${o.side === 'buy' ? 'Buy' : 'Sell'} ${esc(o.sym)} ${o.notional ? usd(o.notional) : o.units != null ? unitsOf(o.units, 'stock', o.sym) : ''}${o.type === 'limit' && o.limitPrice ? ' · limit ' + usd(o.limitPrice) : ''}`;
  const res = o.status === 'filled' && o.filledQty ? ` · ${shs(o.filledQty)} at ${usd(o.fillPrice)}` : o.status === 'failed' && o.message ? ` · ${esc(o.message)}` : '';
  return `<div class="small muted" style="margin-top:3px">${what} · <span class="${o.status === 'filled' ? 'gain' : ['rejected', 'failed'].includes(o.status) ? 'loss' : ''}">${ORD_LABEL[o.status] || esc(o.status)}</span>${res} · ${new Date(o.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>`;
}
/* Item 145: one card per account. Item 146: refresh, reconnect and disconnect right on the card. */
function linkedAccountCard(a){
  const open = (a.orders || []).filter(o => ['sending', 'placed', 'open', 'partial'].includes(o.status)), recent = (a.orders || []).filter(o => !open.includes(o)).slice(0, 2);
  return `<div class="row" style="align-items:flex-start;flex-wrap:wrap"><div class="grow" style="min-width:200px"><b>${acctLabel(a)}</b> ${linkedTag(a)}
      <div class="small muted" style="margin-top:3px">${a.total != null ? usd(a.total) : '—'}${a.buyingPower != null ? ' · buying power ' + usd(a.buyingPower) : ''} · ${asOf(a.asOf)}</div>${open.concat(recent).map(linkedOrderRow).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">${a.disabled ? `<button class="btn sm" data-act="lnkre" data-id="${esc(a.conn)}">Reconnect</button>` : a.trading ? `<button class="btn sm" data-act="lnktrade" data-id="${esc(a.id)}">Trade</button>` : ''}
      <button class="btn sm ghost" data-act="lnksync">Refresh</button>${a.conn ? `<button class="btn sm ghost" data-act="lnkdis" data-id="${esc(a.conn)}" aria-label="Disconnect ${acctLabel(a)}">Disconnect</button>` : ''}</div></div>`;
}
/* The account opened through Pocket, as a card in the same list (item 145). Small when it's empty. */
function alpacaAccountCard(R){
  const B = R.balances, empty = (B.equity || 0) < 0.01 && !(R.positions || []).length, bank = (R.banks || [])[0], dayCh = B.lastEquity ? B.equity / B.lastEquity - 1 : 0;
  if (empty) return `<div class="row"><div class="grow"><b>${acctName()}</b> ${isTestBroker() ? '<span class="tag">Test</span>' : ''}<div class="small muted">${usd(0)} · Add money to start trading here</div></div>${bank ? '<button class="btn sm" data-act="rdeposit">Deposit</button>' : '<button class="btn sm" data-act="rbank">Link a bank</button>'}</div>`;
  return `<div class="row" style="align-items:flex-start;flex-wrap:wrap"><div class="grow" style="min-width:200px"><b>${acctName()}</b> ${isTestBroker() ? '<span class="tag">Test</span>' : ''}
      <div class="small muted" style="margin-top:3px">${usd(B.equity)} · <span class="${sgn(dayCh)}">${pct(dayCh)}</span> today · buying power ${usd(B.buyingPower)}</div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button class="btn sm" data-act="rtrade">Trade</button><button class="btn sm ghost" data-act="rdeposit">Deposit</button><button class="btn sm ghost" data-act="rwithdraw">Withdraw</button></div></div>`;
}
/* Portfolio section: every account, then holdings across all of them. With opts.alpaca, the Alpaca account is part of
   the same list with a combined total on top (item 145). */
function linkedSection(opts){
  if (!linkedOn()) return '';
  if (!ui.linked){ loadLinked(); return ''; }
  const L = ui.linked, A = linkedAccounts().concat((L.orphanAccounts || []).map(a => Object.assign({ trading: false, disabled: false, broker: a.institution, conn: '' }, a)));
  const R = ui.real, alpActive = R && R.account && R.account.status === 'ACTIVE' && R.positions;
  const alp = alpActive ? R.positions.map(p => ({ sym: p.sym, qty: +p.qty, value: +p.value, where: R.account.connect ? 'Alpaca' : acctName() })) : [];
  const all = new Map();
  for (const p of alp) { const e = all.get(p.sym) || { sym: p.sym, kind: 'stock', qty: 0, value: 0, parts: [] }; e.qty += p.qty; e.value += p.value || 0; e.parts.push([p.where, p.qty]); all.set(p.sym, e); }
  for (const a of A) for (const p of (a.positions || []).filter(p => !p.cash)) { const e = all.get(p.sym) || { sym: p.sym, kind: p.kind || 'stock', qty: 0, value: 0, parts: [] }; e.qty += +p.qty || 0; e.value += (+p.qty || 0) * (+p.price || 0); e.parts.push([acctLabel(a), +p.qty || 0]); all.set(p.sym, e); }
  const holdings = [...all.values()].sort((a, b) => b.value - a.value);
  const withAlp = opts && opts.alpaca && alpActive;
  const total = A.reduce((t, a) => t + (+a.total || 0), 0) + (withAlp ? +R.balances.equity || 0 : 0);
  const head = withAlp ? `<div class="panel hero" style="border-color:color-mix(in srgb, var(--blue) 40%, var(--line))"><span class="muted">All your accounts</span><div class="value num">${usd(total)}</div><div class="small muted">${A.length + 1} accounts${isTestBroker() ? ' · test environment' : ''}</div></div>` : '';
  const cards = (withAlp ? alpacaAccountCard(R) : '') + (A.length ? A.map(linkedAccountCard).join('')
    : '<div class="empty">Connect the brokerage account you already have, like Webull, Public, E*TRADE, tastytrade, Robinhood or Fidelity. Some brokerages let Pocket place trades; others are view-only.</div>');
  const hrow = h => { const link = h.kind !== 'crypto', tag = link ? 'a' : 'div';
    return `<${tag} class="row"${link ? ` href="#/stock/${encodeURIComponent(h.sym)}"` : ''}><div class="grow"><div class="sym">${esc(h.sym)}</div>
      <div class="small muted">${h.parts.length > 1 ? h.parts.map(p => `${p[0]}: ${h.kind === 'crypto' ? unitsOf(p[1], 'crypto', h.sym) : shs(p[1])}`).join(' · ') : `${unitsOf(h.qty, h.kind, h.sym)} in ${h.parts[0][0]}`}</div></div><div class="r"><div class="num">${h.value ? usd(h.value) : '—'}</div>${h.parts.length > 1 ? `<div class="small muted">${unitsOf(h.qty, h.kind, h.sym)}</div>` : ''}</div></${tag}>`; };
  return `${head}<section class="block"><header><h2>${withAlp ? 'Your accounts' : 'Other brokerages'}</h2><span class="small muted">${withAlp ? 'Only you can see linked accounts' : 'Only you can see these'}</span></header><div class="list">${cards}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><button class="btn sm" data-act="lnkadd">${A.length ? 'Link another brokerage' : 'Link a brokerage'}</button></div></section>${A.length ? '' : partnerCards('linking')}
    ${holdings.length && (A.length || withAlp) ? `<section class="block"><header><h2>All your holdings</h2></header><div class="list">${holdings.map(hrow).join('')}</div></section>` : ''}`;
}
/* Settings, Account tab: linked brokerages with disconnect. */
function linkedSettingsRows(){
  if (!linkedOn()) return '';
  if (!ui.linked){ loadLinked(); return ''; }
  const row = (t, sub, right) => `<div class="row"><div class="grow"><b>${t}</b><div class="small muted">${sub}</div></div>${right}</div>`;
  return ui.linked.connections.map(c => row(esc(c.broker || 'Brokerage'), `${linkedTag(c)} · connected ${new Date(c.connectedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`, `<button class="btn sm ghost" data-act="lnkdis" data-id="${esc(c.id)}">Disconnect</button>`)).join('')
    + row('Other brokerages', 'Connect an account you already have elsewhere', '<button class="btn sm" data-act="lnkadd">Link</button>');
}
/* Back from SnapTrade's connection page. */
function vLinkedDone(){
  if (!ui.linkedDone){ ui.linkedDone = 'loading'; Store.real.linkSync(true).then(r => { ui.linked = r; ui.linkedDone = 'ok'; render(); }, e => { ui.linkedDone = { error: e.message }; render(); }); }
  const head = `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Linking your brokerage</h1></div></div>`;
  if (ui.linkedDone === 'loading') return head + '<div class="loading" style="min-height:20vh">Getting your accounts…</div>';
  if (ui.linkedDone.error) return head + `<div class="panel" style="padding:20px;max-width:640px"><p>${esc(ui.linkedDone.error)}</p><button class="btn" data-act="lnkadd">Try again</button></div>`;
  const C = ui.linked.connections;
  return head + `<div class="panel" style="padding:20px;max-width:640px">${C.length ? `<h2 style="margin-top:0">Connected</h2><div class="list">${C.map(c => `<div class="row"><div class="grow"><b>${esc(c.broker || 'Brokerage')}</b><div class="small muted">${c.accounts.length} account${c.accounts.length === 1 ? '' : 's'}</div></div>${linkedTag(c)}</div>`).join('')}</div>
    <p class="small muted">${C.some(c => !c.trading) ? 'View only means Pocket can show your holdings but your brokerage doesn\'t let apps place trades. ' : ''}Only you see your linked balances. Your holdings, as percentages, follow your Privacy settings.</p><p><a class="btn ember" href="#/check/fresh">See your free portfolio check</a></p><a class="btn" href="#/portfolio" data-act="lnkdone">Go to Portfolio</a>`
    : `<p>Nothing was linked. You can try again any time.</p><button class="btn" data-act="lnkadd">Link a brokerage</button>`}</div>`;
}
/* Item 144: every account that can appear on the order screen, with what it can do. */
function tradeAccounts(){
  const R = ui.real, out = [];
  if (R && R.account && R.account.status === 'ACTIVE' && R.balances){ const C = R.account.connect, okT = !C || C.tradingOn;
    out.push({ id: 'alpaca', alpaca: true, label: C ? 'Alpaca' + (R.account.accountNumber ? ' ••' + esc(String(R.account.accountNumber).slice(-4)) : '') : acctName(), institution: 'Alpaca',
      bp: +R.balances.buyingPower || 0, positions: (R.positions || []).map(p => ({ sym: p.sym, qty: +p.qty, kind: 'stock' })), canTrade: okT, why: okT ? '' : 'View only', notional: true }); }
  for (const a of linkedAccounts()) out.push({ id: 'snap:' + a.id, snapId: a.id, label: acctLabel(a), institution: a.institution || a.broker, bp: a.buyingPower, positions: a.positions || [],
    canTrade: !!a.trading, why: a.disabled ? 'Needs reconnecting' : a.trading ? '' : 'View only', notional: !a.noNotional });
  return out;
}
function lastTradeAccount(){ let l = null; try { l = localStorage.getItem('pi_last_acct'); } catch (e){} return (ui.linked && ui.linked.prefs && ui.linked.prefs.lastAcct) || l; }
function rememberTradeAccount(id){ try { localStorage.setItem('pi_last_acct', id); } catch (e){} if (ui.linked && ui.linked.prefs) ui.linked.prefs.lastAcct = id; }
/* Item 151: the account the order screen opens on. A sell opens on an account that holds the stock. */
function pickTradeAccount(sym, side, want){
  const T = tradeAccounts().filter(a => a.canTrade); if (!T.length) return null;
  if (want && T.some(a => a.id === want)) return want;
  /* Without Pro, open on the account that trades free (item 155). */
  if (!Store.isPro() && T.some(a => a.alpaca)) return 'alpaca';
  const P = (ui.linked && ui.linked.prefs) || {}, pref = P.defaultAcct && P.defaultAcct !== 'last' && T.some(a => a.id === P.defaultAcct) ? P.defaultAcct : lastTradeAccount();
  const qty = a => +(((a.positions || []).find(p => p.sym === sym) || {}).qty || 0);
  if (side === 'sell' && sym){ const H = T.filter(a => qty(a) > 0); if (H.length) return (H.find(a => a.id === pref) || H.sort((x, y) => qty(y) - qty(x))[0]).id; }
  return (T.find(a => a.id === pref) || T[0]).id;
}
/* Settings, Preferences: which account the order screen opens on (item 151). Only shown when there's a choice. */
function tradeAccountPrefRow(){
  if (!Store.site.realMoney || !Store.signedIn) return '';
  if (linkedOn() && !ui.linked){ loadLinked(); return ''; }
  const T = tradeAccounts().filter(a => a.canTrade); if (T.length < 2) return '';
  const cur = (ui.linked && ui.linked.prefs && ui.linked.prefs.defaultAcct) || 'last';
  return `<div class="row"><div class="grow"><b>Default trading account</b><div class="small muted">The account the order screen opens on. You can switch on any order.</div></div>
    <select class="input" style="width:auto;max-width:60%;padding:7px 10px;font-size:14px" id="pref-acct" aria-label="Default trading account"><option value="last"${cur === 'last' ? ' selected' : ''}>Last used</option>${T.map(a => `<option value="${esc(a.id)}"${cur === a.id ? ' selected' : ''}>${a.label}</option>`).join('')}</select></div>`;
}
function linkedDisconnectSheet(id){
  const c = ui.linked && ui.linked.connections.find(x => x.id === id); if (!c) return;
  openModal(`<header><h2>Disconnect ${esc(c.broker || 'this brokerage')}?</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p>Pocket will stop seeing this account and can't place trades in it. Your account, money and holdings at ${esc(c.broker || 'the brokerage')} aren't affected. Pocket also deletes what it stored about the account.</p>
    <div style="display:flex;gap:10px"><button class="btn" data-act="lnkdisgo" data-id="${esc(id)}" style="background:var(--loss);border-color:var(--loss)">Disconnect</button><button class="btn ghost" data-close>Keep connected</button></div>`);
}
/* Approving a copy request: which account it goes to, when there's a choice. */
function copyAccountPicker(r){
  const R = ui.real, alpacaOk = R && R.account && R.account.status === 'ACTIVE' && (!R.account.connect || R.account.connect.tradingOn);
  const L = linkedAccounts().filter(a => a.trading);
  const opts = [...(alpacaOk ? [['alpaca', R.account.connect ? 'Alpaca' : acctName()]] : []), ...L.map(a => ['snap:' + a.id, acctLabel(a)])];
  if (opts.length < 2) return opts.length === 1 && r.account && r.account.startsWith('snap:') ? `<p class="small muted" style="margin:0 0 8px">Goes to: ${opts[0][1]}</p>` : '';
  return `<label class="small" style="display:block;margin:0 0 8px">Place it in <select id="rca-${esc(r.id)}">${opts.map(o => `<option value="${o[0]}"${(r.account || 'alpaca') === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></label>`;
}
function linkedAct(el, ev, busy){
  const id = el.dataset.id;
  switch (el.dataset.act){
    case 'lnkadd': return busy(async () => { const r = await Store.real.linkConnect(); ui.linkedDone = null; location.href = r.url; });
    case 'lnkre': return busy(async () => { const r = await Store.real.linkConnect({ reconnect: id }); ui.linkedDone = null; location.href = r.url; });
    case 'lnksync': return busy(async () => { ui.linked = await Store.real.linkSync(); toast('Refreshed.'); render(); });
    case 'lnktrade': if (!Store.isPro()) return proSheet(() => rTradeSheet(undefined, 'buy', 'snap:' + id), 'linked'); return rTradeSheet(undefined, 'buy', 'snap:' + id);
    case 'lnkdis': return linkedDisconnectSheet(id);
    case 'lnkdisgo': return busy(async () => { await Store.real.linkDisconnect(id); closeModal(); toast('Disconnected.'); loadLinked(true); });
    case 'lnkdone': ui.linkedDone = null; location.hash = '#/portfolio'; return;
  }
  return null;
}
