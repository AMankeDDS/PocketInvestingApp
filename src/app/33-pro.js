/* Batch 5, Pro tools: money tools (159, 195, 199, 200, 162, 198), full track records and compare (160),
   trade journal (201), extra practice portfolios (202), values filters (204), insider trades on stock pages (170),
   news digest setting (172), gift Pro (165) and early access (167). */

/* ---------- early access (167) ---------- */
function feat(k){ const v = (Store.features || {})[k]; return v === 'pro' ? Store.isPro() : v !== false; }
const earlyTag = k => (Store.features || {})[k] === 'pro' ? ' <span class="tag ember" title="Pro members get this first">Early access</span>' : '';
function lockedPanel(title, text, need){
  return `<div class="panel" style="padding:20px 22px;position:relative;overflow:hidden"><div aria-hidden="true" style="filter:blur(5px);opacity:.5;pointer-events:none">
      <div class="kv"><div><span>Total</span><b>$12,345</b></div><div><span>Gain</span><b>+8.2%</b></div><div><span>Cash</span><b>$1,020</b></div></div><div style="height:60px;background:var(--surface-2);border-radius:10px;margin-top:12px"></div></div>
    <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:18px;background:color-mix(in srgb, var(--surface) 55%, transparent)">
      <b>${esc(title)}</b><div class="small muted" style="max-width:46ch;margin:6px 0 12px">${esc(text)}</div>${Store.canWrite ? `<button class="btn" data-act="upgrade"${need ? ` data-k="${need}"` : ''}>See Pro</button>` : ''}</div></div>`;
}

/* ---------- money tools ---------- */
function moneyLoad(key, url){ ui.money = ui.money || {}; if (!ui.money[key]){ ui.money[key] = 'loading'; Store.http('GET', url).then(r => { ui.money[key] = r; render(); }, e => { ui.money[key] = { error: e.message }; render(); }); } return ui.money[key] === 'loading' ? null : ui.money[key]; }
function vMoney(tab){
  if (!Store.signedIn) return vProfile(null);
  if (!feat('moneyTools')) return `<div class="panel empty" style="margin-top:24px">Money tools aren't available right now.</div>`;
  tab = ['overview', 'income', 'taxes'].includes(tab) ? tab : 'overview';
  const real = Store.site.realMoney;
  const head = `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Money tools${earlyTag('moneyTools')}</h1><p class="muted">${real ? 'Your Alpaca account and linked brokerages, together.' : 'Your practice portfolio and practice strategies, together.'} Facts about your own accounts, not advice.</p></div></div>
    <nav class="tabs">${[['overview', 'Overview'], ['income', 'Dividend income'], ['taxes', 'Gains and taxes']].map(([k, l]) => `<a href="#/money/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
  if (tab === 'taxes') return head + moneyTaxes();
  const A = moneyLoad('analysis', '/api/money/analysis');
  if (!A) return head + '<div class="loading" style="min-height:30vh">Adding up your accounts…</div>';
  if (A.error) return head + `<div class="panel empty">${esc(A.error)}</div>`;
  if (A.locked) return head + `<div class="est"><span>All your accounts</span><b class="num">${usd(A.total)}</b></div>` + lockedPanel(tab === 'income' ? 'Dividend income with Pro' : 'See everything together with Pro', tab === 'income' ? 'Estimated yearly income from your holdings and a 12-month payment calendar.' : 'Sectors, top holdings and gains across every account, plus idle cash and what each brokerage pays on it.', 'money');
  if (!A.accounts.length) return head + `<div class="panel empty">${real ? 'Open or connect an account with one of our brokerage partners to see it here.' : 'Make a practice trade to see it here.'}</div>`;
  if (tab === 'income'){
    const I = A.income, max = Math.max(1, ...I.months.map(m => m.amount));
    return head + `<div class="panel" style="padding:18px 20px"><div class="kv"><div><span>Estimated per year</span><b class="num">${usd(I.yearly)}</b></div><div><span>About per month</span><b class="num">${usd(I.monthlyAvg)}</b></div><div><span>Yield on what you hold</span><b class="num">${A.total ? (I.yearly / A.total * 100).toFixed(2) + '%' : '—'}</b></div></div>
      <div style="display:grid;grid-template-columns:repeat(12, 1fr);gap:6px;align-items:end;height:150px;margin-top:18px" role="img" aria-label="Estimated dividends by month">${I.months.map(m => `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end"><div class="small num muted">${m.amount ? '$' + Math.round(m.amount) : ''}</div><div style="width:100%;height:${m.amount / max * 100}%;min-height:${m.amount ? 4 : 0}px;background:var(--gain, #15803d);border-radius:6px 6px 0 0"></div><div class="small muted">${new Date(m.month + '-15').toLocaleDateString('en-US', { month: 'short' })}</div></div>`).join('')}</div></div>
      <section class="block"><header><h2>Coming up</h2></header><div class="list">${I.months.flatMap(m => m.items).slice(0, 12).map(x => `<div class="row">${logo(x.sym, 'sm')}<div class="grow"><b>${x.sym}</b> <span class="small muted">around ${new Date(x.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></div><b class="num">${usd(x.amount)}</b></div>`).join('') || '<div class="empty">None of your holdings have a dividend estimate yet.</div>'}</div></section>
      <p class="hint">Estimates from typical yields and payment months, for ${I.covered} of your ${I.holdings} holdings. Companies set and change their own dividends and dates. ${real ? '' : 'Practice dividends are paid on this schedule.'}</p>`;
  }
  const rates = A.accounts.filter(a => a.rate);
  return head + `<div class="panel" style="padding:18px 20px"><div class="kv"><div><span>All accounts</span><b class="num">${usd(A.total)}</b></div><div><span>Uninvested cash</span><b class="num">${usd(A.cash)}</b></div><div><span>Accounts</span><b class="num">${A.accounts.length}</b></div></div></div>
    <section class="block"><header><h2>By account</h2></header><div class="panel mtable"><table><thead><tr><th>Account</th><th>Value</th><th>Gain on holdings</th><th>Cash</th><th>Cash rate</th></tr></thead><tbody>
      ${A.accounts.map(a => `<tr><td>${esc(a.label)}</td><td class="num">${usd(a.value)}</td><td class="num ${a.gain == null ? '' : sgn(a.gain)}">${a.gain == null ? '—' : (a.gain >= 0 ? '+' : '−') + usd(Math.abs(a.gain)) + (a.gainCost ? ` (${pct(a.gain / a.gainCost, 1)})` : '')}${a.costMissing ? '<span class="small muted"> *</span>' : ''}</td>
        <td class="num">${usd(a.cash)} <span class="small muted">${(a.cashPct * 100).toFixed(0)}%</span></td><td class="small">${a.rate ? `${a.rate.pct.toFixed(2)}% a year <span class="muted">(as of ${esc(a.rate.asOf || '')})</span>` : '<span class="muted">Not on file</span>'}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint">${A.accounts.some(a => a.costMissing) ? '* Some holdings have no cost on file, so their gain isn\'t counted. ' : ''}${A.cash > 0 ? `Cash that sits uninvested earns only what each brokerage pays on it${rates.length ? `; for example, ${usd(A.cash)} at ${rates[0].rate.pct.toFixed(2)}% would earn about ${usd(A.cash * rates[0].rate.pct / 100)} a year` : ''}. Rates change; check with your brokerage.` : ''}</p></section>
    <section class="block"><header><h2>By sector</h2></header><div class="panel" style="padding:16px 18px"><div class="secbar">${A.sectors.map((s, i) => `<span style="flex:${s.pct};background:${['#2563eb', '#E07A2E', '#15803d', '#7c3aed', '#0891b2', '#b45309', '#be185d', '#64748b'][i % 8]}" title="${esc(s.name)} ${(s.pct * 100).toFixed(0)}%"></span>`).join('')}</div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:10px">${A.sectors.map((s, i) => `<span class="small"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${['#2563eb', '#E07A2E', '#15803d', '#7c3aed', '#0891b2', '#b45309', '#be185d', '#64748b'][i % 8]};margin-right:4px"></span>${esc(s.name)} ${(s.pct * 100).toFixed(0)}%</span>`).join('')}</div></div></section>
    <section class="block"><header><h2>Top holdings, all accounts</h2></header><div class="list">${A.top.map(h => `<a class="row" href="#/stock/${esc(h.sym)}">${logo(h.sym, 'sm')}<div class="grow"><b>${esc(h.sym)}</b><div class="small muted">${h.accounts.map(esc).join(', ')}</div></div><div style="text-align:right"><b class="num">${usd(h.value)}</b><div class="small num ${h.gain == null ? 'muted' : sgn(h.gain)}">${(h.pct * 100).toFixed(1)}%${h.gainPct != null ? ' · ' + pct(h.gainPct, 1) : ''}</div></div></a>`).join('')}</div></section>
    ${digestRow()}
    <p class="hint">${esc(disclosure('notAdvice'))}</p>`;
}
function digestRow(){
  if (!Store.isPro()) return '';
  const f = ((Store.get('profiles', Store.myPid) || {}).digest || {}).freq || 'weekly';
  return `<section class="block"><header><h2>News digest</h2></header><div class="panel" style="padding:14px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div class="grow small">A roundup of news on the stocks in your accounts. Choose push or email in <a href="#/settings/notifications">Notifications</a>.</div>
    <div class="seg">${[['daily', 'Daily'], ['weekly', 'Weekly'], ['off', 'Off']].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="digestfreq" data-k="${k}">${l}</button>`).join('')}</div></div></section>`;
}
function moneyTaxes(){
  const y = ui.taxYear || '', T = moneyLoad('taxes' + y, '/api/money/taxes' + (y ? '?year=' + y : ''));
  if (!T) return '<div class="loading" style="min-height:30vh">Matching your buys and sells…</div>';
  if (T.error) return `<div class="panel empty">${esc(T.error)}</div>`;
  if (T.locked) return lockedPanel('Gains, tax lots and wash-sale warnings with Pro', 'Realized gains by year with a CSV for your tax preparer, open lots with how long until they turn long-term, and possible wash sales across all your brokerages.', 'money');
  const day = t => t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown', R = T.realized;
  return `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><label class="small" for="tx-y">Year</label><select class="input" id="tx-y" style="width:auto">${T.years.map(v => `<option ${v === T.year ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <a class="btn sm ghost" href="/api/money/taxes.csv?year=${T.year}" download>Download CSV</a><button class="btn sm ghost" data-act="taxrefresh">Refresh from brokerages</button></div>
    ${T.wash.length ? `<section class="block" style="margin-top:0"><header><h2>⚠ Possible wash sales</h2></header><div class="list">${T.wash.map(w => `<div class="row" style="display:block"><b>${esc(w.sym)}</b>: sold at a loss of ${usd(Math.abs(w.loss))} in ${esc(w.account)} on ${day(w.sold)}, and bought within 30 days${w.crossAccount ? ' in another account' : ''}: ${w.buys.map(b => `${shs(b.qty)} in ${esc(b.account)} on ${day(b.ts)}`).join('; ')}.${w.crossAccount ? ' <span class="tag ember">Across brokerages</span>' : ''}</div>`).join('')}</div>
      <p class="hint">When you sell at a loss and buy the same stock within 30 days before or after, the IRS may disallow the loss for now (a wash sale). Each brokerage only checks its own account, so these cross-account ones often go unreported. The rule also covers IRAs and a spouse's accounts, which Pocket can't see. Ask a tax professional how it applies to you.</p></section>` : ''}
    <section class="block" ${T.wash.length ? '' : 'style="margin-top:0"'}><header><h2>Realized gains, ${T.year}</h2></header><div class="panel" style="padding:16px 18px"><div class="kv"><div><span>Short-term (held a year or less)</span><b class="num ${sgn(R.short)}">${R.short >= 0 ? '+' : '−'}${usd(Math.abs(R.short))}</b></div><div><span>Long-term</span><b class="num ${sgn(R.long)}">${R.long >= 0 ? '+' : '−'}${usd(Math.abs(R.long))}</b></div><div><span>Sales</span><b class="num">${R.count}</b></div></div>
      ${R.unknown ? `<p class="small muted" style="margin:8px 0 0">${R.unknown} sale${R.unknown === 1 ? ' has' : 's have'} no matching buy in the history Pocket can see, so the cost isn't known.</p>` : ''}</div>
      ${R.sales.length ? `<div class="panel mtable" style="margin-top:10px"><table><thead><tr><th>Sold</th><th>Stock</th><th>Account</th><th>Qty</th><th>Bought</th><th>Gain</th><th>Term</th></tr></thead><tbody>${R.sales.slice(0, ui.taxAll ? 500 : 25).map(s => `<tr><td>${day(s.sold)}</td><td>${esc(s.sym)}</td><td>${esc(s.account)}</td><td class="num">${shs(s.qty)}</td><td>${day(s.acquired)}</td><td class="num ${s.gain == null ? '' : sgn(s.gain)}">${s.gain == null ? '—' : (s.gain >= 0 ? '+' : '−') + usd(Math.abs(s.gain))}</td><td>${s.term === 'long' ? 'Long' : s.term === 'short' ? 'Short' : '—'}</td></tr>`).join('')}</tbody></table></div>${R.sales.length > 25 && !ui.taxAll ? '<p><button class="btn sm ghost" data-act="taxall">Show all sales</button></p>' : ''}` : ''}</section>
    <section class="block"><header><h2>Open lots</h2></header>${T.lots.length ? `<div class="panel mtable"><table><thead><tr><th>Stock</th><th>Account</th><th>Bought</th><th>Qty</th><th>Cost</th><th>Gain now</th><th>Long-term</th></tr></thead><tbody>${T.lots.map(l => `<tr><td>${esc(l.sym)}</td><td>${esc(l.account)}</td><td>${day(l.acquired)}</td><td class="num">${shs(l.qty)}</td><td class="num">${usd(l.cost)}</td><td class="num ${sgn(l.gain)}">${l.gain >= 0 ? '+' : '−'}${usd(Math.abs(l.gain))}</td><td>${l.term === 'long' ? 'Yes' : `in ${l.longInDays} day${l.longInDays === 1 ? '' : 's'}`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="panel empty">No open lots in the history Pocket can see.</div>'}</section>
    <p class="hint">${T.practice ? 'Practice money: for learning how gains and lots work. ' : ''}Matched first in, first out within each account, from the trades Pocket can see${T.practice ? '' : ' (Alpaca, and linked brokerages that share trade history)'}. For your information only, not tax advice and not a tax form. Your brokerage's 1099-B is the official record and may differ.</p>`;
}

/* ---------- wash-sale note on order screens (198) ---------- */
const washCache = {};
function washSlot(sym, side, acct){
  if (!Store.isPro() || !feat('moneyTools')) return '';
  const k = [sym, side, acct || ''].join('|'), c = washCache[k];
  if (c && Date.now() - c.at < 5 * 60000) return washHTML(c.w);
  if (!c || c.at > 0) { washCache[k] = { at: 0, w: null }; Store.http('GET', `/api/money/washcheck?sym=${encodeURIComponent(sym)}&side=${side}${acct ? '&acct=' + encodeURIComponent(acct) : ''}`).then(r => { washCache[k] = { at: Date.now(), w: r.warn }; const el = document.querySelector(`[data-wash="${CSS.escape(k)}"]`); if (el) el.outerHTML = washHTML(r.warn); }, () => {}); }
  return `<div data-wash="${esc(k)}"></div>`;
}
function washHTML(w){
  if (!w) return '';
  const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `<div class="banner ember" style="margin:0 0 12px"><div style="flex:1"><b>Possible wash sale</b><div class="small">${w.kind === 'buyAfterLoss' ? `You sold ${esc(w.sym)} at a loss in ${esc(w.account)} on ${day(w.sold)}. Buying it within 30 days of that sale, in any account, may make that loss a wash sale (after ${day(w.until)} it wouldn't).` : `You bought ${esc(w.sym)} in ${esc(w.account)} on ${day(w.bought)}. Selling at a loss within 30 days of a purchase may be a wash sale.`} Not tax advice.</div></div></div>`;
}

/* ---------- insider trades on stock pages (170) ---------- */
function insidersSection(sym){
  ui.ins = ui.ins || {}; if (!ui.ins[sym]){ ui.ins[sym] = 'loading'; Store.http('GET', '/api/insiders/' + encodeURIComponent(sym)).then(r => { ui.ins[sym] = r; render(); }, () => { ui.ins[sym] = { count: 0, trades: [] }; render(); }); return ''; }
  const I = ui.ins[sym]; if (I === 'loading' || !I.count) return '';
  return `<section class="block"><header><h2>Insider trades</h2><span class="small muted">${I.buys} buy${I.buys === 1 ? '' : 's'}, ${I.sells} sale${I.sells === 1 ? '' : 's'} in the past year</span></header>
    ${I.locked ? `<div class="panel" style="padding:14px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div class="grow small">See who bought and sold, how much and at what price, and get alerts for stocks you own, with Pro.</div>${Store.canWrite ? '<button class="btn sm" data-act="upgrade">See Pro</button>' : ''}</div>`
      : `<div class="list">${I.trades.slice(0, 8).map(t => `<a class="row" href="${esc(t.url || '#')}" target="_blank" rel="noopener"><span class="tag ${t.code === 'P' ? 'blue' : 'ember'}">${t.code === 'P' ? 'Buy' : 'Sale'}</span><div class="grow small">${esc(t.line)}</div></a>`).join('')}</div>`}
    <p class="hint">From Form 4 filings with the SEC: open-market buys and sales by officers, directors and large owners. Insiders trade for many reasons, including taxes and planned sales.</p></section>`;
}

/* ---------- full track records and compare (160) ---------- */
function limitedRecord(kind, id, S){
  return `<section class="block"><header style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>Track record</h2>${riskBadge(S)}</header>
    <div class="panel" style="padding:18px 20px"><div class="kv"><div><span>Past 3 months</span><b class="${sgn(S.totalReturn)}">${pct(S.totalReturn)}</b></div><div><span>Trades a month</span><b>${(S.tradesPerMonth || 0).toFixed(1)}</b></div></div>
      ${S.series && S.series.length > 2 ? ichart('trl:' + id, S.series, '3m', { h: 110, label: 'Past 3 months', aria: 'Track record chart, past 3 months' }) : ''}
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:12px;padding:12px 14px;border-radius:12px;background:var(--surface-2)"><div class="grow small"><b>Full record with Pro</b>: every month since they started, worst drop, yearly swings, win rate and side-by-side compare.</div>${Store.canWrite ? '<button class="btn sm" data-act="upgrade" data-k="record">See Pro</button>' : ''}</div>
      <p class="hint" style="margin-top:12px">Practice-money results. Past results aren't a guarantee of future results.</p></div></section>`;
}
const p1 = v => { const x = Number((v * 100).toFixed(1)); return (x === 0 ? 0 : x).toFixed(1) + '%'; };
function vCompare(list){
  const ids = String(list || '').split(',').filter(Boolean).slice(0, 3);
  const head = `<div class="pagehead"><div>${backLink('#/explore', 'Explore')}<h1 style="margin-top:6px">Compare investors</h1><p class="muted">Side by side, from practice-money track records.</p></div></div>`;
  if (!Store.isPro()) return head + lockedPanel('Compare investors with Pro', 'Put up to three investors side by side: returns, worst drop, swings, win rate and how long they hold.', 'record');
  const people = Store.all('profiles').filter(p => p.name && !ids.includes(p.id) && p.id !== Store.myPid).sort((a, b) => a.name.localeCompare(b.name));
  const S = ids.map(id => statsFor('investor', id)), rows = [
    ['Return', s => s.full ? 'Since start' : 'Past year', s => `<b class="${sgn(s.totalReturn)}">${pct(s.totalReturn)}</b>`], ['Worst drop', null, s => p1(s.maxDrawdown)], ['Yearly swings', null, s => p1(s.volatility)],
    ['Risk score', null, s => s.thin ? '—' : `${s.riskScore} of 7`], ['Win rate', null, s => s.winRate == null ? '—' : `${Math.round(s.winRate * 100)}% of ${s.closedTrades} sells`], ['Best month', null, s => s.best ? pct(s.best.ret) : '—'], ['Worst month', null, s => s.worst ? pct(s.worst.ret) : '—'],
    ['Typical hold', null, s => s.avgHoldDays != null ? Math.round(s.avgHoldDays) + ' days' : '—'], ['Trades a month', null, s => (s.tradesPerMonth || 0).toFixed(1)], ['Tracked for', null, s => s.days + (s.days === 1 ? ' day' : ' days')]];
  return head + `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">${ids.length < 3 ? `<input class="input" id="cmp-add" list="cmp-list" placeholder="Add an investor" style="max-width:260px"><datalist id="cmp-list">${people.slice(0, 500).map(p => `<option value="${esc(p.name)}"></option>`).join('')}</datalist><button class="btn sm" data-act="cmpadd" data-k="${esc(ids.join(','))}">Add</button>` : ''}</div>
    ${ids.length ? `<div class="panel mtable"><table><thead><tr><th></th>${ids.map((id, i) => `<th>${avatar(id, 'sm')} <a href="#/u/${esc(id)}">${esc(Store.displayName(id))}</a> <button class="linkbtn small muted" data-act="cmprm" data-k="${esc(ids.filter(x => x !== id).join(','))}" aria-label="Remove">✕</button></th>`).join('')}</tr></thead><tbody>
      ${rows.map(([l, sub, f]) => `<tr><td class="small muted">${l}</td>${S.map(s => `<td class="num">${!s ? '…' : s.none ? '—' : f(s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="hint">Practice-money results; each investor's record covers a different length of time. Past results aren't a guarantee of future results. ${esc(disclosure('notAdvice'))}</p>` : '<div class="panel empty">Add investors to compare. You can also tap Compare on anyone\'s profile.</div>'}`;
}

/* ---------- trade journal (201) ---------- */
function vJournal(id){
  if (!Store.signedIn) return vProfile(null);
  const list = Store.all('journal').filter(j => j.pid === Store.myPid).sort((a, b) => b.ts - a.ts), tag = ui.jTag || '';
  const tags = [...new Set(list.flatMap(j => j.tags || []))].sort(), due = list.filter(j => j.reviewTs && j.reviewTs < Date.now() && !j.reviewedTs);
  const one = id && list.find(j => j.id === id);
  const card = j => { const now = j.sym ? Market.price(j.sym) : null, ch = j.priceAt && now ? now / j.priceAt - 1 : null;
    return `<article class="post" id="j-${esc(j.id)}"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${j.sym ? `<a class="sym" href="#/stock/${esc(j.sym)}"><b>${esc(j.sym)}</b></a>` : ''}${j.side ? `<span class="tag ${j.side === 'sell' ? 'ember' : 'blue'}">${j.side === 'sell' ? 'Sold' : 'Bought'}</span>` : ''}<span class="small muted">${new Date(j.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>${ch != null ? `<span class="small num ${sgn(ch)}">${pct(ch, 1)} since</span>` : ''}${(j.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      <div class="body" style="white-space:pre-wrap">${esc(j.text)}</div>
      ${j.review ? `<div class="panel small" style="padding:10px 12px;margin-top:8px"><b>Looking back${j.reviewedTs ? ', ' + new Date(j.reviewedTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}:</b> ${esc(j.review)}</div>` : j.reviewTs ? `<div class="small muted" style="margin-top:6px">${j.reviewTs < Date.now() ? '⏰ Time to review this note' : 'Review on ' + new Date(j.reviewTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>` : ''}
      ${Store.canWrite ? `<div style="display:flex;gap:12px;margin-top:8px;flex-wrap:wrap"><button class="linkbtn small" data-act="jreview" data-id="${j.id}">${j.review ? 'Edit review' : 'Add a look back'}</button><button class="linkbtn small" data-act="jedit" data-id="${j.id}">Edit</button>${j.sharedPostId ? '<span class="small muted">Shared</span>' : `<button class="linkbtn small" data-act="jshare" data-id="${j.id}">Share as a post</button>`}<button class="linkbtn small muted" data-act="jdel" data-id="${j.id}">Delete</button></div>` : ''}</article>`; };
  const shown = one ? [one] : list.filter(j => !tag || (j.tags || []).includes(tag));
  return `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Trade journal${earlyTag('journal')}</h1><p class="muted">Private notes on why you bought or sold, so you can look back later. Only you see them unless you share one.</p></div>${Store.canWrite && feat('journal') ? '<button class="btn" data-act="jnew">New note</button>' : ''}</div>
    ${!Store.isPro() ? `<p class="hint">Free: up to 5 notes (${list.length} used). Pro keeps as many as you like.</p>` : ''}
    ${due.length && !one ? `<div class="banner" style="margin-bottom:12px"><div style="flex:1">${due.length} note${due.length === 1 ? ' is' : 's are'} ready to look back on.</div></div>` : ''}
    ${tags.length && !one ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px"><button class="tag ${tag ? '' : 'blue'}" data-act="jtag" data-k="">All</button>${tags.map(t => `<button class="tag ${tag === t ? 'blue' : ''}" data-act="jtag" data-k="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    ${one ? '<p><a href="#/journal" class="small">See all notes</a></p>' : ''}<div class="list">${shown.map(card).join('') || '<div class="empty">No notes yet. Write one when you place a trade, then look back in a few months.</div>'}</div>`;
}
function journalSheet(o = {}){
  const j = o.id ? Store.get('journal', o.id) : null;
  openModal(`<header><h2>${j ? 'Edit note' : 'New journal note'}</h2><button class="x" data-close aria-label="Close">×</button></header>
    ${j ? '' : `<div class="grid2"><div class="field"><label for="jn-s">Stock (optional)</label><input class="input" id="jn-s" value="${esc(o.sym || '')}" list="jn-syms" placeholder="e.g. AAPL" autocomplete="off" style="text-transform:uppercase"><datalist id="jn-syms">${Market.LIST.slice(0, 400).map(x => `<option value="${x.s}">${esc(x.n)}</option>`).join('')}</datalist></div>
      <div class="field"><label for="jn-d">Look back in</label><select class="input" id="jn-d"><option value="">No reminder</option><option value="30">1 month</option><option value="90" selected>3 months</option><option value="180">6 months</option><option value="365">1 year</option></select></div></div>`}
    <div class="field"><label for="jn-t">Why${o.side ? ` did you ${o.side === 'sell' ? 'sell' : 'buy'}` : ''}?</label><textarea class="input" id="jn-t" rows="5" maxlength="2000" placeholder="What you expect, what would change your mind">${esc(j ? j.text : '')}</textarea></div>
    <div class="field"><label for="jn-g">Tags (optional)</label><input class="input" id="jn-g" value="${esc(j ? (j.tags || []).join(', ') : '')}" placeholder="e.g. earnings, long-term"></div>
    <button class="btn" id="jn-go" style="width:100%">Save note</button>`, sh => {
    sh.querySelector('#jn-go').onclick = async () => { const b = sh.querySelector('#jn-go'); b.disabled = true;
      try { if (j) await Store.act('journalEdit', { id: j.id, text: sh.querySelector('#jn-t').value, tags: sh.querySelector('#jn-g').value });
        else await Store.act('journalAdd', { sym: sh.querySelector('#jn-s').value.trim() || null, side: o.side || null, tradeId: o.tradeId || null, text: sh.querySelector('#jn-t').value, tags: sh.querySelector('#jn-g').value, reviewDays: Number(sh.querySelector('#jn-d').value) || null });
        closeModal(); toast('Saved to your journal.'); } catch (e){ b.disabled = false; if (/part of Pro|Pro keeps/.test(e.message)){ closeModal(); return upgradeSheet(() => journalSheet(o), 'journal'); } errToast(e); } };
  });
}
function journalReviewSheet(id){
  const j = Store.get('journal', id); if (!j) return;
  openModal(`<header><h2>Look back</h2><button class="x" data-close aria-label="Close">×</button></header><div class="panel small" style="padding:10px 12px;white-space:pre-wrap">${esc(j.text)}</div>
    <div class="field" style="margin-top:12px"><label for="jr-t">How did it go? What did you learn?</label><textarea class="input" id="jr-t" rows="4" maxlength="1000">${esc(j.review || '')}</textarea></div><button class="btn" id="jr-go" style="width:100%">Save</button>`, sh => {
    sh.querySelector('#jr-go').onclick = async () => { try { await Store.act('journalEdit', { id, review: sh.querySelector('#jr-t').value }); closeModal(); toast('Saved.'); } catch (e){ errToast(e); } }; });
}

/* ---------- extra practice portfolios (202) ---------- */
const myStrategies = () => Store.all('portfolios').filter(p => p.kind === 'extra' && p.owner === Store.myPid).sort((a, b) => a.createdTs - b.createdTs);
function vStrategies(){
  if (!Store.signedIn) return vProfile(null);
  if (Store.site.realMoney) return `<div class="panel empty" style="margin-top:24px">Extra practice portfolios live in Pocket Practice, <a href="https://app.pocketinvesting.com/#/strategies">app.pocketinvesting.com</a>.</div>`;
  const L = myStrategies(), main = Store.get('portfolios', Store.myPid), r = pf => pf ? Store.portfolioValue(pf) / (pf.startValue || 100000) - 1 : 0;
  return `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Practice strategies${earlyTag('strategies')}</h1><p class="muted">Extra practice portfolios to test ideas side by side: a dividend plan, a tech bet, an index-only control. Only you see them.</p></div>${Store.canWrite && Store.isPro() && feat('strategies') && L.length < 5 ? '<button class="btn" data-act="xpnew">New strategy</button>' : ''}</div>
    ${!Store.isPro() ? lockedPanel('Practice strategies with Pro', 'Up to 5 extra practice portfolios, each with its own cash, to compare approaches before you use your account.', 'strategies') : `
    <div class="list"><a class="row" href="#/portfolio"><div class="grow"><b>Main practice portfolio</b><div class="small muted">${main ? Object.keys(main.positions || {}).length : 0} holdings</div></div><div style="text-align:right"><b class="num">${main ? usd(Store.portfolioValue(main)) : '—'}</b><div class="small num ${sgn(r(main))}">${pct(r(main))}</div></div></a>
    ${L.map(p => `<a class="row" href="#/strategy/${esc(p.id)}"><div class="grow"><b>${esc(p.name)}</b><div class="small muted">${Object.keys(p.positions || {}).length} holdings · started ${new Date(p.createdTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div></div><div style="text-align:right"><b class="num">${usd(Store.portfolioValue(p))}</b><div class="small num ${sgn(r(p))}">${pct(r(p))}</div></div></a>`).join('')}</div>
    ${L.length ? '' : '<p class="hint">No strategies yet. Start one with its own practice cash.</p>'}`}
    <p class="hint">${esc(disclosure('practice'))}</p>`;
}
function vStrategy(id){
  const p = Store.get('portfolios', id); if (!p || p.kind !== 'extra') return `<div class="panel empty" style="margin-top:24px">Strategy not found.</div>`;
  const v = Store.portfolioValue(p), r = v / (p.startValue || 1) - 1;
  return `<div class="pagehead"><div>${backLink('#/strategies', 'Strategies')}<h1 style="margin-top:6px">${esc(p.name)}</h1><p class="muted">${p.note ? esc(p.note) + ' · ' : ''}started with ${usd(p.startValue, 0)} in practice money</p></div></div>
    <div class="panel" style="padding:16px 18px"><div class="kv"><div><span>Value</span><b class="num">${usd(v)}</b></div><div><span>Return</span><b class="num ${sgn(r)}">${pct(r)}</b></div><div><span>Cash</span><b class="num">${usd(p.cash)}</b></div></div></div>
    ${Store.canWrite ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0"><button class="btn" data-act="xptrade" data-id="${esc(id)}">Trade</button><button class="btn ghost sm" data-act="xprename" data-id="${esc(id)}">Rename</button><button class="btn ghost sm" data-act="xpdel" data-id="${esc(id)}">Delete</button></div>` : ''}
    <section class="block"><header><h2>Holdings</h2></header><div class="list">${Object.entries(p.positions || {}).map(([s, x]) => { const val = x.shares * Market.price(s), g = x.cost ? val / x.cost - 1 : null;
      return `<div class="row">${logo(s, 'sm')}<div class="grow"><b>${s}</b> <span class="small muted">${shs(x.shares)} shares</span></div><div style="text-align:right"><b class="num">${usd(val)}</b>${g != null ? `<div class="small num ${sgn(g)}">${pct(g)}</div>` : ''}</div>${Store.canWrite ? `<button class="btn sm ghost" data-act="xpsell" data-id="${esc(id)}" data-k="${s}">Sell</button>` : ''}</div>`; }).join('') || '<div class="empty">Nothing bought yet.</div>'}</div></section>
    <p class="hint">${esc(disclosure('practice'))} Strategies don't post to the feed, aren't copied by anyone, and only you can see them.</p>`;
}
function strategySheet(id, sym, sd){
  const p = id ? Store.get('portfolios', id) : null;
  if (!p) return openModal(`<header><h2>New practice strategy</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="field"><label for="xp-n">Name</label><input class="input" id="xp-n" maxlength="40" placeholder="e.g. Dividend plan"></div>
    <div class="field"><label for="xp-o">The idea (optional)</label><input class="input" id="xp-o" maxlength="300" placeholder="e.g. Only stocks with 3%+ yields"></div>
    <div class="field"><label for="xp-c">Starting practice cash</label><select class="input" id="xp-c"><option value="1000">$1,000</option><option value="10000" selected>$10,000</option><option value="100000">$100,000</option></select></div>
    <button class="btn" id="xp-go" style="width:100%">Start strategy</button>`, sh => { sh.querySelector('#xp-go').onclick = async () => { try { const r = await Store.act('createStrategy', { name: sh.querySelector('#xp-n').value, note: sh.querySelector('#xp-o').value, cash: +sh.querySelector('#xp-c').value }); closeModal(); location.hash = '#/strategy/' + r.id; } catch (e){ errToast(e); } }; });
  openModal(`<header><h2>${sd === 'sell' ? 'Sell' : 'Buy'} in ${esc(p.name)}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="field"><label for="xs-s">Stock or ETF</label><input class="input" id="xs-s" list="xs-syms" value="${esc(sym || '')}" placeholder="e.g. AAPL" autocomplete="off" ${sd === 'sell' ? 'readonly' : ''}><datalist id="xs-syms">${Market.LIST.slice(0, 400).map(x => `<option value="${x.s}">${esc(x.n)}</option>`).join('')}</datalist></div>
    ${sd === 'sell' ? `<p class="muted">Sell all ${shs(((p.positions || {})[sym] || {}).shares || 0)} shares.</p>` : `<div class="field"><label for="xs-a">Amount in dollars</label><input class="input num" id="xs-a" inputmode="decimal" value="${Math.min(1000, Math.floor(p.cash))}"><span class="hint">Strategy cash: ${usd(p.cash)}</span></div>`}
    <button class="btn" id="xs-go" style="width:100%">${sd === 'sell' ? 'Sell' : 'Buy'}</button>`, sh => {
    sh.querySelector('#xs-go').onclick = async () => { const b = sh.querySelector('#xs-go'); b.disabled = true;
      try { const s = sh.querySelector('#xs-s').value.trim().toUpperCase(); if (!Market.MAP[s]) throw Object.assign(new Error("That isn't a stock or ETF on Pocket."), { userFacing: true });
        const t = await Store.act('strategyTrade', sd === 'sell' ? { id, sym: s, side: 'sell', all: true } : { id, sym: s, side: 'buy', dollars: Number(sh.querySelector('#xs-a').value) });
        closeModal(); toast(`${sd === 'sell' ? 'Sold' : 'Bought'} ${shs(t.shares)} ${s} in ${p.name}.`); } catch (e){ b.disabled = false; errToast(e); } };
  });
}

/* ---------- values filters (204) ---------- */
function valuesData(){ if (!ui.vmap){ ui.vmap = 'loading'; Store.http('GET', '/api/values/map').then(r => { ui.vmap = r; render(); }, () => { ui.vmap = { map: {}, labels: {} }; }); } return ui.vmap === 'loading' ? null : ui.vmap; }
const myValues = () => (((Store.get('profiles', Store.myPid) || {}).values) || {});
function valuesOf(sym){ const V = valuesData(), ex = myValues().exclude || []; if (!V || !ex.length) return []; return (V.map[sym] || []).filter(k => ex.includes(k)).map(k => V.labels[k]); }
function valuesHidden(sym){ return myValues().hide !== false && valuesOf(sym).length > 0; }
function valuesChip(sym){ const v = valuesOf(sym); return v.length ? `<span class="tag ember" title="From your values filters">Outside your values: ${esc(v.join(', '))}</span>` : ''; }
function valuesSettings(){
  const V = valuesData(); if (!V) return '<div class="loading" style="min-height:20vh">Loading…</div>';
  const me = myValues(), ex = me.exclude || [];
  return `<p class="muted" style="margin-top:0">Leave out companies in categories you'd rather not own. Copied buys in these stocks are skipped (sells still go through so you can get out), stock pages say when a stock is in one, and lists can hide them.</p>
    ${!Store.isPro() ? `<div class="banner" style="margin-bottom:12px"><div style="flex:1">Values filters are part of Pro.</div>${Store.canWrite ? '<button class="btn sm" data-act="upgrade" data-k="values">See Pro</button>' : ''}</div>` : ''}
    <div class="list">${Object.entries(V.labels).map(([k, l]) => `<label class="row" style="cursor:pointer"><input type="checkbox" data-val="${k}" ${ex.includes(k) ? 'checked' : ''} ${Store.isPro() && Store.canWrite ? '' : 'disabled'}><div class="grow">${esc(l)}</div></label>`).join('')}</div>
    <label class="small" style="display:flex;gap:8px;align-items:center;margin:12px 0"><input type="checkbox" id="val-hide" ${me.hide !== false ? 'checked' : ''} ${Store.isPro() && Store.canWrite ? '' : 'disabled'}> Hide these stocks in Explore lists</label>
    ${Store.isPro() && Store.canWrite ? '<button class="btn" data-act="valsave">Save</button>' : ''}
    <p class="hint">Pocket's own lists: a company's industry code from its SEC filings where we have it, plus well-known names. Not a certified screen (for example, not a halal or ESG certification). Funds are checked as the fund itself, not by what they hold, so a broad index fund can still include these companies.</p>`;
}

/* ---------- gift Pro (165) ---------- */
function giftSection(){
  if (!billingOn()) return '';
  ui.gifts = ui.gifts || null; if (!ui.gifts){ ui.gifts = 'loading'; Store.http('GET', '/api/billing/gifts').then(r => { ui.gifts = r; render(); }, () => { ui.gifts = { gifts: [], prices: {} }; render(); }); return ''; }
  if (ui.gifts === 'loading') return '';
  const G = ui.gifts, P = G.prices || {};
  return `<section class="block"><header><h2>Give Pro</h2></header><div class="panel" style="padding:16px 18px"><p class="muted" style="margin-top:0">Buy months of Pro for a friend as a one-time payment. You get a code to give; it doesn't expire. They don't need a card.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div class="field" style="margin:0"><label for="gf-m">Gift</label><select class="input" id="gf-m">${[3, 6, 12].map(m => `<option value="${m}">${m} months · ${usd(P[m] || 0)}</option>`).join('')}</select></div><div class="field" style="margin:0;flex:1;min-width:160px"><label for="gf-n">For (optional)</label><input class="input" id="gf-n" maxlength="60" placeholder="Their name"></div><button class="btn" data-act="giftbuy">Buy gift</button></div>
    ${(G.gifts || []).length ? `<div class="list" style="margin-top:12px">${G.gifts.map(g => `<div class="row"><div class="grow"><b class="num">${esc(g.code)}</b> <span class="small muted">${g.months} months${g.toName ? ' for ' + esc(g.toName) : ''}</span></div>${g.redeemed ? '<span class="tag">Redeemed</span>' : `<button class="btn sm ghost" data-act="giftshare" data-k="${esc(g.link)}">Share</button>`}</div>`).join('')}</div>` : ''}
    <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><input class="input" id="gf-r" placeholder="Got a gift code? Enter it" style="flex:1;min-width:180px" autocomplete="off"><button class="btn sm ghost" data-act="giftredeem">Redeem</button></div></div></section>`;
}
function vGift(code){
  ui.giftInfo = ui.giftInfo || {}; const G = ui.giftInfo[code];
  if (!G){ ui.giftInfo[code] = 'loading'; Store.http('GET', '/api/billing/gift/' + encodeURIComponent(code)).then(r => { ui.giftInfo[code] = r; render(); }, e => { ui.giftInfo[code] = { error: e.message }; render(); }); }
  if (!G || G === 'loading') return '<div class="loading" style="min-height:30vh">Opening your gift…</div>';
  if (G.error) return `<div class="panel empty" style="margin-top:24px">${esc(G.error)}</div>`;
  return `<div class="panel" style="padding:24px;max-width:520px;margin:24px auto;text-align:center"><div style="font-size:44px">🎁</div><h1 style="margin:8px 0">${G.months} months of Pocket Investing Pro</h1><p class="muted">A gift from ${esc(G.from)}.</p>
    ${G.redeemed ? '<p><b>This gift has already been used.</b></p>' : Store.signedIn ? `<button class="btn" data-act="giftredeem" data-k="${esc(code)}">Redeem</button>` : `<p>Sign in or join to redeem it.</p><a class="btn" href="#/join">Join Pocket</a>`}</div>`;
}

/* ---------- actions ---------- */
function proAct(el, ev, busy){
  const id = el.dataset.id, k = el.dataset.k;
  switch (el.dataset.act){
    case 'taxyear': ui.taxYear = el.value; return render();
    case 'taxall': ui.taxAll = true; return render();
    case 'taxrefresh': return busy(async () => { const y = ui.taxYear || ''; ui.money = ui.money || {}; ui.money['taxes' + y] = await Store.http('GET', '/api/money/taxes?refresh=1' + (y ? '&year=' + y : '')); toast('Updated from your accounts.'); render(); });
    case 'digestfreq': return busy(async () => { await Store.act('setDigest', { freq: k }); toast(k === 'off' ? 'News digest off.' : `News digest: ${k}.`); });
    case 'compare': location.hash = '#/compare/' + encodeURIComponent(id); return;
    case 'cmpadd': { const v = (document.getElementById('cmp-add') || {}).value || '', p = Store.all('profiles').find(x => x.name && x.name.toLowerCase() === v.trim().toLowerCase()); if (!p) return toast('Pick an investor from the list.'); location.hash = '#/compare/' + [k, p.id].filter(Boolean).join(','); return; }
    case 'cmprm': location.hash = '#/compare/' + k; return;
    case 'jnew': return journalSheet({});
    case 'jtrade': return journalSheet({ sym: el.dataset.sym, side: el.dataset.side, tradeId: el.dataset.trade || null });
    case 'jedit': return journalSheet({ id });
    case 'jreview': return journalReviewSheet(id);
    case 'jtag': ui.jTag = k; return render();
    case 'jdel': if (!confirm('Delete this note?')) return; return busy(async () => { await Store.act('journalDelete', { id }); toast('Note deleted.'); });
    case 'jshare': if (!confirm('Share this note as a post? Your followers will see it.')) return; return busy(async () => { await Store.act('journalShare', { id }); toast('Shared.'); });
    case 'xpnew': return strategySheet(null);
    case 'xptrade': return strategySheet(id, '', 'buy');
    case 'xpsell': return strategySheet(id, k, 'sell');
    case 'xprename': { const p = Store.get('portfolios', id), n = prompt('New name', p ? p.name : ''); if (!n) return; return busy(async () => { await Store.act('renameStrategy', { id, name: n }); }); }
    case 'xpdel': if (!confirm('Delete this strategy and its history? This can\'t be undone.')) return; return busy(async () => { await Store.act('deleteStrategy', { id }); location.hash = '#/strategies'; toast('Strategy deleted.'); });
    case 'valsave': return busy(async () => { await Store.act('setValues', { exclude: [...document.querySelectorAll('[data-val]:checked')].map(i => i.dataset.val), hide: document.getElementById('val-hide').checked }); toast('Values filters saved.'); });
    case 'giftbuy': return busy(async () => { const r = await Store.http('POST', '/api/billing/gift', { months: +document.getElementById('gf-m').value, toName: document.getElementById('gf-n').value }); if (r.url) location.href = r.url; });
    case 'giftshare': return (async () => { const t = `A gift for you: Pocket Investing Pro. Redeem it here: ${k}`; try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Gift link copied.'); } } catch (e){} })();
    case 'giftredeem': return busy(async () => { const code = k || (document.getElementById('gf-r') || {}).value || ''; const r = await Store.http('POST', '/api/billing/gift/redeem', { code }); ui.gifts = null; ui.giftInfo = {};
      toast(r.as === 'credit' ? `Gift redeemed: ${usd(r.credit)} comes off your next Pro bills.` : `Gift redeemed: you have Pro for ${r.months} months.`); await Store.refreshMe(); location.hash = '#/billing'; });
  }
}

/* Portfolio page: links to the Pro tools. */
function proToolsRow(){
  if (!Store.signedIn) return '';
  const items = [feat('moneyTools') && ['#/money', '📊', 'Money tools', Store.site.realMoney ? 'All your accounts, dividends, gains and taxes' : 'Analysis, dividends, gains and taxes'],
    feat('journal') && ['#/journal', '📓', 'Trade journal', 'Why you bought, and how it went'],
    !Store.site.realMoney && feat('strategies') && ['#/strategies', '🧪', 'Practice strategies', 'Test ideas side by side'],
    !Store.site.realMoney && ['#/compare', '⚖️', 'Compare investors', 'Track records side by side']].filter(Boolean).concat(batch6Tools());
  return partnerCards('portfolio') + `<section class="block"><header><h2>Tools</h2>${Store.isPro() ? '' : '<span class="small muted">Some need Pro</span>'}</header><div class="grid2">${items.map(([h, i, t, s]) => `<a class="panel" href="${h}" style="padding:14px 16px;text-decoration:none;display:flex;gap:12px;align-items:center"><span style="font-size:24px" aria-hidden="true">${i}</span><div><b>${t}</b><div class="small muted">${s}</div></div></a>`).join('')}</div></section>`;
}
