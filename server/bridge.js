/* Item 210: post a group's activity to its Discord or Slack.
   An Owner or Admin pastes an incoming-webhook address (Discord: Server Settings, Integrations, Webhooks;
   Slack: an Incoming Webhooks app) and picks what to send: group trades, proposals and results, new members,
   and optionally group posts. The address is stored on the server only; members never see it. */
const config = require('./config');
const EVENTS = ['trades', 'proposals', 'members', 'posts'];
const DEFAULT_EVENTS = { trades: true, proposals: true, members: true, posts: false };
let d = null;
const lastStatus = new Map();
function kindOf(url){
  const u = String(url || '').trim();
  if (/^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d+\/[\w-]+\/?$/.test(u)) return 'discord';
  if (/^https:\/\/hooks\.slack\.com\/services\/[\w/]+$/.test(u)) return 'slack';
  if (process.env.BRIDGE_TEST_URL && u.startsWith(process.env.BRIDGE_TEST_URL)) return /slack/.test(u) ? 'slack' : 'discord';
  return null;
}
async function migrate(q){
  await q(`CREATE TABLE IF NOT EXISTS group_bridges (gid text PRIMARY KEY, url text NOT NULL, kind text NOT NULL, events jsonb NOT NULL, by_pid text, created_at timestamptz NOT NULL DEFAULT now(),
    last_ok timestamptz, last_error text, sent int NOT NULL DEFAULT 0)`);
}
async function send(b, text){
  const body = b.kind === 'slack' ? { text } : { content: text.slice(0, 1900), username: 'Pocket Investing', allowed_mentions: { parse: [] } };
  try {
    const r = await fetch(b.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error((b.kind === 'slack' ? 'Slack' : 'Discord') + ' said ' + r.status);
    await d.q('UPDATE group_bridges SET last_ok = now(), last_error = NULL, sent = sent + 1 WHERE gid = $1', [b.gid]);
    return true;
  } catch (e){ await d.q('UPDATE group_bridges SET last_error = $2 WHERE gid = $1', [b.gid, String(e.message).slice(0, 200)]).catch(() => {}); return false; }
}
const name = async pid => ((((await d.q('SELECT data FROM doc_profiles WHERE id = $1', [pid])).rows[0] || {}).data || {}).name) || 'A member';
const link = (gid, tab) => config.appUrl + '/#/group/' + gid + (tab ? '/' + tab : '');
async function fromChanges(changes){
  if (!d) return;
  const now = Date.now(), fresh = t => t && now - t < 20000;
  const out = []; /* [gid, kind, text] */
  for (const c of changes){
    const x = c.data; if (!x) continue;
    if (c.col === 'trades'){
      const gid = x.groupId || (String(x.pid || '').startsWith('club_') ? String(x.pid).slice(5) : null);
      if (gid && fresh(x.ts)) out.push([gid, 'trades', async g => `📈 **${g.name}** ${x.side === 'sell' ? 'sold' : 'bought'} ${x.sym}${config.realMoney ? '' : ` (${+Number(x.shares).toFixed(3)} shares at $${Number(x.price).toFixed(2)})`}. ${link(gid, 'activity')}`]);
    } else if (c.col === 'proposals'){
      const prev = lastStatus.get(c.id); lastStatus.set(c.id, x.status); if (lastStatus.size > 5000) lastStatus.clear();
      if (x.status === 'open' && !prev && fresh(x.createdTs)) out.push([x.gid, 'proposals', async g => `🗳️ New proposal in **${g.name}**: ${x.title}. Vote in Pocket: ${link(x.gid, 'proposals')}`]);
      else if (x.status && x.status !== 'open' && (prev === 'open' || (!prev && fresh(x.closedTs)))) out.push([x.gid, 'proposals', async g => `${x.status === 'passed' || x.status === 'executed' ? '✅' : '❌'} Proposal ${x.status === 'executed' ? 'passed' : x.status} in **${g.name}**: ${x.title}. ${link(x.gid, 'proposals')}`]);
    } else if (c.col === 'memberships'){
      if (fresh(x.joinedTs) && x.role !== 'observer') out.push([x.gid, 'members', async g => `👋 ${await name(x.pid)} joined **${g.name}**.`]);
    } else if (c.col === 'posts'){
      if (x.groupId && !x.system && fresh(x.ts) && !x.flagged) out.push([x.groupId, 'posts', async g => `💬 ${await name(x.pid)} in **${g.name}**: ${String(x.text || '').slice(0, 300)} ${link(x.groupId, 'activity/' + c.id)}`]);
    }
  }
  if (!out.length) return;
  const gids = [...new Set(out.map(o => o[0]))];
  const rows = (await d.q('SELECT * FROM group_bridges WHERE gid = ANY($1)', [gids])).rows;
  for (const b of rows){
    const g = ((await d.q('SELECT data FROM doc_groups WHERE id = $1', [b.gid])).rows[0] || {}).data; if (!g) continue;
    for (const [gid, kind, msg] of out) if (gid === b.gid && b.events[kind]) await send(b, await msg(g));
  }
}
async function canManage(gid, pid, isAdmin){
  if (isAdmin) return true;
  const m = (await d.q('SELECT data FROM doc_memberships WHERE id = $1', [gid + '__' + pid])).rows[0];
  return !!m && ['owner', 'admin'].includes(m.data.role);
}
function mount(app, deps){
  d = deps; const { wrap, ok, bad, needUser, isAdmin } = deps;
  const guard = async (req, res) => { const u = await needUser(req, res); if (!u) return null; const gid = String(req.params.gid || '');
    if (!(await canManage(gid, 'u_' + u.id, isAdmin(u)))) { bad(res, 'Only Owners and Admins can connect Discord or Slack.', 403); return null; } return { u, gid }; };
  app.get('/api/group/:gid/bridge', wrap(async (req, res) => { const x = await guard(req, res); if (!x) return;
    const b = (await d.q('SELECT kind, events, last_ok, last_error, sent, created_at FROM group_bridges WHERE gid = $1', [x.gid])).rows[0];
    ok(res, b ? { set: true, kind: b.kind, events: b.events, lastOk: b.last_ok, lastError: b.last_error, sent: b.sent } : { set: false, events: DEFAULT_EVENTS }); }));
  app.post('/api/group/:gid/bridge', wrap(async (req, res) => { const x = await guard(req, res); if (!x) return;
    const ev = {}; for (const k of EVENTS) ev[k] = !!(req.body.events || DEFAULT_EVENTS)[k];
    const cur = (await d.q('SELECT url, kind FROM group_bridges WHERE gid = $1', [x.gid])).rows[0];
    let url = String(req.body.url || '').trim(), kind = url ? kindOf(url) : cur && cur.kind;
    if (url && !kind) return bad(res, "That doesn't look like a Discord or Slack webhook address. In Discord: Server Settings, Integrations, Webhooks, Copy Webhook URL. In Slack: add the Incoming Webhooks app.");
    if (!url && !cur) return bad(res, 'Paste the webhook address first.');
    url = url || cur.url;
    await d.q(`INSERT INTO group_bridges (gid, url, kind, events, by_pid) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (gid) DO UPDATE SET url = $2, kind = $3, events = $4, by_pid = $5, last_error = NULL`, [x.gid, url, kind, JSON.stringify(ev), 'u_' + x.u.id]);
    const g = ((await d.q('SELECT data FROM doc_groups WHERE id = $1', [x.gid])).rows[0] || {}).data || {};
    const sent = req.body.test !== false ? await send({ gid: x.gid, url, kind }, `Pocket Investing is connected. Activity from **${g.name}** will show up here. ${link(x.gid)}`) : true;
    ok(res, { kind, sent });
  }));
  app.delete('/api/group/:gid/bridge', wrap(async (req, res) => { const x = await guard(req, res); if (!x) return; await d.q('DELETE FROM group_bridges WHERE gid = $1', [x.gid]); ok(res); }));
}
module.exports = { migrate, mount, fromChanges, kindOf };
