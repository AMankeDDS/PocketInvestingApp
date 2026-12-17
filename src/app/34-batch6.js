/* Batch 6: auto-invest and rebalancing (188), trending (191), what-if view (203), predictions (190), lessons (193),
   household view (192), partner cards (158) and the group document vault with draft templates (209). */

/* Pages load their data once per visit: showing the last copy while a fresh one loads, so returning to a page
   (or another member changing something, like accepting a household invite) shows current data. */
let b6Visit = 0; window.addEventListener('hashchange', () => { b6Visit++; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ui.b6 && Object.keys(ui.b6).length){ b6Visit++; if (/^#\/(autoinvest|household|group\/[^/]+\/vault)/.test(location.hash)) render(); } });
function b6Load(key, url){ ui.b6 = ui.b6 || {}; const c = ui.b6[key];
  if (!c || (c.visit !== b6Visit && !c.pending)){ const n = ui.b6[key] = { visit: b6Visit, pending: true, data: c ? c.data : null };
    Store.http('GET', url).then(r => { n.data = r; n.pending = false; render(); }, e => { n.data = { error: e.message }; n.pending = false; render(); }); }
  return ui.b6[key].data; }
const b6Set = (key, data) => { ui.b6 = ui.b6 || {}; ui.b6[key] = { visit: b6Visit, pending: false, data }; };
const b6Drop = key => { if (ui.b6) delete ui.b6[key]; };

/* ---------- #188 auto-invest ---------- */
function autoLoad(force){ if (force && ui.b6 && ui.b6.auto && !ui.b6.auto.pending) ui.b6.auto.visit = -1; return ui.auto = b6Load('auto', '/api/auto'); }
const FREQ_L = { weekly: 'Every week', biweekly: 'Every 2 weeks', monthly: 'Every month', quarterly: 'Every 3 months' };
function vAutoInvest(){
  if (!Store.signedIn) return vProfile(null);
  const A = autoLoad(), head = `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Auto-invest${(Store.features || {}).autoInvest === 'pro' ? ' <span class="tag ember">Early access</span>' : ''}</h1><p class="muted">Scheduled buys and a target mix you set. You choose every stock, amount and schedule; Pocket places the orders you set up.</p></div>${A && A.state !== false && A.pro && Store.canWrite ? '<button class="btn" data-act="autonew">New plan</button>' : ''}</div>`;
  if (!A) return head + '<div class="loading" style="min-height:20vh">Loading…</div>';
  if (A.error) return head + `<div class="panel empty">${esc(A.error)}</div>`;
  if (A.state === false) return head + `<div class="panel empty">Auto-invest isn't available yet. ${Store.site.realMoney ? '' : 'Practice scheduled buys are under each stock\u2019s order screen.'}</div>`;
  if (!A.pro) return head + lockedPanel('Auto-invest with Pro', 'Scheduled buys in your accounts, and a target mix that tells you when it drifts and can rebalance for you.', 'generic');
  if (!A.accounts.length) return head + `<div class="panel empty">${Store.site.realMoney ? 'Open or connect an account with one of our brokerage partners to set up a plan.' : 'Make a practice trade first.'}</div>`;
  const acctL = k => (A.accounts.find(a => a.key === k) || {}).label || 'Account no longer available';
  const card = p => `<article class="post"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${esc(p.name || (p.kind === 'rebalance' ? 'Target mix' : 'Buy ' + p.sym))}</b><span class="tag">${p.kind === 'rebalance' ? 'Target mix' : 'Scheduled buy'}</span>${p.paused ? '<span class="tag ember">Paused</span>' : ''}<span class="small muted">${esc(acctL(p.account))}</span></div>
      <div class="small" style="margin-top:6px">${p.kind === 'rebalance' ? `${p.targets.map(t => `${esc(t.sym)} ${Math.round(t.pct * 100)}%`).join(' · ')}${p.targets.reduce((t, x) => t + x.pct, 0) < 0.999 ? ` · cash ${Math.round((1 - p.targets.reduce((t, x) => t + x.pct, 0)) * 100)}%` : ''}<div class="muted">Checked ${FREQ_L[p.freq].toLowerCase()}; acts when a holding is ${Math.round(p.drift * 100)}+ points off. ${p.mode === 'auto' ? 'Places the orders for you.' : 'Asks you to review the orders first.'}</div>`
        : `${usd(p.amount)} of <b>${esc(p.sym)}</b>, ${FREQ_L[p.freq].toLowerCase()}`}</div>
      <div class="small muted" style="margin-top:4px">${p.paused ? '' : 'Next: ' + new Date(p.next).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' · '}${p.lastRun ? 'Last: ' + esc(p.lastResult || '') : 'Hasn\u2019t run yet'}</div>
      ${p.proposal && (p.proposal.orders || []).length ? `<div class="panel" style="padding:12px 14px;margin-top:10px"><b class="small">Orders to bring it back to target</b><div class="list">${p.proposal.orders.map(o => `<div class="row small"><span class="tag ${o.side === 'sell' ? 'ember' : 'blue'}">${o.side === 'sell' ? 'Sell' : 'Buy'}</span><div class="grow"><b>${esc(o.sym)}</b></div><b class="num">${usd(o.dollars)}</b></div>`).join('')}</div>
        ${Store.canWrite ? `<button class="btn sm" data-act="autoplace" data-id="${p.id}" style="margin-top:8px">Place these orders</button> <span class="hint">Market orders${Store.site.realMoney ? ' in your account' : ', practice money'}. Prices can move before they fill.</span>` : ''}</div>` : ''}
      ${Store.canWrite ? `<div style="display:flex;gap:12px;margin-top:10px;flex-wrap:wrap">${p.kind === 'rebalance' ? `<button class="linkbtn small" data-act="autocheck" data-id="${p.id}">Check my mix now</button>` : ''}<button class="linkbtn small" data-act="autoedit" data-id="${p.id}">Edit</button><button class="linkbtn small" data-act="autopause" data-id="${p.id}" data-k="${p.paused ? '0' : '1'}">${p.paused ? 'Resume' : 'Pause'}</button><button class="linkbtn small muted" data-act="autodel" data-id="${p.id}">Delete</button></div>` : ''}</article>`;
  return head + `<div class="list">${A.plans.map(card).join('') || '<div class="empty">No plans yet. Start with a scheduled buy, or set a target mix for an account.</div>'}</div>
    <p class="hint">Orders run during market hours. A buy is skipped if the account doesn't have the cash. Auto-invest orders don't post to your feed and aren't copied by anyone. ${Store.site.realMoney ? `Orders are limited to ${usd(A.maxOrder, 0)} each during the beta. ` : ''}${esc(disclosure('notAdvice'))}</p>`;
}
function autoSheet(id){
  const A = ui.auto || {}, p = id ? (A.plans || []).find(x => x.id === id) : null; let kind = p ? p.kind : 'recurring', rows = p && p.targets ? p.targets.map(t => ({ sym: t.sym, pct: Math.round(t.pct * 100) })) : [{ sym: 'SPY', pct: 60 }, { sym: 'QQQ', pct: 30 }];
  const draw = sh => {
    sh.querySelector('#au-k').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
    sh.querySelector('#au-rec').hidden = kind !== 'recurring'; sh.querySelector('#au-reb').hidden = kind !== 'rebalance';
    sh.querySelector('#au-rows').innerHTML = rows.map((r, i) => `<div style="display:flex;gap:8px;margin-bottom:6px"><input class="input" data-r="${i}" data-f="sym" value="${esc(r.sym)}" placeholder="e.g. SPY" style="flex:1;text-transform:uppercase" aria-label="Stock"><input class="input num" data-r="${i}" data-f="pct" value="${r.pct}" inputmode="decimal" style="width:80px" aria-label="Target percent"><span style="align-self:center">%</span><button class="btn sm ghost" data-rm="${i}" aria-label="Remove">✕</button></div>`).join('');
    const tot = rows.reduce((t, r) => t + (Number(r.pct) || 0), 0); sh.querySelector('#au-tot').textContent = `Total ${tot}%${tot < 100 ? `, ${100 - tot}% stays in cash` : tot > 100 ? ' (over 100%)' : ''}`;
    sh.querySelectorAll('[data-r]').forEach(el => el.oninput = () => { rows[+el.dataset.r][el.dataset.f] = el.value; const t = rows.reduce((a, r) => a + (Number(r.pct) || 0), 0); sh.querySelector('#au-tot').textContent = `Total ${t}%${t < 100 ? `, ${100 - t}% stays in cash` : t > 100 ? ' (over 100%)' : ''}`; });
    sh.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { rows.splice(+b.dataset.rm, 1); draw(sh); });
  };
  openModal(`<header><h2>${p ? 'Edit plan' : 'New auto-invest plan'}</h2><button class="x" data-close aria-label="Close">×</button></header>
    ${p ? '' : '<div class="seg" id="au-k" style="margin-bottom:12px"><button data-k="recurring">Scheduled buy</button><button data-k="rebalance">Target mix</button></div>'}${p ? '<div id="au-k" hidden></div>' : ''}
    <div class="field"><label for="au-a">Account</label><select class="input" id="au-a">${(A.accounts || []).map(a => `<option value="${esc(a.key)}" ${p && p.account === a.key ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select></div>
    <div id="au-rec"><div class="grid2"><div class="field"><label for="au-s">Stock or fund</label><input class="input" id="au-s" value="${esc(p && p.sym || '')}" placeholder="e.g. SPY" style="text-transform:uppercase"></div><div class="field"><label for="au-m">Amount each time</label><input class="input num" id="au-m" inputmode="decimal" value="${p && p.amount || 50}"></div></div></div>
    <div id="au-reb" hidden><div class="field"><label for="au-n">Name</label><input class="input" id="au-n" maxlength="40" value="${esc(p && p.name || 'Target mix')}"></div><label>Target mix</label><div id="au-rows"></div><button class="btn sm ghost" id="au-add">+ Add a holding</button><div class="hint" id="au-tot"></div>
      <div class="grid2" style="margin-top:10px"><div class="field"><label for="au-d">Act when a holding is off by</label><select class="input" id="au-d">${[[0.03, '3 points'], [0.05, '5 points'], [0.1, '10 points']].map(([v, l]) => `<option value="${v}" ${(p ? p.drift : 0.05) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="au-o">When it drifts</label><select class="input" id="au-o"><option value="review" ${!p || p.mode !== 'auto' ? 'selected' : ''}>Show me the orders to approve</option><option value="auto" ${p && p.mode === 'auto' ? 'selected' : ''}>Place the orders for me</option></select></div></div>
      <p class="hint">Rebalancing sells what's above target and buys what's below, using the cash in the account. Holdings that aren't in your mix are left alone. Selling can create taxable gains in a taxable account.</p></div>
    <div class="grid2"><div class="field"><label for="au-f">How often</label><select class="input" id="au-f">${Object.entries(FREQ_L).map(([k, l]) => `<option value="${k}" ${(p ? p.freq : 'monthly') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>${p ? '' : '<div class="field"><label for="au-t">Start</label><input class="input" id="au-t" type="date"></div>'}</div>
    <button class="btn" id="au-go" style="width:100%">Save plan</button>`, sh => {
    const k = sh.querySelector('#au-k'); if (k && !p) k.onclick = e => { const b = e.target.closest('button'); if (!b) return; kind = b.dataset.k; draw(sh); };
    sh.querySelector('#au-add').onclick = () => { if (rows.length < 20) rows.push({ sym: '', pct: 10 }); draw(sh); };
    draw(sh);
    sh.querySelector('#au-go').onclick = async () => { const b = sh.querySelector('#au-go'); b.disabled = true;
      try { const body = { id: p ? p.id : undefined, kind, account: sh.querySelector('#au-a').value, freq: sh.querySelector('#au-f').value, start: (sh.querySelector('#au-t') || {}).value || null };
        if (kind === 'recurring') Object.assign(body, { sym: sh.querySelector('#au-s').value, amount: Number(sh.querySelector('#au-m').value) });
        else Object.assign(body, { name: sh.querySelector('#au-n').value, targets: rows.map(r => ({ sym: r.sym, pct: Number(r.pct) })), drift: Number(sh.querySelector('#au-d').value), mode: sh.querySelector('#au-o').value });
        if (body.mode === 'auto' && !confirm('Pocket will place rebalancing orders in this account on the schedule you set, without asking each time. You can pause it any time. Continue?')){ b.disabled = false; return; }
        await Store.http('POST', '/api/auto/plan', body); closeModal(); autoLoad(true); toast('Plan saved.'); } catch (e){ b.disabled = false; errToast(e); } };
  });
}

/* ---------- #191 trending ---------- */
function trendingLists(){ if (!ui.trend){ ui.trend = 'loading'; Store.http('GET', '/api/trending').then(r => { ui.trend = r; render(); }, () => { ui.trend = { bought: [], watched: [], discussed: [], min: 3 }; render(); }); } return ui.trend === 'loading' ? null : ui.trend; }

/* ---------- #203 what if I'd copied them ---------- */
function whatIfHTML(pid){
  if (Store.site.realMoney || pid === Store.myPid || !Store.signedIn) return '';
  if (!Store.isPro()) return `<section class="block"><header><h2>What if I'd copied them?</h2></header><div class="panel" style="padding:12px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div class="grow small">See what an amount you choose would have done copying ${esc(Store.displayName(pid))}, with Pro. Hypothetical.</div>${Store.canWrite ? '<button class="btn sm" data-act="upgrade" data-k="record">See Pro</button>' : ''}</div></section>`;
  const S = statsFor('investor', pid); if (!S || S.none || !S.series || S.series.length < 3) return '';
  const W = ui.whatIf = ui.whatIf || { amt: 1000, per: '3m' }, days = { '1m': 30, '3m': 91, '6m': 182, '1y': 365, all: 1e5 }[W.per] || 91;
  const end = S.series[S.series.length - 1], first = S.series.find(p => p.t >= end.t - days * 86400000) || S.series[0], r = end.v / first.v - 1, spy = Market.price('SPY', end.t) / Market.price('SPY', first.t) - 1;
  const d = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `<section class="block"><header><h2>What if I'd copied them?</h2><span class="small muted">Hypothetical</span></header><div class="panel" style="padding:16px 18px">
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><span class="small">If I'd put</span><input class="input num" id="wi-a" value="${W.amt}" inputmode="decimal" style="width:110px"><span class="small">into copying them</span><div class="seg">${[['1m', '1 month'], ['3m', '3 months'], ['6m', '6 months'], ['1y', '1 year'], ['all', 'Since start']].map(([k, l]) => `<button class="${W.per === k ? 'on' : ''}" data-act="wiper" data-k="${k}">${l}</button>`).join('')}</div></div>
    <div class="kv" style="margin-top:12px"><div><span>It would be about</span><b class="num ${sgn(r)}">${usd(W.amt * (1 + r))}</b></div><div><span>Change</span><b class="num ${sgn(r)}">${pct(r)}</b></div><div><span>Same money in the S&P 500</span><b class="num">${usd(W.amt * (1 + spy))}</b></div></div>
    <p class="hint" style="margin-top:10px">${d(first.t)} to ${d(end.t)}. Assumes every one of their practice trades was copied in proportion, at their prices, with none missed or declined. Real copies fill at different prices and you approve each one. For your information only, never shown in ads. Past results aren't a guarantee of future results.</p></div></section>`;
}

/* ---------- #190 predictions ---------- */
const predsOf = f => Store.all('predictions').filter(f);
function predRecord(pid){ const L = predsOf(p => p.pid === pid && p.status !== 'open'); return { right: L.filter(p => p.status === 'right').length, total: L.length }; }
function predRow(p, showWho){
  const st = p.status === 'open' ? `<span class="tag">Open until ${new Date(p.byTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>` : `<span class="tag ${p.status === 'right' ? 'blue' : ''}">${p.status === 'right' ? 'Right' : 'Wrong'}</span>`;
  return `<div class="row" style="flex-wrap:wrap">${showWho ? avatar(p.pid, 'sm') : logo(p.sym, 'sm')}<div class="grow"><b>${showWho ? esc(Store.displayName(p.pid)) + ': ' : ''}<a href="#/stock/${esc(p.sym)}">${esc(p.sym)}</a> ${p.dir} ${usd(p.target)}</b> <span class="small muted">on ${new Date(p.byTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}, from ${usd(p.priceAt)}</span>${p.note ? `<div class="small">${esc(p.note)}</div>` : ''}${p.closePrice ? `<div class="small muted">Closed at ${usd(p.closePrice)}</div>` : ''}</div>${st}${p.pid === Store.myPid && Date.now() - p.createdTs < 3600000 && Store.canWrite ? ` <button class="linkbtn small muted" data-act="preddel" data-id="${p.id}">Delete</button>` : ''}</div>`;
}
function predictionsForStock(sym){
  if (!feat('predictions')) return '';
  const open = predsOf(p => p.sym === sym && p.status === 'open'), up = open.filter(p => p.dir === 'above').length, done = predsOf(p => p.sym === sym && p.status !== 'open').sort((a, b) => b.byTs - a.byTs);
  return `<section class="block"><header style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>Predictions${earlyTag('predictions')}</h2>${Store.signedIn && Store.canWrite ? `<button class="btn sm ghost" data-act="prednew" data-k="${esc(sym)}">Make a call</button>` : ''}</header>
    ${open.length ? `<p class="small muted" style="margin-top:0">${open.length} open: ${up} above, ${open.length - up} below.</p>` : ''}<div class="list">${open.concat(done).slice(0, 8).map(p => predRow(p, true)).join('') || '<div class="empty small">No calls on this stock yet.</div>'}</div>
    <p class="hint">Members' own calls, scored on the closing price on their date. Not advice, and not a forecast by Pocket.</p></section>`;
}
function predictionsForProfile(pid){
  if (!feat('predictions')) return '';
  const L = predsOf(p => p.pid === pid).sort((a, b) => (a.status === 'open') - (b.status === 'open') || b.byTs - a.byTs), R = predRecord(pid); if (!L.length && pid !== Store.myPid) return '';
  return `<section class="block"><header><h2>Predictions</h2>${R.total ? `<span class="small muted">${R.right} of ${R.total} right</span>` : ''}</header><div class="list">${L.slice(0, 10).map(p => predRow(p, false)).join('') || '<div class="empty small">No calls yet. Make one from any stock page.</div>'}</div></section>`;
}
function predictSheet(sym){
  const px = Market.price(sym), def = new Date(Date.now() + 91 * 86400000).toISOString().slice(0, 10);
  openModal(`<header><h2>Your call on ${esc(sym)}</h2><button class="x" data-close aria-label="Close">×</button></header><p class="muted" style="margin-top:0">${esc(sym)} is ${usd(px)} now. Pocket scores your call on the closing price on the date you pick.</p>
    <div class="grid2"><div class="field"><label for="pr-d">On that date it will be</label><select class="input" id="pr-d"><option value="above">Above</option><option value="below">Below</option></select></div><div class="field"><label for="pr-t">Price</label><input class="input num" id="pr-t" inputmode="decimal" value="${(px * 1.1).toFixed(2)}"></div></div>
    <div class="field"><label for="pr-b">Date</label><input class="input" id="pr-b" type="date" value="${def}"><span class="hint">One week to one year away.</span></div>
    <div class="field"><label for="pr-n">Why (optional)</label><input class="input" id="pr-n" maxlength="280"></div>
    <p class="hint">Public, on your profile. You can delete it in the first hour; after that it stays, right or wrong. Up to 5 open at a time.</p><button class="btn" id="pr-go" style="width:100%">Post call</button>`, sh => {
    sh.querySelector('#pr-d').onchange = e => { sh.querySelector('#pr-t').value = (px * (e.target.value === 'above' ? 1.1 : 0.9)).toFixed(2); };
    sh.querySelector('#pr-go').onclick = async () => { try { await Store.act('predict', { sym, dir: sh.querySelector('#pr-d').value, target: Number(sh.querySelector('#pr-t').value), by: sh.querySelector('#pr-b').value, note: sh.querySelector('#pr-n').value }); closeModal(); toast('Call posted.'); } catch (e){ errToast(e); } };
  });
}

/* ---------- #193 lessons ---------- */
const LESSONS = [
  { id: 'stocks', t: 'What a stock is', body: ['A share of stock is a small piece of ownership in a company. If the company grows its profits over time, its shares can become worth more; if it struggles, they can lose value.', 'Prices move every trading day as buyers and sellers react to news, results and the overall market. A price on any one day says what people are willing to pay right then, not what the company is "really" worth.', 'Owning a stock can pay off through a higher price later, and sometimes through dividends, which are cash payments some companies make to shareholders.'],
    q: [['What do you own when you buy a share?', ['A loan to the company', 'A small piece of the company', 'A guaranteed payment']], ['Why do stock prices change during the day?', ['The company sets a new price each hour', 'The government adjusts them', 'Buyers and sellers react to news and results']], ['Which is a way owning a stock can pay off?', ['Dividends', 'Interest the bank adds', 'A fixed yearly return']]] },
  { id: 'etfs', t: 'ETFs and index funds', body: ['An ETF (exchange-traded fund) holds many investments in one package and trades like a stock. An index fund follows a list of companies, like the S&P 500, instead of a manager picking them.', 'Buying one share of an S&P 500 fund gives you a small piece of about 500 large US companies at once. That spreads your money out more than owning one or two stocks.', 'Funds charge a yearly fee called the expense ratio. Broad index funds often charge very little; specialty funds can charge much more.'],
    q: [['What does an S&P 500 index fund hold?', ['Only the 5 biggest companies', 'Bonds and cash', 'About 500 large US companies']], ['How does an ETF trade?', ['Like a stock, during the trading day', 'Only once a year', 'Only through a bank']], ['What is an expense ratio?', ['A tax on gains', 'The fund\u2019s yearly fee', 'The price of one share']]] },
  { id: 'diversify', t: 'Diversification', body: ['Diversifying means spreading money across different companies, industries and kinds of investments, so one bad result doesn\u2019t sink everything.', 'If one stock is half of your portfolio, your results depend heavily on that one company. Pocket\u2019s free portfolio check shows how concentrated you are.', 'Diversifying lowers the risk of one company hurting you badly. It doesn\u2019t remove the risk of the whole market falling.'],
    q: [['What does diversifying mean?', ['Spreading money across many investments', 'Buying only the fastest-growing stock', 'Keeping everything in cash']], ['If one stock is half your portfolio, your results…', ['are protected by the other half', 'can\u2019t go down', 'depend heavily on that one company']], ['What risk does diversifying NOT remove?', ['The risk of one company failing', 'The whole market falling', 'Paying too much in fees']]] },
  { id: 'fees', t: 'Fees add up', body: ['Fees come off your returns every year, whether your investments go up or down. A fund with a 0.75% expense ratio costs $75 a year on $10,000; one with 0.03% costs $3.', 'Over many years the gap grows, because money paid in fees no longer grows with the rest of your portfolio.', 'Owning two funds that track the same index (like SPY and VOO) doesn\u2019t spread your money more. It just means paying two fees for nearly the same holdings.'],
    q: [['What does a 0.75% fee cost on $10,000 for a year?', ['$7.50', '$75', '$750']], ['Why do small fee gaps matter over many years?', ['Money paid in fees stops growing with the rest', 'Fees are refunded later', 'They don\u2019t matter']], ['Owning SPY and VOO together mostly means…', ['More diversification', 'Lower taxes', 'Paying two fees for nearly the same holdings']]] },
  { id: 'risk', t: 'Risk and swings', body: ['Every investment can lose money. Stocks have historically risen over long periods, but they can fall sharply over months or years.', 'Pocket shows a "worst drop": the biggest fall from a high point to a later low. It tells you how rough the ride has been. Volatility measures how much values swing day to day.', 'Money you\u2019ll need soon is usually kept out of stocks, because there may not be time to wait for a recovery.'],
    q: [['What is a "worst drop"?', ['The lowest price ever', 'The day with the most trading', 'The biggest fall from a high point to a later low']], ['What does volatility measure?', ['How big a company is', 'How much values swing', 'How much a fund charges']], ['Why is money you need soon usually kept out of stocks?', ['There may not be time to wait for a recovery', 'Stocks can\u2019t be sold quickly', 'Stocks pay no dividends']]] },
  { id: 'dividends', t: 'Dividends', body: ['A dividend is a cash payment a company makes to its shareholders, often every quarter. Not every company pays one, and companies can cut or stop them.', 'The dividend yield is the yearly dividend divided by the share price. A 3% yield on $1,000 of stock is about $30 a year.', 'A very high yield can be a warning sign: sometimes it\u2019s high because the share price has fallen on bad news.'],
    q: [['What is a dividend?', ['A cash payment to shareholders', 'A fee to the broker', 'A new share for free']], ['About how much does a 3% yield pay on $1,000 a year?', ['$3', '$30', '$300']], ['Why can a very high yield be a warning sign?', ['It is always illegal', 'Companies never cut dividends', 'The price may have fallen on bad news']]] },
  { id: 'copying', t: 'Copying on Pocket', body: ['When you copy an investor or your group\u2019s Lead Trader, each of their trades sends you a request sized to your account. Nothing happens until you approve it.', 'A copied trade fills at the price when you approve it, which can differ from the leader\u2019s price, so your results won\u2019t match theirs exactly.', 'Copy controls let you cap how much a copied buy can spend, scale copies down, skip certain stocks or sectors, or pause copying.'],
    q: [['What happens when someone you copy trades?', ['Your account trades at once without asking', 'You get a request to approve', 'Nothing, you must check their profile']], ['Why can your results differ from the leader\u2019s?', ['Pocket charges a copy fee', 'Leaders see better prices', 'Your copy fills at the price when you approve it']], ['What can copy controls do?', ['Cap, scale, skip or pause copies', 'Guarantee the same price', 'Make the leader trade less']]] },
  { id: 'taxes', t: 'Taxes basics', body: ['In a regular (taxable) account, selling for more than you paid creates a gain, and selling for less creates a loss. Gains are usually taxed when you sell, not while you hold.', 'Holding more than a year usually makes a gain "long-term", which is often taxed at a lower rate than short-term gains.', 'A wash sale happens when you sell at a loss and buy the same stock within 30 days before or after; the loss can\u2019t be claimed yet. This is general information, not tax advice.'],
    q: [['When is a gain usually taxed in a taxable account?', ['Every day you hold it', 'When you buy', 'When you sell']], ['A gain on a stock held more than a year is usually…', ['Long-term', 'Short-term', 'Tax-free']], ['What is a wash sale?', ['Selling at a gain twice', 'Selling at a loss and buying back within 30 days', 'Selling in a retirement account']]] }
];
function vLearn(id){
  const me = (Store.get('profiles', Store.myPid) || {}).lessons || {}, L = LESSONS.find(x => x.id === id);
  if (!L) return `<div class="pagehead"><div><h1>Learn</h1><p class="muted">Short lessons with a quick quiz. Finish them to earn badges: Learner for 3, Scholar for all ${LESSONS.length}.</p></div></div>
    <div class="list">${LESSONS.map((x, i) => `<a class="row" href="#/learn/${x.id}"><span class="tag ${me[x.id] ? 'blue' : ''}" style="min-width:28px;justify-content:center">${me[x.id] ? '✓' : i + 1}</span><div class="grow"><b>${esc(x.t)}</b><div class="small muted">${x.q.length} questions · about 2 minutes</div></div><span class="muted" aria-hidden="true">›</span></a>`).join('')}</div>
    <p class="hint">General education, not advice about your own situation.</p>`;
  const st = ui.quiz && ui.quiz.id === id ? ui.quiz : (ui.quiz = { id, a: [], wrong: null, passed: !!me[id] });
  return `<div class="pagehead"><div>${backLink('#/learn', 'Learn')}<h1 style="margin-top:6px">${esc(L.t)}</h1></div></div><div class="panel" style="padding:18px 20px">${L.body.map(p => `<p>${esc(p)}</p>`).join('')}</div>
    <section class="block"><header><h2>Quick quiz</h2>${st.passed ? '<span class="tag blue">Finished</span>' : ''}</header>${L.q.map(([qq, opts], i) => `<div class="panel" style="padding:14px 16px;margin-bottom:8px${st.wrong && st.wrong.includes(i) ? ';border-color:var(--loss)' : ''}"><b class="small">${i + 1}. ${esc(qq)}</b>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">${opts.map((o, j) => `<label class="small" style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="radio" name="lq${i}" value="${j}" ${st.a[i] === j ? 'checked' : ''} data-lq="${i}"> ${esc(o)}</label>`).join('')}</div>${st.wrong && st.wrong.includes(i) ? '<div class="small" style="color:var(--loss);margin-top:6px">Not quite. Look back at the lesson and try again.</div>' : ''}</div>`).join('')}
    ${Store.signedIn && Store.canWrite ? `<button class="btn" data-act="lessondone" data-k="${id}">Check answers</button>` : ''}</section>`;
}
function lessonBadges(p){ const n = Object.keys((p && p.lessons) || {}).length; return n >= LESSONS.length ? [{ n: 'Scholar', c: 'green', d: `Finished all ${LESSONS.length} Pocket lessons.` }] : n >= 3 ? [{ n: 'Learner', c: 'green', d: 'Finished 3 Pocket lessons.' }] : []; }

/* ---------- #192 household ---------- */
function vHousehold(){
  if (!Store.signedIn) return vProfile(null);
  const H = b6Load('house', '/api/household') || 'loading', head = `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Household${earlyTag('household')}</h1><p class="muted">See your accounts together with a partner. Each of you chooses what to share, and either of you can end it any time.</p></div></div>`;
  if (H === 'loading') return head + '<div class="loading" style="min-height:20vh">Loading…</div>';
  if (H.error) return head + `<div class="panel empty">${esc(H.error)}</div>`;
  if (H.none) return head + (feat('household') && Store.canWrite ? `<div class="panel" style="padding:16px 18px"><div class="field" style="margin:0"><label for="hh-u">Your partner's Pocket username</label><div style="display:flex;gap:8px"><input class="input" id="hh-u" placeholder="@username" autocapitalize="off"><button class="btn" data-act="hhinvite">Invite</button></div><span class="hint">They'll get an invitation to accept. Your account totals are shared by default; you can share holdings too, or nothing.</span></div></div>` : '<div class="panel empty">Household view isn\'t available right now.</div>');
  if (H.status === 'pending') return head + `<div class="panel" style="padding:16px 18px">${H.iInvited ? `Waiting for <b>${esc(H.partner.name)}</b> (@${esc(H.partner.username)}) to accept. <button class="linkbtn small" data-act="hhend">Cancel</button>` : `<b>${esc(H.partner.name)}</b> (@${esc(H.partner.username)}) invited you to a household. You'll share your account totals by default, and can change that any time.<div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" data-act="hhanswer" data-k="1">Accept</button><button class="btn sm ghost" data-act="hhanswer" data-k="0">Decline</button></div>`}</div>`;
  const side = (title, X) => X.hidden ? `<section class="block"><header><h2>${esc(title)}</h2></header><div class="panel empty small">Not shared.</div></section>` : `<section class="block"><header><h2>${esc(title)}</h2><b class="num">${usd(X.total)}</b></header><div class="list">${X.accounts.map(a => `<div class="row" style="display:block"><div style="display:flex;justify-content:space-between"><b>${esc(a.label)}</b><b class="num">${usd(a.value)}</b></div>${a.holdings ? `<div class="small muted" style="margin-top:4px">${a.holdings.slice(0, 8).map(h => `${esc(h.sym)} ${usd(h.value, 0)}`).join(' · ')}${a.cash ? ` · cash ${usd(a.cash, 0)}` : ''}</div>` : ''}</div>`).join('') || '<div class="empty small">No accounts.</div>'}</div></section>`;
  return head + `<div class="panel" style="padding:16px 18px"><div class="kv"><div><span>Household total</span><b class="num">${usd(H.combined)}</b></div><div><span>With</span><b>${esc(H.partner.name)}</b></div></div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px"><span class="small">You share:</span><div class="seg">${[['off', 'Nothing'], ['totals', 'Totals'], ['holdings', 'Totals and holdings']].map(([k, l]) => `<button class="${H.myShare === k ? 'on' : ''}" data-act="hhshare" data-k="${k}">${l}</button>`).join('')}</div><button class="linkbtn small muted" data-act="hhend" style="margin-left:auto">End household</button></div></div>
    ${side('Yours', H.mine)}${side(H.partner.name, H.theirs)}<p class="hint">Only the two of you see this. ${H.theirShare === 'off' ? esc(H.partner.name) + ' isn\'t sharing right now.' : ''}</p>`;
}

/* ---------- #158 partner cards ---------- */
function partnerCards(place){
  if (!Store.signedIn) return '';
  if (Store.site.realMoney && place !== 'linking' && ((ui.real && ui.real.account) || (ui.linked && (ui.linked.connections || []).length))) return '';
  if (!ui.partners){ ui.partners = 'loading'; Store.http('GET', '/api/partners').then(r => { ui.partners = r; render(); }, () => { ui.partners = { list: [] }; }); return ''; }
  const P = ui.partners; if (P === 'loading' || !P.list || !P.list.length || !P.show) return '';
  let until = 0; try { until = +localStorage.getItem('pi_pdismiss') || 0; } catch (e){}
  if (place !== 'linking' && until > Date.now()) return '';
  return `<section class="block"><header style="display:flex;justify-content:space-between;align-items:center"><h2>Don't have a brokerage account?</h2>${place !== 'linking' ? '<button class="linkbtn small muted" data-act="pdismiss">Not now</button>' : ''}</header>
    <div class="list">${P.list.map(p => `<a class="row" href="/go/partner/${encodeURIComponent(p.id)}?from=${place}" target="_blank" rel="noopener sponsored"><div class="grow"><b>${esc(p.name)}</b>${p.tradable ? ' <span class="tag blue">Trade from Pocket</span>' : ''}<div class="small muted">${esc(p.blurb)}${p.offer ? `<br><b>${esc(p.offer)}</b>${p.offerEnds ? ' · ends ' + new Date(p.offerEnds + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}` : ''}</div>${p.disclosure ? `<div class="small muted" style="margin-top:4px">${esc(p.disclosure)}</div>` : ''}</div><span class="small">Sign up ›</span></a>`).join('')}</div>
    <p class="hint">${esc(P.note)}</p></section>`;
}

/* ---------- #209 vault ---------- */
const TEMPLATES = [
  { id: 'agreement', t: 'Club operating agreement (draft)', d: 'How the club is owned, run, valued and wound down.', body: `INVESTMENT CLUB PARTNERSHIP AGREEMENT
[Club name]

This agreement is made on [date] by the members listed in Schedule A (the "Members"), who agree to form a general partnership under the laws of [state] to operate as an investment club.

1. NAME AND PURPOSE. The club's name is [club name]. Its purpose is to invest the Members' contributions in securities for education and long-term investment.

2. MEMBERS AND CONTRIBUTIONS. Each Member contributes [amount] to start and [amount] each [month], due by the [day] of the month. Contributions buy units at the club's latest unit value. A Member's share of the club equals their units divided by all units.

3. VALUATION. The club's assets are valued at market on the [day] of each month. The unit value equals total assets less liabilities, divided by units outstanding.

4. MANAGEMENT. Each Member has one vote [or: votes in proportion to units]. A quorum is [percent]% of Members. Investment decisions need [a majority / two-thirds] of votes cast. Officers (President, Treasurer, Secretary and others the Members choose) are elected each [year].

5. BROKERAGE ACCOUNT. The club's account is held at [brokerage] in the club's name. The Treasurer places orders the Members have approved. [Two officers must approve withdrawals.]

6. RECORDS. The Treasurer keeps the books and gives each Member a statement each [month/quarter]. Books are open to every Member.

7. TAXES. The club files a partnership return each year and gives each Member a Schedule K-1. Each Member reports their own share.

8. WITHDRAWALS. A Member may withdraw by giving [number] days' written notice. They receive the value of their units as of the next valuation date, less [fee or costs], paid in cash or securities within [number] days.

9. NEW MEMBERS. New Members join with the approval of [percent]% of Members and sign this agreement.

10. ENDING THE CLUB. The club ends if [percent]% of Members vote to end it. Assets are sold or distributed in proportion to units after debts are paid.

11. CHANGES. This agreement can be changed with the written approval of [percent]% of Members.

Signed by each Member:
[Name]   [Signature]   [Date]

Schedule A: Members and starting contributions` },
  { id: 'minutes', t: 'Meeting minutes (template)', d: 'A simple record of a club meeting.', body: `MEETING MINUTES
[Club name]
Date: [date]   Time: [start] to [end]   Place or link: [ ]

Present: [names]
Absent: [names]
Quorum: [yes/no] ([number] of [number] Members)

1. Call to order by [name].
2. Minutes of the last meeting: [approved / approved with changes].
3. Treasurer's report: club value [amount], unit value [amount], cash [amount], dues received [amount].
4. Holdings review: [notes].
5. Proposals and votes:
   - [Proposal]: [result: yes / no / abstain counts]
6. Stock pitches and research: [notes].
7. Other business: [notes].
8. Next meeting: [date].

Recorded by: [Secretary]` },
  { id: 'dues', t: 'Dues and contributions policy (draft)', d: 'When dues are due, late dues, and paying out members who leave.', body: `DUES AND CONTRIBUTIONS POLICY
[Club name]

1. Monthly dues are [amount], due by the [day] of each month.
2. Dues are paid by [method]. The Treasurer records each payment and the units it buys at the next valuation date.
3. Members may pay extra contributions of at least [amount], which also buy units.
4. Dues paid more than [number] days late [have a fee of amount / buy units at the next valuation after payment].
5. A Member who misses [number] months of dues may be asked to [catch up / withdraw] by a vote of the Members.
6. A Member leaving the club is paid the value of their units at the next valuation date, less [costs], within [number] days.
7. This policy can be changed by a vote of [majority / two-thirds] of Members.` }
];
function vaultView(g, role){
  if (!feat('vault')) return '<div class="panel empty">The document vault isn\'t available right now.</div>';
  if (!role || role === 'observer') return '<div class="panel empty">The vault is for full members of this group.</div>';
  const V = b6Load('vault:' + g.id, '/api/vault/' + g.id) || 'loading'; if (V === 'loading') return '<div class="loading" style="min-height:20vh">Loading…</div>'; if (V.error) return `<div class="panel empty">${esc(V.error)}</div>`;
  return `${V.canEdit && Store.canWrite ? `<div class="panel" style="padding:14px 16px;display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div class="field" style="margin:0"><label for="vf-f">Folder</label><select class="input" id="vf-f">${V.folders.map(f => `<option>${esc(f)}</option>`).join('')}</select></div>
      <div class="field" style="margin:0;flex:1;min-width:180px"><label for="vf-u">File (PDF, Word, Excel, image, text; up to 10 MB)</label><input class="input" id="vf-u" type="file" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.txt,.csv"></div><button class="btn" data-act="vaultup" data-gid="${g.id}">Upload</button></div>
      <p class="hint">${(V.used / 1048576).toFixed(1)} MB of ${Math.round(V.limit / 1048576)} MB used. Full members can open files; Owners, Admins and Treasurers add and remove them.</p>` : ''}
    ${V.folders.map(f => { const L = V.files.filter(x => x.folder === f); return L.length ? `<section class="block"><header><h2>${esc(f)}</h2></header><div class="list">${L.map(x => `<div class="row"><div class="grow"><a href="${esc(x.url)}" target="_blank" rel="noopener"><b>${esc(x.name)}</b></a><div class="small muted">${(x.size / 1024).toFixed(0)} KB · ${esc(Store.displayName(x.by))} · ${new Date(x.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div></div>${V.canEdit && Store.canWrite ? `<button class="linkbtn small muted" data-act="vaultdel" data-gid="${g.id}" data-id="${x.id}">Remove</button>` : ''}</div>`).join('')}</div></section>` : ''; }).join('') || '<div class="panel empty">No files yet.</div>'}
    <section class="block"><header><h2>Templates</h2></header><div class="list">${TEMPLATES.map(t => `<a class="row" href="#/group/${g.id}/template/${t.id}"><div class="grow"><b>${esc(t.t)}</b><div class="small muted">${esc(t.d)}</div></div><span class="muted" aria-hidden="true">›</span></a>`).join('')}</div>
      <p class="hint">Drafts to start from, not legal advice. Have a lawyer licensed in your state review an agreement before your club relies on it.</p></section>`;
}
function templateView(g, id){
  const T = TEMPLATES.find(t => t.id === id); if (!T) return '<div class="panel empty">Template not found.</div>';
  const text = T.body.replace(/\[club name\]/gi, g.name);
  return `<p><a class="small" href="#/group/${g.id}/vault">← Vault</a></p><div class="banner ember" style="margin-bottom:12px"><div style="flex:1"><b>Draft, not legal advice.</b><div class="small">A starting point only. Rules differ by state and by how your club is set up (partnership or LLC). Have a lawyer licensed in your state review it before anyone signs.</div></div></div>
    <div style="display:flex;gap:8px;margin-bottom:10px"><button class="btn sm" data-act="tplcopy" data-k="${esc(id)}">Copy text</button><button class="btn sm ghost" data-act="tplprint">Print</button></div>
    <pre class="panel" id="tpl-text" style="padding:18px 20px;white-space:pre-wrap;font-family:inherit;font-size:15px;line-height:1.55">DRAFT FOR LAWYER REVIEW. NOT LEGAL ADVICE.\n\n${esc(text)}</pre>`;
}

/* ---------- tools row additions ---------- */
function batch6Tools(){
  return [feat('autoInvest') && ['#/autoinvest', '🔁', 'Auto-invest', 'Scheduled buys and a target mix'], feat('household') && ['#/household', '🏠', 'Household', 'Your accounts together with a partner'], ['#/learn', '🎓', 'Learn', 'Short lessons and quizzes']].filter(Boolean);
}

/* ---------- actions ---------- */
function b6Act(el, ev, busy){
  const id = el.dataset.id, k = el.dataset.k, gid = el.dataset.gid;
  switch (el.dataset.act){
    case 'autonew': return autoSheet(null);
    case 'autoedit': return autoSheet(id);
    case 'autopause': return busy(async () => { await Store.http('POST', '/api/auto/pause', { id, paused: k === '1' }); autoLoad(true); });
    case 'autodel': if (!confirm('Delete this plan?')) return; return busy(async () => { await Store.http('POST', '/api/auto/delete', { id }); autoLoad(true); toast('Plan deleted.'); });
    case 'autocheck': return busy(async () => { const r = await Store.http('POST', '/api/auto/check', { id }); autoLoad(true); toast(r.orders.length ? `${r.orders.length} order${r.orders.length === 1 ? '' : 's'} would bring it back. Review below.` : 'Your mix is on target.'); });
    case 'autoplace': if (!confirm('Place these orders now?')) return; return busy(async () => { const r = await Store.http('POST', '/api/auto/place', { id }); autoLoad(true); toast(`Placed ${r.placed} order${r.placed === 1 ? '' : 's'}.${r.failed.length ? ' ' + r.failed.map(f => f.sym + ': ' + f.error).join(' ') : ''}`); });
    case 'wiper': ui.whatIf = Object.assign(ui.whatIf || {}, { per: k, amt: Number((document.getElementById('wi-a') || {}).value) || 1000 }); return render();
    case 'prednew': return predictSheet(k);
    case 'preddel': return busy(async () => { await Store.act('deletePrediction', { id }); toast('Deleted.'); });
    case 'lessondone': return busy(async () => { const L = LESSONS.find(x => x.id === k); const a = L.q.map((_, i) => { const c = document.querySelector(`[data-lq="${i}"]:checked`); return c ? +c.value : -1; });
      ui.quiz = { id: k, a }; const r = await Store.act('completeLesson', { id: k, answers: a });
      if (r.passed){ ui.quiz.passed = true; ui.quiz.wrong = null; toast(r.done >= r.total ? 'All lessons done. You earned Scholar!' : r.done === 3 ? 'Lesson done. You earned Learner!' : 'Lesson done.'); } else { ui.quiz.wrong = r.wrong; toast(`${r.wrong.length} to fix.`); } render(); });
    case 'hhinvite': return busy(async () => { await Store.http('POST', '/api/household/invite', { username: document.getElementById('hh-u').value }); b6Drop('house'); toast('Invitation sent.'); render(); });
    case 'hhanswer': return busy(async () => { b6Set('house', await Store.http('POST', '/api/household/answer', { accept: k === '1' })); render(); });
    case 'hhshare': return busy(async () => { b6Set('house', await Store.http('POST', '/api/household/share', { share: k })); toast('Saved.'); render(); });
    case 'hhend': if (!confirm('End this household? Neither of you will see the other\u2019s accounts.')) return; return busy(async () => { b6Set('house', await Store.http('POST', '/api/household/end', {})); render(); });
    case 'pdismiss': try { localStorage.setItem('pi_pdismiss', String(Date.now() + 14 * 86400000)); } catch (e){} return render();
    case 'vaultup': return busy(async () => { const f = (document.getElementById('vf-u') || {}).files; if (!f || !f[0]) throw Object.assign(new Error('Pick a file first.'), { userFacing: true });
      if (f[0].size > 10 * 1024 * 1024) throw Object.assign(new Error('Files can be up to 10 MB.'), { userFacing: true });
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f[0]); });
      const type = f[0].type || ({ csv: 'text/csv', txt: 'text/plain' }[f[0].name.split('.').pop().toLowerCase()] || '');
      await Store.http('POST', '/api/vault/' + gid, { folder: document.getElementById('vf-f').value, file: { name: f[0].name, type, data } }); b6Drop('vault:' + gid); toast('Uploaded.'); render(); });
    case 'vaultdel': if (!confirm('Remove this file from the vault?')) return; return busy(async () => { await Store.http('POST', '/api/vault/' + gid + '/delete', { id }); b6Drop('vault:' + gid); render(); });
    case 'tplcopy': return (async () => { try { await navigator.clipboard.writeText(document.getElementById('tpl-text').innerText); toast('Copied.'); } catch (e){ toast('Select the text and copy it.'); } })();
    case 'tplprint': return window.print();
  }
}
