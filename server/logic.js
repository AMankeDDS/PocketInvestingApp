/* Every action a user can take. Each runs inside a database transaction,
   checks permissions, and prices trades on the server. */
const Market = require('./market');

class UserError extends Error { constructor(m){ super(m); this.userFacing = true; } }
const fail = m => new UserError(m);
const features = require('./features'), records = require('./records'), config = require('./config'), copyrules = require('./copyrules');
const values = require('./values');
/* Paid plans (items 154, 214): with Stripe set up, Pro and Group Pro come from subscriptions, not a switch. */
const billingOn = () => !!(config.billing && config.billing.on);
const TIER_SEATS = { small: 10, club: 50, community: null };
const needFeature = (key, msg) => { if (!features.isOn(key)) throw fail(msg || "That's paused on Pocket for now. Try again later."); };
/* Item 167: a newer feature may be in early access for Pro members only. */
async function needEarly(tx, ctx, key){ const st = features.stateOf(key); if (st === false) throw fail("That's paused on Pocket for now. Try again later."); if (st === 'pro' && !(await isPro(tx, ctx.pid))) throw fail("This is in early access for Pro members. It opens to everyone soon."); }
const r2 = n => Math.round(n * 100) / 100;
const r3 = n => Math.round(n * 1000) / 1000;
const f3 = n => Math.floor(n * 1000 + 1e-6) / 1000;
const START_CASH = 100000;
const str = (v, max) => String(v == null ? '' : v).slice(0, max);
const num = v => { const n = Number(v); if (!Number.isFinite(n)) throw fail('Enter a valid number.'); return n; };
const sym = v => { if (!Market.MAP[v]) throw fail("That stock isn't in this demo."); return v; };
const side = v => { if (v !== 'buy' && v !== 'sell') throw fail('Choose buy or sell.'); return v; };

const ROLES = ['owner','admin','lead','junior','analyst','risk','moderator','treasurer','asstTreasurer','member','observer'];
const ROLE_NAME = { owner:'Owner', admin:'Admin', lead:'Lead Trader', junior:'Junior Trader', analyst:'Analyst', risk:'Risk Manager', moderator:'Moderator', treasurer:'Treasurer', asstTreasurer:'Assistant Treasurer', member:'Member', observer:'Observer' };
/* Club money controls: officers who can approve, roles that change only by member vote in a pooled
   club, and a 7-day wait before someone newly given a money role can approve anything. */
const MONEY_OFFICERS = ['owner','admin','treasurer','asstTreasurer'];
const VOTED_ROLES = ['owner','admin','lead','treasurer','asstTreasurer'];
const ROLE_WAIT = 3 * 86400000;
function needTwoStep(ctx){ if (!ctx.twoStep) throw fail('Club money actions need two-step sign-in. Turn it on in your Profile, then try again.'); }
/* Notifications ride along with the transaction's changes and are sent after it commits. */
function notify(tx, pids, payload){ const p = [...new Set((pids || []).filter(Boolean))]; if (p.length) tx.__notes = (tx.__notes || []).concat([{ pids: p, payload }]); }
async function eligibleApprovers(tx, gid, exclude){ const A = await approvers(tx, gid, exclude); return A.fallback ? A.others : A.officers; }
const canTradeFor = r => ['owner','admin','lead'].includes(r);
const canVote = r => !!r && r !== 'observer';
const canManage = r => ['owner','admin'].includes(r);
const canModerate = r => ['owner','admin','moderator'].includes(r);
const canReview = r => ['risk','owner'].includes(r);
const DEFAULT_RULES = { joinMode: 'open', maxMembers: null, minAccount: 0, rulesText: '', proposeRoles: ['owner','admin','lead','analyst'], quorum: 0, passRule: 'majority',
  votingDays: 3, voteWaitDays: 0, maxPositionPct: null, allowed: 'any', allowedList: [], approvalMinutes: 30, riskReview: false, defaultCopyPct: 1, hidden: false, feeMonthly: null };
function rulesOf(g){ const r = Object.assign({}, DEFAULT_RULES, (g && g.rules) || {}); if (!(g && g.rules && g.rules.joinMode) && g && g.membership === 'invite') r.joinMode = 'request'; return r; }
const canPropose = (r, rules) => !!r && (rules ? rules.proposeRoles : DEFAULT_RULES.proposeRoles).includes(r);
function checkAllowed(rules, s){
  if (rules.allowed === 'etf' && !Market.ETFS.includes(s)) throw fail(`This group only invests in ETFs (${Market.ETFS.join(', ')}).`);
  if (rules.allowed === 'list' && !(rules.allowedList || []).includes(s)) throw fail(`${s} isn't on this group's list of allowed investments.`);
}
const votingAge = (m, rules) => !rules.voteWaitDays || Date.now() - (m.joinedTs || 0) >= rules.voteWaitDays * 86400000;

const clockMode = tx => tx.getSetting('clock', 'live');
function pv(pf, now = Date.now()){ if (!pf) return 0; let v = pf.cash || 0; for (const [s, p] of Object.entries(pf.positions || {})) v += p.shares * Market.price(s, now); return v; }
function requestState(r, now = Date.now()){ if (r.status === 'pending' && now > r.expiresTs) return 'expired'; return r.status; }
async function isPro(tx, pid){ const p = await tx.get('profiles', pid); return !!p && (p.kind === 'demo' || p.plan === 'pro'); }
async function isDemo(tx, pid){ const p = await tx.get('profiles', pid); return !!p && p.kind === 'demo'; }
async function roleIn(tx, gid, pid){ const m = await tx.get('memberships', gid + '__' + pid); if (!m) return m && m.role;
  /* Vacation mode: the stand-in has the away Owner's powers until the return date. */
  if (m.role !== 'owner'){ const g = await tx.get('groups', gid), v = g && g.vacation; if (v && v.role === 'owner' && v.standIn === pid && v.until > Date.now()) return 'owner'; }
  return m.role; }
async function needProfile(tx, ctx){ if (!ctx.pid) throw fail('Sign in first.'); const p = await tx.get('profiles', ctx.pid); if (!p) throw fail('Your account has no profile yet.'); return p; }
const needAdmin = ctx => { if (!ctx.isAdmin) throw fail(ctx.adminPending ? 'Turn on two-step sign-in in your Profile to use admin tools.' : 'Only demo admins can do that.'); };

/* ---------- trading ---------- */
async function executeTrade(tx, pid, s, sd, shares, opt = {}){
  const pf = await tx.get('portfolios', pid, { lock: true }); if (!pf) throw fail('No portfolio found for this account.');
  pf.positions = pf.positions || {};
  const price = Market.price(s); shares = r3(shares);
  if (!(shares > 0)) throw fail('Enter an amount above zero.');
  const pos = pf.positions[s] || { shares: 0, cost: 0 };
  if (sd === 'buy'){
    const cost = r2(shares * price);
    if (cost > pf.cash + 0.01) throw fail('Not enough cash for this order.');
    pf.cash = r2(pf.cash - cost); pos.cost = r2(pos.cost + cost); pos.shares = r3(pos.shares + shares);
  } else {
    if (shares > pos.shares + 0.0005) throw fail("You can't sell more shares than you hold.");
    const avg = pos.shares ? pos.cost / pos.shares : 0;
    pos.cost = r2(pos.cost - avg * shares); pos.shares = r3(pos.shares - shares); pf.cash = r2(pf.cash + shares * price);
  }
  if (pos.shares <= 0.0005) delete pf.positions[s]; else pf.positions[s] = pos;
  pf.updatedTs = Date.now();
  await tx.set('portfolios', pid, pf);
  const id = tx.newId();
  const trade = { pid, sym: s, side: sd, shares, price, ts: Date.now(), groupId: opt.groupId || null, copyOf: opt.copyOf || null };
  /* Item 216: who sees this trade. Personal trades follow the member's choice for this trade, or their default. */
  let aud = null, prof = null;
  if (String(pid).startsWith('u_') && !opt.groupId){ prof = (await tx.get('profiles', pid)) || {}; const pr = prof.privacy || {};
    aud = PRIV_LEVELS.includes(opt.audience) ? opt.audience : (PRIV_LEVELS.includes(pr.trades) ? pr.trades : 'public'); if (aud !== 'public') trade.audience = aud; }
  await tx.set('trades', id, trade);
  const post = opt.groupId ? !!opt.share : (opt.audience !== undefined ? aud !== 'private' : !!opt.share);
  if (post){
    const det = ((prof && prof.privacy) || {}).tradeDetail, tr = { sym: s, side: sd };
    if (opt.groupId || !det || det === 'full'){ tr.shares = shares; tr.price = price; }
    else if (det === 'pct'){ const total = Object.entries(pf.positions || {}).reduce((t, [k, x]) => t + x.shares * (k === s ? price : Market.price(k)), 0) + (pf.cash || 0); if (total > 0) tr.pct = Math.min(100, Math.round(shares * price / total * 1000) / 10); }
    await tx.set('posts', tx.newId(), Object.assign({ pid, ts: Date.now(), groupId: opt.groupId || null, text: str(opt.note, 500), trade: tr }, aud && aud !== 'public' ? { audience: aud } : {}));
  }
  return Object.assign({ id }, trade);
}
async function before(tx, pid, s){ const pf = await tx.get('portfolios', pid); return { leaderValue: pv(pf), heldBefore: (((pf || {}).positions || {})[s] || {}).shares || 0 }; }
async function fanOut(tx, leaderPid, t, { gid = null, leaderValue, heldBefore }){
  const g = gid ? await tx.get('groups', gid) : null;
  const now = Date.now(), win = Market.approvalWindow(await clockMode(tx), now, g ? rulesOf(g).approvalMinutes : 30);
  const recips = gid
    ? (await tx.find('memberships', { gid })).filter(m => m.pid !== leaderPid && m.role !== 'observer' && !m.copyPaused).map(m => ({ pid: m.pid, pct: m.copyPct ?? 1, rule: m }))
    : (await tx.find('copies', { to: leaderPid })).filter(c => c.from !== leaderPid && !c.copyPaused).map(c => ({ pid: c.from, pct: c.copyPct ?? 1, rule: c }));
  let sent = 0;
  for (const rc of recips){
    const mpf = await tx.get('portfolios', rc.pid); if (!mpf) continue;
    let sh;
    if (t.side === 'buy'){ const frac = (t.shares * t.price) / (leaderValue || 1); sh = f3(frac * pv(mpf) * rc.pct / t.price); }
    else { const held = ((mpf.positions || {})[t.sym] || {}).shares || 0; sh = f3(held * Math.min(1, heldBefore ? t.shares / heldBefore : 1)); }
    /* Item 197: the member's own copy controls */
    if (await copyrules.skipReason(rc.rule, t.sym, (s, p) => tx.query(s, p))) continue;
    /* Item 204: the member's values filters (buys only) */
    { const fp = await tx.get('profiles', rc.pid); if (fp && fp.values && await values.skipReason(fp.values, t.sym, t.side, (s, p) => tx.query(s, p))) continue; }
    sh = f3(copyrules.cap(rc.rule, sh, t.price, t.side));
    if (!(sh > 0)) continue;
    await tx.set('copyRequests', tx.newId(), { gid, kind: gid ? 'group' : 'investor', tradeId: t.id, leaderPid, memberPid: rc.pid, sym: t.sym, side: t.side,
      leaderShares: t.shares, leaderPrice: t.price, shares: sh, status: 'pending', mode: win.mode, createdTs: now, expiresTs: win.expiresTs,
      leaderFrac: t.side === 'sell' && heldBefore ? Math.min(1, t.shares / heldBefore) : null });
    sent++;
  }
  return sent;
}
async function personalTrade(tx, pid, s, sd, shares, opt){
  const b = await before(tx, pid, s);
  const t = await executeTrade(tx, pid, s, sd, shares, opt);
  const sent = await fanOut(tx, pid, t, b);
  return Object.assign(t, { sent });
}
/* opt.voted: the trade came from a passed proposal, so position limits and review are already satisfied */
async function groupTrade(tx, gid, leaderPid, s, sd, shares, note, opt = {}){
  const g = await tx.get('groups', gid); if (!g) throw fail('Group not found.');
  const rules = rulesOf(g);
  checkAllowed(rules, s);
  const b = await before(tx, leaderPid, s);
  if (!opt.voted && sd === 'buy' && rules.maxPositionPct && b.leaderValue){
    const pctOf = shares * Market.price(s) / b.leaderValue;
    if (pctOf > rules.maxPositionPct + 1e-9) throw fail(`This trade is ${(pctOf * 100).toFixed(1)}% of the portfolio, above the group's ${Math.round(rules.maxPositionPct * 100)}% limit. Create a trade proposal so members can vote on it.`);
  }
  const t = await executeTrade(tx, leaderPid, s, sd, shares, { groupId: gid });
  const reviewer = !opt.voted && rules.riskReview && (await tx.find('memberships', { gid })).some(m => m.role === 'risk');
  let sent = 0, reviewId = null;
  if (reviewer){
    reviewId = tx.newId();
    await tx.set('reviews', reviewId, { gid, tradeId: t.id, leaderPid, sym: s, side: sd, shares: t.shares, price: t.price, leaderValue: b.leaderValue, heldBefore: b.heldBefore,
      status: 'pending', createdTs: Date.now(), expiresTs: Date.now() + 15 * 60000 });
  } else sent = await fanOut(tx, leaderPid, t, Object.assign({ gid }, b));
  await tx.set('posts', tx.newId(), Object.assign({ pid: leaderPid, groupId: gid, ts: Date.now(), text: str(note, 500), trade: { sym: s, side: sd, shares: t.shares, price: t.price }, groupTrade: true }, reviewId ? { reviewId } : {}));
  return { trade: t, sent, held: !!reviewId, reviewId };
}
async function releaseReview(tx, rv, how, by){
  const t = { id: rv.tradeId, sym: rv.sym, side: rv.side, shares: rv.shares, price: rv.price };
  const sent = await fanOut(tx, rv.leaderPid, t, { gid: rv.gid, leaderValue: rv.leaderValue, heldBefore: rv.heldBefore });
  await tx.update('reviews', rv.id, { status: 'released', how, decidedBy: by || null, decidedTs: Date.now(), sent });
  return sent;
}
/* Paused trades go to a vote; settle them once the vote closes. */
async function settleReviews(tx){
  for (const rv of await tx.find('reviews', { status: 'paused' })){
    if (!rv.proposalId) continue;
    const t = await tally(tx, rv.proposalId); if (!t || !t.closed) continue;
    if (t.pr.status === 'open') await tx.update('proposals', rv.proposalId, { status: t.result, closedTs: Date.now() });
    if (t.result === 'passed') await releaseReview(tx, rv, 'vote');
    else await tx.update('reviews', rv.id, { status: 'blocked', decidedTs: Date.now() });
  }
}
async function fillRequest(tx, r, frac){
  frac = Math.max(0.01, Math.min(1, Number(frac) || r.frac || 1));
  const mpf = await tx.get('portfolios', r.memberPid, { lock: true }); const px = Market.price(r.sym);
  const target = f3(r.shares * frac); let shares = target;
  if (r.side === 'buy'){ const cash = (mpf && mpf.cash) || 0; if (shares * px > cash) shares = f3(cash / px); }
  else { const held = (((mpf && mpf.positions) || {})[r.sym] || {}).shares || 0; shares = Math.min(shares, held); }
  if (!(shares > 0)){ await tx.update('copyRequests', r.id, { status: 'declined', note: 'Not enough cash or shares', decidedTs: Date.now() }); return null; }
  const t = await executeTrade(tx, r.memberPid, r.sym, r.side, shares, { groupId: r.gid, copyOf: r.id });
  const partial = t.shares < target - 0.0005;
  await tx.update('copyRequests', r.id, Object.assign({ status: 'filled', fillPrice: t.price, fillShares: t.shares, decidedTs: Date.now(), frac },
    partial ? { partial: true, note: r.side === 'buy' ? 'Not enough cash for the full amount' : 'You held fewer shares' } : {}));
  return Object.assign(t, { partial, requested: target, frac });
}

/* ---------- proposals ---------- */
async function tally(tx, prid){
  const pr = await tx.get('proposals', prid); if (!pr) return null;
  const g = await tx.get('groups', pr.gid); const rules = rulesOf(g);
  const eligible = (await tx.find('memberships', { gid: pr.gid })).filter(m => canVote(m.role) && votingAge(m, rules)).map(m => m.pid);
  const vs = (await tx.find('votes', { prid })).filter(v => eligible.includes(v.pid));
  const c = { yes: 0, no: 0, abstain: 0 }; vs.forEach(v => c[v.vote] = (c[v.vote] || 0) + 1);
  const allVoted = vs.length >= eligible.length && eligible.length > 0;
  const closed = pr.status !== 'open' || Date.now() > pr.deadlineTs || allVoted;
  const quorumMet = !rules.quorum || (eligible.length && vs.length / eligible.length >= rules.quorum - 1e-9);
  const decided = c.yes + c.no, ratio = decided ? c.yes / decided : 0;
  const passes = quorumMet && decided > 0 && (rules.passRule === 'two-thirds' ? ratio >= 2 / 3 - 1e-9 : ratio > 0.5);
  return Object.assign(c, { closed, quorumMet, result: pr.status !== 'open' ? pr.status : (passes ? 'passed' : 'failed'), pr, rules });
}
async function executeProposal(tx, prid, leaderPid){
  const t = await tally(tx, prid); if (!t) throw fail('Proposal not found.');
  const pr = t.pr;
  if (!(t.closed && t.result === 'passed')) throw fail('Only a passed proposal can be executed.');
  if (pr.executed) throw fail('This proposal was already executed.');
  if (pr.type === 'windDown'){
    const wg = await tx.get('groups', pr.gid); if (wg.windDown) throw fail('The club is already winding down.');
    if (pr.status === 'open') await tx.update('proposals', prid, { status: 'passed', closedTs: Date.now() });
    await tx.update('groups', pr.gid, { windDown: { ts: Date.now(), by: leaderPid, prid } });
    await tx.update('proposals', prid, { executed: true, executedTs: Date.now(), executedBy: leaderPid });
    await tx.set('posts', tx.newId(), { pid: leaderPid, ts: Date.now(), groupId: pr.gid, system: true, text: 'Members voted to close the club. Next: sell all holdings, then pay everyone out by their units.' });
    await clubLog(tx, pr.gid, leaderPid, 'Members voted to wind down the club');
    notify(tx, (await tx.find('memberships', { gid: pr.gid })).map(m => m.pid), { title: wg.name + ' is closing', body: 'Members voted to wind down the club. Holdings will be sold and everyone paid out.', url: '/#/group/' + pr.gid + '/club', tag: 'club-' + pr.gid });
    return { windDown: true };
  }
  if (pr.rolePid){
    const tm = await tx.get('memberships', pr.gid + '__' + pr.rolePid); if (!tm) throw fail('That person is no longer in the group.');
    if (pr.status === 'open') await tx.update('proposals', prid, { status: 'passed', closedTs: Date.now() });
    if (pr.roleName === 'owner'){ const g = await tx.get('groups', pr.gid); await tx.update('memberships', pr.gid + '__' + g.ownerPid, { role: 'admin', roleChangedTs: Date.now() }); await tx.update('groups', pr.gid, { ownerPid: pr.rolePid }); }
    await applyRole(tx, pr.gid, pr.rolePid, tm.role, pr.roleName, leaderPid, prid);
    const g2 = await tx.get('groups', pr.gid);
    if (pr.roleName === 'lead') await tx.update('groups', pr.gid, { leadPid: pr.rolePid }); else if (g2.leadPid === pr.rolePid) await tx.update('groups', pr.gid, { leadPid: g2.ownerPid });
    await tx.update('proposals', prid, { executed: true, executedTs: Date.now(), executedBy: leaderPid });
    return { role: pr.roleName, pid: pr.rolePid };
  }
  if (!pr.tradeSym) throw fail('This proposal has no trade attached.');
  const pg = await tx.get('groups', pr.gid);
  if (pg && pg.pooled){
    if (!Market.canFillNow(await clockMode(tx))) throw fail('Markets are closed. Execute this during market hours.');
    const cp = await tx.get('portfolios', clubPid(pr.gid)), cval = pv(cp), cpx = Market.price(pr.tradeSym);
    let sh = pr.tradeSide === 'sell' ? Math.min(((cp.positions || {})[pr.tradeSym] || {}).shares || 0, f3(cval * pr.tradePct / cpx)) : f3(Math.min(cp.cash, cval * pr.tradePct) / cpx);
    if (!(sh > 0)) throw fail(pr.tradeSide === 'sell' ? "The club doesn't hold this stock." : "The club doesn't have enough cash. Members can add money first.");
    if (pr.status === 'open') await tx.update('proposals', prid, { status: 'passed', closedTs: Date.now() });
    const t = await executeTrade(tx, clubPid(pr.gid), pr.tradeSym, pr.tradeSide || 'buy', sh, { groupId: pr.gid });
    await tx.set('posts', tx.newId(), { pid: leaderPid, ts: Date.now(), groupId: pr.gid, system: true, groupTrade: true, text: `Executed the club's decision: ${pr.title}`, trade: { sym: t.sym, side: t.side, shares: t.shares, price: t.price } });
    await tx.update('proposals', prid, { executed: true, executedTs: Date.now(), executedBy: leaderPid });
    return { trade: t };
  }
  const lpf = await tx.get('portfolios', leaderPid); const val = pv(lpf), px = Market.price(pr.tradeSym);
  let shares;
  if (pr.tradeSide === 'sell'){ const held = (((lpf || {}).positions || {})[pr.tradeSym] || {}).shares || 0; shares = f3(held * Math.min(1, pr.tradePct * val / Math.max(1e-9, held * px))); }
  else shares = f3(val * pr.tradePct / px);
  if (pr.status === 'open') await tx.update('proposals', prid, { status: 'passed', closedTs: Date.now() });
  const res = await groupTrade(tx, pr.gid, leaderPid, pr.tradeSym, pr.tradeSide || 'buy', shares, `Executing the group's decision: ${pr.title}`, { voted: true });
  await tx.update('proposals', prid, { executed: true, executedTs: Date.now(), executedBy: leaderPid });
  return res;
}
async function vote(tx, prid, pid, v){
  if (!['yes','no','abstain'].includes(v)) throw fail('Choose yes, no or abstain.');
  const t = await tally(tx, prid); if (!t) throw fail('Proposal not found.');
  const m = await tx.get('memberships', t.pr.gid + '__' + pid);
  if (!m || !canVote(m.role)) throw fail('Only members can vote.');
  if (!votingAge(m, t.rules)) throw fail(`New members can vote after ${t.rules.voteWaitDays} days in the group.`);
  if (t.pr.status !== 'open' || Date.now() > t.pr.deadlineTs) throw fail('Voting has closed.');
  await tx.set('votes', prid + '__' + pid, { prid, pid, vote: v, ts: Date.now() });
  await settleReviews(tx);
  if (t.pr.challengeId) await settleChallenges(tx);
}

/* ---------- action table: name -> (tx, ctx, args) ---------- */
const A = {};
A.setRisk = async (tx, ctx, a) => { await needProfile(tx, ctx); if (!['conservative','balanced','growth','dividends'].includes(a.risk)) throw fail('Pick a style.'); await tx.update('profiles', ctx.pid, { riskProfile: a.risk }); };
A.markSeen = async (tx, ctx) => { await needProfile(tx, ctx); await tx.update('profiles', ctx.pid, { notifSeenTs: Date.now() }); };
A.updateBio = async (tx, ctx, a) => { await needProfile(tx, ctx); await tx.update('profiles', ctx.pid, { bio: str(a.bio, 200) }); };
A.resetMe = async (tx, ctx) => {
  await needProfile(tx, ctx);
  await tx.set('portfolios', ctx.pid, { cash: START_CASH, startValue: START_CASH, positions: {}, updatedTs: Date.now() });
  for (const r of await tx.find('copyRequests', { memberPid: ctx.pid })) await tx.del('copyRequests', r.id);
};
A.trade = async (tx, ctx, a) => { await needProfile(tx, ctx); return personalTrade(tx, ctx.pid, sym(a.sym), side(a.side), num(a.shares), { share: !!a.share, note: a.note, audience: PRIV_LEVELS.includes(a.audience) ? a.audience : null /* not chosen: the member's default (Public unless changed) */ }); };
/* Item 216: trade and holdings privacy. */
const PRIV_LEVELS = ['public', 'followers', 'private'];
A.setPrivacy = async (tx, ctx, a) => {
  const p = await needProfile(tx, ctx), cur = p.privacy || {}, real = !!config.realMoney;
  const lv = (v, d) => PRIV_LEVELS.includes(v) ? v : d;
  const detail = ['full', 'pct', 'side'].includes(a.tradeDetail) ? a.tradeDetail : cur.tradeDetail || (real ? 'pct' : 'full');
  await tx.update('profiles', ctx.pid, { privacy: { trades: lv(a.trades, cur.trades || 'public'), holdings: lv(a.holdings, cur.holdings || 'public'), tradeDetail: real && detail === 'full' ? 'pct' : detail,
    holdingsLinked: a.holdingsLinked === undefined ? cur.holdingsLinked !== false : !!a.holdingsLinked, webProfile: a.webProfile === undefined ? cur.webProfile !== false : !!a.webProfile, chosenTs: Date.now() } });
  /* send the portfolio again so everyone's view follows the new setting */
  if (await tx.get('portfolios', ctx.pid)) await tx.update('portfolios', ctx.pid, { privacyTs: Date.now() });
};
/* Change who sees one of your trade posts after the fact (Only me hides it). */
A.setPostAudience = async (tx, ctx, a) => {
  const p = await tx.get('posts', a.id); if (!p || p.pid !== ctx.pid) throw fail('Post not found.'); if (p.groupId) throw fail('Posts in a group are for the group.');
  const v = PRIV_LEVELS.includes(a.audience) ? a.audience : 'public';
  await tx.update('posts', p.id, { audience: v === 'public' ? null : v });
};
A.groupTrade = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  if (!canTradeFor(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners, Admins and Lead Traders can trade for the group.');
  const gg = await tx.get('groups', a.gid); if (gg && gg.pooled) throw fail('This is a pooled club, so trades happen by member vote. Create a trade proposal.');
  return groupTrade(tx, a.gid, ctx.pid, sym(a.sym), side(a.side), num(a.shares), a.note);
};
A.approve = async (tx, ctx, a) => {
  const r = await tx.get('copyRequests', a.id, { lock: true }); if (!r) throw fail('This request no longer exists.');
  if (r.memberPid !== ctx.pid) throw fail('This request belongs to someone else.');
  const st = requestState(r);
  if (st === 'expired'){ await tx.update('copyRequests', r.id, { status: 'expired' }); throw fail('This request expired before it was approved.'); }
  if (st !== 'pending') throw fail('This request was already handled.');
  const frac = Math.max(0.01, Math.min(1, Number(a.frac) || 1));
  if (r.mode === 'open' && !Market.canFillNow(await clockMode(tx))){ await tx.update('copyRequests', r.id, { status: 'queued', frac, decidedTs: Date.now() }); return { queued: true }; }
  return { trade: await fillRequest(tx, r, frac) };
};
A.decline = async (tx, ctx, a) => { const r = await tx.get('copyRequests', a.id); if (!r || r.memberPid !== ctx.pid) throw fail('Request not found.'); if (r.status !== 'pending') throw fail('This request was already handled.'); await tx.update('copyRequests', r.id, { status: 'declined', decidedTs: Date.now() }); };
A.cancelQueued = async (tx, ctx, a) => { const r = await tx.get('copyRequests', a.id); if (!r || r.memberPid !== ctx.pid) throw fail('Order not found.'); if (r.status !== 'queued') throw fail('This order has already been filled or cancelled.'); await tx.update('copyRequests', r.id, { status: 'cancelled', cancelledTs: Date.now(), decidedTs: Date.now() }); };
const TEMPLATES = {
  club: { joinMode: 'request', proposeRoles: ['owner','admin','lead','analyst','member'], quorum: 0.5, passRule: 'majority', votingDays: 3, maxPositionPct: 0.10, riskReview: true, approvalMinutes: 60, defaultCopyPct: 1 },
  family: { joinMode: 'invite', proposeRoles: ['owner','admin','lead'], quorum: 0.5, passRule: 'majority', votingDays: 3, maxPositionPct: 0.10, riskReview: false, approvalMinutes: 60, defaultCopyPct: 1 },
  friends: { joinMode: 'invite', proposeRoles: ['owner','admin','lead','analyst','member'], quorum: 0, passRule: 'majority', votingDays: 2, maxPositionPct: null, riskReview: false, approvalMinutes: 30, defaultCopyPct: 0.5 },
  pool: { joinMode: 'request', proposeRoles: ['owner','admin','lead','analyst','treasurer','member'], quorum: 0.5, passRule: 'majority', votingDays: 3, maxPositionPct: null, riskReview: false, approvalMinutes: 60, defaultCopyPct: 1 }
};
const clubPid = gid => 'club_' + gid;
const today = () => new Date().toISOString().slice(0, 10);
async function clubEntry(tx, gid, e){ await tx.query('INSERT INTO club_entries (id, gid, data) VALUES ($1, $2, $3)', [tx.newId(), gid, JSON.stringify(Object.assign({ date: today(), ts: Date.now(), order: 5 }, e))]); }
async function clubState(tx, gid){
  const { summary } = require('./club');
  const B = (await tx.query('SELECT data FROM club_books WHERE gid = $1', [gid])).rows[0];
  const E = (await tx.query('SELECT id, data FROM club_entries WHERE gid = $1', [gid])).rows.map(r => Object.assign({ id: r.id }, r.data));
  const pids = (await tx.find('memberships', { gid })).filter(m => m.role !== 'observer').map(m => m.pid);
  return summary(E, B ? B.data.startUnitValue : 10, pids);
}
/* Group tags: up to 3, standard or custom. Cleaned up, matched regardless of capitalization, and never promising returns. */
const STD_TAGS = ['Growth', 'Dividends', 'Value', 'Beginners', 'Index', 'Consumer brands'];
const CAT_KEY = { growth: 'Growth', dividends: 'Dividends', value: 'Value', beginners: 'Beginners', index: 'Index', consumer: 'Consumer brands' };
const TAG_BAN = /guarantee|pump|dump|signal|get ?rich|rich ?quick|free ?money|can'?t ?lose|no ?risk|risk ?free|sure ?thing|insider|\b\d+x\b|moon ?shot|to the moon|double your/i;
const TAG_RUDE = /\b(fuck|shit|bitch|cunt|nigg|fag|retard|whore|slut|nazi|porn|sex)/i;
async function cleanTags(tx, list){
  const raw = (Array.isArray(list) ? list : []).map(t => String(t || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (raw.length > 3) throw fail('Pick up to 3 tags.');
  const existing = new Map(); for (const g of await tx.find('groups', {})) for (const t of (g.tags || [])) existing.set(t.toLowerCase(), t);
  const out = [];
  for (const t of raw){
    if (t.length > 20) throw fail(`"${t.slice(0, 24)}" is too long. Tags can be up to 20 characters.`);
    if (!/^[A-Za-z0-9 ]+$/.test(t)) throw fail(`"${t}" can only use letters, numbers and spaces.`);
    if (TAG_BAN.test(t)) throw fail(`"${t}" can't be used: tags can't promise returns or suggest coordinated buying.`);
    if (TAG_RUDE.test(t)) throw fail(`"${t}" isn't allowed as a tag.`);
    const k = t.toLowerCase(), std = STD_TAGS.find(s => s.toLowerCase() === k), v = std || existing.get(k) || t;
    if (!out.some(x => x.toLowerCase() === k)) out.push(v);
  }
  return out;
}
const tagsToCategory = tags => { const t = (tags || []).find(x => STD_TAGS.includes(x)); return t ? Object.keys(CAT_KEY).find(k => CAT_KEY[k] === t) : null; };
A.createGroup = async (tx, ctx, a) => {
  await needProfile(tx, ctx); needFeature('groupCreate', 'Creating new groups is paused for now. Try again later.');
  const name = str(a.name, 60).trim(); if (!name) throw fail('Give the group a name.');
  const id = tx.newId();
  await tx.set('groups', id, { name, description: str(a.description, 300), strategy: str(a.strategy, 120), membership: a.membership === 'invite' ? 'invite' : 'open',
    ownerPid: ctx.pid, leadPid: ctx.pid, ...(billingOn() ? { groupPro: false } : { groupPro: true, groupProSince: Date.now() }), createdTs: Date.now(), riskLevel: ['conservative','balanced','growth','dividends'].includes(a.riskLevel) ? a.riskLevel : null,
    inviteCode: tx.newId().slice(0, 8).toUpperCase(), observerCode: 'O' + tx.newId().slice(0, 7).toUpperCase(), observerSeats: { on: true, max: 25 }, ...(await (async () => { const tags = Array.isArray(a.tags) ? await cleanTags(tx, a.tags) : (CAT_KEY[a.category] ? [CAT_KEY[a.category]] : []); return { tags, category: tagsToCategory(tags) }; })()), goals: str(a.goals, 300),
    template: TEMPLATES[a.template] ? a.template : 'custom', pooled: a.template === 'pool',
    rules: Object.assign({}, DEFAULT_RULES, TEMPLATES[a.template] || {}, ['open','request','invite'].includes(a.membership) ? { joinMode: a.membership } : {}) });
  await tx.set('memberships', id + '__' + ctx.pid, { gid: id, pid: ctx.pid, role: 'owner', copyPct: 1, joinedTs: Date.now() });
  if (a.template === 'pool'){
    /* The club's own practice pot. Members add practice cash; the club trades it only by member vote. */
    await tx.set('portfolios', clubPid(id), { kind: 'club', gid: id, cash: 0, startValue: 0, positions: {}, updatedTs: Date.now() });
    await tx.query('INSERT INTO club_books (gid, data) VALUES ($1, $2) ON CONFLICT (gid) DO NOTHING', [id, JSON.stringify({ startUnitValue: 10, createdTs: Date.now(), dues: null, pooled: true })]);
    await clubEntry(tx, id, { kind: 'valuation', amount: 0, note: 'Books started', by: ctx.pid, order: 0 });
  }
  return id;
};
/* ---------- meetings ---------- */
const MEET = ['owner','admin','treasurer'];
A.createMeeting = async (tx, ctx, a) => {
  if (!MEET.includes(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only the Owner, Admins or Treasurer can schedule meetings.');
  const when = Number(a.ts); if (!(when > Date.now() - 86400000)) throw fail('Pick a date and time.');
  const id = tx.newId(); await tx.set('meetings', id, { gid: a.gid, title: str(a.title, 80).trim() || 'Monthly meeting', scheduledTs: when, status: 'scheduled', notes: [], attendance: {}, minutes: '', createdBy: ctx.pid, createdTs: Date.now() }); return id;
};
A.meetingStatus = async (tx, ctx, a) => {
  const m = await tx.get('meetings', a.id); if (!m) throw fail('Meeting not found.');
  if (!MEET.includes(await roleIn(tx, m.gid, ctx.pid))) throw fail('Only the Owner, Admins or Treasurer can run meetings.');
  const patch = {};
  if (a.status === 'live' && m.status === 'scheduled'){ patch.status = 'live'; patch.startedTs = Date.now(); }
  if (a.status === 'ended' && m.status !== 'ended'){ patch.status = 'ended'; patch.endedTs = Date.now(); }
  if (a.minutes != null) patch.minutes = str(a.minutes, 5000);
  await tx.update('meetings', a.id, patch);
};
A.meetingCheckIn = async (tx, ctx, a) => {
  const m = await tx.get('meetings', a.id); if (!m) throw fail('Meeting not found.');
  const r = await roleIn(tx, m.gid, ctx.pid); if (!r || r === 'observer') throw fail('Only full members check in.');
  if (m.status === 'ended') throw fail('This meeting has ended.');
  await tx.update('meetings', a.id, { attendance: Object.assign({}, m.attendance, { [ctx.pid]: Date.now() }) });
};
A.meetingNote = async (tx, ctx, a) => {
  const m = await tx.get('meetings', a.id); if (!m) throw fail('Meeting not found.');
  if (!MEET.includes(await roleIn(tx, m.gid, ctx.pid))) throw fail('Only the Owner, Admins or Treasurer can edit the agenda.');
  const text = str(a.text, 200).trim(); if (!text) throw fail('Write the agenda item.');
  const mentions = await cleanMentions(tx, ctx, text, a.mentions, m.gid);
  await tx.update('meetings', a.id, { notes: (m.notes || []).concat([Object.assign({ text, by: ctx.pid, ts: Date.now() }, mentions.length ? { mentions } : {})]).slice(-30) });
  await tellMentioned(tx, ctx, mentions, 'meeting agenda', text, m.gid, '/#/group/' + m.gid + '/meetings');
};
/* ---------- shared group watchlist and stock studies ---------- */
A.addGroupWatch = async (tx, ctx, a) => {
  const r = await roleIn(tx, a.gid, ctx.pid); if (!r || r === 'observer') throw fail('Only full members can add to the group watchlist.');
  const s = sym(a.sym), id = a.gid + '__' + s; if (await tx.get('groupWatch', id)) throw fail(s + ' is already on the watchlist.');
  await tx.set('groupWatch', id, { gid: a.gid, sym: s, pid: ctx.pid, reason: str(a.reason, 200), price: Market.price(s), ts: Date.now() });
};
A.removeGroupWatch = async (tx, ctx, a) => {
  const w = await tx.get('groupWatch', a.id); if (!w) return;
  if (w.pid !== ctx.pid && !canManage(await roleIn(tx, w.gid, ctx.pid))) throw fail('Only the person who added it, an Owner or an Admin can remove it.');
  await tx.del('groupWatch', a.id);
};
A.saveStudy = async (tx, ctx, a) => {
  const r = await roleIn(tx, a.gid, ctx.pid); if (!r || r === 'observer') throw fail('Only full members can write studies.');
  const s = sym(a.sym), f = k => str(a[k], 1200).trim();
  if (!f('business') || !f('risks')) throw fail('Fill in at least the business and the risks.');
  const id = a.id && (await tx.get('studies', a.id)) ? a.id : tx.newId(), cur = await tx.get('studies', id);
  if (cur && cur.pid !== ctx.pid) throw fail('Only the author can edit this study.');
  await tx.set('studies', id, { gid: a.gid, sym: s, pid: ctx.pid, business: f('business'), growth: f('growth'), valuation: f('valuation'), risks: f('risks'),
    verdict: ['buy','watch','pass'].includes(a.verdict) ? a.verdict : 'watch', price: Market.price(s), ts: cur ? cur.ts : Date.now(), updatedTs: Date.now() });
  return id;
};
/* ---------- recurring investments (practice portfolios) ---------- */
const FREQ = { weekly: 7, biweekly: 14, monthly: 30 };
A.setRecurring = async (tx, ctx, a) => {
  await needProfile(tx, ctx); const s = sym(a.sym), amount = Math.round(Number(a.amount) * 100) / 100;
  if (!(amount >= 5) || amount > 100000) throw fail('Enter an amount from $5 to $100,000.');
  if (!FREQ[a.freq]) throw fail('Pick how often.');
  const first = Number(a.startTs) > Date.now() - 3600000 ? Number(a.startTs) : Date.now();
  await tx.set('recurring', ctx.pid + '__' + s, { pid: ctx.pid, sym: s, amount, freq: a.freq, nextTs: first, paused: false, createdTs: Date.now(), runs: 0 });
};
A.pauseRecurring = async (tx, ctx, a) => { const r = await tx.get('recurring', ctx.pid + '__' + sym(a.sym)); if (!r) throw fail('Not found.'); await tx.update('recurring', r.id, { paused: !!a.paused, nextTs: a.paused ? r.nextTs : Math.max(r.nextTs, Date.now()) }); };
A.deleteRecurring = async (tx, ctx, a) => tx.del('recurring', ctx.pid + '__' + sym(a.sym));
async function runRecurring(tx){
  if (!Market.canFillNow(await clockMode(tx))) return 0;
  let n = 0;
  for (const r of await tx.find('recurring')){
    if (r.paused || r.nextTs > Date.now()) continue;
    const next = r.nextTs + FREQ[r.freq] * 86400000 * Math.max(1, Math.ceil((Date.now() - r.nextTs + 1) / (FREQ[r.freq] * 86400000)));
    try { const pf = await tx.get('portfolios', r.pid); if (!pf || pf.cash < r.amount) throw fail('Not enough cash');
      await executeTrade(tx, r.pid, r.sym, 'buy', f3(r.amount / Market.price(r.sym)), {}); await tx.update('recurring', r.id, { nextTs: next, lastRunTs: Date.now(), lastError: null, runs: (r.runs || 0) + 1 }); n++; }
    catch (e){ await tx.update('recurring', r.id, { nextTs: next, lastRunTs: Date.now(), lastError: e.userFacing ? e.message : 'Could not buy' }); }
  }
  return n;
}
A.clubLiquidate = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g || !g.windDown) throw fail('Members have to vote to wind down the club first.');
  if (!MONEY_OFFICERS.concat(['lead']).includes(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only officers can sell the holdings.');
  needTwoStep(ctx); if (!Market.canFillNow(await clockMode(tx))) throw fail('Markets are closed. Try again during market hours.');
  const pot = await tx.get('portfolios', clubPid(a.gid)); let n = 0;
  for (const [s, p] of Object.entries(pot.positions || {})){ await executeTrade(tx, clubPid(a.gid), s, 'sell', p.shares, { groupId: a.gid }); n++; }
  await clubLog(tx, a.gid, ctx.pid, `Sold all ${n} holding${n === 1 ? '' : 's'} to close the club`); return { sold: n };
};
A.clubDistribute = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g || !g.windDown) throw fail('Members have to vote to wind down the club first.'); if (g.closed) throw fail('The club is already closed.');
  if (!MONEY_OFFICERS.includes(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only officers with a money role can start the final payout.');
  needTwoStep(ctx);
  const pot = await tx.get('portfolios', clubPid(a.gid)); if (Object.keys(pot.positions || {}).length) throw fail('Sell all the holdings first.');
  if ((await tx.query(`SELECT 1 FROM club_submissions WHERE gid = $1 AND data->>'kind' = 'distribution' AND data->>'status' = 'pending'`, [a.gid])).rows.length) throw fail('The final payout is already waiting for approval.');
  const others = (await tx.find('memberships', { gid: a.gid })).filter(m => m.role !== 'observer' && m.pid !== ctx.pid).length;
  await tx.query('INSERT INTO club_submissions (id, gid, pid, data) VALUES ($1, $2, $3, $4)', [tx.newId(), a.gid, ctx.pid, JSON.stringify({ kind: 'distribution', initiatedBy: ctx.pid, amount: pot.cash, note: 'Final payout to all members by units', status: 'pending', ts: Date.now(), approvals: [], needed: Math.max(1, Math.min(2, others)) })]);
  await clubLog(tx, a.gid, ctx.pid, `Final payout of $${pot.cash.toFixed(2)} to all members started; needs approval`);
  notify(tx, await eligibleApprovers(tx, a.gid, [ctx.pid]), { title: g.name + ': final payout to approve', body: 'The club is closing. Approve paying every member their share.', url: '/#/group/' + a.gid + '/club', tag: 'club-' + a.gid });
};
A.clubContribute = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g || !g.pooled) throw fail('This group is not a pooled club.');
  if (g.windDown) throw fail('The club is winding down, so it no longer takes new money.');
  const r = await roleIn(tx, a.gid, ctx.pid); if (!r || r === 'observer') throw fail('Only full members can add money to the club.');
  const amount = Math.round(Number(a.amount) * 100) / 100; if (!(amount >= 1)) throw fail('Enter at least $1.');
  const mine = await tx.get('portfolios', ctx.pid, { lock: true }); if (!mine || amount > mine.cash + 0.005) throw fail('Not enough cash in your practice portfolio.');
  const pot = await tx.get('portfolios', clubPid(a.gid), { lock: true }); if (!pot) throw fail('Club account not found.');
  await clubEntry(tx, a.gid, { kind: 'valuation', amount: Math.round(pv(pot) * 100) / 100, note: 'Automatic valuation', by: ctx.pid });
  await clubEntry(tx, a.gid, { kind: 'payment', pid: ctx.pid, amount, note: str(a.note, 120) || 'Added to the club', by: ctx.pid });
  await tx.update('portfolios', ctx.pid, { cash: Math.round((mine.cash - amount) * 100) / 100 });
  await tx.update('portfolios', clubPid(a.gid), { cash: Math.round((pot.cash + amount) * 100) / 100, updatedTs: Date.now() });
  await clubLog(tx, a.gid, ctx.pid, `Added $${amount.toFixed(2)} to the club`);
  return { amount };
};
A.clubRequestExit = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g || !g.pooled) throw fail('This group is not a pooled club.');
  if (g.windDown) throw fail('The club is winding down; everyone is paid out together.');
  const target = a.pid || ctx.pid, myRole = await roleIn(tx, a.gid, ctx.pid), tr = await roleIn(tx, a.gid, target);
  if (!tr) throw fail('Member not found.'); if (tr === 'owner') throw fail('The Owner hands over ownership by member vote before leaving.');
  if (target !== ctx.pid){ if (!['owner','admin','treasurer'].includes(myRole)) throw fail('Only the Owner, an Admin or the Treasurer can start an exit payout for someone else.'); needTwoStep(ctx); }
  const units = await unitsOf(tx, a.gid, target);
  if (units <= 1e-6){ await tx.del('memberships', a.gid + '__' + target); if (g.leadPid === target) await tx.update('groups', a.gid, { leadPid: g.ownerPid }); return { left: true }; }
  const open = (await tx.query(`SELECT 1 FROM club_submissions WHERE gid = $1 AND pid = $2 AND data->>'status' = 'pending' AND (data->>'exit')::boolean`, [a.gid, target])).rows.length; if (open) throw fail('An exit payout is already waiting for approval.');
  const pot = await tx.get('portfolios', clubPid(a.gid)), S = await clubState(tx, a.gid), share = units / S.units * pv(pot);
  const exclude = [target].concat(target === ctx.pid ? [] : [ctx.pid]);
  const others = (await tx.find('memberships', { gid: a.gid })).filter(m => m.role !== 'observer' && !exclude.includes(m.pid)).length; if (!others) throw fail('Another member has to approve the payout.');
  await tx.query('INSERT INTO club_submissions (id, gid, pid, data) VALUES ($1, $2, $3, $4)', [tx.newId(), a.gid, target, JSON.stringify({ kind: 'withdrawal', exit: true, initiatedBy: ctx.pid, amount: Math.round(share * 100) / 100, note: str(a.note, 300) || 'Leaving the club: full payout', status: 'pending', ts: Date.now(), approvals: [], needed: Math.min(2, others) })]);
  const name = ((await tx.get('profiles', target)) || {}).name || 'A member';
  await clubLog(tx, a.gid, ctx.pid, `Exit payout requested for ${name} (about $${share.toFixed(2)})`);
  notify(tx, await eligibleApprovers(tx, a.gid, exclude), { title: g.name + ': exit payout to approve', body: `${name} is leaving the club. Two approvals are needed to pay out their share.`, url: '/#/group/' + a.gid + '/club', tag: 'club-' + a.gid });
};
A.clubRequestWithdrawal = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g || !g.pooled) throw fail('This group is not a pooled club.');
  if (g.windDown) throw fail('The club is winding down; everyone is paid out together.');
  const r = await roleIn(tx, a.gid, ctx.pid); if (!r || r === 'observer') throw fail('Only full members can withdraw.');
  const amount = Math.round(Number(a.amount) * 100) / 100; if (!(amount >= 1)) throw fail('Enter at least $1.');
  const pot = await tx.get('portfolios', clubPid(a.gid)), S = await clubState(tx, a.gid), me = S.members.find(m => m.pid === ctx.pid);
  const share = me && S.units > 1e-9 ? me.units / S.units * pv(pot) : 0;
  if (amount > share + 0.005) throw fail(`Your share of the club is worth about $${share.toFixed(2)}.`);
  const others = (await tx.find('memberships', { gid: a.gid })).filter(m => m.role !== 'observer' && m.pid !== ctx.pid).length;
  if (!others) throw fail('Another member has to approve withdrawals, and you are the only member.');
  await tx.query('INSERT INTO club_submissions (id, gid, pid, data) VALUES ($1, $2, $3, $4)', [tx.newId(), a.gid, ctx.pid, JSON.stringify({ kind: 'withdrawal', amount, note: str(a.note, 300), status: 'pending', ts: Date.now(), approvals: [], needed: Math.min(2, others) })]);
  await clubLog(tx, a.gid, ctx.pid, `Withdrawal of $${amount.toFixed(2)} requested`);
  notify(tx, await eligibleApprovers(tx, a.gid, [ctx.pid]), { title: g.name + ': withdrawal to approve', body: `A $${amount.toFixed(2)} withdrawal needs two approvals.`, url: '/#/group/' + a.gid + '/club', tag: 'club-' + a.gid });
};
A.clubDecideWithdrawal = async (tx, ctx, a) => {
  const row = (await tx.query('SELECT id, gid, pid, data FROM club_submissions WHERE id = $1 FOR UPDATE', [a.id])).rows[0];
  if (!row || !['withdrawal', 'distribution'].includes(row.data.kind)) throw fail('Request not found.');
  if (row.data.status !== 'pending') throw fail('This request was already decided.');
  needTwoStep(ctx);
  if (row.data.kind === 'withdrawal' && row.pid === ctx.pid) throw fail("You can't approve your own withdrawal.");
  if (row.data.initiatedBy === ctx.pid) throw fail('You started this request, so someone else approves it.');
  const prior = (row.data.approvals || []).map(x => x.pid), base = (row.data.kind === 'withdrawal' ? [row.pid] : []).concat(row.data.initiatedBy ? [row.data.initiatedBy] : []);
  if (prior.includes(ctx.pid)) throw fail('You already approved this. It needs a different second approver.');
  if (!(await canApprove(tx, row.gid, ctx.pid, base.concat(prior)))) throw fail("You can't approve this one. Approvers are officers with a money role (after a 3-day wait if it's new), or any other member when no officer is available.");
  const note = str(a.note, 300), approvals = (row.data.approvals || []).concat(a.decision === 'confirmed' ? [{ pid: ctx.pid, ts: Date.now(), note }] : []);
  const needed = row.data.needed || 2;
  if (a.decision === 'confirmed' && approvals.length < needed){
    await tx.query('UPDATE club_submissions SET data = data || $2::jsonb WHERE id = $1', [a.id, JSON.stringify({ approvals })]);
    await clubLog(tx, row.gid, ctx.pid, `${row.data.kind === 'distribution' ? 'Final payout' : 'Withdrawal of $' + row.data.amount.toFixed(2)}: first approval`);
    const gg = await tx.get('groups', row.gid);
    notify(tx, await eligibleApprovers(tx, row.gid, base.concat(approvals.map(x => x.pid))), { title: gg.name + ': second approval needed', body: (row.data.kind === 'distribution' ? 'The final payout to all members' : `A $${row.data.amount.toFixed(2)} withdrawal`) + ' has one approval and needs a second.', url: '/#/group/' + row.gid + '/club', tag: 'club-' + row.gid });
    return { waiting: true };
  }
  const patch = { status: a.decision === 'confirmed' ? 'confirmed' : 'declined', reviewNote: note, reviewerPid: ctx.pid, reviewedTs: Date.now(), approvals };
  if (patch.status === 'declined' && !note) throw fail('Add a short note so the member knows why.');
  if (patch.status === 'confirmed' && row.data.kind === 'distribution'){
    const pot = await tx.get('portfolios', clubPid(row.gid), { lock: true });
    if (Object.keys(pot.positions || {}).length) throw fail('Sell all the holdings first.');
    const S = await clubState(tx, row.gid), uv = S.units > 1e-9 ? pv(pot) / S.units : 0; let left = pot.cash;
    await clubEntry(tx, row.gid, { kind: 'valuation', amount: Math.round(pv(pot) * 100) / 100, note: 'Final valuation', by: ctx.pid });
    const payees = S.members.filter(m => m.units > 1e-9);
    for (let i = 0; i < payees.length; i++){
      const m = payees[i], amt = i === payees.length - 1 ? Math.floor(left * 100) / 100 : Math.floor(m.units * uv * 100) / 100; if (amt <= 0) continue; left -= amt;
      await clubEntry(tx, row.gid, { kind: 'withdrawal', pid: m.pid, amount: amt, note: 'Final payout', by: ctx.pid });
      const mp = await tx.get('portfolios', m.pid, { lock: true }); if (mp) await tx.update('portfolios', m.pid, { cash: Math.round((mp.cash + amt) * 100) / 100 });
    }
    await tx.update('portfolios', clubPid(row.gid), { cash: Math.round(left * 100) / 100, updatedTs: Date.now() });
    await tx.update('groups', row.gid, { closed: { ts: Date.now(), by: ctx.pid } });
    await tx.set('posts', tx.newId(), { pid: ctx.pid, ts: Date.now(), groupId: row.gid, system: true, text: 'The club is closed. Every member was paid out their share.' });
  } else if (patch.status === 'confirmed' && row.data.exit){
    const pot = await tx.get('portfolios', clubPid(row.gid), { lock: true }), S = await clubState(tx, row.gid), mm = S.members.find(x => x.pid === row.pid);
    const amount = mm && S.units > 1e-9 ? Math.floor(mm.units / S.units * pv(pot) * 100) / 100 : 0;
    if (amount > pot.cash + 0.005) throw fail(`The club has $${pot.cash.toFixed(2)} in cash and the payout is $${amount.toFixed(2)}. Members can vote to sell holdings first.`);
    await clubEntry(tx, row.gid, { kind: 'valuation', amount: Math.round(pv(pot) * 100) / 100, note: 'Automatic valuation', by: ctx.pid });
    if (amount > 0) await clubEntry(tx, row.gid, { kind: 'withdrawal', pid: row.pid, amount, note: 'Exit payout', by: ctx.pid });
    const mem = await tx.get('portfolios', row.pid, { lock: true });
    await tx.update('portfolios', clubPid(row.gid), { cash: Math.round((pot.cash - amount) * 100) / 100, updatedTs: Date.now() });
    if (mem) await tx.update('portfolios', row.pid, { cash: Math.round((mem.cash + amount) * 100) / 100 });
    const gx = await tx.get('groups', row.gid); await tx.del('memberships', row.gid + '__' + row.pid); if (gx.leadPid === row.pid) await tx.update('groups', row.gid, { leadPid: gx.ownerPid });
    patch.amount = amount;
  } else if (patch.status === 'confirmed'){
    const pot = await tx.get('portfolios', clubPid(row.gid), { lock: true }), amount = row.data.amount;
    if (amount > pot.cash + 0.005) throw fail(`The club has $${pot.cash.toFixed(2)} in cash. Members can vote to sell holdings first.`);
    const S = await clubState(tx, row.gid), m = S.members.find(x => x.pid === row.pid), share = m && S.units > 1e-9 ? m.units / S.units * pv(pot) : 0;
    if (amount > share + 0.005) throw fail(`That member's share is now worth about $${share.toFixed(2)}.`);
    await clubEntry(tx, row.gid, { kind: 'valuation', amount: Math.round(pv(pot) * 100) / 100, note: 'Automatic valuation', by: ctx.pid });
    await clubEntry(tx, row.gid, { kind: 'withdrawal', pid: row.pid, amount, note: 'Withdrawal approved', by: ctx.pid });
    const mem = await tx.get('portfolios', row.pid, { lock: true });
    await tx.update('portfolios', clubPid(row.gid), { cash: Math.round((pot.cash - amount) * 100) / 100, updatedTs: Date.now() });
    await tx.update('portfolios', row.pid, { cash: Math.round((mem.cash + amount) * 100) / 100 });
  }
  await tx.query('UPDATE club_submissions SET data = data || $2::jsonb WHERE id = $1', [a.id, JSON.stringify(patch)]);
  const what = row.data.kind === 'distribution' ? 'Final payout to all members' : row.data.exit ? 'Exit payout' : `Withdrawal of $${row.data.amount.toFixed(2)}`;
  await clubLog(tx, row.gid, ctx.pid, `${what} ${patch.status === 'confirmed' ? 'approved and paid' : 'declined'}`);
  const gz = await tx.get('groups', row.gid), all = (await tx.find('memberships', { gid: row.gid })).map(m => m.pid).concat([row.pid]);
  notify(tx, row.data.kind === 'distribution' ? all : [row.pid], { title: gz.name + ': ' + (patch.status === 'confirmed' ? 'paid out' : 'request declined'), body: patch.status === 'confirmed' ? `${what} was approved and paid.` : `${what} was declined${note ? ': ' + note : '.'}`, url: '/#/group/' + row.gid + '/club', tag: 'club-' + row.gid });
};
/* Group Pro (items 154, 214): with paid plans on, a group needs an active Group Pro plan to take new members,
   and its size plan caps full members (observers don't count). */
async function groupPlanCheck(tx, g, fullSeat){
  if (!billingOn() || !g) return;
  if (!g.groupPro) throw fail(`${g.name} isn't taking new members right now because its Group Pro plan isn't active. The Owner can start it in the group's settings.`);
  if (!fullSeat || g.groupProSource !== 'stripe') return;
  const seats = TIER_SEATS[g.groupTier || 'small']; if (!seats) return;
  const n = (await tx.find('memberships', { gid: g.id })).filter(m => m.role !== 'observer').length;
  if (n >= seats) throw fail(`${g.name} is full for its plan (${seats} members). The Owner can move to a bigger plan in the group's settings.`);
}
async function checkJoin(tx, g, pid, rules){
  await groupPlanCheck(tx, g, false);
  const ms = await tx.find('memberships', { gid: g.id });
  if (rules.maxMembers && ms.length >= rules.maxMembers) throw fail(`${g.name} is full (${rules.maxMembers} members).`);
  if (rules.minAccount && pv(await tx.get('portfolios', pid)) < rules.minAccount) throw fail(`${g.name} requires an account value of at least $${rules.minAccount.toLocaleString('en-US')} to join.`);
}
A.join = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.');
  const rules = rulesOf(g), cur = await tx.get('memberships', a.gid + '__' + ctx.pid);
  let invitedBy = null;
  /* Item 206: free Observer seats. An Observer link lets friends watch a closed group before joining. */
  const obsLink = !cur && a.role === 'observer' && a.obsCode && g.observerCode && String(a.obsCode).toUpperCase() === g.observerCode;
  if (obsLink){
    const os = g.observerSeats || {}; if (os.on === false) throw fail("This group's Observer link is turned off. Ask a member for a new one.");
    await groupPlanCheck(tx, g, false);
    const n = (await tx.find('memberships', { gid: g.id })).filter(m => m.role === 'observer').length;
    if (n >= (Number(os.max) || 25)) throw fail(`${g.name}'s free Observer seats are full.`);
    await tx.set('memberships', a.gid + '__' + ctx.pid, { gid: a.gid, pid: ctx.pid, role: 'observer', copyPct: rules.defaultCopyPct, joinedTs: Date.now(), viaObserverLink: true });
    return;
  }
  if (!cur){
    if (rules.joinMode === 'request') throw fail('This group reviews new members. Request to join instead.');
    if (rules.joinMode === 'invite'){ if (!a.code || String(a.code).toUpperCase() !== g.inviteCode || g.inviteOff) throw fail(g.inviteOff ? "This group's invite link is turned off. Ask a member for a new one." : 'This group is invite only. Ask a member for an invite link.'); }
    if (a.by && a.by !== ctx.pid && (await tx.get('memberships', a.gid + '__' + a.by))) invitedBy = a.by;
    await checkJoin(tx, g, ctx.pid, rules);
    if (rules.rulesText && !a.acceptRules) throw fail("Please accept the group's rules to join.");
  }
  const role = a.role === 'observer' ? 'observer' : 'member';
  if (role === 'member' && !(await isPro(tx, ctx.pid))) throw fail('Full membership is part of Pro.');
  if (cur && cur.role !== 'observer') return;
  if (role === 'member') await groupPlanCheck(tx, g, true);
  await tx.set('memberships', a.gid + '__' + ctx.pid, Object.assign({ gid: a.gid, pid: ctx.pid, role, copyPct: cur ? cur.copyPct : rules.defaultCopyPct, joinedTs: cur ? cur.joinedTs : Date.now(), rulesAcceptedTs: cur ? cur.rulesAcceptedTs || null : (rules.rulesText ? Date.now() : null) }, invitedBy ? { invitedBy } : cur && cur.invitedBy ? { invitedBy: cur.invitedBy } : {}));
};
A.setObserverSeats = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can change Observer seats.');
  const g = await tx.get('groups', a.gid), cur = g.observerSeats || {};
  await tx.update('groups', a.gid, { observerSeats: { on: a.on === undefined ? cur.on !== false : !!a.on, max: Math.max(1, Math.min(500, Math.round(Number(a.max) || cur.max || 25))) },
    observerCode: a.reset || !g.observerCode ? 'O' + tx.newId().slice(0, 7).toUpperCase() : g.observerCode });
};
A.groupByCode = async (tx, ctx, a) => { const g = (await tx.find('groups', { inviteCode: String(a.code || '').toUpperCase() }))[0]; if (!g || g.inviteOff) throw fail("That invite link isn't valid anymore."); return g.id; };
A.setInviteLink = async (tx, ctx, a) => { if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can change the invite link.'); await tx.update('groups', a.gid, { inviteOff: !a.on }); };
async function unitsOf(tx, gid, pid){ const S = await clubState(tx, gid), m = S.members.find(x => x.pid === pid); return m ? m.units : 0; }
A.leave = async (tx, ctx, a) => { const r = await roleIn(tx, a.gid, ctx.pid); if (!r) return; if (r === 'owner') throw fail("Owners can't leave their own group.");
  const lg = await tx.get('groups', a.gid); if (lg && lg.pooled && (await unitsOf(tx, a.gid, ctx.pid)) > 1e-6) throw fail('You still own part of the club. Use "Leave and get paid out" on the Club books tab.'); await tx.del('memberships', a.gid + '__' + ctx.pid); };
A.setRole = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can change roles.');
  if (!ROLES.includes(a.role) || a.role === 'owner') throw fail('Unknown role.');
  const m = await tx.get('memberships', a.gid + '__' + a.pid); if (!m) throw fail('Member not found.'); if (m.role === 'owner') throw fail("The Owner's role can't be changed. Transfer ownership instead.");
  if (a.role !== 'observer' && !(await isPro(tx, a.pid))) throw fail('That person needs Pro for this role.');
  const g0 = await tx.get('groups', a.gid);
  if (m.role === 'observer' && a.role !== 'observer') await groupPlanCheck(tx, g0, true);
  if (g0 && g0.pooled && (VOTED_ROLES.includes(a.role) || VOTED_ROLES.includes(m.role))) throw fail('In a pooled club, money roles change by member vote. Create a role proposal.');
  await applyRole(tx, a.gid, a.pid, m.role, a.role, ctx.pid, null);
  const g = await tx.get('groups', a.gid);
  if (a.role === 'lead') await tx.update('groups', a.gid, { leadPid: a.pid });
  else if (g.leadPid === a.pid) await tx.update('groups', a.gid, { leadPid: g.ownerPid });
};
async function applyRole(tx, gid, pid, from, to, by, prid){
  const money = VOTED_ROLES.includes(to) || VOTED_ROLES.includes(from);
  await tx.update('memberships', gid + '__' + pid, Object.assign({ role: to }, money ? { roleChangedTs: Date.now() } : {}));
  if (money){
    const name = ((await tx.get('profiles', pid)) || {}).name || 'A member';
    await tx.set('posts', tx.newId(), { pid: by, ts: Date.now(), groupId: gid, system: true, text: `${name} is now ${ROLE_NAME[to]}${prid ? ' by member vote' : ''}. New money roles wait 3 days before approving anything.` });
    await clubLog(tx, gid, by, `${name}: ${ROLE_NAME[from] || 'Member'} → ${ROLE_NAME[to]}${prid ? ' (member vote)' : ''}`);
    const gn = await tx.get('groups', gid); notify(tx, (await tx.find('memberships', { gid })).map(m => m.pid), { title: (gn ? gn.name : 'Your group') + ': role change', body: `${name} is now ${ROLE_NAME[to]}. New money roles wait 3 days before approving anything.`, url: '/#/group/' + gid + '/members', tag: 'roles-' + gid });
  }
}
async function clubLog(tx, gid, pid, text){ await tx.query('INSERT INTO club_log (gid, pid, text) VALUES ($1, $2, $3)', [gid, pid, String(text).slice(0, 300)]).catch(() => {}); }
/* Who may approve a money action: never the person it benefits or anyone who already approved it.
   Officers with a money role qualify (after the 7-day wait if their role changed); if no such officer
   is available, any other full member can approve, so small clubs are never blocked. */
async function approvers(tx, gid, exclude){
  const ms = (await tx.find('memberships', { gid })).filter(m => m.role !== 'observer' && !exclude.includes(m.pid));
  const officers = ms.filter(m => MONEY_OFFICERS.includes(m.role) && !(m.roleChangedTs && Date.now() - m.roleChangedTs < ROLE_WAIT));
  return { officers: officers.map(m => m.pid), others: ms.map(m => m.pid), fallback: !officers.length };
}
async function canApprove(tx, gid, pid, exclude){ if (exclude.includes(pid)) return false; const A = await approvers(tx, gid, exclude); return A.fallback ? A.others.includes(pid) : A.officers.includes(pid); }
A.removeMember = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can remove members.');
  const m = await tx.get('memberships', a.gid + '__' + a.pid); if (!m) return; if (m.role === 'owner') throw fail("The Owner can't be removed.");
  if (a.pid === ctx.pid) throw fail('Use Leave group instead.');
  const rg = await tx.get('groups', a.gid); if (rg && rg.pooled && (await unitsOf(tx, a.gid, a.pid)) > 1e-6) throw fail('They still own part of the club. Start an exit payout for them on the Club books tab first.');
  await tx.del('memberships', m.id);
  const g = await tx.get('groups', a.gid); if (g.leadPid === a.pid) await tx.update('groups', a.gid, { leadPid: g.ownerPid });
};
A.transferOwnership = async (tx, ctx, a) => {
  if ((await roleIn(tx, a.gid, ctx.pid)) !== 'owner') throw fail('Only the Owner can transfer ownership.');
  const gx = await tx.get('groups', a.gid); if (gx && gx.pooled) throw fail('In a pooled club, ownership changes by member vote. Create a role proposal.');
  const m = await tx.get('memberships', a.gid + '__' + a.pid); if (!m || a.pid === ctx.pid) throw fail('Pick another member.');
  if (!(await isPro(tx, a.pid))) throw fail('The new Owner needs Pro.');
  await tx.update('memberships', m.id, { role: 'owner' });
  await tx.update('memberships', a.gid + '__' + ctx.pid, { role: 'admin' });
  await tx.update('groups', a.gid, { ownerPid: a.pid });
};
A.updateGroup = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can change group settings.');
  const g = await tx.get('groups', a.gid); const r = Object.assign({}, rulesOf(g)); const n = a.rules || {};
  if (Array.isArray(a.tags)){ const tags = await cleanTags(tx, a.tags); await tx.update('groups', a.gid, { tags, category: tagsToCategory(tags) }); }
  const pick = (k, ok) => { if (k in n){ if (!ok(n[k])) throw fail('Check the value for ' + k + '.'); r[k] = n[k]; } };
  const numOrNull = v => v === null || (Number.isFinite(v) && v >= 0);
  pick('joinMode', v => ['open','request','invite'].includes(v));
  pick('maxMembers', v => v === null || (Number.isInteger(v) && v >= 2 && v <= 10000));
  pick('minAccount', v => Number.isFinite(v) && v >= 0 && v <= 10000000);
  pick('rulesText', v => typeof v === 'string' && v.length <= 2000);
  pick('proposeRoles', v => Array.isArray(v) && v.every(x => ROLES.includes(x)) && v.includes('owner'));
  pick('quorum', v => Number.isFinite(v) && v >= 0 && v <= 1);
  pick('passRule', v => ['majority','two-thirds'].includes(v));
  pick('votingDays', v => Number.isInteger(v) && v >= 1 && v <= 14);
  pick('voteWaitDays', v => Number.isInteger(v) && v >= 0 && v <= 60);
  pick('maxPositionPct', v => v === null || (Number.isFinite(v) && v > 0 && v <= 1));
  pick('allowed', v => ['any','etf','list'].includes(v));
  pick('allowedList', v => Array.isArray(v) && v.every(x => Market.MAP[x]));
  pick('approvalMinutes', v => [15, 30, 60].includes(v));
  pick('riskReview', v => typeof v === 'boolean');
  pick('defaultCopyPct', v => [0.5, 1].includes(v));
  pick('hidden', v => typeof v === 'boolean');
  pick('feeMonthly', numOrNull);
  const patch = { rules: r };
  if (a.name != null){ const nm = str(a.name, 60).trim(); if (!nm) throw fail('Give the group a name.'); patch.name = nm; }
  if (a.description != null) patch.description = str(a.description, 300);
  if (a.strategy != null) patch.strategy = str(a.strategy, 120);
  if (a.goals != null) patch.goals = str(a.goals, 300);
  if (a.category != null) patch.category = ['growth','dividends','value','beginners','index','consumer'].includes(a.category) ? a.category : null;
  await tx.update('groups', a.gid, patch);
};
A.newInviteCode = async (tx, ctx, a) => { if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can reset the invite link.'); await tx.update('groups', a.gid, { inviteCode: tx.newId().slice(0, 8).toUpperCase(), inviteOff: false }); };
A.setCopyPct = async (tx, ctx, a) => { if (!(await roleIn(tx, a.gid, ctx.pid))) throw fail('Join the group first.'); await tx.update('memberships', a.gid + '__' + ctx.pid, { copyPct: Math.max(0.1, Math.min(1, num(a.pct))) }); };
A.propose = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.'); const rules = rulesOf(g);
  const myRole = await roleIn(tx, a.gid, ctx.pid);
  /* Away leader: after 30 days without activity from the Owner or Lead Trader, any voting member can propose a replacement. */
  if (a.away){ if (!myRole || myRole === 'observer') throw fail('Join the group first.'); if (a.type !== 'role' || !['owner', 'lead'].includes(a.roleName)) throw fail('Pick the Owner or Lead Trader role.');
    const holder = a.roleName === 'owner' ? g.ownerPid : g.leadPid, hp = await tx.get('profiles', holder) || {};
    if (g.vacation && g.vacation.until > Date.now()) throw fail('The leader is on vacation with a stand-in in charge.');
    if (Date.now() - (hp.lastActiveTs || hp.createdTs || Date.now()) < 30 * 86400000) throw fail('The leader has been active in the last 30 days.'); }
  else if (!canPropose(myRole, rules)) throw fail("Your role can't create proposals in this group.");
  if (a.type === 'trade' && a.sym) checkAllowed(rules, a.sym);
  const title = str(a.title, 120).trim(); if (!title) throw fail('Give the proposal a title.');
  const now = Date.now(), type = ['trade','strategy','policy','role','windDown'].includes(a.type) ? a.type : 'trade';
  if (type === 'windDown' && !g.pooled) throw fail('Only a pooled club can be wound down.');
  if (g.windDown && type === 'trade' && a.side !== 'sell') throw fail('The club is winding down, so it only sells.');
  let extra = type === 'trade' && a.sym ? { tradeSym: sym(a.sym), tradeSide: a.side === 'sell' ? 'sell' : 'buy', tradePct: Math.max(0.005, Math.min(0.5, Number(a.pct) || 0.05)) } : {};
  if (type === 'role' && a.rolePid){
    const tm = await tx.get('memberships', a.gid + '__' + a.rolePid); if (!tm) throw fail('Pick a member of the group.');
    if (!ROLES.includes(a.roleName) || a.roleName === tm.role) throw fail('Pick a new role for them.');
    if (a.roleName !== 'observer' && !(await isPro(tx, a.rolePid))) throw fail('That person needs Pro for this role.');
    extra = { rolePid: a.rolePid, roleName: a.roleName, roleFrom: tm.role, away: !!a.away };
  }
  const id = tx.newId(), details = str(a.details, 800);
  const mentions = await cleanMentions(tx, ctx, title + '\n' + details, a.mentions, a.gid);
  await tx.set('proposals', id, Object.assign({ gid: a.gid, authorPid: ctx.pid, type, title, details, createdTs: now, deadlineTs: now + Math.max(1, Math.min(14, Number(a.days) || rules.votingDays)) * 86400000, status: 'open' }, extra, mentions.length ? { mentions } : {}));
  await tellMentioned(tx, ctx, mentions, 'proposal', title, a.gid, '/#/group/' + a.gid + '/proposals');
  return id;
};
A.vote = async (tx, ctx, a) => vote(tx, a.prid, ctx.pid, a.vote);
A.closeProposal = async (tx, ctx, a) => {
  const t = await tally(tx, a.prid); if (!t) throw fail('Proposal not found.');
  if (!canManage(await roleIn(tx, t.pr.gid, ctx.pid)) && !ctx.isAdmin) throw fail('Only Owners and Admins can close a vote.');
  if (t.pr.status !== 'open') return;
  await tx.update('proposals', a.prid, { status: t.result, closedTs: Date.now() });
  await settleReviews(tx);
};
/* Vacation mode: the Owner or Lead Trader names a stand-in until a return date (up to 90 days). */
A.startVacation = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.');
  const role = a.role === 'lead' ? 'lead' : 'owner'; if ((role === 'owner' ? g.ownerPid : g.leadPid) !== ctx.pid) throw fail(role === 'owner' ? 'Only the Owner can do that.' : 'Only the Lead Trader can do that.');
  if (g.vacation && g.vacation.until > Date.now()) throw fail('A vacation is already set. End it first.');
  const sm = await tx.get('memberships', a.gid + '__' + a.standIn); if (!sm || sm.role === 'observer' || a.standIn === ctx.pid) throw fail('Pick another member of the group.');
  if (role === 'lead' && !(await isPro(tx, a.standIn))) throw fail('That member needs Pro to be the stand-in Lead Trader.');
  const until = Date.parse(String(a.until || '') + 'T23:59:00'); if (!(until > Date.now()) || until > Date.now() + 90 * 86400000) throw fail('Pick a return date within the next 90 days.');
  const v = { role, byPid: ctx.pid, standIn: a.standIn, until, startedTs: Date.now(), prevLead: role === 'lead' ? g.leadPid : null };
  await tx.update('groups', a.gid, Object.assign({ vacation: v }, role === 'lead' ? { leadPid: a.standIn } : {}));
  const ms = (await tx.find('memberships', { gid: a.gid })).map(m => m.pid), who = ((await tx.get('profiles', ctx.pid)) || {}).name || 'The leader', st = ((await tx.get('profiles', a.standIn)) || {}).name || 'A member';
  notify(tx, ms.filter(p => p !== ctx.pid), { title: `${who} is away until ${new Date(until).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, body: `${st} is in charge of ${g.name} until then.`, url: '/#/group/' + a.gid, tag: 'vac-' + a.gid });
};
async function endVacation(tx, gid, why){
  const g = await tx.get('groups', gid); const v = g && g.vacation; if (!v) return;
  const patch = { vacation: null };
  if (v.role === 'lead' && g.leadPid === v.standIn){ const back = v.prevLead && (await tx.get('memberships', gid + '__' + v.prevLead)) ? v.prevLead : g.ownerPid; patch.leadPid = back; }
  await tx.update('groups', gid, patch);
  notify(tx, (await tx.find('memberships', { gid })).map(m => m.pid), { title: `${((await tx.get('profiles', v.byPid)) || {}).name || 'The leader'} is back`, body: why || `Vacation mode for ${g.name} has ended.`, url: '/#/group/' + gid, tag: 'vac-' + gid });
}
A.endVacation = async (tx, ctx, a) => { const g = await tx.get('groups', a.gid); const v = g && g.vacation; if (!v) return; if (![v.byPid, v.standIn].includes(ctx.pid) && !ctx.isAdmin) throw fail('Only the leader or the stand-in can end vacation mode.'); await endVacation(tx, a.gid); };
/* Pocket admins can hand the Owner or Lead Trader role to another member when a group can't vote. */
A.adminSetRole = async (tx, ctx, a) => { needAdmin(ctx); const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.'); const tm = await tx.get('memberships', a.gid + '__' + a.pid); if (!tm) throw fail('Pick a member of the group.');
  if (a.role === 'owner'){ await tx.update('memberships', a.gid + '__' + g.ownerPid, { role: 'admin', roleChangedTs: Date.now() }); await tx.update('memberships', a.gid + '__' + a.pid, { role: 'owner', roleChangedTs: Date.now() }); await tx.update('groups', a.gid, { ownerPid: a.pid }); }
  else if (a.role === 'lead'){ await tx.update('memberships', a.gid + '__' + a.pid, { role: 'lead', roleChangedTs: Date.now() }); await tx.update('groups', a.gid, { leadPid: a.pid }); }
  else throw fail('Pick Owner or Lead Trader.');
  notify(tx, (await tx.find('memberships', { gid: a.gid })).map(m => m.pid), { title: `New ${a.role === 'owner' ? 'Owner' : 'Lead Trader'} for ${g.name}`, body: `The Pocket team made ${((await tx.get('profiles', a.pid)) || {}).name || 'a member'} ${a.role === 'owner' ? 'Owner' : 'Lead Trader'} because the previous one was away.`, url: '/#/group/' + a.gid, tag: 'role-' + a.gid }); };
/* Block: hides their posts and comments from you, and stops them following, copying or replying to you. They aren't told. */
A.setFeaturedBadges = async (tx, ctx, a) => { await needProfile(tx, ctx); const names = (Array.isArray(a.names) ? a.names : []).map(x => str(x, 40)).filter(Boolean).slice(0, 2); await tx.update('profiles', ctx.pid, { featuredBadges: names }); };
A.block = async (tx, ctx, a) => { await needProfile(tx, ctx); const t = str(a.pid, 60); if (!t || t === ctx.pid) throw fail('Pick another member.'); if (!(await tx.get('profiles', t))) throw fail('Member not found.');
  await tx.set('blocks', ctx.pid + '__' + t, { from: ctx.pid, to: t, ts: Date.now() });
  if (await tx.get('follows', t + '__' + ctx.pid)) await tx.del('follows', t + '__' + ctx.pid);
  if (await tx.get('copies', t + '__' + ctx.pid)) await tx.del('copies', t + '__' + ctx.pid); };
A.unblock = async (tx, ctx, a) => { await needProfile(tx, ctx); const id = ctx.pid + '__' + str(a.pid, 60); if (await tx.get('blocks', id)) await tx.del('blocks', id); };
/* Moderation (Pocket admins): remove, keep, warn or mute, and close the report. */
A.moderate = async (tx, ctx, a) => { needAdmin(ctx); const r = a.reportId ? await tx.get('reports', a.reportId) : null; const kind = (r && r.kind) || a.kind;
  let author = null;
  if (kind === 'post'){ const p = await tx.get('posts', (r && r.postId) || a.id); if (p) author = p.pid; if (p && a.action === 'remove') await tx.update('posts', p.id, { removed: true, removedTs: Date.now() }); }
  else if (kind === 'comment'){ const c = await tx.get('comments', (r && r.commentId) || a.id); if (c) author = c.pid; if (c && a.action === 'remove') await tx.update('comments', c.id, { removed: true, removedTs: Date.now() }); }
  else author = (r && r.pid) || a.pid;
  const note = str(a.note, 200).trim();
  if (author && a.action === 'remove') notify(tx, [author], { title: 'Your ' + (kind === 'comment' ? 'comment' : 'post') + ' was removed', body: 'It broke the community rules' + (note ? ': ' + note : '.') + ' See the community guidelines for details.', url: '/site/guidelines.html', tag: 'mod-' + Date.now() });
  if (author && a.action === 'warn') notify(tx, [author], { title: 'A note from the Pocket team', body: (note || 'Something you shared came close to breaking the community rules.') + ' Please review the community guidelines.', url: '/site/guidelines.html', tag: 'mod-' + Date.now() });
  if (author && ['mute7', 'mute30'].includes(a.action)){ const until = Date.now() + (a.action === 'mute7' ? 7 : 30) * 86400000; await tx.update('profiles', author, { mutedUntil: until, mutedReason: note || 'Community rules' });
    notify(tx, [author], { title: "You can't post for a while", body: `Posting and comments are paused until ${new Date(until).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} because of a community rules violation.`, url: '/site/guidelines.html', tag: 'mod-' + Date.now() }); }
  if (r){ await tx.update('reports', r.id, { status: 'resolved', outcome: a.action, resolvedTs: Date.now() }); if (r.reporterPid) notify(tx, [r.reporterPid], { title: 'Your report was reviewed', body: 'Thanks for helping keep Pocket a good place to invest.', url: '/#/home', tag: 'rep-' + r.id }); }
};
A.executeProposal = async (tx, ctx, a) => {
  const pr = await tx.get('proposals', a.prid); if (!pr) throw fail('Proposal not found.');
  const r0 = await roleIn(tx, pr.gid, ctx.pid);
  if (!(canTradeFor(r0) || (pr.away && r0 && r0 !== 'observer'))) throw fail('Only Owners, Admins and Lead Traders can execute a decision.');
  return executeProposal(tx, a.prid, ctx.pid);
};
async function notMuted(tx, pid){ const p = await tx.get('profiles', pid); if (p && p.mutedUntil > Date.now()) throw fail(`You can't post until ${new Date(p.mutedUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} because of a community rules violation.`); }
async function blockedBy(tx, owner, actor){ return !!(await tx.get('blocks', owner + '__' + actor)); }
/* @mentions (item 104): the client sends the people picked from the list; each must be named in the text, not have
   blocked the writer, and (in a group) be a member who can see the post. Mentioned people get a notification. */
async function cleanMentions(tx, ctx, text, list, groupId){
  const out = [];
  if (!features.isOn('mentions')) return out;
  for (const pid of [...new Set(Array.isArray(list) ? list : [])].slice(0, 10)){
    if (typeof pid !== 'string' || pid === ctx.pid) continue;
    const p = await tx.get('profiles', pid); if (!p || !p.name || !text.includes('@' + p.name)) continue;
    if (await blockedBy(tx, pid, ctx.pid)) continue;
    if (groupId && !(await roleIn(tx, groupId, pid))) continue;
    out.push(pid);
  }
  return out;
}
async function tellMentioned(tx, ctx, pids, where, text, groupId, url){
  if (!pids.length) return; const me = (await tx.get('profiles', ctx.pid)) || {}, g = groupId ? await tx.get('groups', groupId) : null;
  notify(tx, pids, { title: `${me.name || 'Someone'} mentioned you${g ? ' in ' + g.name : ''}`, body: `In a ${where}: "${text.length > 140 ? text.slice(0, 137) + '…' : text}"`, url: url || (g ? '/#/group/' + groupId : '/#/notifications'), tag: 'mention-' + Date.now(), mail: 'mentions', kind: 'mentions', gid: groupId || null });
}
/* Item 174: posts that promise returns break the community rules. They still post, but moderators are asked to review. */
const PROMISE_RE = /\b(guaranteed?|guarantee[sd]?)\s+(returns?|profits?|gains?|money|winner)|\bcan'?t\s+(lose|go\s+down|miss)|\b(risk[- ]?free|no[- ]risk)\s+(trade|returns?|profits?|money|gains?|investment)|\b(100%|1000%)\s+(sure|guaranteed|returns?)|\bdouble\s+your\s+money|\bget\s+rich\s+quick|\bto\s+the\s+moon\s+guaranteed|\b(pump|load\s+up)\s+(it|this|now)\s+before\b/i;
const promises = text => PROMISE_RE.test(String(text || ''));
async function flagForReview(tx, ctx, kind, id, gid, text){
  await tx.set('reports', tx.newId(), { kind, postId: kind === 'post' ? id : null, commentId: kind === 'comment' ? id : null, gid: gid || null, reporterPid: 'system', reason: 'promises returns', details: 'Flagged automatically: the text may promise returns. ' + String(text).slice(0, 200), status: 'open', ts: Date.now() });
  if (gid){ const ms = (await tx.find('memberships', { gid })).filter(m => canModerate(m.role) && m.pid !== ctx.pid), g = await tx.get('groups', gid);
    notify(tx, ms.map(m => m.pid), { title: `Check a post in ${g ? g.name : 'your group'}`, body: 'Pocket flagged a post that may promise returns. Review it and remove it if it breaks the rules.', url: '/#/group/' + gid + '/activity' + (kind === 'post' ? '/' + id : ''), tag: 'flag-' + id, kind: 'chat', gid }); }
}
/* Item 174: Owners, Admins and Moderators can mute a member in their group for a while. */
async function notGroupMuted(tx, gid, pid){
  if (!gid) return; const m = await tx.get('memberships', gid + '__' + pid);
  if (m && m.mutedUntil > Date.now()) throw fail(`A moderator paused your posting in this group until ${new Date(m.mutedUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.`);
}
A.post = async (tx, ctx, a) => {
  await needProfile(tx, ctx); await notMuted(tx, ctx.pid);
  const text = str(a.text, 500).trim(); if (!text) throw fail('Write something first.');
  if (a.groupId && !(await roleIn(tx, a.groupId, ctx.pid))) throw fail('Join the group to post there.');
  await notGroupMuted(tx, a.groupId, ctx.pid);
  const mentions = await cleanMentions(tx, ctx, text, a.mentions, a.groupId || null), id = tx.newId(), flagged = promises(text);
  const extra = a.groupId ? await groupPostExtras(tx, ctx, a) : {};
  await tx.set('posts', id, Object.assign({ pid: ctx.pid, text, ts: Date.now(), groupId: a.groupId || null }, extra, mentions.length ? { mentions } : {}, flagged ? { flagged: 'promises returns' } : {}));
  const postUrl = a.groupId ? '/#/group/' + a.groupId + (extra.topic ? '/thread/' + encodeURIComponent(extra.topic) : '/activity/' + id) : null;
  await tellMentioned(tx, ctx, mentions, 'post', text, a.groupId || null, postUrl);
  /* Item 173: everyone else in the group hears about it, like a chat app (bundled per group). */
  if (a.groupId){
    const g = await tx.get('groups', a.groupId), me = (await tx.get('profiles', ctx.pid)) || {};
    const to = (await tx.find('memberships', { gid: a.groupId })).map(m => m.pid).filter(p => p !== ctx.pid && !mentions.includes(p) && String(p).startsWith('u_'));
    notify(tx, to, { title: g ? g.name : 'Your group', body: `${me.name || 'Someone'}: ${text.length > 120 ? text.slice(0, 117) + '…' : text}`, url: postUrl, tag: 'gchat-' + a.groupId, kind: 'chat', gid: a.groupId, mail: 'chat', bundle: g ? g.name : 'your group' });
  }
  if (flagged) await flagForReview(tx, ctx, 'post', id, a.groupId, text);
  return flagged ? { flagged: true } : null;
};
A.pinPost = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.');
  if (!canModerate(await roleIn(tx, a.gid, ctx.pid)) && !ctx.isAdmin) throw fail('Only Owners, Admins and Moderators can pin posts.');
  if (a.postId){ const p = await tx.get('posts', a.postId); if (!p || p.groupId !== a.gid) throw fail('Post not found.'); }
  await tx.update('groups', a.gid, { pinnedPostId: a.postId || null, pinnedPostBy: a.postId ? ctx.pid : null });
};
A.muteInGroup = async (tx, ctx, a) => {
  const mine = await roleIn(tx, a.gid, ctx.pid); if (!canModerate(mine) && !ctx.isAdmin) throw fail('Only Owners, Admins and Moderators can mute members.');
  const m = await tx.get('memberships', a.gid + '__' + a.pid); if (!m) throw fail('Member not found.');
  if (a.pid === ctx.pid) throw fail("You can't mute yourself."); if (m.role === 'owner') throw fail("The Owner can't be muted.");
  if (['admin', 'moderator'].includes(m.role) && mine !== 'owner' && !ctx.isAdmin) throw fail('Only the Owner can mute an Admin or Moderator.');
  const days = Math.max(0, Math.min(30, Math.round(Number(a.days) || 0)));
  await tx.update('memberships', m.id, { mutedUntil: days ? Date.now() + days * 86400000 : null, mutedBy: days ? ctx.pid : null });
  if (days) notify(tx, [a.pid], { title: 'Posting paused in a group', body: `A moderator paused your posting in ${((await tx.get('groups', a.gid)) || {}).name || 'a group'} for ${days} day${days === 1 ? '' : 's'}. You can still read and vote.`, url: '/#/group/' + a.gid, tag: 'gmute-' + a.gid, kind: 'social' });
};
/* Editing (item 105): your own posts and comments, text only. A trade post's trade (stock, shares, price) never changes. */
A.editPost = async (tx, ctx, a) => {
  await needProfile(tx, ctx); await notMuted(tx, ctx.pid);
  const p = await tx.get('posts', a.id); if (!p) throw fail('Post not found.');
  if (p.pid !== ctx.pid) throw fail('You can only edit your own posts.');
  if (p.removed || p.system || p.groupTrade) throw fail("This post can't be edited.");
  const text = str(a.text, 500).trim(); if (!text && !p.trade) throw fail('Write something first, or delete the post.');
  if (text === (p.text || '')) return;
  const mentions = await cleanMentions(tx, ctx, text, a.mentions, p.groupId || null), was = new Set(p.mentions || []);
  await records.content(tx, 'post', p, 'edit', ctx.pid);
  await tx.update('posts', p.id, { text, mentions, editedTs: Date.now() });
  await tellMentioned(tx, ctx, mentions.filter(x => !was.has(x)), 'post', text, p.groupId || null);
};
A.editComment = async (tx, ctx, a) => {
  await needProfile(tx, ctx); await notMuted(tx, ctx.pid);
  const c = await tx.get('comments', a.id); if (!c) throw fail('Comment not found.');
  if (c.pid !== ctx.pid) throw fail('You can only edit your own comments.'); if (c.removed) throw fail("This comment can't be edited.");
  const text = str(a.text, 400).trim(); if (!text) throw fail('Write something first, or delete the comment.');
  if (text === c.text) return;
  const post = await tx.get('posts', c.postId); const mentions = await cleanMentions(tx, ctx, text, a.mentions, post && post.groupId), was = new Set(c.mentions || []);
  await records.content(tx, 'comment', Object.assign({ groupId: post && post.groupId }, c), 'edit', ctx.pid);
  await tx.update('comments', c.id, { text, mentions, editedTs: Date.now() });
  await tellMentioned(tx, ctx, mentions.filter(x => !was.has(x)), 'comment', text, post && post.groupId);
};
/* Saved posts (item 106): private to the member. */
A.toggleSave = async (tx, ctx, a) => {
  await needProfile(tx, ctx); const id = ctx.pid + '__' + a.postId;
  if (await tx.get('saves', id)){ await tx.del('saves', id); return { saved: false }; }
  if (!(await tx.get('posts', a.postId))) throw fail('Post not found.');
  if ((await tx.find('saves', { pid: ctx.pid })).length >= 500) throw fail('You can save up to 500 posts. Remove some to save more.');
  await tx.set('saves', id, { pid: ctx.pid, postId: a.postId, ts: Date.now() }); return { saved: true };
};
/* Personal goals (item 108): private to the member, up to 3. */
A.setGoal = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  const name = str(a.name, 60).trim() || 'My goal', target = Math.round(Number(a.target) * 100) / 100, by = Number(a.byTs);
  if (!(target >= 10) || target > 100000000) throw fail('Enter a target between $10 and $100,000,000.');
  if (!(by > Date.now() + 20 * 86400000) || by > Date.now() + 60 * 365 * 86400000) throw fail('Pick a date at least a month from now.');
  const mine = await tx.find('goals', { pid: ctx.pid });
  if (a.id){ const g = await tx.get('goals', a.id); if (!g || g.pid !== ctx.pid) throw fail('Goal not found.'); await tx.update('goals', a.id, { name, target, byTs: by }); return { id: a.id }; }
  if (mine.length >= 3) throw fail('You can have up to 3 goals. Remove one to add another.');
  const id = tx.newId(); await tx.set('goals', id, { pid: ctx.pid, name, target, byTs: by, createdTs: Date.now() }); return { id };
};
A.deleteGoal = async (tx, ctx, a) => { const g = await tx.get('goals', a.id); if (!g || g.pid !== ctx.pid) throw fail('Goal not found.'); await tx.del('goals', a.id); };
/* Interests (item 110): shape the For you feed and suggestions. Private to the member. */
const INTERESTS = ['Dividends', 'Growth', 'Tech', 'Index funds', 'Value', 'Beginners', 'ESG', 'Healthcare', 'Energy', 'Consumer brands', 'Banks and finance', 'Real estate'];
A.setInterests = async (tx, ctx, a) => { await needProfile(tx, ctx); const list = [...new Set((Array.isArray(a.list) ? a.list : []).filter(x => INTERESTS.includes(x)))].slice(0, 8); await tx.update('profiles', ctx.pid, { interests: list, interestsTs: Date.now() }); };
A.toggleLike = async (tx, ctx, a) => { await needProfile(tx, ctx); const id = a.postId + '__' + ctx.pid; if (await tx.get('reactions', id)) await tx.del('reactions', id); else await tx.set('reactions', id, { postId: a.postId, pid: ctx.pid, ts: Date.now() }); };
A.comment = async (tx, ctx, a) => { await needProfile(tx, ctx); await notMuted(tx, ctx.pid); const text = str(a.text, 400).trim(); if (!text) throw fail('Write a comment first.'); const post0 = await tx.get('posts', a.postId); if (!post0) throw fail('Post not found.'); if (await blockedBy(tx, post0.pid, ctx.pid)) throw fail("You can't interact with this member.");
  await notGroupMuted(tx, post0.groupId, ctx.pid);
  const mentions = await cleanMentions(tx, ctx, text, a.mentions, post0.groupId || null), cid = tx.newId(), flagged = promises(text);
  await tx.set('comments', cid, Object.assign({ postId: a.postId, pid: ctx.pid, text, ts: Date.now() }, mentions.length ? { mentions } : {}, flagged ? { flagged: 'promises returns' } : {}));
  if (flagged) await flagForReview(tx, ctx, 'comment', cid, post0.groupId, text);
  await tellMentioned(tx, ctx, mentions, 'comment', text, post0.groupId || null);
  /* "Mentions and replies" (item 182): the post's author hears about new comments too. */
  if (post0.pid && post0.pid !== ctx.pid && !post0.system && !mentions.includes(post0.pid) && String(post0.pid).startsWith('u_')){
    const me = (await tx.get('profiles', ctx.pid)) || {};
    notify(tx, [post0.pid], { title: `${me.name || 'Someone'} replied to your post`, body: `"${text.length > 140 ? text.slice(0, 137) + '…' : text}"`, url: post0.groupId ? '/#/group/' + post0.groupId + '/activity/' + a.postId : '/#/feed', tag: 'reply-' + a.postId, mail: 'mentions', kind: 'mentions', gid: post0.groupId || null });
  }
  return flagged ? { flagged: true } : null; };
A.deletePost = async (tx, ctx, a) => { const p = await tx.get('posts', a.id); if (!p) return; if (p.pid !== ctx.pid && !ctx.isAdmin && !(p.groupId && canModerate(await roleIn(tx, p.groupId, ctx.pid)))) throw fail('You can only delete your own posts.'); await records.content(tx, 'post', p, 'delete', ctx.pid); await tx.del('posts', a.id); if (p.groupId){ const gg = await tx.get('groups', p.groupId); if (gg && gg.pinnedPostId === a.id) await tx.update('groups', gg.id, { pinnedPostId: null }); } for (const c of await tx.find('comments', { postId: a.id })) await tx.del('comments', c.id); for (const sv of await tx.find('saves', { postId: a.id })) await tx.del('saves', sv.id); };
A.deleteComment = async (tx, ctx, a) => { const c = await tx.get('comments', a.id); if (!c) return; const p = await tx.get('posts', c.postId); if (c.pid !== ctx.pid && !ctx.isAdmin && !(p && p.groupId && canModerate(await roleIn(tx, p.groupId, ctx.pid)))) throw fail('You can only delete your own comments.'); await records.content(tx, 'comment', Object.assign({ groupId: p && p.groupId }, c), 'delete', ctx.pid); await tx.del('comments', a.id); };
A.follow = async (tx, ctx, a) => { await needProfile(tx, ctx); if (a.pid === ctx.pid) return; if (await blockedBy(tx, a.pid, ctx.pid)) throw fail("You can't interact with this member."); await tx.set('follows', ctx.pid + '__' + a.pid, { from: ctx.pid, to: a.pid, ts: Date.now() }); };
A.unfollow = async (tx, ctx, a) => tx.del('follows', ctx.pid + '__' + a.pid);
A.upgradePro = async (tx, ctx, a) => { await needProfile(tx, ctx); if (billingOn()) throw fail('Start Pro from the Pro screen.'); const patch = { plan: 'pro', proSince: Date.now() }; if (a && ['yes','maybe','no'].includes(a.wouldPay)){ patch.wouldPay = a.wouldPay; patch.wouldPayTs = Date.now(); } await tx.update('profiles', ctx.pid, patch); };
A.cancelPro = async (tx, ctx) => {
  const p = await needProfile(tx, ctx);
  if (p && p.proSource === 'stripe') throw fail('Cancel Pro from Profile, Plan, Manage billing. It stays on until the end of the period you paid for.');
  await dropPro(tx, ctx.pid);
  if (p && p.proSource) await tx.update('profiles', ctx.pid, { proSource: null });
};
/* What ending Pro does: full memberships become Observer seats and copying stops. Records stay. */
async function dropPro(tx, pid){
  await tx.update('profiles', pid, { plan: 'free' });
  for (const m of (await tx.find('memberships', { pid })).filter(m => m.role === 'member')) await tx.update('memberships', m.id, { role: 'observer' });
  if (config.realMoney) for (const c of await tx.find('copies', { from: pid })) await tx.del('copies', c.id); /* practice copies are free (item 166) */
}
/* Copy once: buy an investor's (or a group's) current mix of stocks in one approved step, scaled to the amount chosen. */
A.copyPortfolio = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  needFeature('copyInvestors', 'Copying is paused for now. Try again later.');
  if (config.realMoney && !(await isPro(tx, ctx.pid))) throw fail('Copying a portfolio is part of Pro.');
  let src, gid = null;
  if (a.gid){ const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.'); const r = await roleIn(tx, a.gid, ctx.pid);
    if (!r || r === 'observer') throw fail("Only full members can copy the group's holdings."); src = g.leadPid; gid = a.gid;
    if (src === ctx.pid) throw fail("You're the Lead Trader, so these are already your holdings."); }
  else { src = a.pid; if (!src || src === ctx.pid) throw fail('Pick another investor.'); }
  if (!Market.canFillNow(await clockMode(tx))) throw fail('Markets are closed. Try again during market hours.');
  const spf = await tx.get('portfolios', src); const held = Object.entries((spf && spf.positions) || {});
  if (!held.length) throw fail("They don't hold any stocks right now.");
  const amount = Number(a.amount); if (!(amount >= 10)) throw fail('Enter at least $10.');
  const mine = await tx.get('portfolios', ctx.pid); if (!mine || amount > mine.cash + 0.01) throw fail('Not enough cash for this amount.');
  const vals = held.map(([s, p]) => [s, p.shares * Market.price(s)]), tot = vals.reduce((x, [, v]) => x + v, 0);
  const filled = [], skipped = [];
  for (const [s, v] of vals){ const dollars = amount * v / tot, px = Market.price(s), sh = Math.floor(dollars / px * 1000) / 1000;
    if (dollars < 1 || sh <= 0){ skipped.push(s); continue; }
    const t = await executeTrade(tx, ctx.pid, s, 'buy', sh, { groupId: gid, copyOf: 'portfolio:' + src }); filled.push({ sym: s, shares: t.shares, price: t.price }); }
  if (a.follow && !gid) await tx.set('copies', ctx.pid + '__' + src, { from: ctx.pid, to: src, copyPct: 1, ts: Date.now() });
  return { filled, skipped };
};
/* ---------- Batch 6 ---------- */
/* Item 190: predictions. A member calls where a stock's price will be on a date (above or below a price), and Pocket
   scores it on that day's closing price. Public, free, up to 5 open at a time. Never used in Pocket's own marketing. */
const PRED_OPEN_MAX = 5;
A.predict = async (tx, ctx, a) => {
  await needProfile(tx, ctx); await notMuted(tx, ctx.pid); await needEarly(tx, ctx, 'predictions');
  const s = sym(String(a.sym || '').toUpperCase().trim()), dir = a.dir === 'below' ? 'below' : 'above', target = Math.round(Number(a.target) * 100) / 100;
  if (!(target > 0)) throw fail('Enter a target price.');
  const by = String(a.by || ''); const byTs = Date.parse(by + 'T21:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(by) || !(byTs >= Date.now() + 6 * 86400000) || byTs > Date.now() + 366 * 86400000) throw fail('Pick a date from one week to one year away.');
  const px = Market.price(s); if ((dir === 'above' && target <= px) || (dir === 'below' && target >= px)) throw fail(`${s} is already ${dir} $${target.toFixed(2)} ($${px.toFixed(2)} now). Pick a target it would have to move to.`);
  if ((await tx.find('predictions', { pid: ctx.pid, status: 'open' })).length >= PRED_OPEN_MAX) throw fail(`You can have up to ${PRED_OPEN_MAX} open predictions. Wait for one to be scored.`);
  const note = str(a.note, 280).trim(); if (promises(note)) throw fail("Predictions can't promise returns. Reword the note.");
  const id = tx.newId();
  await tx.set('predictions', id, { pid: ctx.pid, sym: s, dir, target, by, byTs, note: note || null, priceAt: px, createdTs: Date.now(), status: 'open' });
  return id;
};
A.deletePrediction = async (tx, ctx, a) => { const p = await tx.get('predictions', a.id); if (!p) return; if (p.pid !== ctx.pid && !ctx.isAdmin) throw fail('Not your prediction.');
  if (!ctx.isAdmin && Date.now() - p.createdTs > 3600000) throw fail('Predictions can be deleted only in the first hour, so records stay honest.'); await tx.del('predictions', p.id); };
async function scorePredictions(tx){
  let n = 0;
  for (const p of await tx.find('predictions', { status: 'open' })){
    if (p.byTs > Date.now()) continue;
    const close = Market.price(p.sym, p.byTs), right = p.dir === 'above' ? close > p.target : close < p.target;
    await tx.update('predictions', p.id, { status: right ? 'right' : 'wrong', closePrice: close, scoredTs: Date.now() }); n++;
    notify(tx, [p.pid], { title: `Your ${p.sym} call was ${right ? 'right' : 'wrong'}`, body: `You said ${p.sym} would be ${p.dir} $${p.target.toFixed(2)} on ${p.by}. It closed at $${close.toFixed(2)}.`, url: '/#/u/' + p.pid, tag: 'pred-' + p.id, kind: 'social' });
  }
  return n;
}
/* Item 193: lessons and quizzes. Finishing a lesson (every answer right) earns it; badges come from how many. */
const LESSON_KEYS = { stocks: [1, 2, 0], etfs: [2, 0, 1], diversify: [0, 2, 1], fees: [1, 0, 2], risk: [2, 1, 0], dividends: [0, 1, 2], copying: [1, 2, 0], taxes: [2, 0, 1] };
A.completeLesson = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  const key = LESSON_KEYS[a.id]; if (!key) throw fail('Lesson not found.');
  const ans = Array.isArray(a.answers) ? a.answers.map(Number) : [], wrong = key.map((k, i) => ans[i] === k ? null : i).filter(i => i != null);
  if (wrong.length) return { passed: false, wrong };
  const p = await tx.get('profiles', ctx.pid), L = Object.assign({}, p.lessons || {}); if (!L[a.id]) L[a.id] = Date.now();
  await tx.update('profiles', ctx.pid, { lessons: L });
  return { passed: true, done: Object.keys(L).length, total: Object.keys(LESSON_KEYS).length };
};

/* ---------- Batch 5: Pro tools ---------- */
/* Item 172: how often the holdings news digest comes (Pro). */
A.setDigest = async (tx, ctx, a) => { await needProfile(tx, ctx); const f = ['daily', 'weekly', 'off'].includes(a.freq) ? a.freq : 'weekly'; await tx.update('profiles', ctx.pid, { digest: { freq: f } }); };
/* Item 204: values filters (Pro). */
A.setValues = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  const ex = values.clean(a.exclude);
  if (ex.length && !(await isPro(tx, ctx.pid))) throw fail('Values filters are part of Pro.');
  await tx.update('profiles', ctx.pid, { values: { exclude: ex, hide: a.hide !== false, ts: Date.now() } });
};
/* Item 201: trade journal. Private notes on why you bought or sold, with tags and an optional review date.
   Free members keep up to 5 notes; Pro is unlimited. Sharing one posts it to your followers like any post. */
const JOURNAL_FREE = 5;
A.journalAdd = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  await needEarly(tx, ctx, 'journal');
  const text = str(a.text, 2000).trim(); if (!text) throw fail('Write a note first.');
  if (!(await isPro(tx, ctx.pid)) && (await tx.find('journal', { pid: ctx.pid })).length >= JOURNAL_FREE) throw fail(`Free accounts keep up to ${JOURNAL_FREE} journal notes. Pro keeps as many as you like.`);
  const s = a.sym ? String(a.sym).toUpperCase().trim() : null; if (s && !Market.MAP[s]) throw fail("That isn't a stock or ETF on Pocket.");
  const tags = [...new Set((Array.isArray(a.tags) ? a.tags : String(a.tags || '').split(',')).map(t => str(t, 24).trim().toLowerCase()).filter(Boolean))].slice(0, 8);
  const days = Number(a.reviewDays), id = tx.newId();
  let tr = null; if (a.tradeId){ tr = await tx.get('trades', a.tradeId); if (!tr || (tr.pid !== ctx.pid && !String(tr.pid).startsWith('xp_' + ctx.pid.slice(2) + '_'))) tr = null; }
  await tx.set('journal', id, { pid: ctx.pid, sym: s || (tr && tr.sym) || null, side: tr ? tr.side : (['buy', 'sell'].includes(a.side) ? a.side : null), tradeId: tr ? tr.id : null, priceAt: s || tr ? Market.price(s || tr.sym) : null,
    text, tags, ts: Date.now(), reviewTs: days > 0 && days <= 730 ? Date.now() + days * 86400000 : null });
  return id;
};
A.journalEdit = async (tx, ctx, a) => {
  const j = await tx.get('journal', a.id); if (!j || j.pid !== ctx.pid) throw fail('Note not found.');
  const patch = {};
  if (a.text != null){ const t = str(a.text, 2000).trim(); if (!t) throw fail('Write a note first.'); patch.text = t; patch.editedTs = Date.now(); }
  if (a.review != null) patch.review = str(a.review, 1000).trim() || null, patch.reviewedTs = Date.now();
  if (a.tags != null) patch.tags = [...new Set((Array.isArray(a.tags) ? a.tags : String(a.tags).split(',')).map(t => str(t, 24).trim().toLowerCase()).filter(Boolean))].slice(0, 8);
  await tx.update('journal', j.id, patch);
};
A.journalDelete = async (tx, ctx, a) => { const j = await tx.get('journal', a.id); if (!j || j.pid !== ctx.pid) return; await tx.del('journal', j.id); };
A.journalShare = async (tx, ctx, a) => {
  const j = await tx.get('journal', a.id); if (!j || j.pid !== ctx.pid) throw fail('Note not found.');
  if (j.sharedPostId && await tx.get('posts', j.sharedPostId)) throw fail('You already shared this note.');
  const r = await A.post(tx, ctx, { text: (j.sym ? '$' + j.sym + ' · ' : '') + j.text.slice(0, 480) });
  const p = (await tx.find('posts', { pid: ctx.pid })).sort((x, y) => y.ts - x.ts)[0];
  await tx.update('journal', j.id, { sharedPostId: p ? p.id : null, sharedTs: Date.now() });
  return r;
};
/* Item 202: extra practice portfolios ("strategies") to test ideas side by side. Pro, practice site, up to 5. */
const XP_MAX = 5;
const xpId = (pid, n) => 'xp_' + pid.slice(2) + '_' + n;
A.createStrategy = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  await needEarly(tx, ctx, 'strategies');
  if (config.realMoney) throw fail('Extra practice portfolios live on the practice site, pocketinvesting.com.');
  if (!(await isPro(tx, ctx.pid))) throw fail('Extra practice portfolios are part of Pro.');
  const name = str(a.name, 40).trim(); if (!name) throw fail('Name the strategy.');
  const mine = (await tx.find('portfolios', { kind: 'extra', owner: ctx.pid })); if (mine.length >= XP_MAX) throw fail(`You can have up to ${XP_MAX} extra practice portfolios. Delete one to start another.`);
  const cash = [1000, 10000, 100000].includes(Number(a.cash)) ? Number(a.cash) : 10000;
  let n = 1; while (await tx.get('portfolios', xpId(ctx.pid, n))) n++;
  const id = xpId(ctx.pid, n);
  await tx.set('portfolios', id, { kind: 'extra', owner: ctx.pid, name, note: str(a.note, 300).trim() || null, cash, startValue: cash, positions: {}, createdTs: Date.now() });
  return { id };
};
async function myStrategy(tx, ctx, id){ const pf = await tx.get('portfolios', id); if (!pf || pf.kind !== 'extra' || pf.owner !== ctx.pid) throw fail('Strategy not found.'); return pf; }
A.strategyTrade = async (tx, ctx, a) => {
  await needProfile(tx, ctx); const pf = await myStrategy(tx, ctx, a.id);
  if (!(await isPro(tx, ctx.pid))) throw fail('Extra practice portfolios are part of Pro.');
  if (!Market.canFillNow(await clockMode(tx))) throw fail('Markets are closed. Practice trades fill during market hours.');
  const s = sym(String(a.sym || '').toUpperCase().trim()), sd = side(a.side), px = Market.price(s);
  const shares = sd === 'sell' && a.all ? ((pf.positions || {})[s] || {}).shares || 0 : a.dollars != null ? Math.floor(Number(a.dollars) / px * 1000) / 1000 : num(a.shares);
  if (!(shares > 0)) throw fail('Enter an amount.');
  return executeTrade(tx, a.id, s, sd, shares, { copyOf: 'strategy' });
};
A.renameStrategy = async (tx, ctx, a) => { await myStrategy(tx, ctx, a.id); const name = str(a.name, 40).trim(); if (!name) throw fail('Name the strategy.'); await tx.update('portfolios', a.id, { name, note: a.note != null ? str(a.note, 300).trim() || null : undefined }); };
A.deleteStrategy = async (tx, ctx, a) => { await myStrategy(tx, ctx, a.id); for (const t of await tx.find('trades', { pid: a.id })) await tx.del('trades', t.id); await tx.del('portfolios', a.id); };

/* ---------- Batch 4: groups ---------- */
/* Items 211, 177, 164: a group post can go to a channel, belong to a discussion thread (a stock, proposal or pitch),
   and carry a poll. Announcement channels take posts from Owners, Admins and Moderators only. */
const TOPIC_RE = /^(sym|prop|pitch):[A-Za-z0-9_.-]{1,40}$/;
async function groupPostExtras(tx, ctx, a){
  const g = await tx.get('groups', a.groupId), role = await roleIn(tx, a.groupId, ctx.pid), out = {};
  if (a.channel){ const ch = (g.channels || []).find(c => c.id === a.channel); if (!ch) throw fail('That channel no longer exists.');
    if (ch.announce && !canModerate(role)) throw fail('Only Owners, Admins and Moderators post in ' + ch.name + '.'); out.channel = ch.id; }
  if (a.topic){ const t = String(a.topic); if (!TOPIC_RE.test(t)) throw fail('Thread not found.');
    const [k, v] = [t.slice(0, t.indexOf(':')), t.slice(t.indexOf(':') + 1)];
    if (k === 'sym' && !Market.MAP[v.toUpperCase()]) throw fail('Thread not found.');
    if (k === 'prop'){ const pr = await tx.get('proposals', v); if (!pr || pr.gid !== a.groupId) throw fail('Thread not found.'); }
    if (k === 'pitch'){ const pi = await tx.get('pitches', v); if (!pi || pi.gid !== a.groupId) throw fail('Thread not found.'); }
    out.topic = k === 'sym' ? 'sym:' + v.toUpperCase() : t; delete out.channel; }
  if (a.poll){
    if (!canVote(role)) throw fail('Full members can start polls.');
    const opts = (Array.isArray(a.poll.options) ? a.poll.options : []).map(o => str(o, 60).trim()).filter(Boolean);
    if (opts.length < 2 || opts.length > 6 || new Set(opts.map(o => o.toLowerCase())).size !== opts.length) throw fail('Give the poll 2 to 6 different choices.');
    const days = Math.max(1, Math.min(7, Math.round(Number(a.poll.days) || 2)));
    out.poll = { options: opts, closesTs: Date.now() + days * 86400000 };
  }
  return out;
}
A.pollVote = async (tx, ctx, a) => {
  const p = await tx.get('posts', a.postId); if (!p || !p.poll || !p.groupId) throw fail('Poll not found.');
  if (!canVote(await roleIn(tx, p.groupId, ctx.pid))) throw fail('Full members can vote in polls.');
  if (Date.now() > p.poll.closesTs) throw fail('This poll has closed.');
  const opt = Number(a.opt); if (!(Number.isInteger(opt) && opt >= 0 && opt < p.poll.options.length)) throw fail('Pick a choice.');
  await tx.set('pollVotes', p.id + '__' + ctx.pid, { postId: p.id, gid: p.groupId, pid: ctx.pid, opt, ts: Date.now() });
};
A.setChannels = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can change channels.');
  const g = await tx.get('groups', a.gid), old = new Map((g.channels || []).map(c => [c.id, c])), seen = new Set(), out = [];
  for (const c of (Array.isArray(a.channels) ? a.channels : []).slice(0, 10)){
    const name = str(c && c.name, 24).trim().replace(/^#+/, ''); if (!name) continue;
    if (/^general$/i.test(name)) throw fail('General is already there. Pick another name.');
    if (seen.has(name.toLowerCase())) throw fail('Two channels have the same name.'); seen.add(name.toLowerCase());
    out.push({ id: c.id && old.has(c.id) ? c.id : 'c' + tx.newId().slice(0, 7), name, announce: !!c.announce });
  }
  await tx.update('groups', a.gid, { channels: out });
  return out;
};
/* Item 207: a goal with a progress bar. Members (any site) or the group's value (practice site, or a pooled club). */
A.setGroupGoal = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can set the group goal.');
  if (a.clear) return tx.update('groups', a.gid, { goal: null });
  const g = await tx.get('groups', a.gid), kind = a.kind === 'members' ? 'members' : 'value';
  if (kind === 'value' && config.realMoney && !g.pooled) throw fail('On this site, set a goal for the number of members.');
  const target = Math.round(Number(a.target));
  if (!(target >= (kind === 'members' ? 2 : 100)) || target > (kind === 'members' ? 100000 : 1e9)) throw fail(kind === 'members' ? 'Pick a member goal of 2 or more.' : 'Pick a goal of $100 or more.');
  const by = a.by ? String(a.by) : null; if (by && !(/^\d{4}-\d{2}-\d{2}$/.test(by) && Date.parse(by) > Date.now() && Date.parse(by) < Date.now() + 30 * 365 * 86400000)) throw fail('Pick a date in the future.');
  await tx.update('groups', a.gid, { goal: { kind, target, by, label: str(a.label, 80).trim() || null, setBy: ctx.pid, ts: Date.now() } });
};
/* Item 208: a custom link, pocketinvesting.com/g/name. */
const RESERVED_SLUGS = new Set(['new', 'join', 'admin', 'api', 'pocket', 'pocketinvesting', 'support', 'help', 'settings', 'groups', 'group', 'leagues', 'about', 'terms', 'privacy']);
A.setGroupSlug = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can change the group link.');
  const slug = String(a.slug || '').trim().toLowerCase();
  if (!slug) return tx.update('groups', a.gid, { slug: null });
  if (!/^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/.test(slug)) throw fail('Use 3 to 30 letters, numbers or dashes.');
  if (RESERVED_SLUGS.has(slug)) throw fail('That name is reserved. Pick another.');
  const taken = (await tx.find('groups', { slug })).find(x => x.id !== a.gid); if (taken) throw fail('Another group already uses that link.');
  await tx.update('groups', a.gid, { slug });
  return slug;
};
/* Item 205: stock pitches. A member makes the case for a stock; the group can vote on it as a trade proposal.
   Each pitch is tracked from the price when it was made, next to the S&P 500 over the same time. */
A.pitch = async (tx, ctx, a) => {
  await needProfile(tx, ctx); await notMuted(tx, ctx.pid); await notGroupMuted(tx, a.gid, ctx.pid);
  const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.');
  const role = await roleIn(tx, a.gid, ctx.pid); if (!canVote(role)) throw fail('Full members can pitch stocks.');
  const s = sym(String(a.sym || '').toUpperCase().trim()), sd = a.side === 'sell' ? 'sell' : 'buy', rules = rulesOf(g);
  const thesis = str(a.thesis, 800).trim(); if (thesis.length < 20) throw fail('Explain the idea in a sentence or two.');
  const risks = str(a.risks, 400).trim(); if (!risks) throw fail('Name at least one risk.');
  const target = a.target == null || a.target === '' ? null : Number(a.target); if (target != null && !(target > 0)) throw fail('Check the target price.');
  const months = Math.max(1, Math.min(24, Math.round(Number(a.months) || 12)));
  if ((await tx.find('pitches', { gid: a.gid, pid: ctx.pid })).filter(p => p.ts > Date.now() - 86400000).length >= 5) throw fail('You can pitch up to 5 stocks a day in a group.');
  const id = tx.newId(), now = Date.now(), flagged = promises(thesis + ' ' + risks);
  let proposalId = null;
  if (a.vote){
    if (sd === 'buy') checkAllowed(rules, s);
    proposalId = tx.newId();
    await tx.set('proposals', proposalId, { gid: a.gid, authorPid: ctx.pid, type: 'trade', pitchId: id, title: `Pitch: ${sd === 'buy' ? 'buy' : 'sell'} ${s}`, details: thesis.slice(0, 800), createdTs: now,
      deadlineTs: now + rules.votingDays * 86400000, status: 'open', tradeSym: s, tradeSide: sd, tradePct: Math.max(0.005, Math.min(0.5, Number(a.pct) || 0.05)) });
  }
  await tx.set('pitches', id, Object.assign({ gid: a.gid, pid: ctx.pid, sym: s, side: sd, thesis, risks, target, months, ts: now, priceAt: Market.price(s), spyAt: Market.price('SPY'), proposalId, status: 'open' }, flagged ? { flagged: 'promises returns' } : {}));
  const me = (await tx.get('profiles', ctx.pid)) || {};
  notify(tx, (await tx.find('memberships', { gid: a.gid })).map(m => m.pid).filter(p => p !== ctx.pid), { title: `${me.name || 'A member'} pitched ${s}`, body: `${g.name}: ${thesis.length > 110 ? thesis.slice(0, 107) + '…' : thesis}${proposalId ? ' Vote on it.' : ''}`,
    url: '/#/group/' + a.gid + '/ideas', tag: 'pitch-' + id, kind: proposalId ? 'votes' : 'chat', gid: a.gid });
  return { id, proposalId };
};
A.deletePitch = async (tx, ctx, a) => {
  const p = await tx.get('pitches', a.id); if (!p) return;
  if (p.pid !== ctx.pid && !canModerate(await roleIn(tx, p.gid, ctx.pid)) && !ctx.isAdmin) throw fail('Only the member who pitched it or a moderator can delete it.');
  await records.content(tx, 'pitch', Object.assign({ groupId: p.gid, text: p.thesis }, p), 'delete', ctx.pid).catch(() => {});
  if (p.proposalId){ const pr = await tx.get('proposals', p.proposalId); if (pr && pr.status === 'open') await tx.update('proposals', pr.id, { status: 'failed', closedTs: Date.now(), note: 'Pitch deleted' }); }
  await tx.del('pitches', p.id);
};
A.closePitch = async (tx, ctx, a) => {
  const p = await tx.get('pitches', a.id); if (!p) throw fail('Pitch not found.');
  if (p.pid !== ctx.pid && !canManage(await roleIn(tx, p.gid, ctx.pid))) throw fail('Only the member who pitched it can close it.');
  if (p.status === 'closed') return;
  await tx.update('pitches', p.id, { status: 'closed', closedTs: Date.now(), closedPrice: Market.price(p.sym), closedSpy: Market.price('SPY') });
};
/* Item 179: group challenges. Two groups each trade a separate practice portfolio with the same starting cash for a
   set number of weeks; the better return wins. The challenged group's Owner or an Admin accepts, declines or puts it
   to a vote. Unanswered challenges expire after 7 days. Practice money only, no prizes. */
const chPid = (cid, gid) => 'ch_' + cid + '_' + gid;
const CH_OPEN = ['pending', 'voting', 'active'];
A.challenge = async (tx, ctx, a) => {
  await needEarly(tx, ctx, 'challenges');
  if (config.realMoney) throw fail('Challenges use practice money, so they run on the practice site, pocketinvesting.com.');
  if (!canManage(await roleIn(tx, a.fromGid, ctx.pid))) throw fail('Only Owners and Admins can challenge another group.');
  const from = await tx.get('groups', a.fromGid), to = await tx.get('groups', a.toGid);
  if (!to || a.toGid === a.fromGid || (rulesOf(to).hidden && !(await roleIn(tx, a.toGid, ctx.pid)))) throw fail('Pick another group.');
  const weeks = [1, 2, 4, 8, 12].includes(Number(a.weeks)) ? Number(a.weeks) : 4, cash = [1000, 10000, 100000].includes(Number(a.cash)) ? Number(a.cash) : 10000;
  const open = (await tx.find('challenges', {})).filter(c => CH_OPEN.includes(c.status));
  if (open.some(c => [c.fromGid, c.toGid].includes(a.fromGid) && [c.fromGid, c.toGid].includes(a.toGid))) throw fail(`You already have a challenge with ${to.name}.`);
  if (open.filter(c => [c.fromGid, c.toGid].includes(a.fromGid)).length >= 3) throw fail('A group can have up to 3 challenges going at once.');
  const id = tx.newId(), now = Date.now();
  await tx.set('challenges', id, { fromGid: a.fromGid, toGid: a.toGid, weeks, cash, byPid: ctx.pid, status: 'pending', createdTs: now, expiresTs: now + 7 * 86400000 });
  const mgrs = (await tx.find('memberships', { gid: a.toGid })).filter(m => canManage(m.role)).map(m => m.pid);
  notify(tx, mgrs, { title: `${from.name} challenged ${to.name}`, body: `${weeks} week${weeks === 1 ? '' : 's'}, ${cash.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })} in practice money each. Accept, decline or put it to a vote.`, url: '/#/challenge/' + id, tag: 'chal-' + id, kind: 'approvals', gid: a.toGid });
  return { id };
};
async function startChallenge(tx, c){
  const now = Date.now();
  await tx.update('challenges', c.id, { status: 'active', startTs: now, endTs: now + c.weeks * 7 * 86400000 });
  for (const gid of [c.fromGid, c.toGid]) await tx.set('portfolios', chPid(c.id, gid), { kind: 'challenge', cid: c.id, gid, cash: c.cash, startValue: c.cash, positions: {}, createdTs: now });
  const A2 = await tx.get('groups', c.fromGid), B2 = await tx.get('groups', c.toGid);
  for (const [g, o] of [[A2, B2], [B2, A2]]){
    await tx.set('posts', tx.newId(), { pid: g.ownerPid, ts: now, groupId: g.id, system: true, text: `Challenge on: ${g.name} vs ${o.name} for ${c.weeks} week${c.weeks === 1 ? '' : 's'}, practice money only. Owners, Admins and the Lead Trader trade the challenge portfolio.` });
    notify(tx, (await tx.find('memberships', { gid: g.id })).map(m => m.pid), { title: `Challenge on: ${g.name} vs ${o.name}`, body: `${c.weeks} week${c.weeks === 1 ? '' : 's'} with practice money. Best return wins.`, url: '/#/challenge/' + c.id, tag: 'chal-' + c.id, kind: 'social', gid: g.id });
  }
}
A.answerChallenge = async (tx, ctx, a) => {
  const c = await tx.get('challenges', a.id); if (!c) throw fail('Challenge not found.');
  if (!canManage(await roleIn(tx, c.toGid, ctx.pid))) throw fail('Only Owners and Admins of the challenged group can answer.');
  if (c.status !== 'pending') throw fail(c.status === 'voting' ? 'The group is already voting on this.' : 'This challenge has already been answered.');
  if (Date.now() > c.expiresTs){ await tx.update('challenges', c.id, { status: 'expired' }); throw fail('This challenge has expired.'); }
  const from = await tx.get('groups', c.fromGid), to = await tx.get('groups', c.toGid), fromMgrs = (await tx.find('memberships', { gid: c.fromGid })).filter(m => canManage(m.role)).map(m => m.pid);
  if (a.answer === 'accept') return startChallenge(tx, c);
  if (a.answer === 'decline'){ await tx.update('challenges', c.id, { status: 'declined', answeredTs: Date.now(), answeredBy: ctx.pid });
    notify(tx, fromMgrs, { title: `${to.name} declined the challenge`, body: 'Try another group, or ask again later.', url: '/#/challenge/' + c.id, tag: 'chal-' + c.id, kind: 'social', gid: c.fromGid }); return; }
  if (a.answer !== 'vote') throw fail('Accept, decline or put it to a vote.');
  const rules = rulesOf(to), prid = tx.newId(), now = Date.now();
  await tx.set('proposals', prid, { gid: c.toGid, authorPid: ctx.pid, type: 'challenge', challengeId: c.id, title: `Accept ${from.name}'s challenge?`, details: `${c.weeks} week${c.weeks === 1 ? '' : 's'}, ${c.cash.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })} in practice money for each group. The better return wins. No prizes. If the vote passes, the challenge starts right away.`,
    createdTs: now, deadlineTs: now + rules.votingDays * 86400000, status: 'open' });
  await tx.update('challenges', c.id, { status: 'voting', proposalId: prid, answeredTs: now, answeredBy: ctx.pid });
  notify(tx, (await tx.find('memberships', { gid: c.toGid })).filter(m => canVote(m.role) && m.pid !== ctx.pid).map(m => m.pid), { title: `Vote: accept ${from.name}'s challenge?`, body: `${to.name} is voting on a ${c.weeks}-week practice-money challenge.`, url: '/#/group/' + c.toGid + '/proposals', tag: 'prop-' + prid, kind: 'votes', gid: c.toGid });
  notify(tx, fromMgrs, { title: `${to.name} is voting on your challenge`, body: 'The challenge starts if the vote passes.', url: '/#/challenge/' + c.id, tag: 'chal-' + c.id, kind: 'social', gid: c.fromGid });
};
A.cancelChallenge = async (tx, ctx, a) => {
  const c = await tx.get('challenges', a.id); if (!c) throw fail('Challenge not found.');
  if (!canManage(await roleIn(tx, c.fromGid, ctx.pid))) throw fail('Only Owners and Admins of the group that sent it can withdraw it.');
  if (!['pending', 'voting'].includes(c.status)) throw fail("This challenge can't be withdrawn now.");
  await tx.update('challenges', c.id, { status: 'withdrawn' });
  if (c.proposalId){ const pr = await tx.get('proposals', c.proposalId); if (pr && pr.status === 'open') await tx.update('proposals', pr.id, { status: 'failed', closedTs: Date.now(), note: 'Challenge withdrawn' }); }
};
const chValue = pf => !pf ? 0 : (pf.cash || 0) + Object.entries(pf.positions || {}).reduce((t, [s, x]) => t + x.shares * Market.price(s), 0);
async function settleChallenges(tx){
  const now = Date.now(); let n = 0;
  for (const c of await tx.find('challenges', {})){
    if (c.status === 'pending' && now > c.expiresTs){ await tx.update('challenges', c.id, { status: 'expired' }); n++;
      const to = await tx.get('groups', c.toGid); notify(tx, (await tx.find('memberships', { gid: c.fromGid })).filter(m => canManage(m.role)).map(m => m.pid), { title: 'Challenge expired', body: `${to ? to.name : 'The other group'} didn't answer in 7 days.`, url: '/#/challenge/' + c.id, tag: 'chal-' + c.id, kind: 'social', gid: c.fromGid }); }
    else if (c.status === 'voting' && c.proposalId){
      const t = await tally(tx, c.proposalId); if (!t || !t.closed) continue;
      if (t.pr.status === 'open') await tx.update('proposals', c.proposalId, { status: t.result, closedTs: now });
      if (t.result === 'passed'){ await tx.update('proposals', c.proposalId, { executed: true, executedTs: now }); await startChallenge(tx, Object.assign({}, c, { status: 'voting' })); }
      else { await tx.update('challenges', c.id, { status: 'declined' }); const to = await tx.get('groups', c.toGid);
        notify(tx, (await tx.find('memberships', { gid: c.fromGid })).filter(m => canManage(m.role)).map(m => m.pid), { title: `${to ? to.name : 'The other group'} voted no`, body: 'The challenge is off.', url: '/#/challenge/' + c.id, tag: 'chal-' + c.id, kind: 'social', gid: c.fromGid }); }
      n++;
    } else if (c.status === 'active' && now > c.endTs){
      const va = chValue(await tx.get('portfolios', chPid(c.id, c.fromGid))), vb = chValue(await tx.get('portfolios', chPid(c.id, c.toGid)));
      const ra = va / c.cash - 1, rb = vb / c.cash - 1, winner = Math.abs(ra - rb) < 1e-6 ? null : ra > rb ? c.fromGid : c.toGid;
      await tx.update('challenges', c.id, { status: 'done', doneTs: now, results: { [c.fromGid]: ra, [c.toGid]: rb }, winner });
      const A2 = await tx.get('groups', c.fromGid), B2 = await tx.get('groups', c.toGid), pc = x => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(2) + '%';
      const line = winner ? `${(winner === c.fromGid ? A2 : B2).name} won the challenge, ${pc(winner === c.fromGid ? ra : rb)} to ${pc(winner === c.fromGid ? rb : ra)}.` : `The challenge ended in a tie at ${pc(ra)}.`;
      for (const g of [A2, B2]){ if (!g) continue; await tx.set('posts', tx.newId(), { pid: g.ownerPid, ts: now, groupId: g.id, system: true, text: line + ' Practice money, no prizes.' });
        notify(tx, (await tx.find('memberships', { gid: g.id })).map(m => m.pid), { title: 'Challenge over', body: line, url: '/#/challenge/' + c.id, tag: 'chal-' + c.id, kind: 'social', gid: g.id }); }
      n++;
    }
  }
  return n;
}
A.challengeTrade = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  if (config.realMoney) throw fail('Challenges run on the practice site.');
  const c = await tx.get('challenges', a.cid); if (!c || ![c.fromGid, c.toGid].includes(a.gid)) throw fail('Challenge not found.');
  if (!canTradeFor(await roleIn(tx, a.gid, ctx.pid))) throw fail('Owners, Admins and the Lead Trader trade for the group.');
  if (c.status !== 'active' || Date.now() > c.endTs) throw fail('This challenge isn\'t running.');
  if (!Market.canFillNow(await clockMode(tx))) throw fail('Markets are closed. Challenge trades fill during market hours.');
  const s = sym(String(a.sym || '').toUpperCase().trim()), sd = side(a.side), px = Market.price(s), cp = chPid(c.id, a.gid), pf = await tx.get('portfolios', cp);
  const shares = sd === 'sell' && a.all ? ((pf.positions || {})[s] || {}).shares || 0 : a.dollars != null ? Math.floor(Number(a.dollars) / px * 1000) / 1000 : num(a.shares);
  if (!(shares > 0)) throw fail('Enter an amount.');
  return executeTrade(tx, cp, s, sd, shares, { copyOf: 'challenge:' + c.id });
};

/* Item 186: fantasy investing leagues. Friends each get the same practice cash in a separate league portfolio
   and compete on returns over a set number of weeks. Practice money only, no prizes. */
const leaguePid = (lid, pid) => 'lg_' + lid + '_' + pid;
A.createLeague = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  await needEarly(tx, ctx, 'leagues');
  if (config.realMoney) throw fail('Leagues are on the practice site, pocketinvesting.com.');
  const name = str(a.name, 60).trim(); if (!name) throw fail('Name your league.');
  const weeks = [1, 2, 4, 8, 12].includes(Number(a.weeks)) ? Number(a.weeks) : 4, cash = [1000, 10000, 100000].includes(Number(a.cash)) ? Number(a.cash) : 10000;
  const mine = (await tx.find('leagues', { ownerPid: ctx.pid })).filter(l => l.endTs > Date.now()); if (mine.length >= 5) throw fail('You can run up to 5 leagues at a time.');
  const id = tx.newId(), start = Date.now(), code = 'L' + tx.newId().slice(0, 6).toUpperCase();
  await tx.set('leagues', id, { name, ownerPid: ctx.pid, code, weeks, cash, startTs: start, endTs: start + weeks * 7 * 86400000, createdTs: start });
  await joinLeagueAs(tx, id, ctx.pid, cash);
  return { id, code };
};
async function joinLeagueAs(tx, lid, pid, cash){
  await tx.set('leagueMembers', lid + '__' + pid, { lid, pid, joinedTs: Date.now() });
  const lp = leaguePid(lid, pid);
  if (!(await tx.get('portfolios', lp))) await tx.set('portfolios', lp, { kind: 'league', lid, owner: pid, cash, startValue: cash, positions: {}, createdTs: Date.now() });
}
A.joinLeague = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  await needEarly(tx, ctx, 'leagues');
  if (config.realMoney) throw fail('Leagues are on the practice site, pocketinvesting.com.');
  const l = (await tx.find('leagues', { code: String(a.code || '').toUpperCase().trim() }))[0]; if (!l) throw fail("That league code isn't valid.");
  if (l.endTs < Date.now()) throw fail('That league has ended.');
  if (await tx.get('leagueMembers', l.id + '__' + ctx.pid)) return { id: l.id };
  if ((await tx.find('leagueMembers', { lid: l.id })).length >= 50) throw fail('That league is full (50 players).');
  await joinLeagueAs(tx, l.id, ctx.pid, l.cash);
  const me = (await tx.get('profiles', ctx.pid)) || {};
  notify(tx, [l.ownerPid], { title: `${me.name || 'Someone'} joined ${l.name}`, body: 'Your league is filling up.', url: '/#/league/' + l.id, tag: 'league-' + l.id, kind: 'social' });
  return { id: l.id };
};
A.leaveLeague = async (tx, ctx, a) => { const l = await tx.get('leagues', a.id); if (!l) throw fail('League not found.'); if (l.ownerPid === ctx.pid) throw fail("You run this league, so you can't leave it."); await tx.del('leagueMembers', a.id + '__' + ctx.pid); };
A.leagueTrade = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  if (config.realMoney) throw fail('Leagues are on the practice site, pocketinvesting.com.');
  const l = await tx.get('leagues', a.lid); if (!l) throw fail('League not found.');
  if (!(await tx.get('leagueMembers', l.id + '__' + ctx.pid))) throw fail('Join the league first.');
  if (Date.now() > l.endTs) throw fail('This league has ended.');
  if (!Market.canFillNow(await clockMode(tx))) throw fail('Markets are closed. League trades fill during market hours.');
  const s = sym(a.sym), sd = side(a.side), px = Market.price(s), lp = leaguePid(l.id, ctx.pid), pf = await tx.get('portfolios', lp);
  const shares = sd === 'sell' && a.all ? ((pf.positions || {})[s] || {}).shares || 0 : a.dollars != null ? Math.floor(Number(a.dollars) / px * 1000) / 1000 : num(a.shares);
  if (!(shares > 0)) throw fail('Enter an amount.');
  return executeTrade(tx, lp, s, sd, shares, { copyOf: 'league:' + l.id });
};
/* Item 185: try a famous portfolio's mix with practice money (Pro). Weights come from the 13F page. */
A.buyMix = async (tx, ctx, a) => {
  await needProfile(tx, ctx);
  await needEarly(tx, ctx, 'famous');
  if (config.realMoney) throw fail('Trying a mix is for practice money.');
  if (!Market.canFillNow(await clockMode(tx))) throw fail('Markets are closed. Try again during market hours.');
  const amount = Number(a.amount); if (!(amount >= 10)) throw fail('Enter at least $10.');
  const mine = await tx.get('portfolios', ctx.pid); if (!mine || amount > mine.cash + 0.01) throw fail('Not enough cash for this amount.');
  const w = (Array.isArray(a.mix) ? a.mix : []).filter(x => x && Market.MAP[x.sym] && Number(x.w) > 0).slice(0, 40), tot = w.reduce((t, x) => t + Number(x.w), 0);
  if (!w.length) throw fail('None of these holdings can be traded on Pocket yet.');
  const filled = [], skipped = [];
  for (const x of w){ const dollars = amount * Number(x.w) / tot, px = Market.price(x.sym), sh = Math.floor(dollars / px * 1000) / 1000;
    if (dollars < 1 || sh <= 0){ skipped.push(x.sym); continue; }
    const t = await executeTrade(tx, ctx.pid, x.sym, 'buy', sh, { copyOf: 'mix:' + String(a.source || '').slice(0, 40) }); filled.push({ sym: x.sym, shares: t.shares, price: t.price }); }
  return { filled, skipped };
};
A.copyInvestor = async (tx, ctx, a) => { await needProfile(tx, ctx); needFeature('copyInvestors', 'Copying is paused for now. Try again later.'); if (await blockedBy(tx, a.pid, ctx.pid)) throw fail("You can't interact with this member."); if (config.realMoney && !(await isPro(tx, ctx.pid))) throw fail('Copying investors is part of Pro.'); /* item 166: copying with practice money is free */ if (a.pid === ctx.pid) throw fail("You can't copy yourself."); await tx.set('copies', ctx.pid + '__' + a.pid, { from: ctx.pid, to: a.pid, copyPct: 1, ts: Date.now() }); };
A.stopCopying = async (tx, ctx, a) => tx.del('copies', ctx.pid + '__' + a.pid);
A.report = async (tx, ctx, a) => { await needProfile(tx, ctx); const kind = ['photo', 'post', 'comment', 'member'].includes(a.kind) ? a.kind : 'group';
  if (kind === 'post' && !(await tx.get('posts', a.postId))) throw fail('Post not found.'); if (kind === 'comment' && !(await tx.get('comments', a.commentId))) throw fail('Comment not found.');
  await tx.set('reports', tx.newId(), { kind, postId: kind === 'post' ? str(a.postId, 60) : null, commentId: kind === 'comment' ? str(a.commentId, 60) : null, pid: ['photo', 'member'].includes(kind) ? str(a.pid, 60) : null, gid: a.gid || null, reporterPid: ctx.pid, reason: str(a.reason, 40), details: str(a.details, 500), status: 'open', ts: Date.now() }); };
A.requestJoin = async (tx, ctx, a) => {
  await needProfile(tx, ctx); const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.'); const rules = rulesOf(g);
  await checkJoin(tx, g, ctx.pid, rules);
  if (rules.rulesText && !a.acceptRules) throw fail("Please accept the group's rules to request to join.");
  await tx.set('joinRequests', a.gid + '__' + ctx.pid, { gid: a.gid, pid: ctx.pid, status: 'pending', ts: Date.now(), acceptedRules: !!a.acceptRules });
};
async function decideJoin(tx, id, approve){
  const r = await tx.get('joinRequests', id); if (!r) return;
  if (approve){ const g = await tx.get('groups', r.gid); const rules = rulesOf(g); await checkJoin(tx, g, r.pid, rules);
    const full = await isPro(tx, r.pid); if (full) await groupPlanCheck(tx, g, true);
    await tx.set('memberships', r.gid + '__' + r.pid, { gid: r.gid, pid: r.pid, role: full ? 'member' : 'observer', copyPct: rules.defaultCopyPct, joinedTs: Date.now(), rulesAcceptedTs: r.acceptedRules ? r.ts : null }); }
  await tx.update('joinRequests', id, { status: approve ? 'approved' : 'declined', decidedTs: Date.now() });
  const gg = await tx.get('groups', r.gid);
  if (gg) notify(tx, [r.pid], approve ? { title: "You're in: " + gg.name, body: 'Your request to join was approved. Say hello in the group.', url: '/#/group/' + r.gid, tag: 'join-' + r.gid }
    : { title: gg.name + ': request not approved', body: "The group's Owner didn't approve your request this time.", url: '/#/groups', tag: 'join-' + r.gid });
}
A.decideJoin = async (tx, ctx, a) => { const r = await tx.get('joinRequests', a.id); if (!r) return; if (!canManage(await roleIn(tx, r.gid, ctx.pid))) throw fail('Only Owners and Admins can decide.'); await decideJoin(tx, a.id, !!a.approve); };

/* ---------- Risk Manager review ---------- */
A.releaseReview = async (tx, ctx, a) => {
  const rv = await tx.get('reviews', a.id, { lock: true }); if (!rv) throw fail('Review not found.');
  if (!canReview(await roleIn(tx, rv.gid, ctx.pid))) throw fail('Only the Risk Manager or Owner can release a trade.');
  if (rv.status !== 'pending') throw fail('This trade has already been reviewed.');
  return releaseReview(tx, rv, 'released', ctx.pid);
};
async function pauseReview(tx, rv, by, reason){
  const pid = tx.newId(), now = Date.now();
  const leader = (await tx.get('profiles', rv.leaderPid)) || {};
  await tx.set('proposals', pid, { gid: rv.gid, authorPid: by, type: 'review', title: `Should members copy ${leader.name || 'the Lead Trader'}'s ${rv.side === 'buy' ? 'buy' : 'sale'} of ${rv.sym}?`,
    details: str(reason, 800) || 'The Risk Manager paused this trade for a group vote. If it passes, members get approval requests.', createdTs: now, deadlineTs: now + 86400000, status: 'open', reviewId: rv.id });
  await tx.update('reviews', rv.id, { status: 'paused', decidedBy: by, decidedTs: now, proposalId: pid });
  return pid;
}
A.pauseReview = async (tx, ctx, a) => {
  const rv = await tx.get('reviews', a.id, { lock: true }); if (!rv) throw fail('Review not found.');
  if (!canReview(await roleIn(tx, rv.gid, ctx.pid))) throw fail('Only the Risk Manager or Owner can pause a trade.');
  if (rv.status !== 'pending') throw fail('This trade has already been reviewed.');
  return pauseReview(tx, rv, ctx.pid, a.reason);
};

/* ---------- Junior Trader suggestions ---------- */
A.suggestTrade = async (tx, ctx, a) => {
  const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.');
  if ((await roleIn(tx, a.gid, ctx.pid)) !== 'junior') throw fail('Only Junior Traders suggest trades. Lead Traders trade directly.');
  const rules = rulesOf(g); checkAllowed(rules, sym(a.sym)); side(a.side);
  const pct = Math.max(0.005, Math.min(0.5, Number(a.pct) || 0.05));
  const id = tx.newId();
  await tx.set('suggestions', id, { gid: a.gid, pid: ctx.pid, sym: a.sym, side: a.side, pct, note: str(a.note, 500), status: 'pending', ts: Date.now() });
  return id;
};
A.decideSuggestion = async (tx, ctx, a) => {
  const sg = await tx.get('suggestions', a.id, { lock: true }); if (!sg) throw fail('Suggestion not found.');
  if (!canTradeFor(await roleIn(tx, sg.gid, ctx.pid))) throw fail('Only the Lead Trader, Owner or Admins can decide on suggestions.');
  if (sg.status !== 'pending') throw fail('This suggestion was already decided.');
  if (!a.approve){ await tx.update('suggestions', sg.id, { status: 'declined', decidedBy: ctx.pid, decidedTs: Date.now() }); return null; }
  const pf = await tx.get('portfolios', ctx.pid); const val = pv(pf), px = Market.price(sg.sym);
  let shares;
  if (sg.side === 'sell'){ const held = ((pf.positions || {})[sg.sym] || {}).shares || 0; if (!held) throw fail(`You don't hold any ${sg.sym} to sell.`); shares = f3(Math.min(held, val * sg.pct / px)); }
  else shares = f3(val * sg.pct / px);
  const sname = ((await tx.get('profiles', sg.pid)) || {}).name || 'a Junior Trader';
  const res = await groupTrade(tx, sg.gid, ctx.pid, sg.sym, sg.side, shares, `Suggested by ${sname}${sg.note ? ': ' + sg.note : ''}`);
  await tx.update('suggestions', sg.id, { status: 'approved', decidedBy: ctx.pid, decidedTs: Date.now() });
  return res;
};

/* ---------- notification settings ---------- */
/* Start over: practice cash back to $100,000 and positions cleared. Statements and the track record restart from now; posts and trades stay. */
A.startOver = async (tx, ctx) => {
  await needProfile(tx, ctx); const pf = await tx.get('portfolios', ctx.pid); if (!pf) throw fail('There is no practice account to reset.');
  await tx.update('portfolios', ctx.pid, { cash: START_CASH, positions: {}, startValue: START_CASH, resetTs: Date.now(), resets: (pf.resets || 0) + 1 });
  for (const r of await tx.find('copyRequests', { memberPid: ctx.pid })) if (r.status === 'pending' || r.status === 'queued') await tx.update('copyRequests', r.id, { status: 'expired' });
};
/* Item 197: copy controls for an investor you copy (pid) or a group you're in (gid). */
A.setCopyControls = async (tx, ctx, a) => {
  await needProfile(tx, ctx); const c = copyrules.clean(a || {});
  const patch = { maxUsd: c.maxUsd, exclude: c.exclude, excludeSectors: c.excludeSectors }; if (c.copyPct !== undefined) patch.copyPct = c.copyPct; if (c.copyPaused !== undefined) patch.copyPaused = c.copyPaused;
  if (a.gid){ const id = a.gid + '__' + ctx.pid, m = await tx.get('memberships', id); if (!m) throw fail('Join the group first.'); if (m.role === 'observer') throw fail("Observers don't copy the group."); await tx.update('memberships', id, patch); }
  else { const id = ctx.pid + '__' + a.pid; if (!(await tx.get('copies', id))) throw fail("You aren't copying them."); await tx.update('copies', id, patch); }
};
/* Copy stop-loss, per investor you copy or group you're in: past a drop, ask to sell or stop copying. */
A.setCopyStop = async (tx, ctx, a) => {
  await needProfile(tx, ctx); const pct = a.pct ? Math.max(5, Math.min(50, Math.round(Number(a.pct)))) : null, action = a.action === 'stop' ? 'stop' : 'ask';
  const patch = { stopPct: pct, stopAction: action }; if (a.resume) patch.copyPaused = false;
  if (a.gid){ const id = a.gid + '__' + ctx.pid; if (!(await tx.get('memberships', id))) throw fail('Join the group first.'); await tx.update('memberships', id, patch); }
  else { const id = ctx.pid + '__' + a.pid; if (!(await tx.get('copies', id))) throw fail("You aren't copying them."); await tx.update('copies', id, patch); }
};
async function copyStopCheck(tx){
  const mode = await clockMode(tx), now = Date.now(); let made = 0;
  const rels = (await tx.find('copies', {})).filter(c => c.stopPct).map(c => ({ kind: 'copies', id: c.from + '__' + c.to, follower: c.from, leader: c.to, gid: null, pct: c.stopPct, action: c.stopAction, paused: c.copyPaused }))
    .concat((await tx.find('memberships', {})).filter(m => m.stopPct).map(m => ({ kind: 'memberships', id: m.gid + '__' + m.pid, follower: m.pid, leader: null, gid: m.gid, pct: m.stopPct, action: m.stopAction, paused: m.copyPaused })));
  for (const r of rels){
    if (r.paused) continue;
    const pf = await tx.get('portfolios', r.follower); if (!pf) continue;
    const reqs = (await tx.find('copyRequests', { memberPid: r.follower })).filter(x => (r.gid ? x.gid === r.gid : (!x.gid && x.leaderPid === r.leader)) && (!pf.resetTs || x.createdTs > pf.resetTs));
    const by = {}; for (const x of reqs.filter(x => x.status === 'filled' && !x.stopLoss)){ const b = by[x.sym] = by[x.sym] || { sh: 0, cost: 0 }; const sh = x.fillShares || x.shares || 0;
      if (x.side === 'buy'){ b.sh += sh; b.cost += sh * (x.fillPrice || x.leaderPrice || 0); } else b.sh -= sh; }
    for (const [sym, b] of Object.entries(by)){
      const held = ((pf.positions || {})[sym] || {}).shares || 0, copied = Math.min(held, b.sh); if (!(copied > 0.0005) || !(b.cost > 0)) continue;
      const avg = b.cost / Math.max(0.0005, reqs.filter(x => x.sym === sym && x.side === 'buy' && x.status === 'filled' && !x.stopLoss).reduce((s, x) => s + (x.fillShares || x.shares || 0), 0)), px = Market.price(sym), drop = 1 - px / avg;
      if (!(drop >= r.pct / 100)) continue;
      if (reqs.some(x => x.stopLoss && x.sym === sym && (x.status === 'pending' || now - x.createdTs < 86400000))) continue;
      const who = r.gid ? ((await tx.get('groups', r.gid)) || {}).name || 'your group' : (((await tx.get('profiles', r.leader)) || {}).name || 'them');
      if (r.action === 'stop'){ await tx.update(r.kind, r.id, { copyPaused: true }); notify(tx, [r.follower], { title: `Stopped copying ${who}`, body: `${sym} fell ${Math.round(drop * 100)}% below what you paid, past your ${r.pct}% limit. Copies are paused; resume any time.`, url: r.gid ? '/#/group/' + r.gid : '/#/u/' + r.leader, tag: 'stop-' + r.id }); made++; break; }
      const win = Market.approvalWindow(mode, now, r.gid ? rulesOf((await tx.get('groups', r.gid)) || {}).approvalMinutes : 30);
      await tx.set('copyRequests', tx.newId(), { gid: r.gid, kind: r.gid ? 'group' : 'investor', stopLoss: true, tradeId: 'stop', leaderPid: r.leader || (((await tx.get('groups', r.gid)) || {}).leadPid), memberPid: r.follower, sym, side: 'sell',
        leaderShares: 0, leaderPrice: px, shares: Math.round(copied * 1000) / 1000, status: 'pending', mode: win.mode, createdTs: now, expiresTs: win.expiresTs, leaderFrac: null, stopDrop: drop });
      notify(tx, [r.follower], { title: `${sym} is down ${Math.round(drop * 100)}% from your copy`, body: `Past your ${r.pct}% limit for copies of ${who}. Approve to sell, or decline to keep it.`, url: '/#/portfolio', tag: 'stop-' + r.id + sym }); made++;
    }
  }
  return made;
}
A.setNotifPrefs = async (tx, ctx, a) => {
  const prof = await needProfile(tx, ctx);
  const hhmm = v => /^\d{1,2}:\d{2}$/.test(v || '') ? v : null;
  const q = a.quiet || {}, cats = require('./notifcats');
  /* Item 183: one choice per category (Push, Email, Both, Off). The older on/off fields are kept in step so every part of the server reads the same thing. */
  const ch = a.ch ? cats.clean(a.ch) : cats.chOf(Object.assign({}, prof.notif || {}, { weeklyRecap: a.weeklyRecap !== false, approvals: a.approvals !== false, votes: a.votes !== false, social: a.social !== false, news: a.news === true }), null);
  const push = k => ['push', 'both'].includes(ch[k]);
  const groupMode = {}; if (a.groupMode && typeof a.groupMode === 'object') for (const [g, m] of Object.entries(a.groupMode).slice(0, 80)) if (['email', 'mute'].includes(m)) groupMode[String(g).slice(0, 60)] = m;
  const muted = a.groupMode ? Object.keys(groupMode).filter(g => groupMode[g] === 'mute') : (Array.isArray(a.mutedGroups) ? a.mutedGroups.slice(0, 50).map(String) : []);
  if (!a.groupMode) for (const g of muted) groupMode[g] = 'mute';
  await tx.update('profiles', ctx.pid, { notif: { ch, groupMode, weeklyRecap: push('recap'), approvals: push('approvals'), votes: push('votes'), social: push('social'), news: push('news'), mentions: push('mentions'), alerts: push('alerts'),
    approvalsInQuiet: a.approvalsInQuiet !== false, mutedGroups: muted, quiet: { on: !!q.on, start: hhmm(q.start) || '22:00', end: hhmm(q.end) || '07:00' }, tz: str(a.tz, 60) || 'America/New_York' } });
  if (a.ch && ctx.userId){
    const mail = {}; for (const [k, c] of Object.entries(cats.CATS)) if (c.email) mail[c.email] = ['email', 'both'].includes(ch[k]);
    await tx.query(`UPDATE users SET email_prefs = coalesce(email_prefs, '{}'::jsonb) || $2::jsonb WHERE id = $1`, [ctx.userId, JSON.stringify(mail)]);
  }
};

/* ---------- watchlists, profile tags, pinned announcements ---------- */
const TAGS = ['Growth','Dividends','Value','Index','Tech','Consumer brands','Long-term','Active','Learning','Income','ETFs'];
A.toggleWatch = async (tx, ctx, a) => {
  const p = await needProfile(tx, ctx); const s = sym(a.sym);
  const list = Array.isArray(p.watchlist) ? p.watchlist.slice() : [];
  const i = list.indexOf(s); if (i >= 0) list.splice(i, 1); else { if (list.length >= 50) throw fail('Your watchlist is full (50 stocks).'); list.unshift(s); }
  await tx.update('profiles', ctx.pid, { watchlist: list });
  return { watching: i < 0 };
};
A.setTags = async (tx, ctx, a) => { await needProfile(tx, ctx); const tags = (Array.isArray(a.tags) ? a.tags : []).filter(t => TAGS.includes(t)).slice(0, 3); await tx.update('profiles', ctx.pid, { tags }); };
A.setPinned = async (tx, ctx, a) => {
  if (!canManage(await roleIn(tx, a.gid, ctx.pid))) throw fail('Only Owners and Admins can pin announcements.');
  const text = str(a.text, 400).trim();
  await tx.update('groups', a.gid, { pinned: text ? { text, by: ctx.pid, ts: Date.now() } : null });
};

/* ---------- admin: demo controls ---------- */
A.setClock = async (tx, ctx, a) => { needAdmin(ctx); if (!['live','open','late'].includes(a.mode)) throw fail('Unknown clock mode.'); await tx.setSetting('clock', a.mode); };
A.demoGroupTrade = async (tx, ctx, a) => { needAdmin(ctx); const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.'); return groupTrade(tx, a.gid, g.leadPid, sym(a.sym), side(a.side), num(a.shares), a.note); };
A.demoInvestorTrade = async (tx, ctx, a) => { needAdmin(ctx); if (!(await isDemo(tx, a.pid))) throw fail('Pick a sample investor.'); return personalTrade(tx, a.pid, sym(a.sym), side(a.side), num(a.shares), { share: true, note: a.note }); };
A.demoApprovals = async (tx, ctx, a) => {
  needAdmin(ctx); let n = 0; const mode = await clockMode(tx);
  const reqs = (await tx.find('copyRequests', { status: 'pending' })).filter(r => (r.gid || null) === (a.gid || null));
  for (const r of reqs){
    if (!(await isDemo(tx, r.memberPid)) || requestState(r) !== 'pending') continue;
    const roll = Math.random();
    if (roll < 0.75){ if (r.mode === 'open' && !Market.canFillNow(mode)) await tx.update('copyRequests', r.id, { status: 'queued', decidedTs: Date.now() }); else await fillRequest(tx, r); n++; }
    else if (roll < 0.9){ await tx.update('copyRequests', r.id, { status: 'declined', decidedTs: Date.now() }); n++; }
  }
  return n;
};
A.demoVotes = async (tx, ctx, a) => {
  needAdmin(ctx); const pr = await tx.get('proposals', a.prid); if (!pr) return 0;
  const yes = a.yes == null ? 0.65 : Math.max(0, Math.min(1, Number(a.yes))); let n = 0;
  for (const m of await tx.find('memberships', { gid: pr.gid })){
    if (!canVote(m.role) || !(await isDemo(tx, m.pid)) || (await tx.get('votes', a.prid + '__' + m.pid))) continue;
    const x = Math.random(); await vote(tx, a.prid, m.pid, x < yes ? 'yes' : x < yes + (1 - yes) * 0.7 ? 'no' : 'abstain'); n++;
  }
  await settleReviews(tx);
  return n;
};
A.demoExec = async (tx, ctx, a) => { needAdmin(ctx); const pr = await tx.get('proposals', a.prid); if (!pr) throw fail('Proposal not found.'); const g = await tx.get('groups', pr.gid); return executeProposal(tx, a.prid, g.leadPid); };
A.demoJoins = async (tx, ctx) => {
  needAdmin(ctx); let n = 0;
  for (const r of await tx.find('joinRequests', { status: 'pending' })){ const g = await tx.get('groups', r.gid); if (g && (await isDemo(tx, g.ownerPid))){ await decideJoin(tx, r.id, true); n++; } }
  return n;
};
const FRIENDS = [['Chris Walsh','Saw the group in action and wanted in.'],['Nina Brooks','Investing with friends for the first time.'],['Omar Haddad','Here for the dividend ideas.'],['Grace Kim','Learning by approving trades.'],['Theo Martin','Long-term index investor trying groups.'],['Rosa Diaz',"Joined from a friend's invite."]];
A.demoInvites = async (tx, ctx, a) => {
  needAdmin(ctx); if (!(await roleIn(tx, a.gid, ctx.pid))) throw fail('Join the group first.');
  const used = new Set((await tx.find('profiles')).map(p => p.name)); let k = 0;
  for (const [name, bio] of FRIENDS){
    if (k >= 2) break; if (used.has(name)) continue;
    const pid = 'demo_inv_' + tx.newId().slice(0, 10);
    await tx.set('profiles', pid, { kind: 'demo', name, bio, invited: true, createdTs: Date.now() });
    await tx.set('portfolios', pid, { cash: START_CASH, startValue: START_CASH, positions: {}, updatedTs: Date.now() });
    await tx.set('memberships', a.gid + '__' + pid, { gid: a.gid, pid, role: 'member', copyPct: 1, joinedTs: Date.now(), invitedBy: ctx.pid });
    k++;
  }
  return k;
};
A.demoReview = async (tx, ctx, a) => {
  needAdmin(ctx);
  const rv = (await tx.find('reviews', { status: 'pending' })).filter(r => !a.gid || r.gid === a.gid).sort((x, y) => y.createdTs - x.createdTs)[0];
  if (!rv) throw fail('No trades are waiting for review.');
  const risk = (await tx.find('memberships', { gid: rv.gid })).find(m => m.role === 'risk');
  if (a.op === 'pause') return { paused: await pauseReview(tx, rv, risk ? risk.pid : rv.leaderPid, 'Position looks large for current volatility. Group vote before members copy.') };
  return { sent: await releaseReview(tx, rv, 'released', risk ? risk.pid : null) };
};
A.demoAddSampleData = async (tx, ctx) => { needAdmin(ctx); return require('./seed').merge(tx); };
A.featureGroup = async (tx, ctx, a) => { needAdmin(ctx); const g = await tx.get('groups', a.gid); if (!g) throw fail('Group not found.'); await tx.update('groups', a.gid, { featured: !!a.featured }); };
A.setSampleActivity = async (tx, ctx, a) => { needAdmin(ctx); await tx.setSetting('sampleActivity', { posts: !!a.posts, trades: !!a.trades, groupTrades: !!a.groupTrades }); };
A.resolveReport = async (tx, ctx, a) => { needAdmin(ctx); await tx.update('reports', a.id, { status: 'reviewed', reviewedTs: Date.now() }); };
A.resetAll = async (tx, ctx) => { needAdmin(ctx); return require('./seed').reset(tx); };

/* background job: expire stale requests and fill buy-at-open orders */
let lastJournalCheck = 0;
async function housekeeping(tx){
  for (const g of await tx.find('groups', {})) if (g.vacation && g.vacation.until <= Date.now()) await endVacation(tx, g.id, 'The return date has passed, so vacation mode ended.');
  const mode = await clockMode(tx), now = Date.now(); let n = 0;
  for (const r of await tx.find('copyRequests', { status: 'pending' })) if (requestState(r, now) === 'expired'){ await tx.update('copyRequests', r.id, { status: 'expired' }); n++; }
  for (const rv of await tx.find('reviews', { status: 'pending' })) if (now > rv.expiresTs){ await releaseReview(tx, rv, 'auto'); n++; }
  await settleReviews(tx);
  n += await settleChallenges(tx);
  n += await scorePredictions(tx);
  /* item 201: journal review reminders, checked every 10 minutes */
  { lastJournalCheck = now;
    for (const r of (await tx.query(`SELECT id, data FROM doc_journal WHERE (data->>'reviewTs')::bigint <= $1 AND NOT (data ? 'reviewNotified')`, [now]).catch(() => ({ rows: [] }))).rows){
      await tx.update('journal', r.id, { reviewNotified: now });
      notify(tx, [r.data.pid], { title: 'Time to review a journal note', body: (r.data.sym ? r.data.sym + ': ' : '') + String(r.data.text).slice(0, 120), url: '/#/journal/' + r.id, tag: 'journal-' + r.id, kind: 'alerts' }); n++; } }
  n += await runRecurring(tx);
  if (Market.canFillNow(mode, now)) for (const r of await tx.find('copyRequests', { status: 'queued' })){ try { await fillRequest(tx, r); n++; } catch (e){ if (!e.userFacing) throw e; await tx.update('copyRequests', r.id, { status: 'declined', note: e.message, decidedTs: Date.now() }); } }
  return n;
}

/* Remove everything tied to an account (used by Delete account). */
async function deleteAccountDocs(tx, pid){
  for (const m of await tx.find('memberships', { pid })){
    if (m.role !== 'owner') continue;
    const others = (await tx.find('memberships', { gid: m.gid })).filter(x => x.pid !== pid);
    const g = await tx.get('groups', m.gid);
    if (others.length) throw fail(`Transfer ownership of ${g ? g.name : 'your group'} before deleting your account.`);
    for (const c of ['proposals','posts','reviews','suggestions','joinRequests','reports']) for (const d of await tx.find(c, { gid: m.gid })) await tx.del(c, d.id);
    for (const d of await tx.find('posts', { groupId: m.gid })) await tx.del('posts', d.id);
    await tx.del('groups', m.gid);
  }
  const by = async (col, field) => { for (const d of await tx.find(col, { [field]: pid })) await tx.del(col, d.id); };
  for (const p of await tx.find('posts', { pid })){ for (const c of await tx.find('comments', { postId: p.id })) await tx.del('comments', c.id); await tx.del('posts', p.id); }
  await by('memberships', 'pid'); await by('comments', 'pid'); await by('reactions', 'pid'); await by('votes', 'pid');
  await by('follows', 'from'); await by('follows', 'to'); await by('copies', 'from'); await by('copies', 'to');
  await by('copyRequests', 'memberPid'); await by('joinRequests', 'pid'); await by('suggestions', 'pid'); await by('reports', 'reporterPid'); await by('trades', 'pid');
  await by('saves', 'pid'); await by('goals', 'pid'); await by('recurring', 'pid');
  await tx.del('portfolios', pid); await tx.del('profiles', pid);
}
module.exports = { dropPro, groupPlanCheck, INTERESTS, copyStopCheck, canApprove, approvers, MONEY_OFFICERS, actions: A, housekeeping, deleteAccountDocs, rulesOf, UserError, START_CASH, personalTrade, groupTrade, TAGS };
