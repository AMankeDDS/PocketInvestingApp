/* Item 185: famous portfolios from SEC 13F filings. Past holdings, reported up to 45 days after each quarter. */
const FAMOUS_NOTE = "From SEC 13F filings, which come out up to 45 days after each quarter ends. They list US stocks and some other holdings, not cash, bonds or short positions. These are past holdings, not what the manager owns today.";
function famousSection(){
  if (!feat('famous')) return '';
  if (!ui.famous){ ui.famous = 'loading'; Store.http('GET', '/api/famous').then(r => { ui.famous = r; render(); }, () => { ui.famous = { list: [] }; render(); }); return ''; }
  const L = ((ui.famous || {}).list || []).filter(f => !f.pending); if (!L.length) return '';
  return `<section class="block"><header><h2>Famous portfolios</h2><span class="small muted">Past holdings from SEC 13F filings, which come out up to 45 days after each quarter</span></header><div class="list">${L.map(f => `<a class="row" href="#/famous/${esc(f.cik)}"><div class="grow"><b>${esc(f.name)}</b><div class="small muted">${esc(f.person || '')}${f.person ? ' · ' : ''}${f.count} holdings · quarter ended ${fmtQDay(f.period)}</div></div>
    <div class="small muted" style="text-align:right">${(f.holdings || []).slice(0, 3).map(h => esc(h.ticker || h.name)).join(', ')}</div></a>`).join('')}</div></section>`;
}
const fmtQDay = s => s ? new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
function vFamous(cik){
  ui.famousOne = ui.famousOne || {}; const F = ui.famousOne[cik];
  if (!F){ ui.famousOne[cik] = 'loading'; Store.http('GET', '/api/famous/' + encodeURIComponent(cik)).then(r => { ui.famousOne[cik] = r; render(); }, e => { ui.famousOne[cik] = { error: e.message }; render(); }); }
  const head = t => `<div class="pagehead"><div>${backLink('#/explore', 'Explore')}<h1 style="margin-top:6px">${t}</h1></div></div>`;
  if (!F || F === 'loading') return head('Famous portfolio') + '<div class="loading" style="min-height:20vh">Loading the filing…</div>';
  if (F.error) return head('Famous portfolio') + `<div class="panel empty">${esc(F.error)}</div>`;
  if (F.pending) return head(esc(F.name)) + `<div class="panel empty">We haven't loaded this filing yet. Check back soon.</div>`;
  const tag = c => ({ new: '<span class="tag blue">New</span>', added: '<span class="tag">Added</span>', reduced: '<span class="tag ember">Reduced</span>' }[c] || '');
  const tradable = F.holdings.filter(h => h.ticker && Market.MAP[h.ticker]);
  return head(esc(F.name)) + `<p class="muted" style="margin-top:-8px">${esc(F.person || '')}${F.person ? ' · ' : ''}${F.count} holdings · quarter ended ${fmtQDay(F.period)}, filed ${fmtQDay(F.filed)}</p>
    <div class="banner" style="margin-bottom:14px"><div class="small">${esc(FAMOUS_NOTE)}</div></div>
    ${!Store.site.realMoney && Store.signedIn && Store.canWrite && tradable.length ? `<p><button class="btn" data-act="mixtry" data-k="${esc(cik)}">Try this mix with practice money</button> <span class="small muted">${tradable.length} of ${F.count} holdings can be traded on Pocket.</span></p>` : ''}
    <section class="block"><header><h2>Holdings</h2>${F.compared ? '<span class="small muted">Changes since the quarter before</span>' : ''}</header><div class="list">${F.holdings.slice(0, 60).map(h => `<${h.ticker && Market.MAP[h.ticker] ? `a href="#/stock/${esc(h.ticker)}"` : 'div'} class="row">${h.ticker && Market.MAP[h.ticker] ? logo(h.ticker, 'sm') : ''}<div class="grow"><b>${esc(h.ticker || '')}</b> <span class="small muted">${esc(h.name)}</span> ${tag(h.change)}</div><span class="num">${(h.pct * 100).toFixed(1)}%</span></${h.ticker && Market.MAP[h.ticker] ? 'a' : 'div'}>`).join('')}</div></section>
    ${F.sold && F.sold.length ? `<section class="block"><header><h2>Sold since the quarter before</h2></header><div class="panel" style="padding:14px 18px">${F.sold.map(s => esc(s.ticker || s.name)).join(', ')}</div></section>` : ''}
    <p class="hint">${esc(disclosure('notAdvice'))} ${esc(disclosure('pastResults'))}</p>`;
}
function mixSheet(cik){
  const F = (ui.famousOne || {})[cik]; if (!F || !F.holdings) return;
  const mix = F.holdings.filter(h => h.ticker && Market.MAP[h.ticker]).slice(0, 25).map(h => ({ sym: h.ticker, w: h.pct })), tot = mix.reduce((t, x) => t + x.w, 0);
  const cash = (Store.get('portfolios', Store.myPid) || {}).cash || 0, dflt = Math.max(10, Math.min(cash, 1000));
  openModal(`<header><h2>Try ${esc(F.name)}'s mix</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">Buys their ${mix.length} largest tradable holdings in the same proportions, with practice money. ${esc(FAMOUS_NOTE)}</p>
    <div class="field"><label for="mx-a">Amount to invest</label><input class="input num" id="mx-a" inputmode="decimal" value="${dflt}"><span class="hint">You have ${usd(cash)} in practice cash.</span></div>
    <div class="list" id="mx-l" style="margin:10px 0"></div><button class="btn" id="mx-go" style="width:100%">Buy with practice money</button>`, sh => {
    const draw = () => { const a = Number(sh.querySelector('#mx-a').value) || 0; sh.querySelector('#mx-l').innerHTML = mix.map(x => `<div class="row">${logo(x.sym, 'sm')}<div class="grow"><b>${x.sym}</b> <span class="small muted">${(x.w / tot * 100).toFixed(1)}%</span></div><b class="num">${usd(a * x.w / tot)}</b></div>`).join(''); };
    sh.querySelector('#mx-a').oninput = draw; draw();
    sh.querySelector('#mx-go').onclick = async () => { const b = sh.querySelector('#mx-go'); b.disabled = true;
      try { const r = await Store.api('buyMix', { mix, amount: Number(sh.querySelector('#mx-a').value), source: cik }); closeModal(); toast(`Bought ${r.filled.length} stock${r.filled.length === 1 ? '' : 's'} with practice money${r.skipped.length ? ` (skipped ${r.skipped.join(', ')}: under $1)` : ''}.`); }
      catch (e){ b.disabled = false; if (/part of Pro/.test(e.message)){ closeModal(); return upgradeSheet(() => mixSheet(cik), 'copyonce'); } errToast(e); } };
  });
}
