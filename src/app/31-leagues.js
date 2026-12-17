/* Item 186: fantasy investing leagues. Practice money only, no prizes. */
const lgPid = (lid, pid) => 'lg_' + lid + '_' + pid;
function leagueStandings(l){
  return Store.all('leagueMembers').filter(m => m.lid === l.id).map(m => { const pf = Store.get('portfolios', lgPid(l.id, m.pid)); const v = pf ? Store.portfolioValue(pf) : l.cash;
    return { pid: m.pid, value: v, ret: v / (l.cash || 1) - 1, n: pf ? Object.keys(pf.positions || {}).length : 0 }; }).sort((a, b) => b.ret - a.ret);
}
function vLeagues(){
  if (Store.site.realMoney) return `<div class="panel empty" style="margin-top:24px">Leagues use practice money, so they live in Pocket Practice, <a href="https://app.pocketinvesting.com/#/leagues">app.pocketinvesting.com</a>.</div>`;
  const mine = Store.all('leagues').filter(l => Store.get('leagueMembers', l.id + '__' + Store.myPid)).sort((a, b) => b.createdTs - a.createdTs);
  return `<div class="pagehead"><div><h1>Leagues${earlyTag('leagues')}</h1><p class="muted">Compete with friends using practice money. Everyone starts with the same cash; best return when the league ends wins bragging rights. No prizes, nothing real at stake.</p></div></div>
    ${Store.signedIn && Store.canWrite ? `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px"><button class="btn" data-act="lgnew">Start a league</button><button class="btn ghost" data-act="lgjoin">Join with a code</button></div>` : ''}
    ${mine.length ? `<section class="block"><header><h2>Your leagues</h2></header><div class="list">${mine.map(l => { const S = leagueStandings(l), me = S.findIndex(x => x.pid === Store.myPid), live = l.endTs > Date.now();
      return `<a class="row" href="#/league/${l.id}"><div class="grow"><b>${esc(l.name)}</b><div class="small muted">${S.length} player${S.length === 1 ? '' : 's'} · ${live ? 'ends ' + new Date(l.endTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'ended'}</div></div><div class="small">${me >= 0 ? `You're #${me + 1}` : ''}</div></a>`; }).join('')}</div></section>`
      : '<div class="panel empty">No leagues yet. Start one and send the code to friends.</div>'}`;
}
function vLeague(id){
  const l = Store.get('leagues', id); if (!l) return `<div class="panel empty" style="margin-top:24px">League not found. Ask for the code and join it from Leagues.</div>`;
  const S = leagueStandings(l), mineM = Store.get('leagueMembers', id + '__' + Store.myPid), live = l.endTs > Date.now(), pf = Store.get('portfolios', lgPid(id, Store.myPid));
  const week = Math.min(l.weeks, Math.floor((Math.min(Date.now(), l.endTs) - l.startTs) / (7 * 86400000)) + 1);
  return `<div class="pagehead"><div>${backLink('#/leagues', 'Leagues')}<h1 style="margin-top:6px">${esc(l.name)}</h1><p class="muted">${live ? `Week ${week} of ${l.weeks}` : `Ended ${new Date(l.endTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`} · everyone started with ${usd(l.cash, 0)} in practice money</p></div></div>
    ${!live && S.length ? `<div class="banner ember" style="margin-bottom:14px"><b>🏆 ${esc(Store.displayName(S[0].pid))} won with ${pct(S[0].ret)}</b></div>` : ''}
    ${mineM && live && Store.canWrite ? `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><button class="btn" data-act="lgtrade" data-id="${id}">Trade in this league</button>${l.ownerPid === Store.myPid ? `<button class="btn ghost" data-act="lgcode" data-k="${esc(l.code)}">Invite: code ${esc(l.code)}</button>` : ''}</div>` : ''}
    <section class="block"><header><h2>Standings</h2></header><div class="list">${S.map((x, i) => `<a class="row" href="#/u/${esc(x.pid)}"><b style="width:28px">${i + 1}</b>${avatar(x.pid, 'sm')}<div class="grow">${esc(Store.displayName(x.pid))}${x.pid === Store.myPid ? ' <span class="tag">You</span>' : ''}<div class="small muted">${x.n} holding${x.n === 1 ? '' : 's'}</div></div><b class="num ${sgn(x.ret)}">${pct(x.ret)}</b></a>`).join('')}</div></section>
    ${pf ? `<section class="block"><header><h2>Your league portfolio</h2><span class="small muted">${usd(Store.portfolioValue(pf))} · ${usd(pf.cash)} cash</span></header><div class="list">${Object.entries(pf.positions || {}).map(([s, p]) => `<div class="row">${logo(s, 'sm')}<div class="grow"><b>${s}</b> <span class="small muted">${shs(p.shares)} shares</span></div><b class="num">${usd(p.shares * Market.price(s))}</b>${live && Store.canWrite ? `<button class="btn sm ghost" data-act="lgsell" data-id="${id}" data-k="${s}">Sell</button>` : ''}</div>`).join('') || '<div class="empty">Nothing bought yet.</div>'}</div></section>` : ''}
    <p class="hint">${esc(disclosure('practice'))} Leagues are for fun: no entry fees and no prizes.</p>`;
}
function leagueTradeSheet(lid, sym, side){
  const l = Store.get('leagues', lid), pf = Store.get('portfolios', lgPid(lid, Store.myPid)) || {};
  openModal(`<header><h2>${side === 'sell' ? 'Sell' : 'Buy'} in ${esc(l.name)}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="field"><label for="lg-s">Stock or ETF</label><input class="input" id="lg-s" list="lg-syms" value="${esc(sym || '')}" placeholder="e.g. AAPL" autocomplete="off" ${side === 'sell' ? 'readonly' : ''}><datalist id="lg-syms">${Market.LIST.slice(0, 400).map(x => `<option value="${x.s}">${esc(x.n)}</option>`).join('')}</datalist></div>
    ${side === 'sell' ? `<p class="muted">Sell all ${shs(((pf.positions || {})[sym] || {}).shares || 0)} shares.</p>` : `<div class="field"><label for="lg-a">Amount in dollars</label><input class="input num" id="lg-a" inputmode="decimal" value="1000"><span class="hint">League cash: ${usd(pf.cash || 0)}</span></div>`}
    <button class="btn" id="lg-go" style="width:100%">${side === 'sell' ? 'Sell' : 'Buy'}</button>`, sh => {
    sh.querySelector('#lg-go').onclick = async () => { const b = sh.querySelector('#lg-go'); b.disabled = true;
      try { const s = sh.querySelector('#lg-s').value.trim().toUpperCase(); if (!Market.MAP[s]) throw Object.assign(new Error("That isn't a stock or ETF on Pocket."), { userFacing: true });
        const t = await Store.api('leagueTrade', side === 'sell' ? { lid, sym: s, side: 'sell', all: true } : { lid, sym: s, side: 'buy', dollars: Number(sh.querySelector('#lg-a').value) });
        closeModal(); toast(`${side === 'sell' ? 'Sold' : 'Bought'} ${shs(t.shares)} ${s} in ${l.name}.`); } catch (e){ b.disabled = false; errToast(e); } };
  });
}
function leagueAct(el, ev, busy){
  switch (el.dataset.act){
    case 'lgnew': return openModal(`<header><h2>Start a league</h2><button class="x" data-close aria-label="Close">×</button></header>
      <div class="field"><label for="ln-n">League name</label><input class="input" id="ln-n" maxlength="60" placeholder="e.g. Kingdom Cup"></div>
      <div class="grid2"><div class="field"><label for="ln-w">Length</label><select class="input" id="ln-w">${[[1, '1 week'], [2, '2 weeks'], [4, '4 weeks'], [8, '8 weeks'], [12, '12 weeks (a season)']].map(([v, t]) => `<option value="${v}" ${v === 4 ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="field"><label for="ln-c">Starting practice cash</label><select class="input" id="ln-c"><option value="1000">$1,000</option><option value="10000" selected>$10,000</option><option value="100000">$100,000</option></select></div></div>
      <p class="hint">Practice money only. Friends join with a code. Best return at the end wins. No entry fees, no prizes.</p><button class="btn" id="ln-go" style="width:100%">Start league</button>`, sh => {
      sh.querySelector('#ln-go').onclick = async () => { try { const r = await Store.api('createLeague', { name: sh.querySelector('#ln-n').value, weeks: +sh.querySelector('#ln-w').value, cash: +sh.querySelector('#ln-c').value }); closeModal(); location.hash = '#/league/' + r.id; toast(`League started. Invite friends with code ${r.code}.`); } catch (e){ errToast(e); } }; });
    case 'lgjoin': return openModal(`<header><h2>Join a league</h2><button class="x" data-close aria-label="Close">×</button></header><div class="field"><label for="lj-c">League code</label><input class="input" id="lj-c" placeholder="e.g. L4F9K2A" autocomplete="off"></div><button class="btn" id="lj-go" style="width:100%">Join</button>`, sh => {
      sh.querySelector('#lj-go').onclick = async () => { try { const r = await Store.api('joinLeague', { code: sh.querySelector('#lj-c').value }); closeModal(); await Store.resync(); location.hash = '#/league/' + r.id; toast("You're in. Make your picks."); } catch (e){ errToast(e); } }; });
    case 'lgtrade': return leagueTradeSheet(el.dataset.id, '', 'buy');
    case 'lgsell': return leagueTradeSheet(el.dataset.id, el.dataset.k, 'sell');
    case 'lgcode': return (async () => { const t = `Join my Pocket Investing league with code ${el.dataset.k}: ${location.origin}/#/leagues`; try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Invite copied.'); } } catch (e){} })();
  }
}
