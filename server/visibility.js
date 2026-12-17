/* Who can see what. Every collection sent to a browser, at load and in live updates, passes
   through here. Group content (posts, proposals, votes, meetings, studies, copy requests) is for
   that group's members; a pooled club's money is for its full members; personal settings are for
   their owner. Admins see everything. On the demo site, sample groups stay public so the tour works. */
const GROUP_COLS = { pollVotes: 'gid', pitches: 'gid', proposals: 'gid', reviews: 'gid', suggestions: 'gid', meetings: 'gid', groupWatch: 'gid', studies: 'gid' };
const MANAGE = ['owner', 'admin'];
function makeCtx({ pid, isAdmin }, memberships, groups, sampleOn, blocks = []){
  const blockedBy = new Set(blocks.filter(b => b.to === pid).map(b => b.from));
  const role = {}, gmap = {}; groups.forEach(g => { gmap[g.id] = g; });
  memberships.forEach(m => { if (m.pid === pid) role[m.gid] = m.role; });
  const sample = new Set(sampleOn ? groups.filter(g => String(g.ownerPid || '').startsWith('demo_')).map(g => g.id) : []);
  const openGroup = gid => { const g = gmap[gid]; return !!g && !g.pooled && !((g.rules || {}).hidden) && ((g.rules || {}).joinMode || 'open') !== 'invite' && g.membership !== 'invite'; };
  return { pid, isAdmin, role, gmap, sample, openGroup, blockedBy,
    seeGroup: gid => isAdmin || !!role[gid] || sample.has(gid),
    seeMoney: gid => isAdmin || (!!role[gid] && role[gid] !== 'observer') || sample.has(gid),
    manages: gid => isAdmin || MANAGE.includes(role[gid]),
    listsGroup: gid => { const g = gmap[gid]; return isAdmin || !!role[gid] || sample.has(gid) || (!!g && !((g.rules || {}).hidden)); },
    postGid: {}, propGid: {} };
}
/* Item 216: members choose who sees their trades and holdings (Public, Followers or Only me). Kept in memory
   here (privacy per member, who follows whom, who copies whom) and updated from every change. */
const PRIV = new Map(), FOL = new Map(), COP = new Map(), LGM = new Map(), CHG = new Map(); /* CHG: challenge id -> its two groups (item 179) */ /* LGM: league id -> its players (item 186) */
const LEVELS = ['public', 'followers', 'private'];
function edge(map, from, to, on){ if (!from || !to) return; let s = map.get(from); if (!s){ s = new Set(); map.set(from, s); } if (on) s.add(to); else s.delete(to); }
function note(col, id, d){
  if (col === 'profiles') PRIV.set(id, d && d.privacy ? d.privacy : null);
  else if (col === 'challenges'){ if (d) CHG.set(id, [d.fromGid, d.toGid]); }
  else if (col === 'leagueMembers'){ const [lid, pid] = String(id).split('__'); edge(LGM, d ? d.lid : lid, d ? d.pid : pid, !!d); }
  else if (col === 'follows' || col === 'copies'){ const [from, to] = String(id).split('__'); edge(col === 'follows' ? FOL : COP, d ? d.from : from, d ? d.to : to, !!d); }
}
function noteChanges(changes){ for (const c of changes || []) if (['profiles', 'follows', 'copies', 'leagueMembers', 'challenges'].includes(c.col)) note(c.col, c.id, c.data); }
async function load(q){
  for (const r of (await q(`SELECT id, data->'privacy' AS p FROM doc_profiles`)).rows) PRIV.set(r.id, r.p || null);
  for (const r of (await q(`SELECT id, data FROM doc_follows`)).rows) note('follows', r.id, r.data);
  for (const r of (await q(`SELECT id, data FROM doc_copies`)).rows) note('copies', r.id, r.data);
  for (const r of (await q(`SELECT id, data FROM doc_league_members`).catch(() => ({ rows: [] }))).rows) note('leagueMembers', r.id, r.data);
  for (const r of (await q(`SELECT id, data FROM doc_challenges`).catch(() => ({ rows: [] }))).rows) note('challenges', r.id, r.data);
}
const privacyOf = pid => PRIV.get(pid) || {};
/* Effective holdings level. Existing members who haven't chosen yet keep what they had (practice holdings were public). */
const holdingsLevel = pid => { const p = privacyOf(pid); return LEVELS.includes(p.holdings) ? p.holdings : 'public'; };
function allowed(ctx, owner, level){
  if (!level || level === 'public' || ctx.isAdmin || ctx.pid === owner) return true;
  if (!ctx.pid) return false;
  /* people copying you always see what they need to approve and copy */
  if ((COP.get(ctx.pid) || new Set()).has(owner)) return true;
  return level === 'followers' && (FOL.get(ctx.pid) || new Set()).has(owner);
}
/* A group's members see its Lead Trader's holdings, since that's the group's portfolio. */
const leadsMyGroup = (ctx, pid) => Object.keys(ctx.role).some(gid => ctx.gmap[gid] && ctx.gmap[gid].leadPid === pid);
const inChallenge = (ctx, cid) => ctx.isAdmin || (CHG.get(cid) || []).some(gid => !!ctx.role[gid]);
const inLeague = (ctx, lid) => ctx.isAdmin || (LGM.get(lid) || new Set()).has(ctx.pid);
/* Returns the document as this viewer may see it, or null. lookup(col, id) fetches a document the context doesn't know. */
const PRIVATE_PROFILE = ['values', 'digest', 'proUntil', 'privacy', 'notif', 'wouldPay', 'wouldPayTs', 'proCreditMonths', 'referralsRewarded', 'lastActiveTs', 'checkinTs', 'mutedUntil', 'mutedReason', 'adultConfirmedTs', 'introSeen', 'interests', 'interestsTs'];
async function view(ctx, col, d, lookup){
  if (!d) return d;
  const me = ctx.pid, A = ctx.isAdmin;
  switch (col){
    case 'profiles': { const away = d.kind !== 'demo' && Date.now() - (d.lastActiveTs || d.createdTs || Date.now()) >= 30 * 86400000;
      if (A || d.id === me) return Object.assign({}, d, { away });
      /* private to the member (and admins): settings, survey answers, credits, activity times, moderation state */
      const x = Object.assign({}, d); for (const k of PRIVATE_PROFILE) delete x[k]; x.away = away; if (ctx.blockedBy && ctx.blockedBy.has(d.id)) x.blockedYou = true; return x; }
    case 'blocks': return A || d.from === me ? d : null;
    case 'journal': return A || d.pid === me ? d : null; /* item 201: private notes */
    case 'leagues': return inLeague(ctx, d.id) ? d : null;
    case 'challenges': return A || ctx.role[d.fromGid] || ctx.role[d.toGid] ? d : null;
    case 'leagueMembers': return inLeague(ctx, d.lid) ? d : null;
    case 'portfolios': { if (d.kind === 'club') return ctx.seeMoney(d.gid) ? d : null;
      if (d.kind === 'league') return inLeague(ctx, d.lid) ? d : null;
      if (d.kind === 'extra') return A || d.owner === me ? d : null; /* item 202: extra practice portfolios are private */
      if (d.kind === 'challenge') return inChallenge(ctx, d.cid) ? d : null;
      const owner = d.id || d.pid; if (!owner || allowed(ctx, owner, holdingsLevel(owner)) || leadsMyGroup(ctx, owner)) return d;
      const x = Object.assign({}, d); delete x.positions; delete x.lots; delete x.cash; x.positions = {}; x.holdingsHidden = true; return x; }
    case 'groups': { if (!ctx.listsGroup(d.id)) return null; if (A || ctx.role[d.id]) return d; const x = Object.assign({}, d); delete x.inviteCode; delete x.observerCode; delete x.bridge; return x; }
    case 'memberships': return d.pid === me || ctx.seeGroup(d.gid) || ctx.openGroup(d.gid) ? d : null;
    case 'posts': if (d.audience && !d.groupId && !allowed(ctx, d.pid, d.audience)) return null; return !d.groupId || ctx.seeGroup(d.groupId) ? d : null;
    case 'reactions': case 'comments': {
      let gid = ctx.postGid[d.postId]; if (gid === undefined && lookup){ const p = await lookup('posts', d.postId); gid = p ? (p.groupId || null) : null; ctx.postGid[d.postId] = gid; }
      return !gid || ctx.seeGroup(gid) ? d : null; }
    case 'votes': {
      let gid = ctx.propGid[d.prid]; if (gid === undefined && lookup){ const p = await lookup('proposals', d.prid); gid = p ? p.gid : null; ctx.propGid[d.prid] = gid; }
      return gid && ctx.seeGroup(gid) ? d : (A ? d : null); }
    case 'copyRequests': return d.memberPid === me || (d.gid ? ctx.seeGroup(d.gid) : d.leaderPid === me) || A ? d : null;
    case 'trades': if (String(d.pid || '').startsWith('xp_')) return A || 'u_' + String(d.pid).split('_')[1] === me ? d : null;
      if (String(d.pid || '').startsWith('ch_')) return inChallenge(ctx, String(d.pid).split('_')[1]) ? d : null;
      if (String(d.pid || '').startsWith('lg_')) return inLeague(ctx, String(d.pid).split('_')[1]) ? d : null;
      if (d.audience && !d.groupId && !allowed(ctx, d.pid, d.audience)) return null; return String(d.pid || '').startsWith('club_') ? (ctx.seeMoney(String(d.pid).slice(5)) ? d : null) : d;
    case 'reports': return A || d.reporterPid === me ? d : null;
    case 'joinRequests': return d.pid === me || ctx.manages(d.gid) ? d : null;
    case 'dividends': return d.pid === me || A || (String(d.pid || '').startsWith('xp_') && 'u_' + String(d.pid).split('_')[1] === me) || (String(d.pid || '').startsWith('club_') && ctx.seeMoney(String(d.pid).slice(5))) ? d : null;
    case 'recurring': return d.pid === me || A ? d : null;
    case 'saves': case 'goals': return d.pid === me ? d : null;
    default: return GROUP_COLS[col] ? (ctx.seeGroup(d[GROUP_COLS[col]]) ? d : null) : d;
  }
}
async function filterCollections(ctx, cols, lookup){
  (cols.posts || []).forEach(p => { ctx.postGid[p.id] = p.groupId || null; });
  (cols.proposals || []).forEach(p => { ctx.propGid[p.id] = p.gid; });
  const out = {};
  for (const [c, list] of Object.entries(cols)){ const kept = []; for (const d of list){ const v = await view(ctx, c, d, lookup); if (v) kept.push(v); } out[c] = kept; }
  return out;
}
async function filterChanges(ctx, changes, lookup){
  const out = [];
  for (const ch of changes){
    if (ch.wipe || !ch.data){ out.push(ch); continue; }
    if (ch.col === 'posts') ctx.postGid[ch.id] = ch.data.groupId || null;
    if (ch.col === 'proposals') ctx.propGid[ch.id] = ch.data.gid;
    const v = await view(ctx, ch.col, ch.data, lookup);
    out.push(v ? Object.assign({}, ch, { data: v }) : { col: ch.col, id: ch.id, data: null });
  }
  return out;
}
module.exports = { makeCtx, view, filterCollections, filterChanges, load, noteChanges, note, privacyOf, holdingsLevel, allowed, LEVELS, _maps: { PRIV, FOL, COP, LGM, CHG } };
