/* Item 187: free portfolio check. Facts about your own accounts, not advice. */
function vCheck(){
  if (!Store.signedIn) return `<div class="panel empty" style="margin-top:24px">Sign in to check your portfolio.</div>`;
  const head = `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Portfolio check</h1><p class="muted">A quick look at your ${Store.site.realMoney ? 'accounts' : 'practice portfolio'}: concentration, fund fees, overlap, dividends and how it's done.</p></div></div>`;
  if (!ui.check){ ui.check = 'loading'; Store.http('GET', '/api/check').then(r => { ui.check = r; render(); }, e => { ui.check = { error: e.message }; render(); }); }
  const C = ui.check;
  if (C === 'loading') return head + '<div class="loading" style="min-height:20vh">Checking your portfolio…</div>';
  if (C.error) return head + `<div class="panel empty">${esc(C.error)}</div>`;
  if (C.empty) return head + `<div class="panel empty">Nothing to check yet. ${Store.site.realMoney ? 'Open or connect an account with one of our brokerage partners' : 'Buy something in your practice account'} and come back.</div>`;
  const p1 = x => (x * 100).toFixed(1) + '%', card = (t, b) => `<section class="block"><header><h2>${t}</h2></header><div class="panel" style="padding:16px 18px">${b}</div></section>`;
  const conc = C.concentration, F = C.fees, D = C.dividends, P = C.performance;
  return head
    + card('Concentration', `<div class="kv"><div><span>Largest holding</span><b>${esc(conc.top1Sym)} · ${p1(conc.top1)}</b></div><div><span>Top 3 together</span><b>${p1(conc.top3)}</b></div><div><span>Holdings</span><b>${C.count}</b></div></div>
        <p class="small muted" style="margin:10px 0 0">The bigger one holding is, the more your results depend on that one company or fund.</p>
        <div class="list" style="margin-top:10px">${C.top.map(t => `<div class="row"><b class="sym">${esc(t.sym)}</b><div class="grow small muted">${esc(t.where.join(', '))}</div><span class="num">${p1(t.pct)}</span></div>`).join('')}</div>`)
    + card('Fund fees', F.funds.length ? `<div class="kv"><div><span>Average fund fee</span><b>${F.weighted.toFixed(3)}% a year</b></div><div><span>About</span><b>${usd(F.yearlyFees)} a year</b></div></div>
        <div class="list" style="margin-top:10px">${F.funds.map(f => `<div class="row"><b class="sym">${esc(f.sym)}</b><div class="grow"></div><span class="num">${f.er}% a year · ${usd(f.cost)}</span></div>`).join('')}</div>
        <p class="hint" style="margin-top:8px">From each fund's published expense ratio; check the fund's page for the latest. Fees come out of the fund's value, not as a bill.${F.otherFunds.length ? ` Not in our list yet: ${esc(F.otherFunds.join(', '))}.` : ''}</p>` : `<p class="muted" style="margin:0">No funds in your portfolio, so no fund fees.${F.otherFunds.length ? ` (We don't have fees for ${esc(F.otherFunds.join(', '))} yet.)` : ''}</p>`)
    + card('Overlap', C.overlap.length ? `<ul style="margin:0;padding-left:20px;line-height:1.6">${C.overlap.map(o => `<li>${esc(o.text)}</li>`).join('')}</ul>` : `<p class="muted" style="margin:0">No overlap found between your funds and stocks.</p>`)
    + card('Dividends (estimated)', D.list.length ? `<div class="kv"><div><span>About a year</span><b>${usd(D.income)}</b></div><div><span>Yield</span><b>${p1(D.yield)}</b></div></div>
        <p class="hint" style="margin-top:8px">Rough estimates from recent yields. Companies can change or stop dividends.</p>` : `<p class="muted" style="margin:0">None of your holdings are in our dividend list.</p>`)
    + (P ? card('Next to the S&P 500', `<div class="kv"><div><span>${Store.site.realMoney ? 'Your accounts' : 'Your practice portfolio'}</span><b class="num ${sgn(P.ret)}">${pct(P.ret)}</b></div>${P.spy != null ? `<div><span>S&P 500 (SPY)</span><b class="num ${sgn(P.spy)}">${pct(P.spy)}</b></div>` : ''}</div>
        <p class="hint" style="margin-top:8px">Since ${new Date(P.sinceTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}${Store.site.realMoney ? ', from your Alpaca account history' : ''}. ${esc(disclosure('pastResults'))}</p>`) : '')
    + `<p class="hint" style="margin-top:18px">${esc(disclosure('notAdvice'))}</p>`;
}
const checkCard = () => Store.signedIn ? `<a class="banner" href="#/check" style="text-decoration:none;margin:0 0 14px"><div style="flex:1"><b>Free portfolio check</b><div class="small">Concentration, fund fees, overlap and dividends, in 30 seconds.</div></div><span class="btn sm">Check it</span></a>` : '';
