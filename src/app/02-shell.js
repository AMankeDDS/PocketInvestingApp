/* App shell: routing, navigation, render loop, toasts and modals. */

function route(){ const h = (location.hash || '#/home').slice(2).split('/'); return { name: h[0] || 'home', a: h[1] ? decodeURIComponent(h[1]) : null, b: h[2] || null, c: h[3] || null }; }

/* In-app history. Each screen visit gets a position in the browser's history, so "← Back" returns to the
   screen you came from (named in the link), with its scroll position and Explore tab as you left them. */
const NAV = { snaps: {}, cur: 0 }, NAV_KEYS = ['exploreTab', 'exMovers', 'exSector', 'homeTab', 'exAll'];
let navRestore = null;
(function navInit(){
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem('pi_nav') || '{}') || {}; } catch(e){}
  const st = history.state;
  if (st && st.pi_idx != null && saved.snaps){ NAV.snaps = saved.snaps; NAV.cur = st.pi_idx; }
  else try { history.replaceState(Object.assign({}, st || {}, { pi_idx: 0 }), ''); } catch(e){}
  NAV.snaps[NAV.cur] = { hash: location.hash || '#/home', y: 0 };
})();
function navSave(){ try { sessionStorage.setItem('pi_nav', JSON.stringify({ snaps: NAV.snaps })); } catch(e){} }
window.addEventListener('hashchange', () => {
  const prev = NAV.snaps[NAV.cur]; if (prev){ prev.y = window.scrollY; NAV_KEYS.forEach(k => { prev[k] = ui[k]; }); }
  const st = history.state, h = location.hash || '#/home', back = st && st.pi_idx != null && NAV.snaps[st.pi_idx] && NAV.snaps[st.pi_idx].hash === h;
  if (back){ NAV.cur = st.pi_idx; navRestore = NAV.snaps[NAV.cur]; NAV_KEYS.forEach(k => { if (k in navRestore) ui[k] = navRestore[k]; }); }
  else { NAV.cur++; Object.keys(NAV.snaps).forEach(k => { if (+k >= NAV.cur || +k < NAV.cur - 60) delete NAV.snaps[k]; }); NAV.snaps[NAV.cur] = { hash: h, y: 0 }; navRestore = null;
    try { history.replaceState(Object.assign({}, st || {}, { pi_idx: NAV.cur }), ''); } catch(e){} }
  navSave();
});
/* Called after the new screen renders: put the scroll back where it was, unless the person starts scrolling. */
function navScroll(){
  const r = navRestore; navRestore = null; if (!r || !(r.y > 0)) return;
  let stop = false; const halt = () => { stop = true; }; ['wheel', 'touchstart', 'keydown'].forEach(ev => window.addEventListener(ev, halt, { once: true, passive: true }));
  const go = () => { if (!stop && Math.abs(window.scrollY - r.y) > 4) window.scrollTo(0, r.y); };
  go(); requestAnimationFrame(go); setTimeout(go, 150); setTimeout(go, 500);
}
function navLabel(h){
  const parts = String(h || '').replace(/^#\/?/, '').split('/'), n = parts[0] || 'home', a = parts[1] ? decodeURIComponent(parts[1]) : '';
  const name = { home:'Home', explore:'Explore', feed:'Feed', portfolio:'Portfolio', groups:'Groups', inbox:'Approvals', notifications:'Notifications', markets:'Search', security:'Two-step sign-in', statements:'Statements', documents:'Documents', help:'Help', alerts:'Price alerts', badges:'Badges', settings:'Settings', digest:'Weekly recap', admin:'Beta admin', metrics:'Pilot metrics', demo:'Demo controls', open:'Open your account', connect:'Connect Alpaca', linked:'Linked brokerages', terms:'Terms', privacy:'Privacy', disclosures:'Disclosures', legal:'Terms' }[n];
  if (n === 'stock') return a || 'Stock';
  if (n === 'group'){ const g = typeof Store !== 'undefined' && Store.get('groups', a); return g ? g.name : 'Group'; }
  if (n === 'u') return a === Store.myPid ? 'Profile' : (Store.displayName(a) || 'Profile');
  return name || 'Back';
}
/* "← Back" link: to the previous screen when there is one, otherwise to the fallback. */
function backLink(fallback, fallbackLabel){
  const p = NAV.snaps[NAV.cur - 1], ok = p && p.hash && p.hash !== location.hash;
  const label = ok ? navLabel(p.hash) : fallbackLabel;
  return `<a href="${esc(ok ? p.hash : fallback)}" class="small backlink"${ok ? ' data-back="1"' : ''}>← ${esc(label.length > 28 ? label.slice(0, 27) + '…' : label)}</a>`;
}
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[data-back="1"]'); if (!a || e.metaKey || e.ctrlKey) return; e.preventDefault(); history.back(); });


/* ---------- nav ---------- */
function renderNav(){
  const r = route().name; const n = Store.myPending().length + (Store.site.realMoney && Array.isArray(ui.realReq) ? ui.realReq.filter(x => x.status === 'pending').length : 0);
  const items = [['home','Home','home'],['explore','Explore','explore'],['portfolio','Portfolio','portfolio'],['groups','Groups','groups'],['u','Profile','me']], railItems = items.slice(0, 4).concat([['inbox','Approvals','inbox']], items.slice(4));
  const href = k => k === 'u' ? '#/u/' + (Store.myPid || '') : '#/' + k;
  const on = k => (k === r || (k === 'groups' && r === 'group') || (k === 'explore' && ['feed', 'markets', 'stock'].includes(r))) ? 'on' : '';
  let s = Clock.session(); if (Store.site.realMoney && !s.demo && !s.open && typeof feat === 'function' && feat('extHours')){ const x = Clock.ext(); if (x.extended) s = Object.assign({}, s, { label: x.label, short: { overnight: 'Overnight', pre: 'Pre-market', after: 'After hours' }[x.key] }); } const un = Store.get('profiles', Store.myPid) ? Store.unreadCount() : 0;
  const bell = `<a href="#/notifications" class="${r === 'notifications' ? 'on' : ''}" aria-label="Notifications" style="position:relative;display:inline-grid;place-items:center;width:38px;height:38px;border-radius:10px;color:inherit">${ICON.bell.replace('<svg', '<svg width="22" height="22"')}${un ? `<span class="badge" style="top:0;left:22px">${un > 9 ? '9+' : un}</span>` : ''}</a>`;
  const searchBtn = `<button class="btn ghost sm" data-act="search" aria-label="Search stocks, people and groups" title="Search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>`;
  const fbIcon = Store.signedIn ? `<button class="btn ghost sm fb-top" data-act="feedback" aria-label="Send feedback" title="Send feedback"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></button>` : '';
  const sess = `<span class="session" title="${esc(s.label)}" aria-label="${esc(s.label)}"><span class="dot ${s.open ? 'on' : ''}"></span><span class="sess-label">${esc(s.label)}</span><span class="sess-short">${esc(s.short || s.label.replace(/^Market /i, '').replace(/^./, x => x.toUpperCase()))}</span>${s.demo ? '<span class="sess-x"> (demo clock)</span>' : ''}</span>`;
  $('#rail').innerHTML = `<a class="brand" href="#/home" data-act="gohome" aria-label="Pocket Investing, go to Home" style="color:inherit;text-decoration:none"><span class="mark">P</span>Pocket Investing</a><button class="nav" data-act="search" style="width:calc(100% - 24px);border:0;background:none;text-align:left;cursor:pointer;font:inherit;color:inherit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><span>Search</span></button>` +
    railItems.map(([k, l, i]) => `<a class="nav ${on(k)}" href="${href(k)}"${k === 'explore' ? ' data-act="navexplore"' : ''}>${ICON[i]}<span>${l}</span>${['inbox', 'home', 'portfolio'].includes(k) && n ? `<span class="badge">${n}</span>` : k === 'groups' && groupUnreadTotal() ? `<span class="badge" aria-label="${groupUnreadTotal()} new in your groups">${groupUnreadTotal()}</span>` : ''}</a>`).join('') +
    `<a class="nav ${r === 'notifications' ? 'on' : ''}" href="#/notifications">${ICON.bell}<span>Notifications</span>${un ? `<span class="badge">${un}</span>` : ''}</a>` +
    (!Store.signedIn && Store.ready ? `<button class="btn" data-act="signin" style="margin:10px 12px">Sign in</button>` : '') +
    (Store.adminNeeds2fa && !Store.canEdit ? `<a class="nav ${r === 'admin' ? 'on' : ''}" href="#/admin">${ICON.me}<span>Beta admin</span></a>` : '') + (Store.canEdit ? `${Store.site.demoTools ? `<a class="nav ${r === 'demo' ? 'on' : ''}" href="#/demo">${ICON.demo}<span>Demo controls</span></a>` : ''}<a class="nav ${r === 'metrics' ? 'on' : ''}" href="#/metrics">${ICON.metrics}<span>Pilot metrics</span></a><a class="nav ${r === 'admin' ? 'on' : ''}" href="#/admin">${ICON.me}<span>Beta admin</span></a>` : '') + sess;
  $('#bottomnav').innerHTML = items.map(([k, l, i]) => `<a class="${on(k)}" href="${href(k)}"${k === 'explore' ? ' data-act="navexplore"' : ''}>${ICON[i]}<span>${l}</span>${['inbox', 'home', 'portfolio'].includes(k) && n ? `<span class="badge">${n}</span>` : k === 'groups' && groupUnreadTotal() ? `<span class="badge">${groupUnreadTotal()}</span>` : ''}</a>`).join('');
  appBadge(n + groupUnreadTotal());
  $('#topbar').innerHTML = `<a class="brand" href="#/home" data-act="gohome" aria-label="Pocket, go to Home" style="color:inherit;text-decoration:none"><span class="mark">P</span><span class="brand-word">Pocket</span></a><div class="tb-right" style="display:flex;gap:8px;align-items:center">${sess}${searchBtn}${fbIcon}${!Store.signedIn && Store.ready ? '<button class="btn sm" data-act="signin">Sign in</button>' : ''}${Store.get('profiles', Store.myPid) ? bell : ''}${Store.canEdit ? `<a href="${Store.site.demoTools ? '#/demo' : '#/admin'}" class="btn ghost sm" aria-label="Admin tools" title="Admin tools"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></svg></a>` : ''}</div>`;
  requestAnimationFrame(() => { const tb = $('#topbar'); if (tb) document.documentElement.style.setProperty('--tb-h', Math.round(tb.getBoundingClientRect().height) + 'px'); });
}

function renderItem(it, showGroup){
  const gid = it.kind === 'prop' ? it.p.gid : it.p.groupId;
  const label = showGroup ? `<div class="small" style="padding:12px 18px 0;margin-bottom:-6px"><a href="#/group/${gid}" class="muted">${esc((Store.get('groups', gid) || {}).name || '')}</a></div>` : '';
  if (it.kind === 'prop'){ const role = (Store.membership(gid) || {}).role; return label + `<div style="position:relative">${proposalCard(it.p, role).replace('<article class="post">', `<article class="post"><div class="meta" style="margin-bottom:10px">${avatar(it.p.authorPid, 'sm')}<div class="grow">${nameLink(it.p.authorPid)} <span class="muted small">opened a vote, ${ago(it.p.createdTs)} ago</span></div></div>`)}</div>`; }
  return label + (it.kind === 'trade' ? groupTradeRow(it.p) : postCard(it.p));
}

function schedule(){ if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; render(); }); }

function refocus(){ const i = document.querySelector('[data-search]'); if (i){ i.focus(); const v = i.value; i.value = ''; i.value = v; } }

function render(){
  renderNav();
  const view = $('#view'), r = route();
  view.style.paddingTop = ui.tour != null || ui.presenter != null ? '190px' : '';
  if (!Store.ready){ view.innerHTML = '<div class="loading">Loading Pocket Investing…</div>'; return; }
  if (!Store.hasDb){ view.innerHTML = `<div class="panel empty" style="margin-top:40px"><h2>Can't reach Pocket Investing</h2><p>Check your connection and refresh the page.</p><button class="btn" data-act="reload">Refresh</button></div>`; return; }
  const active = document.activeElement, ak = active && active.dataset && active.dataset.draft, sel = ak ? [active.selectionStart, active.selectionEnd] : null;
  const y = window.scrollY;
  let html;
  switch (r.name){
    case 'feed': ui.exploreTab = 'feed'; html = vExplore(); break;
    case 'groups': html = vGroups(); break;
    case 'group': html = vGroup(r.a, r.b); break;
    case 'challenge': html = vChallenge(r.a); break;
    case 'money': html = vMoney(r.a); break;
    case 'compare': html = vCompare(r.a); break;
    case 'journal': html = vJournal(r.a); break;
    case 'strategies': html = vStrategies(); break;
    case 'strategy': html = vStrategy(r.a); break;
    case 'gift': html = vGift(r.a); break;
    case 'autoinvest': html = vAutoInvest(); break;
    case 'household': html = vHousehold(); break;
    case 'learn': html = vLearn(r.a); break;
    case 'inbox': html = vInbox(); break;
    case 'u': html = vProfile(r.a || Store.myPid); break;
    case 'stock': html = vStock(r.a); break;
    case 'demo': html = vDemo(); break;
    case 'notifications': html = vNotifications(); break;
    case 'open': html = vOpenAccount(); break;
    case 'connect': html = vConnect(r.a); break;
    case 'linked': html = vLinkedDone(); break;
    case 'markets': html = vMarkets(); break;
    case 'security': html = vSecurity(); break;
    case 'verify': html = vVerifyEmail(r.a); break;
    case 'unsub': html = vUnsub(r.a); break;
    case 'saved': html = vSaved(); break;
    case 'glossary': html = vGlossary(); break;
    case 'reset': html = vResetLink(r.a); break;
    case 'statements': html = vPocketStatements(); break;
    case 'help': html = vHelp(); break;
    case 'portfolio': html = vPortfolio(); break;
    case 'alerts': html = vAlerts(); break;
    case 'badges': html = vBadges(); break;
    case 'explore': html = vExplore(); break;
    case 'documents': html = vStatements(); break;
    case 'join': html = Store.signedIn ? vHome() : vOnboard(); break;
    case 'terms': html = vLegal('terms'); break;
    case 'privacy': html = vLegal('privacy'); break;
    case 'disclosures': html = vLegal('disclosures'); break;
    case 'legal': html = vLegal(['subscription', 'referral'].includes(r.a) ? r.a : 'terms'); break;
    case 'admin': html = vAdmin(); break;
    case 'billing': html = vBilling(); break;
    case 'check': ui.check = r.a === 'fresh' ? null : ui.check; html = vCheck(); break;
    case 'settings': html = vSettings(r.a); break;
    case 'invite': html = vInvite(r.a, r.b); break;
    case 'observe': html = vObserve(r.a); break;
    case 'famous': html = vFamous(r.a); break;
    case 'leagues': html = vLeagues(); break;
    case 'league': html = vLeague(r.a); break;
    case 'ref': html = vRef(r.a); break;
    case 'signup': try { if (r.a) sessionStorage.setItem('pi_invite_code', r.a); } catch(e){} html = Store.signedIn ? vHome() : vOnboard(); break;
    case 'digest': html = vDigest(); break;
    case 'metrics': html = vMetrics(); break;
    default: html = vHome();
  }
  const demoVals = route().name === 'demo' ? Object.fromEntries($$('#view select, #view input').map(e => [e.id, e.value])) : null;
  const ann = Store.settings.announcement; let annOff = ''; try { annOff = localStorage.getItem('pi_ann_off') || ''; } catch(e){}
  if (ann && ann.text && String(ann.ts) !== annOff && ui.tour == null) html = `<div class="banner ember" style="margin-bottom:16px"><div style="flex:1"><b>From the Pocket team</b><div class="small">${esc(ann.text)}</div></div><button class="btn sm ghost" data-act="annoff" data-k="${ann.ts}">Dismiss</button></div>` + html;
  if (r.name !== 'verify' && r.name !== 'reset' && r.name !== 'unsub') html = emailBanner() + html;
  const site = Store.site, strip = site.demoSite ? `<div class="banner" style="margin-bottom:16px" role="note"><div style="flex:1"><b>Demo</b>: sample people and simulated prices. Nothing here is real.</div><a class="btn sm" href="https://www.pocketinvesting.com/#invite">Request an invite</a></div>`
    : site.realMoney ? (site.alpacaEnv === 'sandbox' ? `<div class="site-strip" role="note"><b>Test environment</b> · balances and trades are simulated. No money moves.</div>` : '')
    : `<div class="site-strip" role="note"><b>Pocket Practice</b> · beta · practice money${site.realPrices ? ', real market prices' : ''} · <a href="https://pocketinvesting.com/#invite">Your own account: request early access</a></div>`;
  html = strip + html;
  const ac = Store.actingAs; if (ac) html = `<div class="banner ember" style="margin-bottom:16px" role="status"><div style="flex:1"><b>Acting as ${esc(Store.get('profiles', Store.myPid) ? Store.displayName(Store.myPid) : 'a test account')}</b> <span class="small">(test account)</span><div class="small">Everything you do here is real in the sandbox and recorded in the admin log under ${esc(ac.admin)}. Ends ${new Date(ac.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</div></div><button class="btn sm" data-act="actstop">Return to your account</button></div>` + html;
  const mt = Store.maintenance; if (mt && mt.on) html = `<div class="banner ember" style="margin-bottom:16px" role="status"><div style="flex:1"><b>Pocket is read-only for a few minutes</b><div class="small">${esc(mt.message || "We're fixing an issue. Your account and money are safe; you can look around, and changes will work again shortly.")}</div></div></div>` + html;
  view.innerHTML = (Store.signedIn ? statusBanner() : '') + html; maybeWalkthrough(); afterGroupRender(r);
  try { ichRestore(); } catch(e){}
  renderFeedbackButton();
  /* Item 109: toggle buttons and tabs say which one is selected, for screen readers. */
  $$('.seg button, .chips button, .exchips button', view).forEach(b => { if (!b.hasAttribute('aria-pressed') && !b.getAttribute('role')) b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false'); });
  $$('nav.tabs a', view).forEach(t => { if (t.classList.contains('on')) t.setAttribute('aria-current', 'page'); });
  { const t = view.querySelector('nav.settabs a.on'); if (t && t.scrollIntoView) try { t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch(e){} }
  if (demoVals) for (const [id, v] of Object.entries(demoVals)){ const e = document.getElementById(id); if (e) e.value = v; }
  $$('[data-draft]', view).forEach(el => { if (ui.drafts[el.dataset.draft] != null) el.value = ui.drafts[el.dataset.draft]; });
  if (ak){ const el = view.querySelector(`[data-draft="${CSS.escape(ak)}"]`); if (el){ el.focus({ preventScroll:true }); try { el.setSelectionRange(sel[0], sel[1]); } catch(e){} } }
  window.scrollTo(0, y);
  live(true);
}

function live(prices){
  const now = Date.now();
  $$('[data-ring]').forEach(el => { const exp = +el.dataset.exp, st = +el.dataset.start, frac = Math.max(0, Math.min(1, (exp - now) / Math.max(1, exp - st))); const c = el.querySelectorAll('circle')[1]; if (c) c.setAttribute('stroke-dashoffset', String(169.6 * (1 - frac))); const t = el.querySelector('[data-cd]'); if (t) t.textContent = left(exp - now); });
  if (!prices) return;
  $$('[data-px]').forEach(el => el.textContent = usd(Market.price(el.dataset.px)));
  $$('[data-chg]').forEach(el => { const c = Market.dayChange(el.dataset.chg); el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild.nodeValue = pct(c) + ' ' : el.textContent = pct(c); el.classList.remove('gain','loss','muted'); el.classList.add(sgn(c)); });
  $$('[data-est]').forEach(el => el.textContent = usd(+el.dataset.sh * Market.price(el.dataset.est)));
  $$('[data-hv]').forEach(el => el.textContent = usd(+el.dataset.sh * Market.price(el.dataset.hv)));
  $$('[data-updated]').forEach(el => { const s = Math.round((Date.now() - Store.lastChange) / 1000); el.textContent = s < 20 ? 'Updated just now' : 'Updated ' + ago(Store.lastChange) + ' ago'; });
  $$('[data-pv]').forEach(el => { const pf = Store.get('portfolios', el.dataset.pv); if (pf) el.textContent = usd(Store.portfolioValue(pf)); });
}


/* ---------- toasts & modal ---------- */
function toast(msg, opt = {}){
  const el = document.createElement('div'); el.className = 'toast' + (opt.tone ? ' ' + opt.tone : '');
  el.innerHTML = `<div class="grow">${esc(msg)}</div>${opt.href ? `<button>${esc(opt.label || 'View')}</button>` : ''}`;
  if (opt.href) el.querySelector('button').onclick = () => { location.hash = opt.href; el.remove(); };
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), opt.ms || 4200);
}

function errToast(e){ toast(e && e.userFacing ? e.message : 'Something went wrong. Try again.'); if (!(e && e.userFacing)) console.error(e); }

let modalOpener = null;
function openModal(html, mount){
  if (!$('#modal').innerHTML) modalOpener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  if (!(history.state && history.state.pkModal)) try { history.pushState({ pkModal: 1, h: location.hash, pi_idx: NAV.cur }, ''); } catch(e){}
  $('#modal').innerHTML = `<div class="scrim" data-scrim><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  const s = $('#modal [data-scrim]'); s.addEventListener('click', e => { if (e.target === s) closeModal(); });
  $$('#modal [data-close]').forEach(b => b.onclick = closeModal);
  { const sh = $('#modal .sheet'), h = sh && sh.querySelector('h1, h2'); if (h){ h.id = h.id || 'sheet-title'; sh.setAttribute('aria-labelledby', h.id); } }
  if (mount) mount($('#modal .sheet'));
  { const sh = $('#modal .sheet'); if (sh && sh.scrollHeight > innerHeight * 0.85 && !sh.querySelector('[data-cancel]')){ sh.insertAdjacentHTML('beforeend', '<button class="btn ghost" data-close data-cancel style="width:100%;margin-top:10px">Cancel</button>'); sh.querySelector('[data-cancel]').onclick = closeModal; } }
  const f = $('#modal input, #modal select, #modal textarea'); if (f && !(f.hasAttribute('data-nofocus') && window.matchMedia && matchMedia('(max-width: 760px)').matches)) f.focus();
}

/* Closing a sheet removes its history entry, but only if the app is still on the same page (an action may have just moved to another page). */
function closeModal(){ const had = !!$('#modal').innerHTML; $('#modal').innerHTML = '';
  /* Item 109: focus goes back to whatever opened the sheet. */
  if (had && modalOpener){ const o = modalOpener; modalOpener = null; setTimeout(() => { if (document.contains(o) && !$('#modal').innerHTML) try { o.focus({ preventScroll: true }); } catch(e){} }, 0); } if (had) setTimeout(() => { const st = history.state; if (st && st.pkModal && st.h === location.hash && !$('#modal').innerHTML) try { history.back(); } catch(e){} }, 0); }
/* Back closes an open sheet instead of leaving the page; a leftover sheet entry is simply cleared. */
window.addEventListener('popstate', () => { if ($('#modal').innerHTML){ $('#modal').innerHTML = ''; return; } if (history.state && history.state.pkModal) try { history.replaceState({ pi_idx: history.state.pi_idx != null ? history.state.pi_idx : NAV.cur }, ''); } catch(e){} });

function suggestSheet(gid){
  const g = Store.get('groups', gid), R = Store.rulesOf(g);
  const list = R.allowed === 'etf' ? Market.LIST.filter(t => Market.ETFS_UI.includes(t.s)) : R.allowed === 'list' ? Market.LIST.filter(t => R.allowedList.includes(t.s)) : Market.LIST;
  openModal(`<header><h2>Suggest a trade</h2><button class="x" data-close aria-label="Close">×</button></header><p class="muted" style="margin-top:0">The Lead Trader reviews your suggestion. If they approve, it becomes a group trade.</p>
    <div class="grid2"><div class="field"><label for="sg-s">Stock</label><select class="input" id="sg-s">${list.map(t => `<option value="${t.s}">${t.s} — ${esc(t.n)}</option>`).join('')}</select></div>
    <div class="field"><label for="sg-side">Action</label><select class="input" id="sg-side"><option value="buy">Buy</option><option value="sell">Sell</option></select></div>
    <div class="field"><label for="sg-p">Size</label><select class="input" id="sg-p"><option value="0.02">2% of the portfolio</option><option value="0.05" selected>5%</option><option value="0.1">10%</option></select></div></div>
    <div class="field"><label for="sg-n">Why (optional)</label><textarea class="input" id="sg-n" maxlength="500" placeholder="Your reasoning"></textarea></div><button class="btn ember" id="sg-go" style="width:100%">Send suggestion</button>`, sh => {
    sh.querySelector('#sg-go').onclick = async () => { try { await Store.suggestTrade({ gid, sym: sh.querySelector('#sg-s').value, side: sh.querySelector('#sg-side').value, pct: Number(sh.querySelector('#sg-p').value), note: sh.querySelector('#sg-n').value }); closeModal(); toast('Suggestion sent to the Lead Trader.'); } catch(e){ errToast(e); } };
  });
}

function renderFeedbackButton(){
  let b = document.getElementById('fbbtn');
  const narrow = window.matchMedia && matchMedia('(max-width: 959px)').matches;
  if (!Store.signedIn || ui.tour != null || ui.presenter != null || narrow){ if (b) b.remove(); return; }
  if (!b){ b = document.createElement('button'); b.id = 'fbbtn'; b.className = 'btn sm ghost'; b.textContent = 'Feedback'; b.setAttribute('data-act', 'feedback');
    b.setAttribute('style', 'position:fixed;z-index:25;right:14px;bottom:calc(76px + env(safe-area-inset-bottom,0px));background:var(--surface);box-shadow:0 4px 14px rgba(10,16,30,.12)'); document.body.appendChild(b); }
  b.style.bottom = window.matchMedia && window.matchMedia('(min-width: 960px)').matches ? '20px' : 'calc(76px + env(safe-area-inset-bottom,0px))';
}
