/* Item 189: public profile pages at /@username, readable without an account and by search engines.
   Shows only what the member has made Public: name, photo, bio, Verified by Pocket, holdings (percentages),
   returns, public trades and the open groups they're in. Members can turn the page off in Settings, Privacy. */
const config = require('./config');
const vis = require('./visibility');
const Market = require('./market');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pctS = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(1) + '%';
function page({ title, desc, img, canonical, body, noindex }){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="profile"><meta property="og:url" content="${esc(canonical)}">
${img ? `<meta property="og:image" content="${esc(img)}">` : ''}<meta name="twitter:card" content="summary">${noindex ? '<meta name="robots" content="noindex">' : ''}
<link rel="icon" href="/icons/icon-192.png"><style>
body{margin:0;font-family:"DM Sans",system-ui,-apple-system,Segoe UI,sans-serif;background:#F6F4EF;color:#13233F;line-height:1.5}
.wrap{max-width:640px;margin:0 auto;padding:24px 18px 48px}.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:22px}
.brand{font-weight:700;color:#13233F;text-decoration:none}.btn{display:inline-block;background:#13233F;color:#fff;border-radius:999px;padding:10px 18px;text-decoration:none;font-weight:600}
.btn.ember{background:#E07A2E}.card{background:#fff;border-radius:16px;padding:20px;margin:0 0 14px;box-shadow:0 1px 2px rgba(19,35,63,.06)}
.head{display:flex;gap:16px;align-items:center}.av{width:72px;height:72px;border-radius:50%;background:#E7ECF4;display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:700;overflow:hidden;flex:none}
.av img{width:100%;height:100%;object-fit:cover}h1{margin:0;font-size:26px}h2{font-size:16px;margin:0 0 10px}.muted{color:#5b6679}.small{font-size:14px}
.tag{display:inline-block;background:#E7ECF4;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:600;margin-right:6px}.tag.v{background:#dbe8ff;color:#1d4ed8}
.row{display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid #eef1f6}.row:first-of-type{border-top:0}.gain{color:#15803d}.loss{color:#b91c1c}
.kv{display:flex;gap:18px;flex-wrap:wrap}.kv div{display:flex;flex-direction:column}.kv span{font-size:13px;color:#5b6679}.foot{font-size:12px;color:#5b6679;margin-top:22px}</style></head>
<body><div class="wrap"><div class="top"><a class="brand" href="${esc(config.appUrl)}/">Pocket Investing</a><a class="btn" href="${esc(config.appUrl)}/#/join">Join Pocket</a></div>${body}</div></body></html>`;
}
function notFound(res){ res.status(404).type('html').send(page({ title: 'Profile not found · Pocket Investing', desc: 'This profile isn’t public.', canonical: config.appUrl + '/', noindex: true,
  body: `<div class="card"><h1>This profile isn't public</h1><p class="muted">The member may have turned their public page off, or the username is wrong.</p><p><a class="btn" href="${esc(config.appUrl)}/">Go to Pocket Investing</a></p></div>` })); }
function mount(app, { q, verifiedFor, holdingsCompute }){
  app.get('/@:username', async (req, res) => {
    try {
      const uname = String(req.params.username || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40);
      const u = (await q('SELECT id, username FROM users WHERE lower(username) = $1', [uname])).rows[0]; if (!u) return notFound(res);
      const pid = 'u_' + u.id, p = ((await q('SELECT data FROM doc_profiles WHERE id = $1', [pid])).rows[0] || {}).data;
      if (!p || p.kind === 'demo' || (p.privacy || {}).webProfile === false || p.mutedReason === 'suspended') return notFound(res);
      const pr = p.privacy || {}, holdLevel = pr.needsChoice && !pr.chosenTs && config.realMoney ? 'private' : (vis.LEVELS.includes(pr.holdings) ? pr.holdings : 'public');
      const canonical = config.appUrl + '/@' + u.username, initial = esc((p.name || u.username).trim().charAt(0).toUpperCase());
      const img = p.photoV ? `${config.appUrl}/api/photo/${pid}?s=big&v=${p.photoV}` : '';
      let sections = '';
      /* verified and returns (real money) */
      if (config.realMoney){
        const v = await verifiedFor(q, u.id).catch(() => null);
        if (v && v.verified){
          const R = holdLevel === 'public' ? v.returns : null, cell = (l, x) => x == null ? '' : `<div><span>${l}</span><b class="${x >= 0 ? 'gain' : 'loss'}">${pctS(x)}</b></div>`;
          sections += `<div class="card"><h2><span class="tag v">✓ Verified by Pocket</span></h2><p class="small muted" style="margin:0 0 10px">Holdings${R ? ' and returns' : ''} come straight from ${esc(v.sources.join(' and '))}.</p>
            ${R ? `<div class="kv">${cell('1 month', R.m1)}${cell('3 months', R.m3)}${cell('1 year', R.y1)}${cell('Since connecting', R.all)}</div><p class="small muted">Deposits and withdrawals aren't counted as gains. Past results aren't a guarantee of future results.</p>` : ''}</div>`;
        }
      }
      /* holdings (percentages), only when Public */
      if (holdLevel === 'public'){
        let top = [];
        if (config.realMoney){ const h = await holdingsCompute(q, u.id, pr.holdingsLinked !== false).catch(() => null); top = (h && h.top) || []; }
        else {
          const pf = ((await q('SELECT data FROM doc_portfolios WHERE id = $1', [pid])).rows[0] || {}).data || {};
          const vals = Object.entries(pf.positions || {}).map(([s, x]) => [s, x.shares * Market.price(s)]).filter(x => x[1] > 0), tot = vals.reduce((t, x) => t + x[1], 0) + (pf.cash || 0);
          if (tot > 0){ top = vals.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([s, v]) => ({ sym: s, pct: Math.round(v / tot * 1000) / 10 }));
            const ret = tot / (pf.startValue || 100000) - 1;
            sections += `<div class="card"><h2>Practice portfolio</h2><div class="kv"><div><span>Return since joining</span><b class="${ret >= 0 ? 'gain' : 'loss'}">${pctS(ret)}</b></div></div><p class="small muted">Practice money, real market prices. Past results aren't a guarantee of future results.</p></div>`; }
        }
        if (top.length) sections += `<div class="card"><h2>Top holdings</h2>${top.map(x => `<div class="row"><b>${esc(x.sym)}</b><span class="muted">${Number(x.pct).toFixed(1)}% of portfolio</span></div>`).join('')}</div>`;
      }
      /* public trades */
      const posts = (await q(`SELECT data FROM doc_posts WHERE data->>'pid' = $1 AND data ? 'trade' AND (data->>'groupId') IS NULL AND coalesce(data->>'audience', 'public') = 'public' ORDER BY (data->>'ts')::bigint DESC LIMIT 6`, [pid])).rows.map(r => r.data);
      if (posts.length) sections += `<div class="card"><h2>Recent trades</h2>${posts.map(x => { const t = x.trade; return `<div class="row"><span><b>${t.side === 'sell' ? 'Sold' : 'Bought'}</b> ${esc(t.sym)}${t.real ? ' <span class="tag">real money</span>' : ''}</span><span class="muted small">${t.shares ? `${+Number(t.shares).toFixed(3)} @ $${Number(t.price).toFixed(2)}` : t.pct ? t.pct + '% of portfolio' : ''} · ${new Date(Number(x.ts)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span></div>`; }).join('')}</div>`;
      /* open groups */
      const gs = (await q(`SELECT g.id, g.data FROM doc_memberships m JOIN doc_groups g ON g.id = m.data->>'gid' WHERE m.data->>'pid' = $1 AND m.data->>'role' <> 'observer'`, [pid])).rows
        .filter(r => !((r.data.rules || {}).hidden) && ((r.data.rules || {}).joinMode || 'open') !== 'invite' && r.data.membership !== 'invite');
      if (gs.length) sections += `<div class="card"><h2>Groups</h2>${gs.slice(0, 8).map(r => `<div class="row"><b>${esc(r.data.name)}</b><span class="muted small">${r.data.ownerPid === pid ? 'Owner' : r.data.leadPid === pid ? 'Lead Trader' : 'Member'}</span></div>`).join('')}</div>`;
      const desc = `${p.name || u.username} invests on Pocket Investing${config.realMoney ? '' : ' (practice money)'}.${p.bio ? ' ' + String(p.bio).slice(0, 120) : ''}`;
      res.set('Cache-Control', 'public, max-age=300').type('html').send(page({ title: `${p.name || u.username} (@${u.username}) on Pocket Investing`, desc, img, canonical,
        body: `<div class="card"><div class="head"><div class="av">${img ? `<img src="${esc(img)}" alt="">` : initial}</div><div><h1>${esc(p.name || u.username)}</h1><div class="muted">@${esc(u.username)}</div></div></div>
          ${p.bio ? `<p style="margin:14px 0 0">${esc(p.bio)}</p>` : ''}<p style="margin:16px 0 0"><a class="btn ember" href="${esc(config.appUrl)}/#/u/${esc(pid)}">Follow on Pocket</a></p></div>
          ${sections}<p class="foot">Pocket Investing provides information and tools, not investment advice. Nothing here is a recommendation to buy or sell. Investing involves risk, including loss of principal.</p>` }));
    } catch (e){ console.error('public profile', e.message); notFound(res); }
  });
}
module.exports = { mount };
