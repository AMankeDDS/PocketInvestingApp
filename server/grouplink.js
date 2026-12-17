/* Item 208: a group's custom link, /g/name, with a share preview; it opens the group in the app.
   Item 180: QR codes for invite links (only for this site's own addresses). */
const config = require('./config');
const qrcode = require('qrcode');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function mount(app, { q }){
  app.get('/g/:slug', async (req, res) => {
    try {
      const slug = String(req.params.slug || '').toLowerCase().slice(0, 40);
      const r = (await q(`SELECT id, data FROM doc_groups WHERE data->>'slug' = $1`, [slug])).rows[0];
      if (!r) return res.redirect(302, '/#/groups');
      const g = r.data, url = config.appUrl + '/#/group/' + r.id, hidden = !!((g.rules || {}).hidden);
      const n = (await q(`SELECT count(*)::int AS n FROM doc_memberships WHERE data->>'gid' = $1 AND data->>'role' <> 'observer'`, [r.id])).rows[0].n;
      const title = hidden ? 'A group on Pocket Investing' : `${g.name} · Pocket Investing`, desc = hidden ? 'Invest together on Pocket Investing.' : (g.description || `${n} member${n === 1 ? '' : 's'} investing together on Pocket.`).slice(0, 200);
      const img = !hidden && g.photoV ? `${config.appUrl}/api/photo/g_${r.id}?s=big&v=${g.photoV}` : `${config.appUrl}/icons/icon-512.png`;
      res.set('Cache-Control', 'public, max-age=300').type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(config.appUrl + '/g/' + slug)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(config.appUrl + '/g/' + slug)}"><meta property="og:image" content="${esc(img)}"><meta name="twitter:card" content="summary">
${hidden ? '<meta name="robots" content="noindex">' : ''}<meta http-equiv="refresh" content="0;url=${esc(url)}"></head>
<body style="font-family:system-ui,sans-serif;padding:24px"><p>Opening <a href="${esc(url)}">${esc(hidden ? 'the group' : g.name)}</a> on Pocket Investing…</p><script>location.replace(${JSON.stringify(url)})</script></body></html>`);
    } catch (e){ res.status(500).type('text').send('Something went wrong.'); }
  });
  app.get('/api/qr.svg', async (req, res) => {
    const u = String(req.query.u || '').slice(0, 300);
    let host = ''; try { const x = new URL(u); host = /^https?:$/.test(x.protocol) ? x.host : ''; } catch (e){}
    const ours = [new URL(config.appUrl).host, req.get('host')].filter(Boolean);
    if (!host || !ours.includes(host)) return res.status(400).type('text').send('Only Pocket links.');
    try { const svg = await qrcode.toString(u, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#13233F', light: '#FFFFFF' } });
      res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).send(svg); }
    catch (e){ res.status(500).end(); }
  });
}
module.exports = { mount };
