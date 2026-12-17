/* Item 196: records kept from day one, so moving to a regulated setup later doesn't mean rebuilding.
   - notif_log: every push and email notification sent (who, which kind, the title), not the device.
   - content_log: the earlier text of posts and comments that were edited or deleted.
   Old rows are removed on the schedule set in Beta admin (Records). */
async function migrate(q){
  await q(`CREATE TABLE IF NOT EXISTS notif_log (id bigserial PRIMARY KEY, user_id text NOT NULL, channel text NOT NULL, kind text, title text, ts timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE INDEX IF NOT EXISTS notif_log_user ON notif_log (user_id, id)`);
  await q(`CREATE TABLE IF NOT EXISTS content_log (id bigserial PRIMARY KEY, kind text NOT NULL, doc_id text NOT NULL, pid text, gid text, action text NOT NULL, text text, by_pid text, ts timestamptz NOT NULL DEFAULT now())`);
  await q(`CREATE INDEX IF NOT EXISTS content_log_doc ON content_log (doc_id)`);
}
let pool = null;
const use = p => { pool = p; };
function notif(userIds, channel, kind, title){
  if (!pool || !userIds || !userIds.length) return;
  const ids = [...new Set(userIds.map(x => String(x).replace(/^u_/, '')))];
  pool.query(`INSERT INTO notif_log (user_id, channel, kind, title) SELECT x, $2, $3, $4 FROM unnest($1::text[]) x`, [ids, channel, kind || null, String(title || '').slice(0, 200)]).catch(() => {});
}
/* Called inside an action's transaction so the record and the change commit together. */
async function content(tx, kind, doc, action, byPid){
  if (!doc) return;
  await tx.query(`INSERT INTO content_log (kind, doc_id, pid, gid, action, text, by_pid) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [kind, doc.id, doc.pid || doc.authorPid || null, doc.groupId || doc.gid || null, action, String(doc.text || doc.details || doc.title || '').slice(0, 4000), byPid || null]).catch(() => {});
}
async function prune(q, retention){
  await q(`DELETE FROM notif_log WHERE ts < now() - ($1 || ' days')::interval`, [String(retention.notifDays)]).catch(() => {});
  await q(`DELETE FROM content_log WHERE ts < now() - ($1 || ' years')::interval`, [String(retention.contentYears)]).catch(() => {});
}
async function summary(q){
  const n = (await q(`SELECT channel, count(*)::int n FROM notif_log WHERE ts > now() - interval '7 days' GROUP BY channel`)).rows;
  const recent = (await q(`SELECT l.channel, l.kind, l.title, l.ts, u.username FROM notif_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 25`)).rows;
  const c = (await q(`SELECT count(*)::int n FROM content_log`)).rows[0].n;
  const changes = (await q(`SELECT c.kind, c.action, c.text, c.ts, u.username FROM content_log c LEFT JOIN users u ON 'u_' || u.id = c.pid ORDER BY c.id DESC LIMIT 15`)).rows;
  return { week: Object.fromEntries(n.map(r => [r.channel, r.n])), recent, contentCount: c, contentRecent: changes };
}
module.exports = { migrate, use, notif, content, prune, summary };
