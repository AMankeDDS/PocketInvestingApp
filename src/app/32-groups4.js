/* Batch 4, groups: channels (211), discussion threads (177), polls (164), stock pitches (205), goals (207),
   branding and custom link (208), shareable performance card (178), QR codes (180), challenges (179) and
   Group Pro cost splitting. */

/* ---------- channels ---------- */
function gChannels(g){ return (g && g.channels) || []; }
function curChannel(g){ const c = (ui.gchan || {})[g.id]; return c && gChannels(g).some(x => x.id === c) ? c : ''; }
function channelChips(g, role){
  const chans = gChannels(g); if (!chans.length && !Store.canManage(role)) return '';
  const cur = curChannel(g);
  return `<nav class="exchips" aria-label="Channels" style="margin:0 0 12px;position:static">${[['', 'General']].concat(chans.map(c => [c.id, '#' + c.name + (c.announce ? ' 📣' : '')])).map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-act="gchan" data-gid="${g.id}" data-k="${esc(k)}" aria-current="${cur === k}">${esc(l)}</button>`).join('')}
    ${Store.canManage(role) && Store.canWrite ? `<button data-act="gchanedit" data-gid="${g.id}" aria-label="Edit channels">${chans.length ? '✎ Channels' : '+ Add channels'}</button>` : ''}</nav>`;
}
/* Posts in the current channel. General shows posts with no channel (or one that was removed). Thread posts live in their thread. */
function inChannel(g, p){ if (p.topic) return false; const cur = curChannel(g), known = gChannels(g).some(c => c.id === p.channel); return cur ? p.channel === cur : !known; }
function canPostHere(g, role){ const c = gChannels(g).find(x => x.id === curChannel(g)); return !(c && c.announce && !Store.canModerate(role)); }
function channelsSheet(gid){
  const g = Store.get('groups', gid); let list = gChannels(g).map(c => Object.assign({}, c));
  const draw = sh => { sh.querySelector('#ch-l').innerHTML = list.map((c, i) => `<div class="row" style="gap:8px;flex-wrap:wrap"><input class="input" data-i="${i}" data-f="name" value="${esc(c.name)}" maxlength="24" placeholder="Channel name" style="flex:1;min-width:140px" aria-label="Channel name">
      <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-i="${i}" data-f="announce" ${c.announce ? 'checked' : ''}> Announcements only</label><button class="btn sm ghost" data-rm="${i}" aria-label="Remove ${esc(c.name)}">Remove</button></div>`).join('') || '<div class="empty small">Only General for now.</div>';
    sh.querySelectorAll('[data-f]').forEach(el => el.oninput = el.onchange = () => { const c = list[+el.dataset.i]; if (el.dataset.f === 'announce') c.announce = el.checked; else c.name = el.value; });
    sh.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { list.splice(+b.dataset.rm, 1); draw(sh); }); };
  openModal(`<header><h2>Channels</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">Split a busy group's chat by topic, like Discord. General is always there. Announcement channels take posts from Owners, Admins and Moderators only. Up to 10.</p>
    <div class="list" id="ch-l"></div><button class="btn ghost sm" id="ch-add" style="margin-top:10px">+ Add a channel</button>
    <p class="hint">Removing a channel moves its posts to General.</p><button class="btn" id="ch-go" style="width:100%">Save channels</button>`, sh => {
    draw(sh);
    sh.querySelector('#ch-add').onclick = () => { if (list.length >= 10) return toast('Up to 10 channels.'); list.push({ name: '', announce: false }); draw(sh); const ins = sh.querySelectorAll('[data-f=name]'); if (ins.length) ins[ins.length - 1].focus(); };
    sh.querySelector('#ch-go').onclick = async () => { try { await Store.act('setChannels', { gid, channels: list.filter(c => c.name.trim()) }); closeModal(); toast('Channels saved.'); } catch (e){ errToast(e); } };
  });
}

/* ---------- discussion threads ---------- */
const topicPosts = (gid, topic) => Store.all('posts').filter(p => p.groupId === gid && p.topic === topic && !p.removed);
function topicLabel(gid, topic){
  const [k, v] = [topic.slice(0, topic.indexOf(':')), topic.slice(topic.indexOf(':') + 1)];
  if (k === 'sym') return '$' + v;
  if (k === 'prop'){ const p = Store.get('proposals', v); return p ? p.title : 'A proposal'; }
  if (k === 'pitch'){ const p = Store.get('pitches', v); return p ? `${esc(Store.displayName(p.pid))}'s pitch: ${p.side === 'sell' ? 'sell' : 'buy'} ${p.sym}` : 'A pitch'; }
  return 'Thread';
}
function discussLink(gid, topic, label = 'Discuss'){ const n = topicPosts(gid, topic).length; return `<a class="linkbtn small" href="#/group/${gid}/thread/${encodeURIComponent(topic)}">💬 ${label}${n ? ` (${n})` : ''}</a>`; }
function threadsStrip(g, role){
  const by = {}; Store.all('posts').filter(p => p.groupId === g.id && p.topic && !p.removed).forEach(p => { const t = by[p.topic] || (by[p.topic] = { n: 0, ts: 0 }); t.n++; t.ts = Math.max(t.ts, p.ts); });
  const list = Object.entries(by).sort((a, b) => b[1].ts - a[1].ts).slice(0, 6);
  if (!list.length && !(role && Store.canWrite)) return '';
  return `<div class="panel" style="padding:12px 14px;margin-bottom:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><b class="small">Threads</b>${role && Store.canWrite ? `<button class="linkbtn small" data-act="newthread" data-gid="${g.id}">+ Start a thread about a stock</button>` : ''}</div>
    ${list.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${list.map(([t, x]) => `<a class="tag" href="#/group/${g.id}/thread/${encodeURIComponent(t)}" style="text-decoration:none">${esc(topicLabel(g.id, t))} · ${x.n}</a>`).join('')}</div>` : '<div class="small muted" style="margin-top:4px">Talk about one stock, proposal or pitch in its own thread, so it doesn\'t get lost in the chat.</div>'}</div>`;
}
function vThread(g, role, topic){
  topic = decodeURIComponent(topic || ''); const k = topic.slice(0, topic.indexOf(':')), v = topic.slice(topic.indexOf(':') + 1);
  let top = '';
  if (k === 'sym') top = `<div class="panel" style="padding:14px 16px;display:flex;gap:12px;align-items:center">${logo(v, 'sm')}<div class="grow"><b>${esc(v)}</b> <span class="muted small">${esc((Market.MAP[v] || {}).n || '')}</span></div><b class="num">${usd(Market.price(v))}</b><a class="btn sm ghost" href="#/stock/${esc(v)}">Stock page</a></div>`;
  else if (k === 'prop'){ const p = Store.get('proposals', v); top = p ? proposalCard(p, role) : '<div class="panel empty">This proposal was removed.</div>'; }
  else if (k === 'pitch'){ const p = Store.get('pitches', v); top = p ? pitchCard(p, role, true) : '<div class="panel empty">This pitch was removed.</div>'; }
  const posts = topicPosts(g.id, topic).sort((a, b) => a.ts - b.ts), key = 't:' + g.id + ':' + topic;
  return `<p style="margin:0 0 10px"><a class="small" href="#/group/${g.id}/activity">← Back to the group chat</a></p><h2 style="margin:0 0 12px">${esc(topicLabel(g.id, topic))}</h2>${top}
    <section class="block"><header><h2>Discussion</h2><span class="small muted">${posts.length} post${posts.length === 1 ? '' : 's'}</span></header><div class="list">${posts.map(p => postCard(p)).join('') || '<div class="empty">No posts yet. Start the conversation.</div>'}
    ${role ? composer(key, 'Add to this thread', 'tpost', `data-gid="${g.id}" data-k="${esc(topic)}"`).replace(`data-mentions="${esc(key.slice(2))}"`, `data-mentions="${esc(g.id)}"`) : ''}</div></section>`;
}

/* ---------- polls ---------- */
function pollHTML(p){
  if (!p.poll) return '';
  const votes = Store.all('pollVotes').filter(v => v.postId === p.id), mine = votes.find(v => v.pid === Store.myPid), closed = Date.now() > p.poll.closesTs;
  const role = (Store.membership(p.groupId) || {}).role, can = Store.canVote(role) && !closed && Store.canWrite, show = mine || closed || !can;
  const n = p.poll.options.map((o, i) => votes.filter(v => v.opt === i).length), tot = votes.length, best = Math.max(...n);
  return `<div class="panel" style="padding:12px 14px;margin:8px 0" role="group" aria-label="Poll">${p.poll.options.map((o, i) => show
      ? `<div style="position:relative;margin:6px 0;border-radius:10px;overflow:hidden;background:var(--surface-2)"><div style="position:absolute;inset:0;width:${tot ? n[i] / tot * 100 : 0}%;background:color-mix(in srgb, var(--blue, #2563eb) 18%, transparent)"></div><div style="position:relative;display:flex;justify-content:space-between;padding:8px 10px" class="small"><span>${mine && mine.opt === i ? '✓ ' : ''}${closed && n[i] === best && tot ? '<b>' : ''}${esc(o)}${closed && n[i] === best && tot ? '</b>' : ''}</span><b class="num">${tot ? Math.round(n[i] / tot * 100) : 0}%</b></div></div>`
      : `<button class="btn ghost sm" style="width:100%;margin:5px 0;justify-content:flex-start" data-act="pollvote" data-id="${p.id}" data-k="${i}">${esc(o)}</button>`).join('')}
    <div class="small muted" style="margin-top:6px">${tot} vote${tot === 1 ? '' : 's'} · ${closed ? 'Closed' : timeLeft(p.poll.closesTs)}${mine && !closed && can ? ` · <button class="linkbtn small" data-act="pollchange" data-id="${p.id}">Change my vote</button>` : ''}. Polls don't decide anything; proposals do.</div></div>`;
}
function pollSheet(gid){
  const g = Store.get('groups', gid);
  openModal(`<header><h2>New poll</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">A quick read on what members think. Polls don't place trades or change rules; use a proposal for that.</p>
    <div class="field"><label for="pl-q">Question</label><input class="input" id="pl-q" maxlength="300" placeholder="e.g. Which sector should we look at next?"></div>
    <div class="field"><label>Choices (2 to 6)</label>${[0, 1, 2, 3, 4, 5].map(i => `<input class="input" data-opt maxlength="60" placeholder="Choice ${i + 1}${i > 1 ? ' (optional)' : ''}" style="margin-bottom:6px" aria-label="Choice ${i + 1}">`).join('')}</div>
    <div class="field"><label for="pl-d">Open for</label><select class="input" id="pl-d">${[1, 2, 3, 5, 7].map(d => `<option value="${d}" ${d === 2 ? 'selected' : ''}>${d} day${d === 1 ? '' : 's'}</option>`).join('')}</select></div>
    ${curChannel(g) ? `<p class="hint">Posts in #${esc((gChannels(g).find(c => c.id === curChannel(g)) || {}).name || '')}.</p>` : ''}
    <button class="btn" id="pl-go" style="width:100%">Post poll</button>`, sh => {
    sh.querySelector('#pl-go').onclick = async () => { const b = sh.querySelector('#pl-go'); b.disabled = true;
      try { const q = sh.querySelector('#pl-q').value.trim(); if (!q) throw Object.assign(new Error('Write the question first.'), { userFacing: true });
        await Store.post(q, gid, [], { channel: curChannel(g) || null, poll: { options: [...sh.querySelectorAll('[data-opt]')].map(i => i.value.trim()).filter(Boolean), days: +sh.querySelector('#pl-d').value } });
        closeModal(); toast('Poll posted.'); } catch (e){ b.disabled = false; errToast(e); } };
  });
}

/* ---------- stock pitches ---------- */
function pitchResult(p){
  const now = p.status === 'closed' ? p.closedPrice : Market.price(p.sym), spyNow = p.status === 'closed' ? p.closedSpy : Market.price('SPY');
  const move = now / (p.priceAt || now) - 1, spy = spyNow / (p.spyAt || spyNow) - 1;
  const ret = p.side === 'sell' ? -move : move, right = p.side === 'sell' ? move < spy : move > spy;
  const hit = p.target ? (p.side === 'sell' ? now <= p.target : now >= p.target) : false;
  return { move, spy, ret, right, hit, now };
}
function pitchCard(p, role, inThread){
  const R = pitchResult(p), mine = p.pid === Store.myPid, pr = p.proposalId && Store.get('proposals', p.proposalId), days = Math.max(0, Math.floor((Date.now() - p.ts) / 86400000));
  return `<article class="post"><div class="meta">${avatar(p.pid, 'sm')}<div class="grow">${nameLink(p.pid)} <span class="muted small">pitched ${ago(p.ts)} ago${p.status === 'closed' ? ' · closed' : ''}</span></div></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0"><span class="tag ${p.side === 'sell' ? 'ember' : 'blue'}">${p.side === 'sell' ? 'Sell' : 'Buy'}</span><a class="sym" href="#/stock/${esc(p.sym)}"><b>${esc(p.sym)}</b></a>
      <span class="small muted">at ${usd(p.priceAt)}${p.target ? ` · target ${usd(p.target)}` : ''} · ${p.months} month${p.months === 1 ? '' : 's'}</span>${R.hit ? '<span class="tag blue">Target reached</span>' : ''}</div>
    <div class="body"><b class="small">Why:</b> ${richText(p.thesis)}</div><div class="body small"><b>Risks:</b> ${richText(p.risks)}</div>
    <div class="kv small" style="margin-top:8px"><div><span>${esc(p.sym)} since${p.status === 'closed' ? ', until closed' : ''}</span><b class="${sgn(R.move)}">${pct(R.move)}</b></div><div><span>S&P 500, same time</span><b class="${sgn(R.spy)}">${pct(R.spy)}</b></div><div><span>So far</span><b>${days < 1 ? 'Too early' : R.right ? 'Ahead of the S&P' : 'Behind the S&P'}</b></div></div>
    ${p.flagged && (Store.canModerate(role) || mine) ? '<div class="small muted" style="margin-top:6px">⚑ This pitch may promise returns, which the community rules don\'t allow. Please reword it.</div>' : ''}
    <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-top:10px">${pr ? `<a class="small" href="#/group/${p.gid}/proposals">${Store.tally(pr.id).closed ? (Store.tally(pr.id).result === 'passed' ? 'The vote passed' : "The vote didn't pass") : 'Vote on it'}</a>` : ''}
      ${inThread ? '' : discussLink(p.gid, 'pitch:' + p.id)}
      ${(mine || Store.canManage(role)) && p.status !== 'closed' && Store.canWrite ? `<button class="linkbtn small" data-act="pitchclose" data-id="${p.id}">Close pitch</button>` : ''}
      ${(mine || Store.canModerate(role)) && Store.canWrite ? `<button class="linkbtn small muted" data-act="pitchdel" data-id="${p.id}">Delete</button>` : ''}</div></article>`;
}
function pitchRecords(gid){
  const by = {}; Store.all('pitches').filter(p => p.gid === gid && Date.now() - p.ts > 86400000).forEach(p => { const R = pitchResult(p), x = by[p.pid] || (by[p.pid] = { n: 0, right: 0, sum: 0, hit: 0 }); x.n++; x.sum += R.ret; if (R.right) x.right++; if (R.hit) x.hit++; });
  const rows = Object.entries(by).sort((a, b) => b[1].sum / b[1].n - a[1].sum / a[1].n);
  if (!rows.length) return '';
  return `<section class="block"><header><h2>Pitch records</h2><span class="small muted">Pitches at least a day old</span></header><div class="panel mtable"><table><thead><tr><th>Member</th><th>Pitches</th><th>Average result</th><th>Ahead of the S&P</th><th>Targets reached</th></tr></thead><tbody>
    ${rows.map(([pid, x]) => `<tr><td>${nameLink(pid)}</td><td class="num">${x.n}</td><td class="num ${sgn(x.sum / x.n)}">${pct(x.sum / x.n)}</td><td class="num">${x.right} of ${x.n}</td><td class="num">${x.hit}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">Results run from each pitch's price to today (or to when it was closed). A sell pitch counts as right when the stock does worse than the S&P 500. Practice tracking only, not a measure of skill. Past results aren't a guarantee of future results.</p></section>`;
}
function pitchesSection(g, role){
  const list = Store.all('pitches').filter(p => p.gid === g.id).sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || b.ts - a.ts);
  return `<section class="block" style="margin-top:0"><header style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>Stock pitches</h2>${Store.canVote(role) && Store.canWrite ? `<button class="btn sm" data-act="pitchnew" data-gid="${g.id}">Pitch a stock</button>` : ''}</header>
    <p class="hint" style="margin-top:0">Make the case for a stock: why, the risks and a target. The group can vote on it, and Pocket tracks how each pitch does next to the S&P 500.</p>
    <div class="list">${list.slice(0, ui.pitchAll ? 200 : 5).map(p => pitchCard(p, role)).join('') || '<div class="empty">No pitches yet.</div>'}</div>${list.length > 5 && !ui.pitchAll ? '<p style="text-align:center"><button class="btn sm ghost" data-act="pitchall">Show all pitches</button></p>' : ''}</section>${pitchRecords(g.id)}`;
}
function pitchSheet(gid){
  const g = Store.get('groups', gid), R = Store.rulesOf(g), can = Store.canPropose((Store.membership(gid) || {}).role, R) || true;
  openModal(`<header><h2>Pitch a stock to ${esc(g.name)}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="grid2"><div class="field"><label for="pi-s">Stock or ETF</label><input class="input" id="pi-s" list="pi-syms" placeholder="e.g. COST" autocomplete="off" style="text-transform:uppercase"><datalist id="pi-syms">${Market.LIST.slice(0, 400).map(x => `<option value="${x.s}">${esc(x.n)}</option>`).join('')}</datalist></div>
      <div class="field"><label for="pi-d">Pitch</label><select class="input" id="pi-d"><option value="buy">Buy</option><option value="sell">Sell</option></select></div></div>
    <div class="field"><label for="pi-t">Why (your thesis)</label><textarea class="input" id="pi-t" maxlength="800" placeholder="What the market is missing, and why now"></textarea></div>
    <div class="field"><label for="pi-r">Risks</label><textarea class="input" id="pi-r" maxlength="400" placeholder="What could go wrong"></textarea></div>
    <div class="grid2"><div class="field"><label for="pi-p">Target price (optional)</label><input class="input num" id="pi-p" inputmode="decimal" placeholder="e.g. 950"></div>
      <div class="field"><label for="pi-m">Time frame</label><select class="input" id="pi-m">${[3, 6, 12, 24].map(m => `<option value="${m}" ${m === 12 ? 'selected' : ''}>${m} months</option>`).join('')}</select></div></div>
    <label class="small" style="display:flex;gap:8px;align-items:flex-start;margin:6px 0 4px"><input type="checkbox" id="pi-v"> <span>Put it to a vote as a trade proposal${g.pooled ? '' : '. If it passes, the Lead Trader can place it and members approve their copies.'}</span></label>
    <div class="field" id="pi-pw" hidden><label for="pi-pc">Trade size</label><select class="input" id="pi-pc">${[0.02, 0.05, 0.1].map(x => `<option value="${x}" ${x === 0.05 ? 'selected' : ''}>${x * 100}% of the portfolio</option>`).join('')}</select></div>
    <p class="hint">Stick to facts and your own reasoning. Posts that promise returns break the community rules.</p>
    <button class="btn" id="pi-go" style="width:100%">Post pitch</button>`, sh => {
    sh.querySelector('#pi-v').onchange = e => { sh.querySelector('#pi-pw').hidden = !e.target.checked; };
    sh.querySelector('#pi-go').onclick = async () => { const b = sh.querySelector('#pi-go'); b.disabled = true;
      try { const s = sh.querySelector('#pi-s').value.trim().toUpperCase(); if (!Market.MAP[s]) throw Object.assign(new Error("That isn't a stock or ETF on Pocket."), { userFacing: true });
        const r = await Store.act('pitch', { gid, sym: s, side: sh.querySelector('#pi-d').value, thesis: sh.querySelector('#pi-t').value, risks: sh.querySelector('#pi-r').value, target: sh.querySelector('#pi-p').value || null, months: +sh.querySelector('#pi-m').value, vote: sh.querySelector('#pi-v').checked, pct: +sh.querySelector('#pi-pc').value });
        closeModal(); toast(r && r.proposalId ? 'Pitch posted and put to a vote.' : 'Pitch posted.'); } catch (e){ b.disabled = false; errToast(e); } };
  });
}

/* ---------- goals ---------- */
function goalNow(g){
  if (!g.goal) return null;
  if (g.goal.kind === 'members') return Store.membersOf(g.id).filter(m => m.role !== 'observer').length;
  const pf = Store.get('portfolios', g.pooled ? 'club_' + g.id : g.leadPid); return pf ? Store.portfolioValue(pf) : null;
}
function goalBar(g){
  const G = g.goal; if (!G) return ''; const now = goalNow(g); if (now == null) return '';
  const p = Math.max(0, Math.min(1, now / G.target)), fmt = v => G.kind === 'members' ? Math.round(v).toLocaleString('en-US') : usd(v, 0);
  return `<div style="max-width:62ch;margin:10px 0 0"><div class="small" style="display:flex;justify-content:space-between;gap:10px"><b>🎯 ${esc(G.label || (G.kind === 'members' ? `${fmt(G.target)} members` : `${fmt(G.target)} ${g.pooled ? 'in the club' : "in the group's portfolio"}`))}${G.by ? ` by ${new Date(G.by + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}` : ''}</b><span class="num">${fmt(now)} of ${fmt(G.target)}</span></div>
    <div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" aria-label="Goal progress" style="height:10px;border-radius:99px;background:var(--surface-2);overflow:hidden;margin-top:6px"><div style="height:100%;width:${p * 100}%;background:var(--gain, #15803d)"></div></div>
    ${G.kind === 'value' && !g.pooled ? `<div class="small muted" style="margin-top:4px">Practice value of the Lead Trader's portfolio, which the group copies.</div>` : ''}</div>`;
}
function groupGoalSheet(gid){
  const g = Store.get('groups', gid), G = g.goal || {}, valueOK = !Store.site.realMoney || g.pooled;
  openModal(`<header><h2>Group goal</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">A target everyone can see, with a progress bar on the group page.</p>
    <div class="field"><label for="go-k">Goal</label><select class="input" id="go-k">${valueOK ? `<option value="value" ${G.kind !== 'members' ? 'selected' : ''}>${g.pooled ? 'Club value' : "Group portfolio value (practice)"}</option>` : ''}<option value="members" ${G.kind === 'members' || !valueOK ? 'selected' : ''}>Number of members</option></select></div>
    <div class="grid2"><div class="field"><label for="go-t">Target</label><input class="input num" id="go-t" inputmode="numeric" value="${esc(G.target || '')}" placeholder="e.g. 25000"></div>
      <div class="field"><label for="go-b">By (optional)</label><input class="input" id="go-b" type="date" value="${esc(G.by || '')}"></div></div>
    <div class="field"><label for="go-l">Name (optional)</label><input class="input" id="go-l" maxlength="80" value="${esc(G.label || '')}" placeholder="e.g. $25K by 2028"></div>
    <button class="btn" id="go-go" style="width:100%">Save goal</button>${g.goal ? '<button class="btn ghost" id="go-rm" style="width:100%;margin-top:8px">Remove goal</button>' : ''}`, sh => {
    sh.querySelector('#go-go').onclick = async () => { try { await Store.act('setGroupGoal', { gid, kind: sh.querySelector('#go-k').value, target: Number(String(sh.querySelector('#go-t').value).replace(/[$,]/g, '')), by: sh.querySelector('#go-b').value || null, label: sh.querySelector('#go-l').value }); closeModal(); toast('Goal saved.'); } catch (e){ errToast(e); } };
    const rm = sh.querySelector('#go-rm'); if (rm) rm.onclick = async () => { try { await Store.act('setGroupGoal', { gid, clear: true }); closeModal(); toast('Goal removed.'); } catch (e){ errToast(e); } };
  });
}

/* ---------- branding and custom link ---------- */
function groupBanner(g){ return g.bannerV ? `<div style="margin:0 0 14px;border-radius:16px;overflow:hidden;aspect-ratio:3/1;background:var(--surface-2)"><img src="/api/photo/gb_${esc(g.id)}?s=big&v=${g.bannerV}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"></div>` : ''; }
function groupLinkURL(g){ return g.slug ? location.origin + '/g/' + g.slug : null; }
function brandingSection(g, role){
  if (!Store.canManage(role) || !Store.canWrite) return '';
  return `<section class="block"><header><h2>Look, link and goal</h2></header><div class="panel" style="padding:16px 18px">
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><button class="btn sm ghost" data-act="photo" data-k="group" data-gid="${g.id}">${g.photoV ? 'Change' : 'Add'} logo</button><button class="btn sm ghost" data-act="photo" data-k="banner" data-gid="${g.id}">${g.bannerV ? 'Change' : 'Add'} banner</button><button class="btn sm ghost" data-act="goaledit" data-gid="${g.id}">${g.goal ? 'Edit' : 'Set a'} goal</button></div>
    <div class="field" style="margin:0"><label for="sl-i">Custom link</label><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="small muted">${esc(location.host)}/g/</span><input class="input" id="sl-i" value="${esc(g.slug || '')}" maxlength="30" placeholder="your-club" style="flex:1;min-width:140px" autocapitalize="off"><button class="btn sm" data-act="slugsave" data-gid="${g.id}">Save</button></div>
    <span class="hint">${g.slug ? `Share <a href="${esc(groupLinkURL(g))}" target="_blank">${esc(groupLinkURL(g))}</a>. It opens the group page; joining still follows your join settings.` : 'Letters, numbers and dashes. It opens the group page; joining still follows your join settings.'}</span></div></div></section>`;
}

/* ---------- shareable performance card ---------- */
function shareCardSheet(gid){
  const g = Store.get('groups', gid), S = statsFor('group', gid);
  if (!S || S.none || !S.series || S.series.length < 2 || S.series[S.series.length - 1].t - S.series[0].t < 7 * 86400000) return toast('The group needs at least a week of trading history before it can share a results card.');
  const PER = [['1m', '1 month', 30], ['3m', '3 months', 91], ['1y', '1 year', 365], ['all', 'Since the start', 1e6]];
  openModal(`<header><h2>Share ${esc(g.name)}'s results</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="seg" style="margin-bottom:10px">${PER.map(([k, l]) => `<button data-per="${k}" class="${k === '3m' ? 'on' : ''}">${l}</button>`).join('')}</div>
    <canvas id="sc-c" width="1080" height="1350" style="width:100%;max-width:360px;display:block;margin:0 auto;border-radius:14px;box-shadow:0 2px 10px rgba(0,0,0,.12)" aria-label="Performance card preview"></canvas>
    <p class="hint">The card always shows the time period and the S&P 500 over the same days, with a past-results note. ${Store.site.realMoney ? '' : 'It says practice money.'}</p>
    <div style="display:flex;gap:8px"><button class="btn" id="sc-sh" style="flex:1">${navigator.canShare ? 'Share' : 'Download'}</button>${navigator.canShare ? '<button class="btn ghost" id="sc-dl">Download</button>' : ''}</div>`, sh => {
    const c = sh.querySelector('#sc-c'), x = c.getContext('2d'); let per = '3m';
    const draw = () => {
      const days = PER.find(p => p[0] === per)[2], end = S.series[S.series.length - 1], cut = end.t - days * 86400000;
      const pts = S.series.filter(p => p.t >= cut), first = pts[0] || S.series[0], ret = end.v / first.v - 1;
      const spy = Market.price('SPY', end.t) / Market.price('SPY', first.t) - 1, d = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      x.fillStyle = '#13233F'; x.fillRect(0, 0, 1080, 1350);
      x.fillStyle = '#E07A2E'; x.fillRect(0, 0, 1080, 14);
      x.fillStyle = '#fff'; x.font = '700 64px DM Sans, system-ui, sans-serif'; wrapText(x, g.name, 80, 170, 920, 74, 2);
      x.font = '500 34px DM Sans, system-ui, sans-serif'; x.fillStyle = '#b8c3d6'; x.fillText(`${d(first.t)} – ${d(end.t)}${Store.site.realMoney ? '' : ' · practice money'}`, 80, 330);
      x.font = '800 190px DM Sans, system-ui, sans-serif'; x.fillStyle = ret >= 0 ? '#4ade80' : '#f87171'; x.fillText(pct(ret, 1), 80, 540);
      x.font = '500 40px DM Sans, system-ui, sans-serif'; x.fillStyle = '#dbe2ee'; x.fillText(`S&P 500 over the same days: ${pct(spy, 1)}`, 80, 620);
      /* line chart */
      const vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), X = i => 80 + i / Math.max(1, pts.length - 1) * 920, Y = v => 1060 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * 330;
      x.strokeStyle = ret >= 0 ? '#4ade80' : '#f87171'; x.lineWidth = 7; x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(X(i), Y(p.v)) : x.moveTo(X(i), Y(p.v))); x.stroke();
      x.font = '500 28px DM Sans, system-ui, sans-serif'; x.fillStyle = '#b8c3d6';
      wrapText(x, (Store.site.realMoney ? '' : "The Lead Trader's practice portfolio, which the group copies. ") + "Past results aren't a guarantee of future results. Not investment advice.", 80, 1160, 920, 38, 3);
      x.font = '700 36px DM Sans, system-ui, sans-serif'; x.fillStyle = '#fff'; x.fillText('Pocket Investing · ' + (groupLinkURL(g) || location.host).replace(/^https?:\/\//, ''), 80, 1290);
    };
    sh.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { per = b.dataset.per; sh.querySelectorAll('[data-per]').forEach(o => o.classList.toggle('on', o === b)); draw(); });
    const blob = () => new Promise(r => c.toBlob(r, 'image/png')), name = g.name.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '-results.png';
    const dl = async () => { const b = await blob(), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
    sh.querySelector('#sc-sh').onclick = async () => { if (!navigator.canShare) return dl(); const f = new File([await blob()], name, { type: 'image/png' }); if (navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: g.name }); } catch (e){} } else dl(); };
    const d2 = sh.querySelector('#sc-dl'); if (d2) d2.onclick = dl;
    draw();
  });
}
function wrapText(x, text, X, Y, w, lh, max){ const words = String(text).split(' '); let line = '', n = 0; for (const wd of words){ const t = line ? line + ' ' + wd : wd; if (x.measureText(t).width > w && line){ x.fillText(line, X, Y + n * lh); n++; line = wd; if (n >= max) return; } else line = t; } if (line && n < max) x.fillText(line, X, Y + n * lh); }

/* ---------- QR codes ---------- */
function qrHTML(url, label){ return `<div style="text-align:center;margin-top:14px"><img src="/api/qr.svg?u=${encodeURIComponent(url)}" alt="QR code for ${esc(label)}" width="180" height="180" style="background:#fff;border-radius:12px;padding:6px;border:1px solid var(--line)"><div class="small muted">Scan to open ${esc(label)}. Good for meetings and flyers.</div></div>`; }

/* ---------- challenges ---------- */
const CH_STATUS = { pending: 'Waiting for an answer', voting: 'Waiting on a vote', active: 'On now', done: 'Finished', declined: 'Declined', expired: 'Expired', withdrawn: 'Withdrawn' };
const chPfId = (cid, gid) => 'ch_' + cid + '_' + gid;
function chRet(c, gid){ const pf = Store.get('portfolios', chPfId(c.id, gid)); if (c.results && c.results[gid] != null) return c.results[gid]; return pf ? Store.portfolioValue(pf) / c.cash - 1 : 0; }
function challengesFor(gid){ return Store.all('challenges').filter(c => c.fromGid === gid || c.toGid === gid).sort((a, b) => b.createdTs - a.createdTs); }
function challengeRow(c, gid){
  const other = Store.get('groups', c.fromGid === gid ? c.toGid : c.fromGid), live = c.status === 'active';
  return `<a class="row" href="#/challenge/${c.id}">${gAvatar(other, 32)}<div class="grow"><b>vs ${esc(other ? other.name : 'a group')}</b><div class="small muted">${CH_STATUS[c.status] || c.status}${live ? ' · ends ' + new Date(c.endTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}${c.status === 'pending' && c.toGid === gid ? ' · they challenged you' : ''}</div></div>
    ${live || c.status === 'done' ? `<span class="num small">${pct(chRet(c, gid))} vs ${pct(chRet(c, other ? other.id : ''))}</span>` : ''}${c.status === 'done' ? (c.winner === gid ? ' <span class="tag blue">Won</span>' : c.winner ? ' <span class="tag">Lost</span>' : ' <span class="tag">Tie</span>') : ''}</a>`;
}
function challengesSection(g, role){
  if (Store.site.realMoney || !feat('challenges')) return '';
  const list = challengesFor(g.id), mg = Store.canManage(role) && Store.canWrite;
  if (!list.length && !mg) return '';
  return `<section class="block" style="margin-top:0"><header style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>Challenges</h2>${mg ? `<button class="btn sm" data-act="chnew" data-gid="${g.id}">Challenge a group</button>` : ''}</header>
    <div class="list">${list.slice(0, 8).map(c => challengeRow(c, g.id)).join('') || '<div class="empty small">Take on another group with practice money: same starting cash, best return wins. No prizes.</div>'}</div></section>`;
}
function challengeSheet(gid){
  const g = Store.get('groups', gid), others = Store.all('groups').filter(x => x.id !== gid && !Store.rulesOf(x).hidden).sort((a, b) => a.name.localeCompare(b.name));
  openModal(`<header><h2>Challenge another group</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">Each group gets the same practice cash in a separate challenge portfolio, traded by its Owner, Admins and Lead Trader. Best return at the end wins. Practice money only, no prizes.</p>
    <div class="field"><label for="cg-g">Group</label><input class="input" id="cg-g" list="cg-list" placeholder="Start typing a group name" autocomplete="off"><datalist id="cg-list">${others.map(x => `<option value="${esc(x.name)}"></option>`).join('')}</datalist></div>
    <div class="grid2"><div class="field"><label for="cg-w">Length</label><select class="input" id="cg-w">${[[1, '1 week'], [2, '2 weeks'], [4, '4 weeks'], [8, '8 weeks'], [12, '12 weeks']].map(([v, t]) => `<option value="${v}" ${v === 4 ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label for="cg-c">Practice cash each</label><select class="input" id="cg-c"><option value="1000">$1,000</option><option value="10000" selected>$10,000</option><option value="100000">$100,000</option></select></div></div>
    <p class="hint">Their Owner or an Admin accepts, declines or puts it to a group vote. If nobody answers in 7 days, it expires.</p>
    <button class="btn" id="cg-go" style="width:100%">Send challenge</button>`, sh => {
    sh.querySelector('#cg-go').onclick = async () => { const name = sh.querySelector('#cg-g').value.trim().toLowerCase(), to = others.find(x => x.name.toLowerCase() === name);
      if (!to) return toast('Pick a group from the list.');
      try { const r = await Store.act('challenge', { fromGid: gid, toGid: to.id, weeks: +sh.querySelector('#cg-w').value, cash: +sh.querySelector('#cg-c').value }); closeModal(); location.hash = '#/challenge/' + r.id; toast(`Challenge sent to ${to.name}.`); } catch (e){ errToast(e); } };
  });
}
function vChallenge(cid){
  const c = Store.get('challenges', cid); if (!c) return `<div class="panel empty" style="margin-top:24px">Challenge not found. Only members of the two groups can see it.</div>`;
  const A = Store.get('groups', c.fromGid) || { id: c.fromGid, name: 'A group' }, B = Store.get('groups', c.toGid) || { id: c.toGid, name: 'A group' };
  const roleA = (Store.membership(A.id) || {}).role, roleB = (Store.membership(B.id) || {}).role, live = c.status === 'active';
  const side = (g, role) => { const pf = Store.get('portfolios', chPfId(c.id, g.id)), r = chRet(c, g.id);
    return `<div class="panel" style="padding:16px 18px;flex:1;min-width:260px"><div style="display:flex;gap:10px;align-items:center">${gAvatar(g, 36)}<a href="#/group/${g.id}"><b>${esc(g.name)}</b></a>${c.winner === g.id ? '<span class="tag blue">Winner</span>' : ''}</div>
      ${live || c.status === 'done' ? `<div style="font-size:34px;font-weight:800;margin:10px 0" class="num ${sgn(r)}">${pct(r)}</div>
      <div class="list">${pf ? Object.entries(pf.positions || {}).map(([s, p]) => `<div class="row">${logo(s, 'sm')}<div class="grow"><b>${s}</b></div><span class="num small">${usd(p.shares * Market.price(s))}</span>${live && Store.canTradeFor(role) && Store.canWrite ? `<button class="btn sm ghost" data-act="chsell" data-id="${c.id}" data-gid="${g.id}" data-k="${s}">Sell</button>` : ''}</div>`).join('') || '<div class="empty small">Nothing bought yet.</div>' : ''}</div>
      ${pf ? `<div class="small muted" style="margin-top:6px">${usd(Store.portfolioValue(pf))} total · ${usd(pf.cash)} cash</div>` : ''}
      ${live && Store.canTradeFor(role) && Store.canWrite ? `<button class="btn" data-act="chtrade" data-id="${c.id}" data-gid="${g.id}" style="margin-top:10px;width:100%">Trade for ${esc(g.name)}</button>` : ''}` : ''}</div>`; };
  const ans = c.status === 'pending' && Store.canManage(roleB) && Store.canWrite ? `<div class="banner ember" style="margin-bottom:14px;flex-wrap:wrap;gap:8px"><div style="flex:1;min-width:200px"><b>${esc(A.name)} challenged ${esc(B.name)}</b><div class="small">Expires ${new Date(c.expiresTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} if nobody answers.</div></div>
      <button class="btn sm" data-act="chans" data-id="${c.id}" data-k="accept">Accept</button><button class="btn sm ghost" data-act="chans" data-id="${c.id}" data-k="vote">Put it to a vote</button><button class="btn sm ghost" data-act="chans" data-id="${c.id}" data-k="decline">Decline</button></div>` : '';
  const pr = c.proposalId && Store.get('proposals', c.proposalId);
  return `<div class="pagehead"><div>${backLink('#/group/' + (roleA ? A.id : B.id) + '/performance', 'Group')}<h1 style="margin-top:6px">${esc(A.name)} vs ${esc(B.name)}</h1>
    <p class="muted">${CH_STATUS[c.status] || c.status} · ${c.weeks} week${c.weeks === 1 ? '' : 's'} · ${usd(c.cash, 0)} in practice money each${live ? ' · ends ' + new Date(c.endTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}</p></div></div>
    ${ans}${c.status === 'voting' && pr ? `<div class="banner" style="margin-bottom:14px"><div style="flex:1">${esc(B.name)} is voting on this challenge. ${roleB ? `<a href="#/group/${B.id}/proposals">Vote</a>` : 'It starts if the vote passes.'}</div></div>` : ''}
    ${['pending', 'voting'].includes(c.status) && Store.canManage(roleA) && Store.canWrite ? `<p><button class="btn sm ghost" data-act="chcancel" data-id="${c.id}">Withdraw challenge</button></p>` : ''}
    ${c.status === 'done' ? `<div class="banner ${c.winner ? 'ember' : ''}" style="margin-bottom:14px"><b>${c.winner ? '🏆 ' + esc((c.winner === A.id ? A : B).name) + ' won' : 'It ended in a tie'}</b></div>` : ''}
    <div style="display:flex;gap:14px;flex-wrap:wrap">${side(A, roleA)}${side(B, roleB)}</div>
    <p class="hint">${esc(disclosure('practice'))} Challenges are for fun: no entry fees and no prizes.</p>`;
}
function challengeTradeSheet(cid, gid, sym, sd){
  const c = Store.get('challenges', cid), g = Store.get('groups', gid), pf = Store.get('portfolios', chPfId(cid, gid)) || {};
  openModal(`<header><h2>${sd === 'sell' ? 'Sell' : 'Buy'} for ${esc(g.name)}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="field"><label for="ct-s">Stock or ETF</label><input class="input" id="ct-s" list="ct-syms" value="${esc(sym || '')}" placeholder="e.g. AAPL" autocomplete="off" ${sd === 'sell' ? 'readonly' : ''}><datalist id="ct-syms">${Market.LIST.slice(0, 400).map(x => `<option value="${x.s}">${esc(x.n)}</option>`).join('')}</datalist></div>
    ${sd === 'sell' ? `<p class="muted">Sell all ${shs(((pf.positions || {})[sym] || {}).shares || 0)} shares.</p>` : `<div class="field"><label for="ct-a">Amount in dollars</label><input class="input num" id="ct-a" inputmode="decimal" value="${Math.round(c.cash / 10)}"><span class="hint">Challenge cash: ${usd(pf.cash || 0)}</span></div>`}
    <button class="btn" id="ct-go" style="width:100%">${sd === 'sell' ? 'Sell' : 'Buy'}</button>`, sh => {
    sh.querySelector('#ct-go').onclick = async () => { const b = sh.querySelector('#ct-go'); b.disabled = true;
      try { const s = sh.querySelector('#ct-s').value.trim().toUpperCase(); if (!Market.MAP[s]) throw Object.assign(new Error("That isn't a stock or ETF on Pocket."), { userFacing: true });
        const t = await Store.act('challengeTrade', sd === 'sell' ? { cid, gid, sym: s, side: 'sell', all: true } : { cid, gid, sym: s, side: 'buy', dollars: Number(sh.querySelector('#ct-a').value) });
        closeModal(); toast(`${sd === 'sell' ? 'Sold' : 'Bought'} ${shs(t.shares)} ${s} for ${g.name}.`); } catch (e){ b.disabled = false; errToast(e); } };
  });
}

/* ---------- Group Pro cost splitting ---------- */
function splitLoad(gid){ ui.split = ui.split || {}; if (!ui.split[gid]){ ui.split[gid] = 'loading'; Store.http('GET', '/api/billing/split/' + gid).then(r => { ui.split[gid] = r; render(); }, e => { ui.split[gid] = { error: e.message }; render(); }); } return ui.split[gid] === 'loading' ? null : ui.split[gid]; }
function splitOwnerHTML(g){
  if (!billingOn() || g.groupProSource !== 'stripe' || !g.groupPro) return '';
  const S = splitLoad(g.id); if (!S) return '<div class="loading" style="min-height:60px">Loading…</div>'; if (S.error) return '';
  const full = Store.membersOf(g.id).filter(m => m.role !== 'observer').length, price = Number((Store.billing.prices || {})[(g.groupTier || 'small') + 'Month']) || 19.99;
  const even = Math.max(S.min, Math.ceil(price / Math.max(1, full) * 100) / 100), sp = S.split || {};
  return `<div class="panel" style="padding:18px 20px;margin-top:14px"><h2>Split the cost</h2>
    <p class="muted" style="margin:6px 0 10px">Members can chip in a monthly share with their own card. Each payment comes off your next Group Pro bill. You're still responsible for the full price, so you cover whatever members don't.</p>
    <label class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="sp-on" ${sp.on ? 'checked' : ''}> Let members chip in</label>
    <div class="field" style="margin-top:10px"><label for="sp-a">Share per member, each month</label><div style="display:flex;gap:8px;align-items:center"><span>$</span><input class="input num" id="sp-a" inputmode="decimal" value="${(sp.share || even).toFixed(2)}" style="max-width:120px"><button class="btn sm" data-act="splitsave" data-gid="${g.id}">Save</button></div>
      <span class="hint">At least $${S.min}. Split evenly across ${full} full member${full === 1 ? '' : 's'}, that's about $${even.toFixed(2)}. Raising it stops current shares at the end of their period and asks members to chip in again; lowering it applies from their next payment.</span></div>
    ${sp.on ? `<div class="est"><span>Chipping in now</span><b class="num">${(S.payers || []).filter(p => !p.stopping).length}</b></div><div class="est"><span>Credited to you in the last month</span><b class="num">${usd(S.credited || 0)}</b></div>
      ${(S.payers || []).length ? `<div class="list">${S.payers.map(p => `<div class="row"><div class="grow small">${esc(p.name)}</div><span class="small muted">${p.stopping ? 'Stopping at period end' : p.status === 'trialing' ? 'Starts after your trial' : p.status === 'past_due' ? 'Payment failed' : 'Active'}</span></div>`).join('')}</div>` : ''}` : ''}</div>`;
}
function splitMemberHTML(g, role){
  if (!billingOn() || !g.split || !g.split.on || !role || role === 'observer' || role === 'owner' || !Store.canWrite) return '';
  const me = Store.membership(g.id) || {};
  return me.chipIn ? `<div class="banner" style="margin-bottom:14px"><div style="flex:1"><b>You're chipping in ${usd(g.split.share)} a month for Group Pro</b><div class="small">It comes off the Owner's bill. Manage your card under Profile, Plan.</div></div><button class="btn sm ghost" data-act="splitleave" data-gid="${g.id}">Stop</button></div>`
    : `<div class="banner" style="margin-bottom:14px"><div style="flex:1"><b>Help pay for Group Pro</b><div class="small">The Owner is splitting the cost. Chip in ${usd(g.split.share)} a month; it comes off their bill. Optional, and you can stop any time.</div></div><button class="btn sm" data-act="splitjoin" data-gid="${g.id}">Chip in</button></div>`;
}

/* ---------- actions ---------- */
function groups4Act(el, ev, busy){
  const gid = el.dataset.gid, id = el.dataset.id;
  switch (el.dataset.act){
    case 'gchan': ui.gchan = ui.gchan || {}; ui.gchan[gid] = el.dataset.k; return render();
    case 'gchanedit': return channelsSheet(gid);
    case 'gpoll': return pollSheet(gid);
    case 'pollvote': return busy(async () => { await Store.act('pollVote', { postId: id, opt: +el.dataset.k }); });
    case 'pollchange': ui.pollChange = id; return busy(async () => { const p = Store.get('posts', id); const opt = await pickOption(p.poll.options); if (opt != null) await Store.act('pollVote', { postId: id, opt }); });
    case 'tpost': return busy(async () => { const k = 't:' + gid + ':' + el.dataset.k; const r = await Store.post(ui.drafts[k], gid, mentionsFor(k, ui.drafts[k]), { topic: el.dataset.k }); ui.drafts[k] = ''; clearMentions(k); if (r && r.flagged) toast(FLAG_NOTE); });
    case 'newthread': { const s = (prompt('Which stock? (e.g. AAPL)') || '').trim().toUpperCase().replace(/^\$/, ''); if (!s) return; if (!Market.MAP[s]) return toast("That isn't a stock or ETF on Pocket."); location.hash = '#/group/' + gid + '/thread/' + encodeURIComponent('sym:' + s); return; }
    case 'pitchnew': return pitchSheet(gid);
    case 'pitchall': ui.pitchAll = true; return render();
    case 'pitchclose': if (!confirm('Close this pitch? Its result is locked at today\'s price.')) return; return busy(async () => { await Store.act('closePitch', { id }); toast('Pitch closed.'); });
    case 'pitchdel': if (!confirm('Delete this pitch? Its vote, if any, is canceled.')) return; return busy(async () => { await Store.act('deletePitch', { id }); toast('Pitch deleted.'); });
    case 'goaledit': return groupGoalSheet(gid);
    case 'slugsave': return busy(async () => { const v = (document.getElementById('sl-i') || {}).value || ''; const r = await Store.act('setGroupSlug', { gid, slug: v }); toast(r ? 'Link saved.' : 'Custom link removed.'); });
    case 'sharecard': return shareCardSheet(gid);
    case 'chnew': return challengeSheet(gid);
    case 'chans': { const k = el.dataset.k; if (k === 'decline' && !confirm('Decline this challenge?')) return; return busy(async () => { await Store.act('answerChallenge', { id, answer: k }); toast(k === 'accept' ? 'Challenge on! Good luck.' : k === 'vote' ? 'Members can vote on it now.' : 'Challenge declined.'); }); }
    case 'chcancel': if (!confirm('Withdraw this challenge?')) return; return busy(async () => { await Store.act('cancelChallenge', { id }); toast('Challenge withdrawn.'); });
    case 'chtrade': return challengeTradeSheet(id, gid, '', 'buy');
    case 'chsell': return challengeTradeSheet(id, gid, el.dataset.k, 'sell');
    case 'splitsave': return busy(async () => { const r = await Store.http('POST', '/api/billing/split', { gid, on: document.getElementById('sp-on').checked, share: Number(document.getElementById('sp-a').value) }); ui.split = {}; toast(r.on ? `Members can chip in $${r.share.toFixed(2)} a month.` : 'Splitting is off.' + (r.stopped ? ` ${r.stopped} share${r.stopped === 1 ? '' : 's'} stop at the end of the period.` : '')); });
    case 'splitjoin': return busy(async () => { const r = await Store.http('POST', '/api/billing/split/join', { gid }); if (r.url) location.href = r.url; });
    case 'splitleave': if (!confirm('Stop chipping in? Your share stops at the end of this period.')) return; return busy(async () => { await Store.http('POST', '/api/billing/split/leave', { gid }); ui.split = {}; toast('Your share stops at the end of this period.'); });
  }
}
function pickOption(opts){
  return new Promise(res => { let done = false;
    openModal(`<header><h2>Change your vote</h2><button class="x" data-close aria-label="Close">×</button></header>${opts.map((o, i) => `<button class="btn ghost" data-o="${i}" style="width:100%;margin:5px 0;justify-content:flex-start">${esc(o)}</button>`).join('')}`, sh => {
      sh.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { done = true; closeModal(); res(+b.dataset.o); }); });
    setTimeout(function w(){ if (!done && !document.querySelector('#modal [data-o]')) return res(null); if (!done) setTimeout(w, 400); }, 400);
  });
}
