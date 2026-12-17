/* Items 154, 155, 168 and 214: paid plans in the app.
   - Without Stripe on this site (demo and practice), Pro stays the free beta switch.
   - With Stripe: a one-tap 14-day trial (no card), then Stripe Checkout to pay, and Stripe's billing page to
     change the card, see invoices or cancel.
   - The upgrade sheet opens at the moment of need (copy, join, trade in a linked account) and, after a trial
     starts, carries on with what the member was doing. */
const billingOn = () => !!(Store.billing && Store.billing.on) && !Store.site.demoSite;
const money = v => { const n = Number(v); return '$' + (Number.isFinite(n) ? (n % 1 ? n.toFixed(2) : n.toFixed(0)) : '?'); };
const planPrice = (plan, interval) => { const P = Store.billing.prices || {}, v = P[plan + (interval === 'year' ? 'Year' : 'Month')]; return v != null ? money(v) + (interval === 'year' ? ' a year' : ' a month') : ''; };
const shortDate = t => t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : '';
const TIER_INFO = { small: ['Small', 'Up to 10 full members'], club: ['Club', 'Up to 50 full members'], community: ['Community', 'No member limit'] };
let billingMe = null;
async function loadBilling(force){
  if (!billingOn() || !Store.signedIn) return null;
  if (billingMe && !force) return billingMe;
  try { billingMe = await Store.http('GET', '/api/billing/me'); } catch (e){ billingMe = null; }
  return billingMe;
}
const waitFor = (fn, ms = 4000) => new Promise(res => { const t0 = Date.now(); (function tick(){ if (fn() || Date.now() - t0 > ms) return res(fn()); setTimeout(tick, 120); })(); });
function subLine(s){
  if (!s) return '';
  if (s.status === 'trialing') return `Free trial until ${shortDate(s.trialEnd)}` + (s.cancelAtPeriodEnd ? ', then ends' : '');
  if (s.status === 'past_due') return s.live && s.graceUntil ? `Payment didn't go through. Update it by ${shortDate(s.graceUntil)} to keep the plan.` : "Payment didn't go through.";
  if (s.status === 'active') return s.cancelAtPeriodEnd ? `Ends ${shortDate(s.periodEnd)}. You won't be charged again.` : `Renews ${shortDate(s.periodEnd)}`;
  if (s.status === 'canceled') return 'Ended';
  if (s.status === 'incomplete') return 'Waiting for the first payment';
  return s.status;
}
const intervalSeg = (id, cur) => `<div class="seg" id="${id}" role="radiogroup" aria-label="Billing period"><button type="button" data-k="month" class="${cur === 'month' ? 'on' : ''}" role="radio" aria-checked="${cur === 'month'}">Monthly</button><button type="button" data-k="year" class="${cur === 'year' ? 'on' : ''}" role="radio" aria-checked="${cur === 'year'}">Yearly</button></div>`;
function wireSeg(sh, id, onPick){ const el = sh.querySelector('#' + id); if (!el) return; el.onclick = e => { const b = e.target.closest('button'); if (!b) return; el.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); onPick(b.dataset.k); }; }
const yearlySaves = plan => { const P = Store.billing.prices || {}, m = +P[plan + 'Month'], y = +P[plan + 'Year']; return m > 0 && y > 0 && y < m * 12 ? Math.round((1 - y / (m * 12)) * 100) : 0; };

/* What the member tried to do, shown at the top of the sheet (item 168). */
const NEED = {
  copy: ['Copy investors with Pro', 'Every trade they make asks for your approval before anything happens in your account.'],
  copyonce: ['Copy a portfolio with Pro', "Buy an investor's or a group's current mix in one approved step."],
  join: ['Join as a full member with Pro', "Vote, propose trades and copy the group's trades, each with your approval."],
  news: ['Advanced News with Pro', 'News filters, news on your groups\u2019 holdings, and alerts when news hits a stock you own in any account.'],
  alerts: ['More price alerts with Pro', 'Free accounts get three active price alerts. Pro gets up to 50, plus an alert the moment an investor you follow shares a trade.'],
  linked: ['Trade in your linked accounts with Pro', 'Viewing your linked accounts stays free. Pro lets you place orders in them from Pocket.'],
  money: ['Money tools with Pro', 'Everything across your accounts: sectors, gains, idle cash, dividend income, tax lots, realized gains and wash-sale warnings.'],
  record: ['Full track records with Pro', "Every month since an investor started, worst drop, swings and win rate, and compare up to three side by side."],
  journal: ['A full trade journal with Pro', 'Free accounts keep 5 notes. Pro keeps as many as you like.'],
  strategies: ['Practice strategies with Pro', 'Up to 5 extra practice portfolios to test ideas side by side.'],
  values: ['Values filters with Pro', "Leave out companies in categories you'd rather not own, in copies and lists."],
  generic: ['Pocket Investing Pro', 'Everything in Free, plus the features that let you invest alongside others.']
};
const PRO_PERKS = [['Join groups as a full member', 'Vote on proposals and copy the Lead Trader'], ['Copy individual investors', 'Each of their trades asks for your approval, with limits you set'], ['Trade in linked accounts', 'Place orders at your other brokerages from Pocket'], ['Advanced News and instant alerts', 'News filters, news alerts for everything you own, and trades from investors you follow as they happen'], ['Performance vs your group', 'See how your copies track the Lead Trader and the S&P 500'], ['Money tools', 'All your accounts together, dividend income, tax lots, gains and wash-sale warnings'], ['Full track records', 'Complete histories, win rates and side-by-side compare'], ['Priority support', 'Your messages go to the front of the line']];

/* The Pro sheet when paid plans are on. `then` runs after a trial starts (the member's original action). */
async function proSheet(then, need){
  if (!billingOn()) return upgradeSheetBeta(then, need);
  if (!Store.signedIn) return toast('Sign in first.');
  /* Open the sheet right away (it fills in a moment later), so a sheet that just closed doesn't take this one with it. */
  openModal('<div class="loading" style="padding:28px">Loading Pro…</div>');
  const me = (await loadBilling(true)) || {}, B = Store.billing;
  if (me.paused){ closeModal(); return toast('Starting new plans is paused for a moment. Try again later.'); }
  const trial = !!(me.trial && me.trial.pro) && B.trialDays > 0, founding = !!(me.founding && me.founding.pro);
  const [h, sub] = NEED[need] || NEED.generic;
  let interval = 'month';
  const priceNote = () => { const p = planPrice('pro', interval), half = founding ? money((Store.billing.prices || {})[interval === 'year' ? 'proYear' : 'proMonth'] / 2) + (interval === 'year' ? ' for the first year' : ' a month for your first year') : '';
    return `${trial ? `<b>${B.trialDays} days free</b>, then ` : ''}${founding ? `<s class="muted">${p}</s> <b>${half}</b>` : `<b>${p}</b>`}${founding ? '<div class="small" style="margin-top:4px">Founding member: 50% off your first year.</div>' : ''}`; };
  const goLabel = () => trial ? `Start ${B.trialDays}-day free trial` : 'Continue to payment';
  openModal(`<header><h2>${esc(h)}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">${esc(sub)}</p>
    <div class="list" style="margin:12px 0">${PRO_PERKS.map(([a, b]) => `<div class="row"><div class="grow"><b>${a}</b><div class="small muted">${b}</div></div></div>`).join('')}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">${intervalSeg('pro-int', interval)}${yearlySaves('pro') ? `<span class="small muted">Yearly saves ${yearlySaves('pro')}%</span>` : ''}</div>
    <div class="est" style="display:block" id="pro-price">${priceNote()}</div>
    ${B.test ? '<p class="hint" style="margin:8px 0 0">Test mode: no real charges. At checkout, use card 4242 4242 4242 4242 with any future date and any CVC.</p>' : ''}
    <button class="btn ember" id="pro-go" style="width:100%;margin-top:12px">${goLabel()}</button>
    <p class="hint" style="text-align:center;margin-top:10px">${trial ? "No card needed to start. We'll remind you before the trial ends, and it simply ends if you don't add a card." : 'Secure checkout by Stripe.'} ${esc(disclosure('billing'))}</p>`, sh => {
    wireSeg(sh, 'pro-int', k => { interval = k; sh.querySelector('#pro-price').innerHTML = priceNote(); });
    const go = sh.querySelector('#pro-go');
    go.onclick = async () => {
      go.disabled = true; const was = go.textContent; go.textContent = trial ? 'Starting your trial…' : 'Opening checkout…';
      try {
        const r = await Store.http('POST', '/api/billing/start', { kind: 'pro', interval });
        if (r.url){ location.href = r.url; return; }
        await waitFor(() => Store.isPro());
        billingMe = null; closeModal(); toast(`Your Pro trial has started. It runs until ${shortDate(r.trialEnd)}.`);
        if (then) await then();
      } catch (e){ go.disabled = false; go.textContent = was; errToast(e); }
    };
  });
}

/* Group Pro (items 154, 214): pick a size plan for a group you own. */
async function groupPlanSheet(gid, opt = {}){
  const g = Store.get('groups', gid); if (!g) return;
  openModal('<div class="loading" style="padding:28px">Loading plans…</div>');
  const me = (await loadBilling(true)) || {}, B = Store.billing;
  if (me.paused){ closeModal(); return toast('Starting new plans is paused for a moment. Try again later.'); }
  const trial = !!(me.trial && me.trial.group) && B.trialDays > 0, founding = !!(me.founding && me.founding.group);
  const full = Store.membersOf(gid).filter(m => m.role !== 'observer').length;
  let interval = 'month', tier = full > 50 ? 'community' : full > 10 ? 'club' : 'small';
  const card = k => { const [n, d] = TIER_INFO[k], T = (B.tiers || {})[k] || {}, tooSmall = T.seats && full > T.seats;
    return `<button type="button" class="row" data-tier="${k}" role="radio" aria-checked="${tier === k}" ${tooSmall ? 'disabled' : ''} style="width:100%;text-align:left;cursor:pointer;border-radius:12px;margin:0 0 8px;font:inherit;color:inherit;background:var(--surface, #fff);border:1px solid ${tier === k ? 'var(--blue)' : 'var(--line)'};${tier === k ? 'box-shadow:inset 0 0 0 1px var(--blue);' : ''}${tooSmall ? 'opacity:.5;' : ''}">
      <div class="grow"><b>${n}</b><div class="small muted">${d}${tooSmall ? `. Your group has ${full}.` : ''}</div></div><b class="num">${planPrice(k, interval)}</b></button>`; };
  const draw = sh => { sh.querySelector('#gp-tiers').innerHTML = ['small', 'club', 'community'].map(card).join('');
    sh.querySelector('#gp-note').innerHTML = `${trial ? `<b>${B.trialDays} days free</b>, then ` : ''}<b>${planPrice(tier, interval)}</b>${founding ? ', with 50% off the first year (founding member offer)' : ''}.`;
    sh.querySelectorAll('[data-tier]').forEach(b => b.onclick = () => { if (b.disabled) return; tier = b.dataset.tier; draw(sh); }); };
  openModal(`<header><h2>Group Pro for ${esc(g.name)}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p class="muted" style="margin-top:0">${opt.fresh ? 'Your group is ready. Start Group Pro so members can join.' : "Group Pro runs the group: roles, voting, approval-based copying and member management. Observers don't count toward the size."}</p>
    <div style="margin-bottom:10px">${intervalSeg('gp-int', interval)}</div>
    <div id="gp-tiers" role="radiogroup" aria-label="Group size plan"></div>
    <div class="est" style="display:block;margin-top:12px" id="gp-note"></div>
    ${B.test ? '<p class="hint" style="margin:8px 0 0">Test mode: no real charges. At checkout, use card 4242 4242 4242 4242.</p>' : ''}
    <button class="btn ember" id="gp-go" style="width:100%;margin-top:12px">${trial ? `Start ${B.trialDays}-day free trial` : 'Continue to payment'}</button>
    <p class="hint" style="text-align:center;margin-top:10px">${trial ? 'No card needed to start. ' : ''}You can change the size or cancel any time from the group's Plan tab.${opt.fresh ? ' You can also do this later.' : ''}</p>`, sh => {
    draw(sh); wireSeg(sh, 'gp-int', k => { interval = k; draw(sh); });
    const go = sh.querySelector('#gp-go');
    go.onclick = async () => {
      go.disabled = true; const was = go.textContent; go.textContent = trial ? 'Starting your trial…' : 'Opening checkout…';
      try {
        const r = await Store.http('POST', '/api/billing/start', { kind: 'group', gid, tier, interval });
        if (r.url){ location.href = r.url; return; }
        await waitFor(() => (Store.get('groups', gid) || {}).groupPro);
        billingMe = null; closeModal(); toast(`Group Pro trial started for ${g.name}. It runs until ${shortDate(r.trialEnd)}.`); render();
      } catch (e){ go.disabled = false; go.textContent = was; errToast(e); }
    };
  });
}

async function openBillingPortal(o = {}){ try { const r = await Store.http('POST', '/api/billing/portal', o); location.href = r.url; } catch (e){ errToast(e); } }
async function changePlan(subId, o){ try { await Store.http('POST', '/api/billing/change', Object.assign({ sub: subId }, o)); billingMe = null; await loadBilling(true); toast('Plan updated.'); render(); } catch (e){ errToast(e); } }

/* The group's Plan tab (owners). */
function groupPlanTab(g, role){
  if (!billingOn()) return `<div class="panel" style="padding:18px 20px"><h2>Group Pro</h2><p class="muted">Free during the beta.</p></div>`;
  if (role !== 'owner') return `<div class="panel" style="padding:18px 20px"><h2>Group Pro</h2><p class="muted">${g.groupPro ? 'This group has Group Pro.' : "This group's plan isn't active, so it isn't taking new members."} The Owner manages the plan.</p></div>`;
  if (!billingMe){ loadBilling().then(() => render()); return '<div class="loading">Loading plan…</div>'; }
  const s = (billingMe.subs || []).find(x => x.kind === 'group' && x.gid === g.id && x.status !== 'canceled');
  const full = Store.membersOf(g.id).filter(m => m.role !== 'observer').length, T = (Store.billing.tiers || {})[g.groupTier || 'small'] || {};
  if (!s){
    const src = g.groupProSource;
    return `<div class="panel" style="padding:18px 20px"><h2>Group Pro</h2>
      <p class="muted">${g.groupPro && src === 'beta' ? 'Free during the beta. When paid plans start for your group, you can pick a size plan here.' : g.groupPro && src === 'comp' ? 'Given by Pocket, no charge.' : "Not active, so new members can't join yet. Members already here keep their seats and records."}</p>
      ${g.groupPro ? '' : '<button class="btn ember" data-act="gplan" data-id="' + g.id + '">Start Group Pro</button>'}</div>`;
  }
  const tierBtns = ['small', 'club', 'community'].map(k => { const t = (Store.billing.tiers || {})[k] || {}, tooSmall = t.seats && full > t.seats;
    return `<button class="btn sm ${s.tier === k ? '' : 'ghost'}" data-act="gtier" data-sub="${esc(s.id)}" data-k="${k}" ${s.tier === k || tooSmall ? 'disabled' : ''} title="${tooSmall ? `Your group has ${full} full members` : ''}">${TIER_INFO[k][0]}: ${planPrice(k, s.interval)}</button>`; }).join('');
  return `<div class="panel" style="padding:18px 20px"><h2>Group Pro: ${TIER_INFO[s.tier] ? TIER_INFO[s.tier][0] : 'Small'}</h2>
    <p class="muted" style="margin:6px 0 4px">${esc(subLine(s))}</p>
    <p class="small muted" style="margin:0 0 14px">${full} full member${full === 1 ? '' : 's'}${T.seats ? ` of ${T.seats}` : ''}. Observers don't count.${s.founding ? ' Founding member: 50% off the first year.' : ''}</p>
    <div class="field"><label>Size</label><div style="display:flex;gap:8px;flex-wrap:wrap">${tierBtns}</div><span class="hint">Changes are prorated: you pay or get credit for the difference.</span></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
      ${s.interval === 'month' && !s.cancelAtPeriodEnd ? `<button class="btn sm ghost" data-act="gtier" data-sub="${esc(s.id)}" data-int="year">Switch to yearly${yearlySaves(s.tier) ? ` (save ${yearlySaves(s.tier)}%)` : ''}</button>` : ''}
      ${s.status === 'trialing' || s.status === 'past_due' ? `<button class="btn sm" data-act="billportal" data-gid="${g.id}" data-k="card">Add a payment method</button>` : ''}
      <button class="btn sm ghost" data-act="billportal" data-gid="${g.id}">Manage billing</button></div></div>`;
}

/* Profile, Plan (#/billing). */
function vBilling(){
  if (!Store.signedIn) return vProfile(null);
  const p = Store.get('profiles', Store.myPid) || {}, on = billingOn();
  const head = `<div class="pagehead"><div>${backLink('#/u/' + Store.myPid, 'Profile')}<h1 style="margin-top:6px">Your plan</h1><p class="muted">Trading on your own is always free.</p></div></div>`;
  if (!on) return head + `<div class="panel" style="padding:18px 20px"><h2>${Store.isPro() ? 'Pro' : 'Free'}</h2><p class="muted">${Store.isPro() ? 'Free during the beta.' : 'Browse, trade and observe groups.'}</p>
    ${Store.canWrite ? (Store.isPro() ? '<button class="btn sm ghost" data-act="cancelpro">Cancel Pro</button>' : '<button class="btn" data-act="upgrade">See Pro</button>') : ''}</div>`;
  if (!billingMe){ loadBilling().then(() => render()); return head + '<div class="loading">Loading your plan…</div>'; }
  const subs = billingMe.subs || [], pro = subs.find(s => s.kind === 'pro' && s.status !== 'canceled'), groups = subs.filter(s => s.kind === 'group' && s.status !== 'canceled');
  const proCard = pro ? `<div class="panel" style="padding:18px 20px"><h2>Pro</h2><p class="muted" style="margin:6px 0 4px">${esc(subLine(pro))}</p>
      <p class="small muted" style="margin:0 0 14px">${planPrice('pro', pro.interval)}${pro.founding ? ', 50% off the first year (founding member)' : ''}</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">${pro.interval === 'month' && !pro.cancelAtPeriodEnd ? `<button class="btn sm ghost" data-act="gtier" data-sub="${esc(pro.id)}" data-int="year">Switch to yearly${yearlySaves('pro') ? ` (save ${yearlySaves('pro')}%)` : ''}</button>` : ''}
        ${pro.status === 'trialing' || pro.status === 'past_due' ? '<button class="btn sm" data-act="billportal" data-k="card">Add a payment method</button>' : ''}
        <button class="btn sm ghost" data-act="billportal">${pro.cancelAtPeriodEnd ? 'Renew or manage billing' : 'Manage billing or cancel'}</button></div></div>`
    : `<div class="panel" style="padding:18px 20px"><h2>${p.plan === 'pro' ? 'Pro' : 'Free'}</h2>
      <p class="muted">${p.plan === 'pro' && p.proSource === 'beta' ? 'Free during the beta.' : p.plan === 'pro' && p.proSource === 'comp' ? 'Given by Pocket, no charge.' : 'Browse, trade on your own, link brokerages to view them, and observe groups.'}</p>
      ${p.plan === 'pro' ? '' : `<button class="btn ember" data-act="upgrade">${billingMe.trial && billingMe.trial.pro ? `Try Pro free for ${Store.billing.trialDays} days` : 'Get Pro'}</button>`}</div>`;
  const groupCards = groups.map(s => `<a class="row" href="#/group/${esc(s.gid)}/plan"><div class="grow"><b>Group Pro: ${esc(s.groupName || 'Group')}</b><div class="small muted">${TIER_INFO[s.tier] ? TIER_INFO[s.tier][0] : ''} · ${esc(subLine(s))}</div></div><span class="small">Manage</span></a>`).join('');
  const shares = subs.filter(s => s.kind === 'share' && s.status !== 'canceled').map(s => `<a class="row" href="#/group/${esc(s.gid)}/members"><div class="grow"><b>Chipping in: ${esc(s.groupName || 'Group')}</b><div class="small muted">Group Pro share · ${esc(subLine(s))}</div></div><span class="small">Manage</span></a>`).join('');
  return head + proCard + giftSection() + (groupCards ? `<section class="block"><header><h2>Your groups' plans</h2></header><div class="list">${groupCards}</div></section>` : '') + (shares ? `<section class="block"><header><h2>Groups you chip in for</h2></header><div class="list">${shares}</div></section>` : '')
    + (billingMe.hasCustomer ? '<p style="margin-top:16px"><button class="btn sm ghost" data-act="billportal">Payment methods and invoices</button></p>' : '')
    + `<p class="hint" style="margin-top:18px">${esc(disclosure('billing'))} If a plan ends, you keep everything on the Free plan: your money, records, statements and tax documents.${Store.billing.test ? ' Test mode: no real charges.' : ''}</p>`;
}

/* Back from Stripe Checkout: confirm the plan right away (the webhook does too). */
setTimeout(function billingReturn(){
  let m = null; try { m = /[?&]billing=(done|cancel|gift)/.exec(location.search); } catch (e){}
  if (m && m[1] === 'gift'){ try { history.replaceState(null, '', location.pathname + location.hash); } catch (e){} setTimeout(() => { toast('Thanks! Your gift code is ready below. We also emailed it to you.'); ui.gifts = null; render(); }, 800); return; }
  if (!m) return;
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e){}
  if (m[1] === 'cancel'){ setTimeout(() => toast('Checkout canceled. Nothing was charged.'), 800); return; }
  const off = Store.subscribe(async () => {
    if (!Store.ready || !Store.signedIn) return; off();
    try { billingMe = await Store.http('POST', '/api/billing/sync', {}); toast('Thanks! Your plan is active.'); render(); } catch (e){ toast("Thanks! Your plan will show here in a moment."); }
  });
}, 0);

function billingAct(el, ev, busy){
  switch (el.dataset.act){
    case 'gplan': return groupPlanSheet(el.dataset.id);
    case 'gtier': return busy(() => changePlan(el.dataset.sub, el.dataset.int ? { interval: el.dataset.int } : { tier: el.dataset.k }));
    case 'billportal': return busy(() => openBillingPortal({ gid: el.dataset.gid || undefined, addCard: el.dataset.k === 'card' }));
  }
}
