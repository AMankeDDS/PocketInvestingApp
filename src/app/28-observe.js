/* Item 206: free Observer seats. Owners and Admins share an Observer link so friends can watch a closed group
   (posts, proposals and votes, not the money) for free before deciding to join with Pro. */
function vObserve(code){
  ui.invitePrev = ui.invitePrev || {}; const P = ui.invitePrev['o:' + code];
  if (!P){ ui.invitePrev['o:' + code] = 'loading'; Store.http('GET', '/api/invite/' + encodeURIComponent(code)).then(r => { ui.invitePrev['o:' + code] = r; if (r.group) Store.inject('groups', r.group); render(); }, () => { ui.invitePrev['o:' + code] = { group: null }; render(); }); }
  if (!P || P === 'loading') return '<div class="loading" style="min-height:30vh">Opening the link…</div>';
  const g = P.group; if (!g || !P.observe) return `<div class="panel empty" style="margin-top:24px">That Observer link isn't valid anymore. Ask the person who sent it for a new one.</div>`;
  if (Store.signedIn && Store.membership(g.id)){ setTimeout(() => { location.hash = '#/group/' + g.id; }, 0); return '<div class="loading">Opening the group…</div>'; }
  const back = '#/observe/' + code;
  const cta = !Store.signedIn ? `<button class="btn" data-act="invsignup" data-k="${esc(back)}" style="width:100%">Create a free account to watch</button><p class="small" style="text-align:center;margin-top:10px">Already have an account? <button class="linkbtn" data-act="invsignin" data-k="${esc(back)}">Sign in</button></p>`
    : Store.canWrite ? `<button class="btn" data-act="observe" data-id="${esc(g.id)}" data-k="${esc(code)}" style="width:100%">Watch ${esc(g.name)} for free</button>` : '';
  return `<div style="max-width:560px;margin:0 auto"><div class="panel" style="padding:24px"><p class="small muted" style="margin:0 0 6px">You're invited to watch</p>
    <div style="display:flex;gap:12px;align-items:center">${gAvatar(g)}<h1 style="margin:0">${esc(g.name)}</h1></div>
    ${g.strategy ? `<p style="margin:12px 0 0"><b>${esc(g.strategy)}</b></p>` : ''}${g.description ? `<p class="muted" style="margin:6px 0 0">${esc(g.description)}</p>` : ''}
    <div class="kv" style="margin-top:16px"><div><span>Members</span><b>${P.members}</b></div></div>
    <ul style="margin:16px 0 0;padding-left:20px;line-height:1.6"><li>Free: read posts, see proposals and how votes go.</li><li>Observers don't vote, propose or copy trades.</li><li>Join as a full member any time with Pro.</li></ul>
    <div style="margin-top:18px">${cta}</div></div></div>`;
}
function observerSeatsHTML(g){
  if (!Store.canManage((Store.membership(g.id) || {}).role)) return '';
  const os = g.observerSeats || {}, on = os.on !== false, link = g.observerCode ? location.origin + '/o/' + g.observerCode : '';
  const n = Store.all('memberships').filter(m => m.gid === g.id && m.role === 'observer').length;
  return `<section style="margin-top:18px"><h3 style="margin:0 0 6px">Free Observer seats</h3><p class="small muted" style="margin:0 0 10px">Friends can watch ${esc(g.name)} for free with this link, even though it's ${Store.rulesOf(g).joinMode === 'invite' ? 'invite only' : 'reviewed'}. They see posts, proposals and votes, not the money. ${n} of ${os.max || 25} seats used.</p>
    ${on && link ? `<div class="field"><input class="input" id="ob-l" readonly value="${esc(link)}" data-nofocus></div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${on && link ? '<button class="btn sm" id="ob-c">Copy Observer link</button>' : ''}<button class="btn sm ghost" id="ob-o">${on ? 'Turn Observer seats off' : 'Turn Observer seats on'}</button>${on ? '<button class="btn sm ghost" id="ob-r">New link</button>' : ''}</div></section>`;
}
function wireObserverSeats(sh, g){
  const c = sh.querySelector('#ob-c'); if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(sh.querySelector('#ob-l').value); toast('Observer link copied.'); } catch (e){ sh.querySelector('#ob-l').select(); } };
  const on = (g.observerSeats || {}).on !== false;
  const o = sh.querySelector('#ob-o'); if (o) o.onclick = async () => { try { await Store.api('setObserverSeats', { gid: g.id, on: !on }); closeModal(); toast(on ? 'Observer seats turned off.' : 'Observer seats turned on.'); inviteSheet(g.id); } catch (e){ errToast(e); } };
  const r = sh.querySelector('#ob-r'); if (r) r.onclick = async () => { try { await Store.api('setObserverSeats', { gid: g.id, reset: true }); closeModal(); toast('New Observer link made. The old one stops working.'); inviteSheet(g.id); } catch (e){ errToast(e); } };
}
function observeAct(el, ev, busy){
  if (el.dataset.act === 'observe') return busy(async () => { await Store.api('join', { gid: el.dataset.id, role: 'observer', obsCode: el.dataset.k }); toast("You're observing. Join as a full member any time with Pro."); location.hash = '#/group/' + el.dataset.id; });
}

/* Item 210: send the group's activity to its Discord or Slack. */
function bridgeHTML(g){
  ui.bridge = ui.bridge || {}; const b = ui.bridge[g.id];
  if (!b){ ui.bridge[g.id] = { loading: true }; Store.http('GET', '/api/group/' + g.id + '/bridge').then(r => { ui.bridge[g.id] = r; render(); }, () => { ui.bridge[g.id] = { error: true }; render(); }); return ''; }
  if (b.loading || b.error) return '';
  const ev = b.events || {}, box = (k, l) => `<label style="display:inline-flex;gap:6px;align-items:center;margin:0 14px 8px 0"><input type="checkbox" class="br-ev" value="${k}" ${ev[k] ? 'checked' : ''}> ${l}</label>`;
  return `<section class="block"><header><h2>Discord or Slack</h2></header><div class="panel" style="padding:16px 18px">
    <p class="small muted" style="margin-top:0">Post ${esc(g.name)}'s activity to your group's Discord server or Slack channel. ${b.set ? `<b>Connected to ${b.kind === 'slack' ? 'Slack' : 'Discord'}</b>${b.sent ? `, ${b.sent} message${b.sent === 1 ? '' : 's'} sent` : ''}.` : ''}${b.lastError ? ` <span class="tag ember">Last message failed: ${esc(b.lastError)}</span>` : ''}</p>
    <div class="field"><label for="br-u">${b.set ? 'Webhook address (leave blank to keep the current one)' : 'Webhook address'}</label><input class="input" id="br-u" type="url" autocomplete="off" placeholder="https://discord.com/api/webhooks/… or https://hooks.slack.com/services/…">
      <span class="hint">Discord: Server Settings, Integrations, Webhooks, New Webhook, Copy Webhook URL. Slack: add the Incoming Webhooks app to a channel.</span></div>
    <div class="field"><label>Send</label><div>${box('trades', 'Group trades')}${box('proposals', 'Proposals and results')}${box('members', 'New members')}${box('posts', 'Group posts')}</div>
      <span class="hint">Messages include members' display names and are visible to everyone in that Discord or Slack, including people who aren't in the group.${Store.site.realMoney ? ' Real-money trades show the stock and buy or sell only.' : ''}</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="brsave" data-id="${g.id}">${b.set ? 'Save and send a test' : 'Connect and send a test'}</button>${b.set ? `<button class="btn sm ghost" data-act="broff" data-id="${g.id}">Disconnect</button>` : ''}</div></div></section>`;
}
function bridgeAct(el, ev, busy){
  const gid = el.dataset.id;
  if (el.dataset.act === 'brsave') return busy(async () => { const events = {}; document.querySelectorAll('.br-ev').forEach(c => events[c.value] = c.checked);
    const r = await Store.http('POST', '/api/group/' + gid + '/bridge', { url: document.getElementById('br-u').value, events }); ui.bridge[gid] = null;
    toast(r.sent ? `Connected. Check ${r.kind === 'slack' ? 'Slack' : 'Discord'} for the test message.` : "Saved, but the test message didn't go through. Check the address."); render(); });
  if (el.dataset.act === 'broff') return busy(async () => { await Store.http('DELETE', '/api/group/' + gid + '/bridge'); ui.bridge[gid] = null; toast('Disconnected.'); render(); });
}
