/* Web push: approval requests and other alerts reach phones even when the app is closed.
   VAPID keys come from env vars, or are generated once and stored in the database. */
const webpush = require('web-push');
const cats = require('./notifcats'), records = require('./records');
let publicKey = null, ready = false, mailer = null;
/* Emails for some of these (approval requests) are handled by notices.js. */
function setMailer(fn){ mailer = fn; }

async function init(pool){
  let keys = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY } : null;
  if (!keys){
    const r = await pool.query(`SELECT value FROM settings WHERE key = 'vapid'`);
    keys = r.rows[0] && r.rows[0].value;
    if (!keys){ keys = webpush.generateVAPIDKeys(); await pool.query(`INSERT INTO settings (key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(keys)]); }
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:hello@pocketinvesting.com', keys.publicKey, keys.privateKey);
  publicKey = keys.publicKey; ready = true;
}

function minutesNow(tz){
  try { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'America/New_York', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()); const o = {}; p.forEach(x => o[x.type] = x.value); return (+o.hour % 24) * 60 + (+o.minute); }
  catch (e){ return null; }
}
const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
function inQuiet(q, tz){
  if (!q || !q.on) return false; const a = toMin(q.start), b = toMin(q.end), n = minutesNow(tz); if (a == null || b == null || n == null) return false;
  return a <= b ? n >= a && n < b : n >= a || n < b;
}
/* Item 183: what to do with a push for this member: 'send', 'hold' (quiet hours; sent later as one summary) or 'skip'.
   The member's category choice (Push, Email, Both, Off) and per-group choice (All, Email only, Mute) decide.
   Copy requests and account messages ignore group mutes; copy requests ignore quiet hours unless the member chose otherwise. */
function decide(profile, kind, gid){
  const n = (profile && profile.notif) || {}, cat = cats.KIND_CAT[kind];
  if (cat){ const ch = cats.chOf(n, null); if (!cats.wantsPush(ch, cat)) return 'skip'; }
  else if (n[kind] === false) return 'skip';
  if (gid && !['approvals', 'account'].includes(cat) && cats.groupMode(n, gid) !== 'all') return 'skip';
  if (cat === 'account') return 'send';
  if (cat === 'approvals' && n.approvalsInQuiet !== false) return 'send';
  return inQuiet(n.quiet, n.tz) ? 'hold' : 'send';
}
function allowed(profile, kind, gid){ return decide(profile, kind, gid) === 'send'; }

/* Item 173: chat-style bundling. Several posts in one group before the member opens Pocket become one
   notification ("3 new posts in Tech Club"), replacing the last one (same tag). */
const bundles = new Map();
async function bundled(pool, ids, payload){
  const out = new Map(), now = Date.now();
  for (const id of ids){
    const k = id + '|' + payload.tag, b = bundles.get(k);
    const n = b && now - b.ts < 30 * 60000 ? b.n + 1 : 1;
    bundles.set(k, { n, ts: now });
    out.set(id, n > 1 ? Object.assign({}, payload, { title: `${n} new posts in ${payload.bundle}`, body: payload.body }) : payload);
  }
  if (bundles.size > 5000) for (const [k, v] of bundles) if (now - v.ts > 30 * 60000) bundles.delete(k);
  return out;
}
/* The member opened the group: start counting again. */
function resetBundle(userId, tag){ bundles.delete(String(userId).replace(/^u_/, '') + '|' + tag); }
/* kind (optional): checks each member's settings first; without it the push always goes (security, admin alerts). */
async function send(pool, pids, payload, kind){
  if (!ready || !pids || !pids.length) return 0;
  let ids = [...new Set(pids.filter(p => p && p.startsWith('u_')).map(p => p.slice(2)))]; if (!ids.length) return 0;
  if (kind){
    const profs = (await pool.query('SELECT id, data FROM doc_profiles WHERE id = ANY($1)', [ids.map(i => 'u_' + i)])).rows, by = Object.fromEntries(profs.map(r => [r.id.slice(2), r.data]));
    const keep = [];
    for (const id of ids){ const v = decide(by[id], kind, payload && payload.gid);
      if (v === 'send') keep.push(id);
      else if (v === 'hold') await pool.query('INSERT INTO push_held (user_id, payload) VALUES ($1, $2)', [id, JSON.stringify(payload)]).catch(() => {}); }
    ids = keep; if (!ids.length) return 0;
  }
  if (payload && payload.bundle){
    const per = await bundled(pool, ids, payload); let total = 0;
    for (const [id, p] of per){ const q = Object.assign({}, p); delete q.bundle; total += await send(pool, ['u_' + id], q); }
    return total;
  }
  const subs = await pool.query('SELECT endpoint, sub, user_id FROM push_subs WHERE user_id = ANY($1)', [ids]);
  let n = 0; const sent = new Set();
  await Promise.all(subs.rows.map(async row => {
    try { await webpush.sendNotification(row.sub, JSON.stringify(payload), { TTL: 1800 }); n++; sent.add(row.user_id); }
    catch (e){ if (e.statusCode === 404 || e.statusCode === 410) await pool.query('DELETE FROM push_subs WHERE endpoint = $1', [row.endpoint]).catch(() => {}); }
  }));
  records.notif([...sent], 'push', kind || null, payload && payload.title);
  return n;
}

/* Quiet hours: pushes that waited go out as one summary once quiet hours end (item 183). */
async function flushHeld(pool){
  if (!ready) return;
  const users = (await pool.query('SELECT DISTINCT user_id FROM push_held')).rows.map(r => r.user_id);
  for (const id of users){
    const p = (await pool.query('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + id])).rows[0], n = ((p && p.data) || {}).notif || {};
    if (inQuiet(n.quiet, n.tz)) continue;
    const rows = (await pool.query('DELETE FROM push_held WHERE user_id = $1 RETURNING payload', [id])).rows.map(r => r.payload);
    if (!rows.length) continue;
    const one = rows.length === 1 ? rows[0] : { title: `${rows.length} notifications while quiet hours were on`, body: rows.slice(0, 3).map(r => r.title).join(' · ') + (rows.length > 3 ? ' and more' : ''), url: '/#/notifications', tag: 'quiet-summary' };
    await send(pool, ['u_' + id], one);
  }
  await pool.query(`DELETE FROM push_held WHERE created_at < now() - interval '2 days'`).catch(() => {});
}
async function migrate(pool){ await pool.query(`CREATE TABLE IF NOT EXISTS push_held (id bigserial PRIMARY KEY, user_id text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`); }
function startFlush(pool){ setInterval(() => flushHeld(pool).catch(e => console.error('quiet hours', e.message)), 2 * 60000); }

/* Turn committed changes into notifications. */
async function fromChanges(pool, changes){
  if (!ready) return;
  const now = Date.now(), fresh = d => d && (d.createdTs || d.ts) && now - (d.createdTs || d.ts) < 15000;
  const prof = async pid => { const r = await pool.query('SELECT data FROM doc_profiles WHERE id = $1', [pid]); return r.rows[0] && r.rows[0].data; };
  const name = async pid => ((await prof(pid)) || {}).name || 'Someone';
  const group = async gid => { const r = await pool.query('SELECT data FROM doc_groups WHERE id = $1', [gid]); return (r.rows[0] && r.rows[0].data) || {}; };
  const members = async gid => (await pool.query(`SELECT data FROM doc_memberships WHERE data->>'gid' = $1`, [gid])).rows.map(r => r.data);
  const out = [];
  for (const c of changes){
    const d = c.data; if (!d || !c.col) continue;
    try {
      if (c.col === 'copyRequests' && d.status === 'pending' && !d.decidedTs && fresh(d)){
        const g = d.gid ? await group(d.gid) : null;
        out.push({ pids: [d.memberPid], kind: 'approvals', gid: d.gid, payload: { title: `${await name(d.leaderPid)} ${d.side === 'buy' ? 'bought' : 'sold'} ${d.sym}${g ? ' for ' + g.name : ''}`, body: d.mode === 'open' ? 'Approve to copy at the next market open.' : 'Approve within the window to copy it.', url: '/#/inbox', tag: 'req-' + c.id } });
      } else if (c.col === 'proposals' && d.status === 'open' && fresh(d)){
        const g = await group(d.gid);
        out.push({ pids: (await members(d.gid)).filter(m => m.pid !== d.authorPid && m.role !== 'observer').map(m => m.pid), kind: 'votes', gid: d.gid, payload: { title: `New vote in ${g.name || 'your group'}`, body: d.title, url: `/#/group/${d.gid}/proposals`, tag: 'prop-' + c.id } });
      } else if (c.col === 'reviews' && d.status === 'pending' && fresh(d)){
        const g = await group(d.gid);
        out.push({ pids: (await members(d.gid)).filter(m => ['risk','owner'].includes(m.role)).map(m => m.pid), kind: 'approvals', gid: d.gid, payload: { title: `Trade waiting for review in ${g.name || 'your group'}`, body: `${await name(d.leaderPid)} ${d.side === 'buy' ? 'bought' : 'sold'} ${d.sym}. Release it to members or pause it for a vote.`, url: `/#/group/${d.gid}/activity`, tag: 'rev-' + c.id } });
      } else if (c.col === 'suggestions' && d.status === 'pending' && fresh(d)){
        const g = await group(d.gid);
        out.push({ pids: (await members(d.gid)).filter(m => ['lead','owner','admin'].includes(m.role)).map(m => m.pid), kind: 'approvals', gid: d.gid, payload: { title: `Trade suggestion in ${g.name || 'your group'}`, body: `${await name(d.pid)} suggests ${d.side === 'buy' ? 'buying' : 'selling'} ${d.sym}.`, url: `/#/group/${d.gid}/activity`, tag: 'sug-' + c.id } });
      } else if (c.col === 'joinRequests' && d.status === 'pending' && fresh(d)){
        const g = await group(d.gid);
        out.push({ pids: (await members(d.gid)).filter(m => ['owner','admin'].includes(m.role)).map(m => m.pid), kind: 'social', gid: d.gid, payload: { title: `Request to join ${g.name || 'your group'}`, body: `${await name(d.pid)} asked to join.`, url: `/#/group/${d.gid}/members`, tag: 'jr-' + c.id } });
      } else if ((c.col === 'follows' || c.col === 'copies') && fresh(d)){
        out.push({ pids: [d.to], kind: 'social', payload: { title: c.col === 'copies' ? 'New copier' : 'New follower', body: `${await name(d.from)} ${c.col === 'copies' ? 'started copying your trades' : 'started following you'}.`, url: '/#/u/' + d.from, tag: c.col + '-' + c.id } });
      }
    } catch (e){ /* never let notifications break an action */ }
    if (out.length && !out[out.length - 1].c) out[out.length - 1].c = c;
  }
  for (const o of out){
    if (mailer && o.c){ try { await mailer(o, o.c); } catch (e){} }
    await send(pool, o.pids.filter(p => p && p.startsWith('u_')), Object.assign({ gid: o.gid || null }, o.payload), o.kind);
  }
}
module.exports = { _bundled: bundled, resetBundle, init, send, fromChanges, allowed, decide, migrate, flushHeld, startFlush, inQuiet, setMailer, get publicKey(){ return publicKey; } };
