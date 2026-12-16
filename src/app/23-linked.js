/* Item 130: brokerage accounts a member already has, connected through SnapTrade.
   Each holding shows which brokerage it's in; the same stock across accounts is combined with a breakdown;
   connections are "Trading on" or "View only"; holdings are private to the member. */
function linkedOn(){ return !!(Store.site.realMoney && Store.site.linkedBrokerages && Store.signedIn); }
function loadLinked(force){
  if (!linkedOn() || (ui.linkedLoading && !force)) return;
  ui.linkedLoading = true;
  Store.real.linked().then(r => { ui.linked = r; ui.linkedLoading = false; render(); }, () => { ui.linked = { connections: [], orphanAccounts: [] }; ui.linkedLoading = false; });
}
function linkedAccounts(){ const L = ui.linked; if (!L) return []; return L.connections.flatMap(c => c.accounts.map(a => Object.assign({ trading: c.trading && !c.disabled, disabled: c.disabled, broker: c.broker, conn: c.id }, a))); }
const acctLabel = a => `${esc(a.institution || a.broker || 'Brokerage')}${a.last4 ? ' ••' + esc(a.last4) : ''}`;
const asOf = t => t ? 'as of ' + new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'not synced yet';
function linkedTag(c){ return c.disabled ? '<span class="tag ember">Needs reconnecting</span>' : `<span class="tag ${c.trading ? 'blue' : ''}">${c.trading ? 'Trading on' : 'View only'}</span>`; }
/* Portfolio section: linked accounts, then holdings across every account. */
function linkedSection(){
  if (!linkedOn()) return '';
  if (!ui.linked){ loadLinked(); return ''; }
  const L = ui.linked, A = linkedAccounts();
  const R = ui.real, alp = R && R.account && R.account.status === 'ACTIVE' && R.positions ? R.positions.map(p => ({ sym: p.sym, qty: +p.qty, value: +p.value, where: R.account.connect ? 'Alpaca' : acctName() })) : [];
  const all = new Map();
  for (const p of alp) { const e = all.get(p.sym) || { sym: p.sym, qty: 0, value: 0, parts: [] }; e.qty += p.qty; e.value += p.value || 0; e.parts.push([p.where, p.qty]); all.set(p.sym, e); }
  for (const a of A) for (const p of (a.positions || []).filter(p => !p.cash)) { const e = all.get(p.sym) || { sym: p.sym, qty: 0, value: 0, parts: [] }; e.qty += +p.qty || 0; e.value += (+p.qty || 0) * (+p.price || 0); e.parts.push([acctLabel(a), +p.qty || 0]); all.set(p.sym, e); }
  const holdings = [...all.values()].sort((a, b) => b.value - a.value);
  const conns = L.connections.length ? L.connections.map(c => `<div class="row" style="align-items:flex-start"><div class="grow"><b>${esc(c.broker || 'Brokerage')}</b> ${linkedTag(c)}
      ${c.accounts.map(a => `<div class="small muted" style="margin-top:4px">${acctLabel(a)} · ${a.total != null ? usd(a.total) : '—'} · ${asOf(a.asOf)}</div>`).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">${c.disabled ? `<button class="btn sm" data-act="lnkre" data-id="${esc(c.id)}">Reconnect</button>` : c.trading && c.accounts.length ? `<button class="btn sm" data-act="lnktrade" data-id="${esc(c.accounts[0].id)}">Trade</button>` : ''}</div></div>`).join('')
    : '<div class="empty">Connect the brokerage account you already have, like Webull, Public, E*TRADE, tastytrade, Robinhood or Fidelity. Some brokerages let Pocket place trades; others are view-only.</div>';
  return `<section class="block"><header><h2>Other brokerages</h2><span class="small muted">Only you can see these</span></header><div class="list">${conns}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><button class="btn sm" data-act="lnkadd">${L.connections.length ? 'Link another brokerage' : 'Link a brokerage'}</button>${L.connections.length ? '<button class="btn sm ghost" data-act="lnksync">Refresh</button>' : ''}</div></section>
    ${holdings.length && A.length ? `<section class="block"><header><h2>All your holdings</h2></header><div class="list">${holdings.map(h => `<div class="row"><div class="grow"><div class="sym">${esc(h.sym)}</div>
      <div class="small muted">${h.parts.length > 1 ? h.parts.map(p => `${p[0]}: ${shs(p[1])}`).join(' · ') : `${shs(h.qty)} shares in ${h.parts[0][0]}`}</div></div><div class="r"><div class="num">${h.value ? usd(h.value) : '—'}</div>${h.parts.length > 1 ? `<div class="small muted">${shs(h.qty)} shares</div>` : ''}</div></div>`).join('')}</div></section>` : ''}`;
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
    <p class="small muted">${C.some(c => !c.trading) ? 'View only means Pocket can show your holdings but your brokerage doesn\'t let apps place trades. ' : ''}Only you can see your linked accounts.</p><a class="btn" href="#/portfolio" data-act="lnkdone">Go to Portfolio</a>`
    : `<p>Nothing was linked. You can try again any time.</p><button class="btn" data-act="lnkadd">Link a brokerage</button>`}</div>`;
}
function linkedTradeSheet(accountId){
  const a = linkedAccounts().find(x => x.id === accountId); if (!a) return;
  openModal(`<header><h2>Trade in ${acctLabel(a)}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="seg" role="group" aria-label="Buy or sell" style="margin-bottom:12px"><button class="on" aria-pressed="true" data-side="buy" id="lt-b">Buy</button><button aria-pressed="false" data-side="sell" id="lt-s">Sell</button></div>
    <div class="field"><label for="lt-sym">Stock or ETF symbol</label><input id="lt-sym" autocapitalize="characters" maxlength="10" placeholder="AAPL"></div>
    <div class="field"><label for="lt-amt">Amount in dollars</label><input id="lt-amt" inputmode="decimal" placeholder="100"></div>
    <p class="small muted">A market order, placed in your ${esc(a.institution || 'brokerage')} account now. The price can differ from what you see. Your brokerage's terms apply.</p>
    <div class="hint" id="lt-e" style="color:var(--loss);min-height:1.2em"></div><button class="btn" id="lt-go" style="width:100%">Place order</button>`, sh => {
    let side = 'buy';
    const setSide = s => { side = s; sh.querySelector('#lt-b').classList.toggle('on', s === 'buy'); sh.querySelector('#lt-s').classList.toggle('on', s === 'sell'); sh.querySelector('#lt-b').setAttribute('aria-pressed', s === 'buy'); sh.querySelector('#lt-s').setAttribute('aria-pressed', s === 'sell'); };
    sh.querySelector('#lt-b').onclick = () => setSide('buy'); sh.querySelector('#lt-s').onclick = () => setSide('sell');
    sh.querySelector('#lt-go').onclick = async () => {
      const sym = sh.querySelector('#lt-sym').value.trim().toUpperCase(), amt = +sh.querySelector('#lt-amt').value;
      try { const r = await Store.real.linkOrder({ accountId, sym, side, notional: amt }); closeModal(); toast(`Order ${r.order.status === 'failed' ? 'failed' : 'sent'} to ${r.order.institution || 'your brokerage'}.`); setTimeout(() => loadLinked(true), 2000); }
      catch (e){ sh.querySelector('#lt-e').textContent = e.message; }
    };
  });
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
    case 'lnktrade': return linkedTradeSheet(id);
    case 'lnkdis': return linkedDisconnectSheet(id);
    case 'lnkdisgo': return busy(async () => { await Store.real.linkDisconnect(id); closeModal(); toast('Disconnected.'); loadLinked(true); });
    case 'lnkdone': ui.linkedDone = null; location.hash = '#/portfolio'; return;
  }
  return null;
}
