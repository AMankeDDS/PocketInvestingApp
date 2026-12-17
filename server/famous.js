/* Item 185: famous portfolios from SEC 13F filings. Large investment managers report their US stock holdings
   each quarter, up to 45 days after the quarter ends. Pocket reads the latest two filings from SEC EDGAR,
   shows each holding as a % of the reported total, and what changed since the quarter before.
   These are past holdings, not what the manager owns today. */
const config = require('./config');
const DATA = process.env.SEC_DATA_URL || 'https://data.sec.gov', WWW = process.env.SEC_WWW_URL || 'https://www.sec.gov';
const UA = process.env.SEC_USER_AGENT || 'Pocket Investing support@pocketinvesting.com';
const DEFAULT_FILERS = [
  { cik: '0001067983', name: 'Berkshire Hathaway', person: 'Warren Buffett' },
  { cik: '0001336528', name: 'Pershing Square', person: 'Bill Ackman' },
  { cik: '0001350694', name: 'Bridgewater Associates', person: 'Founded by Ray Dalio' },
  { cik: '0001697748', name: 'ARK Investment Management', person: 'Cathie Wood' }
];
let d = null, tickerMap = null;
/* 13F filings abbreviate names; these common ones don't match the SEC company list by name. */
const ALIAS = { 'BANK AMER': 'BAC', 'OCCIDENTAL PETE': 'OXY', 'ALPHABET': 'GOOGL', 'CAPITAL ONE FINL': 'COF', 'AMAZON COM': 'AMZN', 'META PLATFORMS': 'META', 'MICROSOFT': 'MSFT', 'NVIDIA': 'NVDA',
  'VISA': 'V', 'MASTERCARD': 'MA', 'UNITEDHEALTH GROUP': 'UNH', 'JPMORGAN CHASE AND': 'JPM', 'BERKSHIRE HATHAWAY DEL': 'BRK.B', 'BERKSHIRE HATHAWAY': 'BRK.B', 'TAIWAN SEMICONDUCTOR MFG': 'TSM' };
async function sec(url, as){ const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: as === 'text' ? 'application/xml,text/xml,*/*' : 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('SEC ' + r.status + ' for ' + url.replace(/^https?:\/\/[^/]+/, '')); return as === 'text' ? r.text() : r.json(); }
const norm = s => String(s || '').toUpperCase().replace(/['\u2019]/g, '').replace(/&/g, ' AND ').replace(/[^A-Z0-9 ]/g, ' ').replace(/\b(THE|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|PLC|SA|NV|AG|LP|LLC|HLDGS|HOLDINGS|DEL|NEW|COM|CL A|CL B|CLASS A|CLASS B)\b/g, ' ').replace(/\s+/g, ' ').trim();
async function tickers(){
  if (tickerMap) return tickerMap;
  const j = await sec(WWW + '/files/company_tickers.json'), m = new Map();
  for (const k of Object.keys(j)){ const t = j[k]; const n = norm(t.title); if (n && !m.has(n)) m.set(n, t.ticker); }
  return (tickerMap = m);
}
function parseTable(xml){
  const out = {}, get = (b, tag) => { const m = new RegExp(`<(?:\\w+:)?${tag}>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'i').exec(b); return m ? m[1].trim() : ''; };
  const re = /<(?:\w+:)?infoTable>([\s\S]*?)<\/(?:\w+:)?infoTable>/gi; let m;
  while ((m = re.exec(xml))){
    const b = m[1]; if (get(b, 'putCall')) continue;
    const cusip = get(b, 'cusip'), value = Number(get(b, 'value')) || 0; if (!cusip || !(value > 0)) continue;
    const o = out[cusip] || (out[cusip] = { cusip, name: get(b, 'nameOfIssuer').replace(/&amp;/g, '&'), cls: get(b, 'titleOfClass'), value: 0, shares: 0 });
    o.value += value; o.shares += Number(get(b, 'sshPrnamt')) || 0;
  }
  return Object.values(out);
}
async function latestTwo(cik){
  const j = await sec(`${DATA}/submissions/CIK${cik}.json`), r = j.filings && j.filings.recent; if (!r) return [];
  const out = []; for (let i = 0; i < r.form.length && out.length < 2; i++) if (r.form[i] === '13F-HR') out.push({ acc: r.accessionNumber[i], filed: r.filingDate[i], period: r.reportDate[i] });
  return out;
}
async function holdingsOf(cik, f){
  const base = `${WWW}/Archives/edgar/data/${Number(cik)}/${f.acc.replace(/-/g, '')}`;
  const idx = await sec(base + '/index.json'), files = ((idx.directory || {}).item || []).map(x => x.name).filter(n => /\.xml$/i.test(n) && !/primary_doc/i.test(n));
  if (!files.length) throw new Error('No holdings table in filing ' + f.acc);
  const rows = parseTable(await sec(base + '/' + files[0], 'text')), T = await tickers().catch(() => new Map());
  const total = rows.reduce((t, x) => t + x.value, 0);
  return rows.map(x => ({ cusip: x.cusip, name: x.name, cls: x.cls, ticker: ALIAS[norm(x.name)] || T.get(norm(x.name)) || null, pct: total ? x.value / total : 0, shares: x.shares })).sort((a, b) => b.pct - a.pct);
}
async function migrate(q){ await q(`CREATE TABLE IF NOT EXISTS famous_filings (cik text NOT NULL, acc text NOT NULL, period date, filed date, holdings jsonb NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (cik, acc))`); }
async function filers(){ const s = await d.getSetting('famous', null); return Array.isArray(s) && s.length ? s : DEFAULT_FILERS; }
async function refresh(){
  const out = [];
  for (const f of await filers()){
    try {
      for (const fl of await latestTwo(f.cik)){
        if ((await d.q('SELECT 1 FROM famous_filings WHERE cik = $1 AND acc = $2', [f.cik, fl.acc])).rows.length) continue;
        const h = await holdingsOf(f.cik, fl);
        await d.q('INSERT INTO famous_filings (cik, acc, period, filed, holdings) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING', [f.cik, fl.acc, fl.period, fl.filed, JSON.stringify(h)]);
        await new Promise(r => setTimeout(r, 300));
      }
      out.push({ cik: f.cik, ok: true });
    } catch (e){ out.push({ cik: f.cik, ok: false, error: e.message }); console.error('13F', f.cik, e.message); }
  }
  return out;
}
async function view(cik, full){
  const f = (await filers()).find(x => x.cik === cik); if (!f) return null;
  const rows = (await d.q('SELECT period, filed, holdings FROM famous_filings WHERE cik = $1 ORDER BY period DESC, filed DESC LIMIT 2', [cik])).rows;
  if (!rows.length) return Object.assign({ pending: true }, f);
  const cur = rows[0].holdings, prev = rows[1] ? rows[1].holdings : null, pmap = new Map((prev || []).map(x => [x.cusip, x]));
  const withChange = cur.map(x => { const p = pmap.get(x.cusip); return Object.assign({}, x, { change: !prev ? null : !p ? 'new' : x.shares > p.shares * 1.02 ? 'added' : x.shares < p.shares * 0.98 ? 'reduced' : 'same' }); });
  const sold = prev ? prev.filter(p => !cur.some(x => x.cusip === p.cusip)).map(p => ({ name: p.name, ticker: p.ticker })) : [];
  const day = x => x ? new Date(x).toISOString().slice(0, 10) : null;
  return Object.assign({}, f, { period: day(rows[0].period), filed: day(rows[0].filed), count: cur.length, holdings: full ? withChange : withChange.slice(0, 5), sold: full ? sold : sold.length, compared: !!prev });
}
function mount(app, deps){
  d = deps; const { wrap, ok, bad, needAdmin } = deps;
  app.get('/api/famous', wrap(async (req, res) => { const list = []; for (const f of await filers()) list.push(await view(f.cik, false)); ok(res, { list: list.filter(Boolean) }); }));
  app.get('/api/famous/:cik', wrap(async (req, res) => { const v = await view(String(req.params.cik || '').replace(/\D/g, '').padStart(10, '0'), true); if (!v) return bad(res, 'Not found.', 404); ok(res, v); }));
  app.post('/api/admin/famous/refresh', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; ok(res, { results: await refresh() }); }));
  app.post('/api/admin/famous/filers', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return;
    const list = (Array.isArray(req.body.filers) ? req.body.filers : []).map(f => ({ cik: String(f.cik || '').replace(/\D/g, '').padStart(10, '0'), name: String(f.name || '').slice(0, 80), person: String(f.person || '').slice(0, 80) })).filter(f => /^\d{10}$/.test(f.cik) && f.name).slice(0, 30);
    await deps.setSetting('famous', list.length ? list : null); ok(res, { filers: await filers() }); }));
  /* weekly, plus shortly after start */
  setTimeout(() => refresh().catch(() => {}), 120000); setInterval(() => refresh().catch(() => {}), 24 * 3600000);
}
module.exports = { migrate, mount, refresh, parseTable, norm, DEFAULT_FILERS };
