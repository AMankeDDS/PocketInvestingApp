/* Item 161: trades by investors you follow.
   - Pro: a notification the moment a followed investor shares a trade.
   - Free: one daily summary (about 8 a.m. Eastern) of the trades they shared in the last day.
   Only trades the investor shared as a post count, so their sharing settings decide. The wording states what
   happened and never suggests an action. */
const config = require('./config');
const cats = require('./notifcats');
let d = null;
async function migrate(q){
  await q(`CREATE TABLE IF NOT EXISTS follow_digest (id bigserial PRIMARY KEY, user_id text NOT NULL, by_pid text NOT NULL, sym text NOT NULL, side text NOT NULL, ts timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE INDEX IF NOT EXISTS follow_digest_user ON follow_digest (user_id)`);
}
const isPro = p => !!p && (p.kind === 'demo' || p.plan === 'pro');
async function fromChanges(changes){
  if (!d) return;
  const q = d.q, now = Date.now();
  for (const c of changes){
    const p = c.data;
    if (c.col !== 'posts' || !p || !p.trade || p.groupId || p.system || !p.ts || now - p.ts > 15000 || !String(p.pid).startsWith('u_') || p.followNoticeSent) continue;
    const name = (((await q('SELECT data FROM doc_profiles WHERE id = $1', [p.pid])).rows[0] || {}).data || {}).name || 'An investor you follow';
    const fol = (await q(`SELECT data->>'from' AS pid FROM doc_follows WHERE data->>'to' = $1`, [p.pid])).rows.map(r => r.pid).filter(x => x && x.startsWith('u_') && x !== p.pid);
    if (!fol.length) continue;
    const profs = Object.fromEntries((await q('SELECT id, data FROM doc_profiles WHERE id = ANY($1)', [fol])).rows.map(r => [r.id, r.data]));
    const pro = fol.filter(x => isPro(profs[x])), free = fol.filter(x => !isPro(profs[x]));
    const verb = p.trade.side === 'sell' ? 'sold' : 'bought';
    const payload = { title: `${name} ${verb} ${p.trade.sym}`, body: p.trade.shares ? `${+Number(p.trade.shares).toFixed(4)} share${Number(p.trade.shares) === 1 ? '' : 's'} at $${Number(p.trade.price || 0).toFixed(2)}. Tap to see the post.` : p.trade.pct ? `${p.trade.pct}% of their portfolio. Tap to see the post.` : 'Tap to see the post.',
      url: '/#/u/' + p.pid, tag: 'follow-' + c.id, mail: 'follows', kind: 'follows' };
    if (pro.length){ await d.push.send(d.pool, pro, payload, 'follows').catch(() => {}); if (d.notices) await d.notices.fromNotify(pro, payload).catch(() => {}); }
    for (const f of free) await q('INSERT INTO follow_digest (user_id, by_pid, sym, side) VALUES ($1, $2, $3, $4)', [f.slice(2), p.pid, p.trade.sym, p.trade.side === 'sell' ? 'sell' : 'buy']).catch(() => {});
  }
}
async function digest(force){
  if (!d) return 0;
  const q = d.q;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  if (!force && Number(parts.hour) < 8) return 0;
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  if (!force && !(await q(`INSERT INTO notice_marks (key) VALUES ($1) ON CONFLICT DO NOTHING RETURNING 1`, ['follow-digest:' + day])).rows.length) return 0;
  const users = (await q(`SELECT DISTINCT user_id FROM follow_digest`)).rows.map(r => r.user_id);
  let sent = 0;
  for (const uid of users){
    const rows = (await q(`DELETE FROM follow_digest WHERE user_id = $1 RETURNING by_pid, sym, side, ts`, [uid])).rows.filter(r => Date.now() - new Date(r.ts).getTime() < 36 * 3600000);
    if (!rows.length) continue;
    const prof = ((await q('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + uid])).rows[0] || {}).data || {};
    if (isPro(prof)) continue; /* they upgraded and already got these as they happened */
    const names = {}; for (const r of rows) if (!names[r.by_pid]) names[r.by_pid] = ((((await q('SELECT data FROM doc_profiles WHERE id = $1', [r.by_pid])).rows[0] || {}).data || {}).name) || 'An investor';
    const lines = rows.slice(0, 8).map(r => `${names[r.by_pid]} ${r.side === 'sell' ? 'sold' : 'bought'} ${r.sym}`);
    const title = `${rows.length} trade${rows.length === 1 ? '' : 's'} by investors you follow`, body = lines.slice(0, 3).join(' · ') + (rows.length > 3 ? ` and ${rows.length - 3} more` : '');
    const ch = cats.chOf(prof.notif || {}, ((await q('SELECT email_prefs FROM users WHERE id = $1', [uid])).rows[0] || {}).email_prefs);
    if (cats.wantsPush(ch, 'follows')) await d.push.send(d.pool, ['u_' + uid], { title, body, url: '/#/feed', tag: 'follow-digest' }, 'follows').catch(() => {});
    if (cats.wantsEmail(ch, 'follows') && d.em) await d.em.notice(uid, 'follows', title, lines.concat(rows.length > 8 ? [`And ${rows.length - 8} more.`] : [], ['With Pro, you hear about each trade the moment it’s shared.']),
      { label: 'Open Pocket', url: config.appUrl + '/#/feed' }).catch(() => {});
    sent++;
  }
  return sent;
}
function start(deps){ d = deps; setInterval(() => digest().catch(e => console.error('follow digest', e.message)), 15 * 60000).unref(); }
module.exports = { migrate, start, fromChanges, digest };
