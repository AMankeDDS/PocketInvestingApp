/* Batch 5 alerts for Pro members, about stocks in any of their accounts or on their watchlist:
   - #170 insider buys and sells from SEC Form 4 filings (open-market purchases and sales only)
   - #171 earnings the day before (estimated dates), and practice dividend paydays on the practice site
   - #172 a news digest on their holdings, daily or weekly
   Each goes out by push, email or both, as the member chose in Notification settings. Facts only: what was
   filed or reported, never what to do about it. */
const config = require('./config');
const Market = require('./market');
const cats = require('./notifcats');
const DAY = 86400000;
let d = null;
async function migrate(q){
  await q(`CREATE TABLE IF NOT EXISTS insider_trades (id text PRIMARY KEY, sym text NOT NULL, acc text NOT NULL, filed date, tdate date, owner text, role text, code text NOT NULL, shares numeric, price numeric, value numeric, url text, created_at timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE INDEX IF NOT EXISTS insider_trades_sym ON insider_trades (sym, tdate DESC)`);
  await q(`CREATE TABLE IF NOT EXISTS pro_marks (user_id text NOT NULL, key text NOT NULL, ts timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, key))`);
}
const once = async (uid, key) => (await d.q('INSERT INTO pro_marks (user_id, key) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING key', [uid, key])).rows.length > 0;

/* Pro members and the stocks they own (any account) or watch. */
async function proMembers(){
  const rows = (await d.q(`SELECT id, data FROM doc_profiles WHERE data->>'plan' = 'pro' AND coalesce(data->>'kind', '') <> 'demo' AND id LIKE 'u_%'`)).rows;
  const out = [];
  for (const r of rows){
    const uid = r.id.slice(2), own = new Set(), watch = new Set(r.data.watchlist || []);
    const pf = ((await d.q('SELECT data FROM doc_portfolios WHERE id = $1', [r.id])).rows[0] || {}).data;
    if (pf && !config.realMoney) Object.keys(pf.positions || {}).forEach(s => own.add(s));
    if (config.realMoney){
      for (const a of (await d.q('SELECT positions FROM snap_accounts WHERE user_id = $1', [uid]).catch(() => ({ rows: [] }))).rows) for (const p of a.positions || []) if (!p.cash && p.kind !== 'crypto' && p.sym) own.add(p.sym);
      for (const o of (await d.q(`SELECT DISTINCT sym FROM real_orders WHERE user_id = $1 AND side = 'buy' AND status = 'filled'`, [uid]).catch(() => ({ rows: [] }))).rows) own.add(o.sym);
    }
    out.push({ uid, pid: r.id, own, watch, all: new Set([...own, ...watch]), profile: r.data });
  }
  return out;
}
/* Send by the member's choice for this category: push, email, both or off. */
async function deliver(m, cat, title, body, url, lines){
  const u = (await d.q('SELECT email_prefs FROM users WHERE id = $1', [m.uid])).rows[0]; if (!u) return;
  const ch = cats.chOf((m.profile || {}).notif, u.email_prefs);
  if (cats.wantsPush(ch, cat)) await d.push.send(d.pool, [m.pid], { title, body, url, tag: cat + '-' + Date.now() }, cat).catch(() => {});
  if (cats.wantsEmail(ch, cat) && d.em) await d.em.notice(m.uid, cat, title, lines || [body], { label: 'Open in Pocket', url: config.appUrl + url }).catch(e => console.error('pro alert email', e.message));
  require('./records').notif([m.pid], cats.wantsPush(ch, cat) ? 'push' : 'email', cat, title);
}

/* ---------- #170 insider trades (SEC Form 4) ---------- */
const DATA = () => config.sec.dataUrl, WWW = () => config.sec.wwwUrl;
async function sec(url, as){ const r = await fetch(url, { headers: { 'User-Agent': config.sec.contact, Accept: as === 'text' ? 'application/xml,text/xml,*/*' : 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Object.assign(new Error('SEC ' + r.status), { status: r.status }); return as === 'text' ? r.text() : r.json(); }
let ciks = null, ciksAt = 0;
async function cikMap(){ if (ciks && Date.now() - ciksAt < DAY) return ciks; const j = await sec(WWW() + '/files/company_tickers.json'); ciks = {}; for (const v of Object.values(j || {})) if (v && v.ticker) ciks[String(v.ticker).toUpperCase()] = v.cik_str; ciksAt = Date.now(); return ciks; }
const tag = (b, t) => { const m = new RegExp(`<${t}>\\s*(?:<value>)?([\\s\\S]*?)(?:</value>)?\\s*</${t}>`, 'i').exec(b); return m ? m[1].replace(/<[^>]+>/g, '').trim() : ''; };
function parseForm4(xml){
  const owner = tag(xml, 'rptOwnerName'), title = tag(xml, 'officerTitle'), dir = tag(xml, 'isDirector'), off = tag(xml, 'isOfficer'), ten = tag(xml, 'isTenPercentOwner');
  const role = title || (off === '1' || off === 'true' ? 'Officer' : dir === '1' || dir === 'true' ? 'Director' : ten === '1' || ten === 'true' ? '10% owner' : 'Insider');
  const out = [], re = /<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/gi; let m;
  while ((m = re.exec(xml))){ const b = m[1], code = tag(b, 'transactionCode'); if (!['P', 'S'].includes(code)) continue;
    const shares = Number(tag(b, 'transactionShares')) || 0, price = Number(tag(b, 'transactionPricePerShare')) || 0; if (!(shares > 0)) continue;
    out.push({ code, shares, price, date: tag(b, 'transactionDate').slice(0, 10) || null }); }
  return { owner: owner.replace(/\s+/g, ' '), role, trades: out };
}
async function pullInsiders(syms){
  const map = await cikMap(); let added = 0;
  for (const sym of syms.slice(0, 80)){
    const cik = map[sym]; if (!cik) continue;
    let j; try { j = await sec(`${DATA()}/submissions/CIK${String(cik).padStart(10, '0')}.json`); } catch (e){ continue; }
    const R = (j && j.filings && j.filings.recent) || {};
    for (let i = 0; i < (R.form || []).length && i < 60; i++){
      if (R.form[i] !== '4' || Date.parse(R.filingDate[i] + 'T12:00:00Z') < Date.now() - 14 * DAY) continue;
      const acc = R.accessionNumber[i]; if ((await d.q('SELECT 1 FROM insider_trades WHERE acc = $1 LIMIT 1', [acc])).rows.length) continue;
      const doc = String(R.primaryDocument[i] || '').replace(/^xslF345X\d+\//, ''), base = `${WWW()}/Archives/edgar/data/${Number(cik)}/${acc.replace(/-/g, '')}`;
      let f; try { f = parseForm4(await sec(base + '/' + doc, 'text')); } catch (e){ continue; }
      if (!f.trades.length){ await d.q(`INSERT INTO insider_trades (id, sym, acc, filed, code) VALUES ($1, $2, $3, $4, 'none') ON CONFLICT DO NOTHING`, [acc + ':0', sym, acc, R.filingDate[i]]); continue; }
      let k = 0; for (const t of f.trades){ await d.q(`INSERT INTO insider_trades (id, sym, acc, filed, tdate, owner, role, code, shares, price, value, url) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) ON CONFLICT DO NOTHING`,
        [acc + ':' + (++k), sym, acc, R.filingDate[i], t.date, f.owner, f.role, t.code, t.shares, t.price, t.shares * t.price, base + '/' + (R.primaryDocument[i] || doc)]); added++; }
      await new Promise(r => setTimeout(r, 120)); /* well under the SEC's 10 requests a second */
    }
    await new Promise(r => setTimeout(r, 120));
  }
  return added;
}
const money = v => v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v);
function insiderLine(t){ return `${t.owner || 'An insider'}${t.role ? ' (' + t.role + ')' : ''} ${t.code === 'P' ? 'bought' : 'sold'} ${Number(t.shares).toLocaleString('en-US')} shares of ${t.sym}${Number(t.price) > 0 ? ' at $' + Number(t.price).toFixed(2) + ' (' + money(Number(t.value)) + ')' : ''}${t.tdate ? ' on ' + new Date(t.tdate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''}`; }
async function insiderJob(){
  if (config.sec.mode === 'off') return { added: 0, sent: 0 };
  const M = await proMembers(), syms = [...new Set(M.flatMap(m => [...m.all]))].filter(s => !Market.ETFS.includes(s));
  const added = await pullInsiders(syms); let sent = 0;
  const fresh = (await d.q(`SELECT * FROM insider_trades WHERE code IN ('P', 'S') AND created_at > now() - interval '3 days' ORDER BY tdate DESC`)).rows;
  for (const m of M){
    const mine = fresh.filter(t => m.all.has(t.sym)); if (!mine.length) continue;
    const todo = []; for (const t of mine) if (await once(m.uid, 'ins:' + t.id)) todo.push(t);
    if (!todo.length) continue;
    const title = todo.length === 1 ? `Insider ${todo[0].code === 'P' ? 'buy' : 'sale'}: ${todo[0].sym}` : `${todo.length} insider trades in stocks you own or watch`;
    await deliver(m, 'reminders', title, todo.length === 1 ? insiderLine(todo[0]) + ', per an SEC filing.' : todo.slice(0, 3).map(insiderLine).join('; ') + '.', '/#/stock/' + todo[0].sym,
      todo.slice(0, 10).map(t => insiderLine(t) + '.').concat(['From Form 4 filings with the SEC. Insiders trade for many reasons, including taxes and planned sales.'])); sent++;
  }
  return { added, sent };
}

/* ---------- #171 earnings and dividend reminders, the day before ---------- */
async function reminderJob(force){
  const now = new Date(), h = now.getUTCHours(); if (!force && (h < 21 || h > 23)) return { sent: 0 };
  const tomorrow = new Date(Date.now() + DAY).toISOString().slice(0, 10);
  if (!force && (await d.getSetting('remindersDay', null)) === tomorrow) return { sent: 0 }; await d.setSetting('remindersDay', tomorrow);
  const earn = new Set((await d.q('SELECT sym FROM earnings WHERE next_date = $1', [tomorrow]).catch(() => ({ rows: [] }))).rows.map(r => r.sym));
  const divs = require('./dividends'); let sent = 0;
  for (const m of await proMembers()){
    const e = [...m.all].filter(s => earn.has(s)).sort();
    const pf = !config.realMoney ? ((await d.q('SELECT data FROM doc_portfolios WHERE id = $1', [m.pid])).rows[0] || {}).data : null;
    const dv = pf ? Object.entries(pf.positions || {}).filter(([s]) => divs.paysOn(s, tomorrow)).map(([s, p]) => { const I = divs.info(s); return { sym: s, amt: p.shares * Market.price(s) * I.yield / I.perYear }; }) : [];
    if (!e.length && !dv.length) continue;
    if (!(await once(m.uid, 'rem:' + tomorrow))) continue;
    const parts = []; if (e.length) parts.push(`Earnings tomorrow (estimated date): ${e.join(', ')}`); if (dv.length) parts.push(`Practice dividends tomorrow: ${dv.map(x => `${x.sym} about $${x.amt.toFixed(2)}`).join(', ')}`);
    await deliver(m, 'reminders', e.length ? `Earnings tomorrow: ${e.slice(0, 4).join(', ')}${e.length > 4 ? ' and more' : ''}` : 'Dividend day tomorrow', parts.join('. ') + '.', e.length ? '/#/stock/' + e[0] : '/#/money/income',
      parts.concat(['Earnings dates are estimated from each company\'s past releases. Companies confirm their own dates.'])); sent++;
  }
  return { sent };
}

/* ---------- #172 news digest on holdings ---------- */
async function digestJob(force){
  const now = new Date(), h = now.getUTCHours(); if (!force && (h < 12 || h > 14)) return { sent: 0 };
  const day = now.toISOString().slice(0, 10), monday = now.getUTCDay() === 1; let sent = 0;
  for (const m of await proMembers()){
    const freq = (m.profile.digest && m.profile.digest.freq) || 'weekly'; if (freq === 'off') continue;
    if (freq === 'weekly' && !monday && !force) continue;
    if (!(await once(m.uid, 'dig:' + day))) continue;
    const since = new Date(Date.now() - (freq === 'daily' ? 1 : 7) * DAY), syms = [...m.own].concat([...m.watch]); if (!syms.length) continue;
    const news = (await d.q(`SELECT headline, url, source, symbols, ts FROM news WHERE ts > $1 AND symbols && $2::text[] ORDER BY ts DESC LIMIT 40`, [since, syms]).catch(() => ({ rows: [] }))).rows;
    if (!news.length) continue;
    const by = {}; for (const n of news) for (const s of n.symbols || []) if (syms.includes(s)) (by[s] = by[s] || []).push(n);
    const top = Object.entries(by).sort((a, b) => (m.own.has(b[0]) - m.own.has(a[0])) || b[1].length - a[1].length).slice(0, 8);
    const lines = top.map(([s, l]) => `${s}: ${l[0].headline}${l.length > 1 ? ` (+${l.length - 1} more)` : ''}`);
    await deliver(m, 'digest', `${freq === 'daily' ? 'Today' : 'This week'}: ${news.length} ${news.length === 1 ? 'story' : 'stories'} on your stocks`, lines.slice(0, 3).join(' · '), '/#/explore',
      lines.concat(['Headlines from news providers and SEC filings. Pocket doesn\'t write or check these stories.'])); sent++;
  }
  return { sent };
}

function mount(app, deps){
  d = deps; const { wrap, ok, bad, needUser, needAdmin } = deps;
  app.get('/api/insiders/:sym', wrap(async (req, res) => {
    const u = await d.currentUser(req), sym = String(req.params.sym || '').toUpperCase().slice(0, 12);
    const rows = (await d.q(`SELECT sym, filed, tdate, owner, role, code, shares, price, value, url FROM insider_trades WHERE sym = $1 AND code IN ('P', 'S') ORDER BY tdate DESC NULLS LAST, filed DESC LIMIT 20`, [sym])).rows;
    const p = u && ((await d.q('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + u.id])).rows[0] || {}).data, pro = config.demoSite || (p && (p.plan === 'pro' || p.kind === 'demo'));
    const yr = rows.filter(r => Date.now() - new Date(r.tdate || r.filed).getTime() < 365 * DAY);
    ok(res, { sym, count: yr.length, buys: yr.filter(r => r.code === 'P').length, sells: yr.filter(r => r.code === 'S').length, locked: !pro, trades: pro ? rows.map(r => Object.assign({}, r, { line: insiderLine(r) })) : [] }); }));
  app.post('/api/admin/proalerts/run', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return;
    const job = String((req.body || {}).job || ''); ok(res, job === 'insiders' ? await insiderJob() : job === 'reminders' ? await reminderJob(true) : job === 'digest' ? await digestJob(true) : { error: 'Pick insiders, reminders or digest.' }); }));
  if (config.sec.mode !== 'off') { setTimeout(() => insiderJob().catch(e => console.error('insiders', e.message)), 5 * 60000); setInterval(() => insiderJob().catch(e => console.error('insiders', e.message)), 6 * 3600000); }
  setInterval(() => { reminderJob().catch(e => console.error('reminders', e.message)); digestJob().catch(e => console.error('digest', e.message)); }, 15 * 60000);
}
module.exports = { migrate, mount, parseForm4, insiderLine };
