/* Item 169: Advanced News with Pro. Everyone sees the same headlines at the same time; Pro adds news filters,
   news for a group's holdings, and alerts when news hits stocks held in any account (set in Notifications).
   Item 161: price alerts beyond three, and instant trade alerts from investors you follow, are Pro too. */
/* Stocks the member holds anywhere: practice, Alpaca and linked brokerages. */
function heldEverywhere(){
  const out = new Set(), pf = Store.get('portfolios', Store.myPid);
  Object.keys((pf && pf.positions) || {}).forEach(s => out.add(s));
  const R = ui.real; ((R && R.positions) || []).forEach(p => out.add(p.sym));
  try { if (typeof linkedAccounts === 'function') linkedAccounts().forEach(a => (a.positions || []).forEach(p => { if (p.kind !== 'crypto') out.add(p.sym); })); } catch (e){}
  return [...out].filter(s => /^[A-Z.]{1,6}$/.test(s));
}
const groupHoldings = gid => { const g = Store.get('groups', gid), lp = g && Store.get('portfolios', g.leadPid); return lp ? Object.entries(lp.positions || {}).sort((a, b) => b[1].shares * Market.price(b[0]) - a[1].shares * Market.price(a[0])).slice(0, 12).map(([s]) => s) : []; };
function newsFilterSyms(f, fallback){
  if (f === 'held') return heldEverywhere();
  if (f === 'watch') return ((Store.get('profiles', Store.myPid) || {}).watchlist || []).slice();
  if (f === 'follow'){ const fol = Store.all('follows').filter(x => x.from === Store.myPid).map(x => x.to), out = new Set();
    fol.forEach(pid => { const p = Store.get('portfolios', pid); Object.keys((p && p.positions) || {}).forEach(s => out.add(s)); }); return [...out].slice(0, 40); }
  if (String(f).startsWith('g:')) return groupHoldings(f.slice(2));
  return fallback;
}
/* The Explore news section, with filters for Pro. */
function exploreNews(defaultSyms){
  if (!Store.site.news) return '';
  const pro = Store.isPro(), f = pro ? (ui.newsFilter || 'all') : 'all', signed = Store.signedIn && Store.get('profiles', Store.myPid);
  const opts = [['all', 'All'], ['held', 'My holdings'], ['watch', 'Watchlist'], ['follow', 'Investors I follow']].concat(Store.myGroups().slice(0, 4).map(g => ['g:' + g.id, g.name]));
  const chips = signed ? `<div class="chips one" style="margin:0 0 8px" role="group" aria-label="News filters">${opts.map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="newsf" data-k="${esc(k)}"${!pro && k !== 'all' ? ' aria-label="' + esc(l) + ', part of Pro"' : ''}>${esc(l)}${!pro && k !== 'all' ? ' 🔒' : ''}</button>`).join('')}</div>` : '';
  const syms = newsFilterSyms(f, defaultSyms);
  const body = syms.length ? newsSection(f === 'all' ? 'Market news' : 'News: ' + (opts.find(o => o[0] === f) || [0, ''])[1], syms, (ui.exAll || {}).news ? 15 : 5, { id: 'ex-news', more: 'news' })
    : `<section class="block"><header><h2>Market news</h2></header><div class="panel empty">${f === 'all' ? 'No headlines right now.' : 'Nothing to show for this filter yet.'}</div></section>`;
  return chips + body;
}
/* A group's holdings in the news (Pro); a one-line teaser on Free. */
function groupNews(g, role){
  if (!Store.site.news || !role) return '';
  const syms = groupHoldings(g.id); if (!syms.length) return '';
  if (!Store.isPro()) return `<p class="small" style="margin:0 0 12px"><button class="linkbtn small" data-act="newspro">See news on ${esc(g.name)}'s holdings with Pro</button></p>`;
  return newsSection(`In the news: ${esc(g.name)}'s holdings`, syms, 3);
}
function newsAct(el, ev, busy){
  switch (el.dataset.act){
    case 'newsf': if (!Store.isPro() && el.dataset.k !== 'all') return upgradeSheet(() => { ui.newsFilter = el.dataset.k; render(); }, 'news'); ui.newsFilter = el.dataset.k; return render();
    case 'newspro': return upgradeSheet(() => render(), 'news');
  }
}

/* Item 197: copy controls for an investor you copy or a group you're in. */
const COPY_SECTORS = ['Technology', 'Communication', 'Consumer', 'Consumer staples', 'Financials', 'Energy', 'Health care', 'Industrials', 'Real estate', 'Utilities', 'Materials', 'Broad market ETF', 'Dividend ETF'];
function copyControlsSheet(o){
  const rel = o.gid ? Store.membership(o.gid) || {} : Store.all('copies').find(c => c.from === Store.myPid && c.to === o.pid) || {};
  const who = o.gid ? ((Store.get('groups', o.gid) || {}).name || 'this group') : Store.displayName(o.pid), ex = new Set(rel.excludeSectors || []);
  openModal(`<header><h2>Copy controls</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">How you copy ${esc(who)}. Every trade still asks for your approval; these decide which trades ask, and how big.</p>
    <label class="row" style="cursor:pointer;margin-bottom:10px"><div class="grow"><b>Pause copying</b><div class="small muted">No new copy requests until you turn this off. You keep what you have.</div></div><input type="checkbox" id="cc-pause" ${rel.copyPaused ? 'checked' : ''} style="width:22px;height:22px"></label>
    <div class="grid2"><div class="field"><label for="cc-pct">Copy size</label><select class="input" id="cc-pct">${[0.1, 0.25, 0.5, 0.75, 1].map(v => `<option value="${v}" ${(rel.copyPct ?? 1) === v ? 'selected' : ''}>${v * 100}% of their size</option>`).join('')}</select><span class="hint">Sized as a share of your account, like theirs.</span></div>
      <div class="field"><label for="cc-max">Most per copied buy ($)</label><input class="input num" id="cc-max" type="number" min="1" step="1" inputmode="decimal" placeholder="No limit" value="${rel.maxUsd || ''}"><span class="hint">Bigger copies are sized down to this.</span></div></div>
    <div class="field"><label for="cc-ex">Never copy these stocks</label><input class="input" id="cc-ex" placeholder="e.g. TSLA, GME" value="${esc((rel.exclude || []).join(', '))}" autocomplete="off"></div>
    <div class="field"><label>Never copy these sectors</label><div class="chips" style="flex-wrap:wrap">${COPY_SECTORS.map(s => `<label style="display:inline-flex;gap:6px;align-items:center;margin:0 12px 8px 0"><input type="checkbox" class="cc-sec" value="${esc(s)}" ${ex.has(s) ? 'checked' : ''}> ${esc(s)}</label>`).join('')}</div></div>
    <p class="hint">Skipped trades don't ask for approval. Applies to practice and brokerage accounts.</p>
    <button class="btn" id="cc-go" style="width:100%">Save</button>`, sh => {
    sh.querySelector('#cc-go').onclick = async () => { const b = sh.querySelector('#cc-go'); b.disabled = true;
      try {
        await Store.api('setCopyControls', { gid: o.gid || null, pid: o.pid || null, paused: sh.querySelector('#cc-pause').checked, pct: +sh.querySelector('#cc-pct').value, maxUsd: sh.querySelector('#cc-max').value || null,
          exclude: sh.querySelector('#cc-ex').value, excludeSectors: [...sh.querySelectorAll('.cc-sec')].filter(c => c.checked).map(c => c.value) });
        closeModal(); toast('Copy controls saved.');
      } catch (e){ errToast(e); b.disabled = false; } };
  });
}
