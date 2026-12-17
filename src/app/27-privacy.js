/* Item 216: who sees your trades and holdings.
   - Every trade has an audience picker (Public, Followers, Only me) that starts from your default.
   - Settings, Privacy: defaults for trades, what trade posts show, holdings, and whether linked brokerages count.
   - Members who joined before this get a one-time prompt to choose, with Public pre-selected. */
const AUD = [['public', '🌐', 'Public', 'Anyone on Pocket'], ['followers', '👥', 'Followers', 'People who follow you'], ['private', '🔒', 'Only me', 'No post, no alerts']];
function myPrivacy(){ const p = Store.get('profiles', Store.myPid) || {}; return p.privacy || {}; }
const defaultAudience = () => { const v = myPrivacy().trades; return AUD.some(a => a[0] === v) ? v : 'public'; };
/* The picker on order screens. A native select so it works with every screen reader and phone. */
function audiencePicker(id, cur){
  return `<div class="field" style="margin:0 0 12px"><label for="${id}" class="small muted" style="display:block;margin-bottom:4px">Who sees this trade</label>
    <select class="input" id="${id}" style="width:auto;min-width:170px;padding-top:6px;padding-bottom:6px">${AUD.map(([k, i, l, d]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${i} ${l}: ${d}</option>`).join('')}</select>
    <div class="hint" id="${id}-h">${audienceHint(cur)}</div></div>`;
}
function audienceHint(v){
  const det = myPrivacy().tradeDetail || (Store.site.realMoney ? 'pct' : 'full');
  const what = Store.site.realMoney ? (det === 'side' ? 'the stock and whether you bought or sold' : 'the stock, buy or sell, and its size as a % of your portfolio') : (det === 'side' ? 'the stock and whether you bought or sold' : det === 'pct' ? 'the stock, buy or sell, and its % of your portfolio' : 'the stock, shares and price');
  return (v === 'private' ? 'Not posted.' : `Posts ${what}${v === 'followers' ? ' for your followers' : ''}.`) + ' People copying you still get it to approve.';
}
function wireAudience(sh, id, onPick){ const el = sh.querySelector('#' + id); if (!el) return; el.onchange = () => { sh.querySelector('#' + id + '-h').textContent = audienceHint(el.value); onPick(el.value); }; }

/* Settings, Privacy */
function privacySettings(){
  const p = myPrivacy(), real = Store.site.realMoney, det = p.tradeDetail || (real ? 'pct' : 'full');
  const seg = (name, cur, opts) => `<div class="seg" role="radiogroup" data-priv="${name}" aria-label="${name}">${opts.map(([k, l]) => `<button type="button" role="radio" data-k="${k}" class="${cur === k ? 'on' : ''}" aria-checked="${cur === k}">${l}</button>`).join('')}</div>`;
  const lv = v => AUD.some(a => a[0] === v) ? v : 'public';
  return `<section class="block"><header><h2>Trades and holdings</h2></header><div class="list">
    <div class="row" style="flex-wrap:wrap"><div class="grow" style="min-width:200px"><b>Who sees my trades</b><div class="small muted">Your starting choice on every order. You can change it for any trade.</div></div>${seg('trades', lv(p.trades), AUD.map(a => [a[0], a[1] + ' ' + a[2]]))}</div>
    <div class="row" style="flex-wrap:wrap"><div class="grow" style="min-width:200px"><b>Trade posts show</b><div class="small muted">${real ? 'Posts about your trades never show dollar amounts or share counts.' : 'What followers see about each trade.'}</div></div>${seg('tradeDetail', real && det === 'full' ? 'pct' : det, (real ? [] : [['full', 'Shares and price']]).concat([['pct', '% of portfolio'], ['side', 'Just bought or sold']]))}</div>
    <div class="row" style="flex-wrap:wrap"><div class="grow" style="min-width:200px"><b>Who sees my holdings</b><div class="small muted">${real ? 'Top holdings and sectors on your profile, as percentages only.' : 'Top holdings and sectors on your profile.'} Groups you lead and people copying you always see them.</div></div>${seg('holdings', lv(p.holdings), AUD.map(a => [a[0], a[1] + ' ' + a[2]]))}</div>
    <label class="row" style="cursor:pointer"><div class="grow"><b>Public profile page</b><div class="small muted">A page anyone can open, even without an account${Store.username ? `: <a href="/@${esc(Store.username)}" target="_blank" rel="noopener">${esc(location.host)}/@${esc(Store.username)}</a>` : ''}. It only shows what you've made Public.</div></div><input type="checkbox" id="pv-web" ${p.webProfile !== false ? 'checked' : ''} style="width:22px;height:22px"></label>
    ${real ? `<label class="row" style="cursor:pointer"><div class="grow"><b>Include linked brokerage accounts</b><div class="small muted">Count what you hold at other brokerages in the percentages.</div></div><input type="checkbox" id="pv-linked" ${p.holdingsLinked !== false ? 'checked' : ''} style="width:22px;height:22px"></label>` : ''}
  </div><p style="margin-top:12px"><button class="btn" data-act="savepriv">Save privacy</button></p></section>`;
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-priv] button'); if (!b) return; b.parentElement.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); });
function readPrivacy(root){ const o = {}; (root || document).querySelectorAll('[data-priv]').forEach(s => { const on = s.querySelector('button.on'); if (on) o[s.dataset.priv] = on.dataset.k; });
  const l = (root || document).querySelector('#pv-linked'); if (l) o.holdingsLinked = l.checked;
  const w = (root || document).querySelector('#pv-web'); if (w) o.webProfile = w.checked; return o; }

/* One-time prompt for members who joined before this existed. */
let privAsked = false;
function maybePrivacyPrompt(){
  if (privAsked || !Store.signedIn || !Store.ready || Store.viewing || !Store.canWrite || document.querySelector('#modal .sheet, #modal header')) return;
  const p = myPrivacy(); if (!p.needsChoice || p.chosenTs) return;
  privAsked = true;
  openModal(`<header><h2>Who should see your trades?</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">Pocket is social: by default your trades and holdings are public, so friends can see what you're investing in. You can change this any time in Profile, Settings, Privacy, and for any single trade.</p>
    ${privacySettings().replace('<p style="margin-top:12px"><button class="btn" data-act="savepriv">Save privacy</button></p>', '')}
    <button class="btn" id="pp-go" style="width:100%;margin-top:6px">Save</button>`, sh => {
    sh.querySelector('#pp-go').onclick = async () => { try { await Store.api('setPrivacy', readPrivacy(sh)); closeModal(); toast('Saved. Change it any time in Settings, Privacy.'); } catch (e){ errToast(e); } };
  });
}
setTimeout(() => Store.subscribe(() => setTimeout(maybePrivacyPrompt, 1500)), 0);

/* Real-money holdings on a profile (percentages only). */
function realHoldingsHTML(pid){
  ui.rhold = ui.rhold || {};
  const h = ui.rhold[pid];
  if (!h){ ui.rhold[pid] = { loading: true }; Store.http('GET', '/api/holdings/' + encodeURIComponent(pid)).then(r => { ui.rhold[pid] = r; render(); }, () => { ui.rhold[pid] = { error: true }; render(); }); return ''; }
  if (h.loading || h.error || h.off) return '';
  const self = pid === Store.myPid, name = esc(Store.displayName(pid));
  if (h.hidden) return verifiedHTML(h, pid) + `<section class="block"><header><h2>Holdings</h2></header><div class="panel empty">🔒 ${name} ${h.level === 'followers' ? 'shares holdings with followers only.' : 'keeps holdings private.'}</div></section>`;
  if (!h.top || !h.top.length) return verifiedHTML(h, pid) + (self ? `<section class="block"><header><h2>Holdings</h2></header><div class="panel empty">Your holdings show here as percentages once you own something.</div></section>` : '');
  return verifiedHTML(h, pid) + `<section class="block"><header><h2>Holdings by sector</h2></header><div class="panel" style="padding:16px 18px"><div class="secbar">${h.sectors.map(s => `<div style="width:${s.pct}%;background:${SECTOR_COLOR[s.name] || '#888'}" title="${esc(s.name)}"></div>`).join('')}</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap" class="small">${h.sectors.map(s => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${SECTOR_COLOR[s.name] || '#888'};margin-right:6px"></span>${esc(s.name)} ${Math.round(s.pct)}%</span>`).join('')}</div></div></section>
    <section class="block"><header><h2>Top holdings</h2>${self ? `<span class="small muted">${{ public: '🌐 Public', followers: '👥 Followers', private: '🔒 Only you' }[h.level] || ''}</span>` : ''}</header><div class="list">${h.top.map(x => `<a class="row" ${/ /.test(x.sym) ? '' : `href="#/stock/${esc(x.sym)}"`}>${/ /.test(x.sym) ? '' : logo(x.sym, 'sm')}<div class="grow sym">${esc(x.sym)}</div><div class="num muted">${x.pct.toFixed(1)}% of portfolio</div></a>`).join('')}</div></section>`;
}
/* A practice profile whose holdings are hidden from this viewer. */
function hiddenHoldingsHTML(pid, pf){
  if (!pf || !pf.holdingsHidden || pid === Store.myPid) return '';
  return `<section class="block"><header><h2>Holdings</h2></header><div class="panel empty">🔒 ${esc(Store.displayName(pid))} doesn't share holdings with you.</div></section>`;
}
function privacyAct(el, ev, busy){
  switch (el.dataset.act){
    case 'savepriv': return busy(async () => { await Store.api('setPrivacy', readPrivacy()); ui.rhold = {}; toast('Privacy saved.'); });
    case 'postaud': return busy(async () => { await Store.api('setPostAudience', { id: el.dataset.id, audience: el.dataset.k }); toast(el.dataset.k === 'private' ? 'Hidden. Only you can see it now.' : 'Updated.'); });
  }
}

/* Item 184: Verified by Pocket. Shown with the period and a past-results note; never ranked or called "best". */
function verifiedHTML(h, pid){
  const v = h && h.verified; if (!v || !v.verified) return '';
  const R = v.returns, cell = (l, x) => x == null ? '' : `<div><span>${l}</span><b class="num ${sgn(x)}">${pct(x)}</b></div>`;
  return `<section class="block"><header><h2><span class="tag blue" title="Holdings and returns come straight from their brokerage">✓ Verified by Pocket</span></h2></header><div class="panel" style="padding:16px 18px">
    <p class="small muted" style="margin:0 0 10px">${pid === Store.myPid ? 'Your' : esc(Store.displayName(pid)) + "'s"} holdings${R ? ' and returns' : ''} come straight from ${esc(v.sources.join(' and '))}, not from screenshots or self-reported numbers.</p>
    ${R && !h.hidden ? `<div class="kv">${cell('1 month', R.m1)}${cell('3 months', R.m3)}${cell('1 year', R.y1)}${cell(R.days >= 365 ? 'Since connecting' : `Since connecting (${R.days} days)`, R.all)}</div>
      <p class="hint" style="margin-top:8px">Returns from their Alpaca account's history; deposits and withdrawals aren't counted as gains. ${esc(disclosure('pastResults'))}</p>` : ''}</div></section>`;
}
