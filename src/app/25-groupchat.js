/* Items 173 and 174: group posts work like a chat app.
   - Unread counts per group (in the groups list and on the Groups tab) and on the app icon where supported.
   - A notification opens the exact post.
   - On iPhone, a nudge to add Pocket to the Home Screen, which web push needs there.
   - Moderators can pin a post and pause a member's posting. */
function gSeenMap(){ try { return JSON.parse(localStorage.getItem('pi_gseen') || '{}') || {}; } catch (e){ return {}; } }
function markGroupSeen(gid){
  const m = gSeenMap(), had = groupUnread(gid); m[gid] = Date.now();
  try { localStorage.setItem('pi_gseen', JSON.stringify(m)); } catch (e){}
  if (had){ renderNav(); Store.http('POST', '/api/push/seen', { gid }).catch(() => {}); }
}
function groupUnread(gid){
  if (!Store.signedIn || !Store.membership(gid)) return 0;
  const m = gSeenMap(), my = Store.membership(gid), since = m[gid] || my.joinedTs || 0;
  return Store.all('posts').filter(p => p.groupId === gid && p.ts > since && p.pid !== Store.myPid && !p.system && !iBlocked(p.pid)).length;
}
function groupUnreadTotal(){ if (!Store.signedIn || !Store.ready) return 0; return Store.myGroups().reduce((t, g) => t + groupUnread(g.id), 0); }
let lastBadge = -1;
function appBadge(n){
  if (n === lastBadge) return; lastBadge = n;
  try { if (navigator.setAppBadge){ if (n > 0) navigator.setAppBadge(n).catch(() => {}); else navigator.clearAppBadge().catch(() => {}); } } catch (e){}
}
/* After a group screen draws: count it as read, and jump to a post the member came for. */
function afterGroupRender(r){
  if (r.name !== 'group' || !r.a) return;
  if ((!r.b || r.b === 'activity') && Store.membership(r.a)) setTimeout(() => markGroupSeen(r.a), 600);
  if (r.c && ui.jumpedTo !== r.c){
    const el = document.getElementById('post-' + r.c);
    if (el){ ui.jumpedTo = r.c; el.classList.add('fresh'); el.scrollIntoView({ block: 'center' }); }
    else if (!Store.get('posts', r.c)) ui.jumpedTo = r.c; /* deleted, or not loaded: nothing to jump to */
  }
}
/* iPhone only gets web push from the Home Screen app. */
function homeScreenNudge(){
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent || ''), standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  let off = false; try { off = localStorage.getItem('pi_a2hs_off') === '1'; } catch (e){}
  if (!ios || standalone || off) return '';
  return `<div class="banner" style="margin-bottom:14px"><div style="flex:1"><b>Get group alerts on your iPhone</b><div class="small">Tap Share, then Add to Home Screen. Open Pocket from your Home Screen and turn on notifications in Settings.</div></div><button class="btn sm ghost" data-act="a2hsoff">Not now</button></div>`;
}
function modIn(gid){ const m = gid && Store.membership(gid); return !!(m && Store.canModerate(m.role)) && Store.canWrite; }
function pinnedPostHTML(g, role){
  const p = g.pinnedPostId && Store.get('posts', g.pinnedPostId); if (!p) return '';
  return `<section style="margin-bottom:14px"><div class="small muted" style="margin:0 0 6px"><b>📌 Pinned post</b>${g.pinnedPostBy ? ' by ' + esc(Store.displayName(g.pinnedPostBy)) : ''}${modIn(g.id) ? ` · <button class="linkbtn small" data-act="pinpost" data-gid="${g.id}" data-id="">Unpin</button>` : ''}</div>${postCard(p)}</section>`;
}
/* Extra buttons on a group post for moderators. */
function modButtons(p){
  if (!p.groupId || !modIn(p.groupId) || p.system) return '';
  const g = Store.get('groups', p.groupId) || {}, pinned = g.pinnedPostId === p.id, m = Store.membership(p.groupId);
  const target = Store.get('memberships', p.groupId + '__' + p.pid), canMute = p.pid !== Store.myPid && target && target.role !== 'owner' && !(['admin', 'moderator'].includes(target.role) && m.role !== 'owner');
  return `<button data-act="pinpost" data-gid="${p.groupId}" data-id="${pinned ? '' : p.id}">${pinned ? 'Unpin' : 'Pin'}</button>${canMute ? `<button data-act="gmute" data-gid="${p.groupId}" data-pid="${p.pid}">${target.mutedUntil > Date.now() ? 'Unmute' : 'Mute'}</button>` : ''}`;
}
function muteSheet(gid, pid){
  const t = Store.get('memberships', gid + '__' + pid) || {};
  if (t.mutedUntil > Date.now()) return Store.api('muteInGroup', { gid, pid, days: 0 }).then(() => toast(Store.displayName(pid) + ' can post again.'), errToast);
  openModal(`<header><h2>Pause ${esc(Store.displayName(pid))}'s posting</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">They can still read the group, vote and approve trades. They'll get a notice saying posting is paused and until when.</p>
    <div class="seg" id="mu-d">${[[1, '1 day'], [3, '3 days'], [7, '7 days'], [30, '30 days']].map(([d, l], i) => `<button type="button" data-k="${d}" class="${i === 1 ? 'on' : ''}">${l}</button>`).join('')}</div>
    <button class="btn" id="mu-go" style="width:100%;margin-top:14px">Pause posting</button>`, sh => {
    let days = 3; sh.querySelector('#mu-d').onclick = e => { const b = e.target.closest('button'); if (!b) return; days = +b.dataset.k; sh.querySelectorAll('#mu-d button').forEach(x => x.classList.toggle('on', x === b)); };
    sh.querySelector('#mu-go').onclick = async () => { try { await Store.api('muteInGroup', { gid, pid, days }); closeModal(); toast(`Posting paused for ${days} day${days === 1 ? '' : 's'}.`); } catch (e){ errToast(e); } };
  });
}
function chatAct(el, ev, busy){
  switch (el.dataset.act){
    case 'a2hsoff': try { localStorage.setItem('pi_a2hs_off', '1'); } catch (e){} return render();
    case 'pinpost': return busy(async () => { await Store.api('pinPost', { gid: el.dataset.gid, postId: el.dataset.id || null }); toast(el.dataset.id ? 'Pinned to the top of the group.' : 'Unpinned.'); });
    case 'gmute': return muteSheet(el.dataset.gid, el.dataset.pid);
  }
}
const FLAG_NOTE = "Posted. Promising returns (like \u201cguaranteed\u201d or \u201ccan\u2019t lose\u201d) breaks the community rules, so moderators were asked to review it.";
