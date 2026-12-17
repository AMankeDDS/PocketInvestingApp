/* Items 154 and 214: paid plans through Stripe.
   - Off until STRIPE_SECRET_KEY is set on a site. Without it the site keeps the free beta Pro switch.
   - Pro: monthly or yearly. Group Pro: Small (up to 10 full members), Club (up to 50) or Community (no limit).
   - One-tap 14-day trial with no card (item 168). A trial that ends without a payment method ends the plan.
   - Founding member offer: 50% off the first year, while the offer is on.
   - Cancel from Stripe's billing page (Profile, Plan). Pro stays on until the end of the paid period.
   - Failed renewals: 5 days of grace for Pro, 10 for Group Pro. A first payment that fails doesn't start a plan.
   - Prices, trial length, grace and the founding offer are set in Beta admin, Billing. Products and prices are
     created in Stripe automatically; a new price applies to new subscriptions only. */
const crypto = require('crypto');
const config = require('./config');
const features = require('./features');

const TIERS = { small: { label: 'Small', seats: 10 }, club: { label: 'Club', seats: 50 }, community: { label: 'Community', seats: null } };
const DEFAULTS = {
  prices: { proMonth: 9.99, proYear: 99, smallMonth: 19.99, smallYear: 199, clubMonth: 39.99, clubYear: 399, communityMonth: 79.99, communityYear: 799 },
  trialDays: 14, grace: { pro: 5, group: 10 }, founding: { on: true, ends: null, joinedBefore: null }
};
const PRODUCTS = { share: { id: 'pocket_group_share', name: 'Group Pro share (chip in for your group)' }, pro: { id: 'pocket_pro', name: 'Pocket Investing Pro' }, small: { id: 'pocket_group_small', name: 'Group Pro Small (up to 10 members)' },
  club: { id: 'pocket_group_club', name: 'Group Pro Club (up to 50 members)' }, community: { id: 'pocket_group_community', name: 'Group Pro Community (no member limit)' } };
const COUPON = 'POCKET_FOUNDING50';
const LIVE = ['active', 'trialing'];
const fail = m => Object.assign(new Error(m), { userFacing: true });
const cents = v => Math.round(Number(v) * 100);
const mode = () => /^(sk|rk)_live_/.test(config.billing.secret) ? 'live' : 'test';

/* Stripe's API takes form-encoded bodies with bracketed keys. */
function form(obj, prefix, out = []){
  for (const [k, v] of Object.entries(obj || {})){
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => x && typeof x === 'object' ? form(x, `${key}[${i}]`, out) : out.push([`${key}[${i}]`, String(x)]));
    else if (typeof v === 'object') form(v, key, out);
    else out.push([key, String(v)]);
  }
  return out;
}
async function stripe(method, path, params, opt = {}){
  const url = new URL(config.billing.apiBase.replace(/\/+$/, '') + '/v1/' + path);
  const pairs = form(params || {});
  let body;
  if (method === 'GET') pairs.forEach(([k, v]) => url.searchParams.append(k, v)); else body = new URLSearchParams(pairs).toString();
  const headers = { Authorization: 'Bearer ' + config.billing.secret, 'Stripe-Version': '2024-06-20' };
  if (body !== undefined) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  if (opt.idem) headers['Idempotency-Key'] = opt.idem;
  const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok){ const e = new Error((j.error && j.error.message) || ('Stripe error ' + r.status)); e.status = r.status; e.stripe = j.error || {}; throw e; }
  return j;
}

/* Stripe-Signature: t=timestamp,v1=hex. The signed text is "timestamp.raw body". */
function verify(raw, header, secret, now = Date.now()){
  if (!header || !secret) return false;
  const parts = String(header).split(',').map(x => x.split('=')), t = (parts.find(p => p[0] === 't') || [])[1];
  const sigs = parts.filter(p => p[0] === 'v1').map(p => p[1]);
  if (!t || !sigs.length || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const want = crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex');
  return sigs.some(s => s && s.length === want.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(want)));
}

let d = null; /* deps from mount */
const q = (sql, p) => d.q(sql, p);

async function migrate(qq){
  await qq(`CREATE TABLE IF NOT EXISTS billing_customers (user_id text NOT NULL, mode text NOT NULL, customer_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, mode))`);
  await qq(`CREATE TABLE IF NOT EXISTS billing_subs (id text PRIMARY KEY, mode text NOT NULL, user_id text, kind text NOT NULL, gid text, tier text, billing_interval text, status text NOT NULL,
    trial_end timestamptz, period_end timestamptz, cancel_at_period_end boolean NOT NULL DEFAULT false, paid_once boolean NOT NULL DEFAULT false, failed_at timestamptz, founding boolean NOT NULL DEFAULT false,
    customer_id text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
  await qq(`CREATE INDEX IF NOT EXISTS billing_subs_user ON billing_subs (user_id)`);
  await qq(`CREATE INDEX IF NOT EXISTS billing_subs_gid ON billing_subs (gid)`);
  await qq(`CREATE TABLE IF NOT EXISTS billing_trials (user_id text NOT NULL, kind text NOT NULL, mode text NOT NULL, ts timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, kind, mode))`);
  await qq(`CREATE TABLE IF NOT EXISTS billing_events (id text PRIMARY KEY, type text NOT NULL, ok boolean NOT NULL DEFAULT true, note text, ts timestamptz NOT NULL DEFAULT now())`);
  await migrateShares(qq);
  await qq(`CREATE TABLE IF NOT EXISTS billing_gifts (code text PRIMARY KEY, mode text NOT NULL, session_id text UNIQUE, buyer_user text NOT NULL, months int NOT NULL, amount_cents int NOT NULL, to_name text, note text,
    created_at timestamptz NOT NULL DEFAULT now(), redeemed_by text, redeemed_at timestamptz, redeemed_as text)`);
}

async function settings(){
  const s = (await d.getSetting('billing', null)) || {};
  return { prices: Object.assign({}, DEFAULTS.prices, s.prices || {}), trialDays: s.trialDays == null ? DEFAULTS.trialDays : s.trialDays,
    grace: Object.assign({}, DEFAULTS.grace, s.grace || {}), founding: Object.assign({}, DEFAULTS.founding, s.founding || {}) };
}
const priceKey = (plan, interval) => plan + (interval === 'year' ? 'Year' : 'Month');

/* ---------- Stripe objects, created on first use ---------- */
const priceCache = new Map();
async function priceId(plan, interval){
  const s = await settings(), amt = cents(s.prices[priceKey(plan, interval)]);
  if (!(amt >= 50)) throw fail('That plan has no price set. An admin can set it in Beta admin, Billing.');
  const lk = `pocket_${plan}_${interval}_${amt}`;
  if (priceCache.has(lk)) return priceCache.get(lk);
  let p = ((await stripe('GET', 'prices', { lookup_keys: [lk], active: true, limit: 1 })).data || [])[0];
  if (!p){
    const prod = PRODUCTS[plan];
    try { await stripe('GET', 'products/' + prod.id); } catch (e){ if (e.status !== 404) throw e; await stripe('POST', 'products', { id: prod.id, name: prod.name }, { idem: 'prod-' + prod.id }); }
    p = await stripe('POST', 'prices', { product: prod.id, unit_amount: amt, currency: 'usd', recurring: { interval }, lookup_key: lk, nickname: `${prod.name}, ${interval}ly` }, { idem: 'price-' + lk });
  }
  priceCache.set(lk, p.id); return p.id;
}
async function coupon(){
  try { await stripe('GET', 'coupons/' + COUPON); }
  catch (e){ if (e.status !== 404) throw e; await stripe('POST', 'coupons', { id: COUPON, percent_off: 50, duration: 'repeating', duration_in_months: 12, name: 'Founding member: 50% off the first year' }, { idem: 'coupon-' + COUPON }); }
  return COUPON;
}
async function customerFor(userId){
  const m = mode(), have = (await q('SELECT customer_id FROM billing_customers WHERE user_id = $1 AND mode = $2', [userId, m])).rows[0];
  if (have) return have.customer_id;
  const u = (await q('SELECT username, display_name, email, email_verified_at FROM users WHERE id = $1', [userId])).rows[0];
  if (!u) throw fail('Account not found.');
  const c = await stripe('POST', 'customers', { name: u.display_name, email: u.email && u.email_verified_at ? u.email : undefined, metadata: { user_id: userId, username: u.username } }, { idem: `cust-${m}-${userId}` });
  await q('INSERT INTO billing_customers (user_id, mode, customer_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, m, c.id]);
  return (await q('SELECT customer_id FROM billing_customers WHERE user_id = $1 AND mode = $2', [userId, m])).rows[0].customer_id;
}

/* ---------- who has what ---------- */
async function trialUsed(userId, kind){ return (await q('SELECT 1 FROM billing_trials WHERE user_id = $1 AND kind = $2 AND mode = $3', [userId, kind, mode()])).rows.length > 0; }
async function foundingFor(userId, kind){
  const s = await settings(), f = s.founding; if (!f.on) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (f.ends && today > f.ends) return false;
  if (f.joinedBefore){ const u = (await q('SELECT created_at FROM users WHERE id = $1', [userId])).rows[0]; if (!u || new Date(u.created_at).toISOString().slice(0, 10) >= f.joinedBefore) return false; }
  /* once per plan type */
  return !(await q('SELECT 1 FROM billing_subs WHERE user_id = $1 AND kind = $2 AND founding AND mode = $3', [userId, kind, mode()])).rows.length;
}
function liveRow(r, s){
  if (LIVE.includes(r.status)) return true;
  if (r.status === 'past_due' && r.paid_once && r.failed_at){ const days = Number(r.kind === 'group' ? s.grace.group : s.grace.pro) || 0; return Date.now() < new Date(r.failed_at).getTime() + days * 86400000; }
  return false;
}
const graceUntil = (r, s) => r.status === 'past_due' && r.paid_once && r.failed_at ? new Date(new Date(r.failed_at).getTime() + (Number(r.kind === 'group' ? s.grace.group : s.grace.pro) || 0) * 86400000) : null;

async function upsertSub(sub){
  const item = sub.items && sub.items.data && sub.items.data[0], price = item && item.price, lk = (price && price.lookup_key) || '';
  const m = /^pocket_(pro|small|club|community|share)_(month|year)_/.exec(lk), meta = sub.metadata || {};
  const kind = meta.kind === 'share' || (m && m[1] === 'share') ? 'share' : meta.kind === 'group' || (m && m[1] !== 'pro') ? 'group' : 'pro';
  const tier = kind === 'group' ? (m && TIERS[m[1]] ? m[1] : (TIERS[meta.tier] ? meta.tier : 'small')) : null;
  const interval = (price && price.recurring && price.recurring.interval) || (m && m[2]) || 'month';
  const periodEnd = sub.current_period_end || (item && item.current_period_end) || null;
  let userId = meta.user_id || null;
  if (!userId && sub.customer){ const c = (await q('SELECT user_id FROM billing_customers WHERE customer_id = $1', [typeof sub.customer === 'string' ? sub.customer : sub.customer.id])).rows[0]; userId = c && c.user_id; }
  const ts = x => x ? new Date(x * 1000) : null;
  await q(`INSERT INTO billing_subs (id, mode, user_id, kind, gid, tier, billing_interval, status, trial_end, period_end, cancel_at_period_end, founding, customer_id, paid_once, failed_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $8 = 'active', CASE WHEN $8 = 'past_due' THEN now() END, now())
    ON CONFLICT (id) DO UPDATE SET user_id = COALESCE(EXCLUDED.user_id, billing_subs.user_id), kind = EXCLUDED.kind, gid = COALESCE(EXCLUDED.gid, billing_subs.gid), tier = EXCLUDED.tier,
      billing_interval = EXCLUDED.billing_interval, status = EXCLUDED.status, trial_end = EXCLUDED.trial_end, period_end = EXCLUDED.period_end, cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      paid_once = billing_subs.paid_once OR EXCLUDED.status = 'active',
      failed_at = CASE WHEN EXCLUDED.status = 'past_due' THEN COALESCE(billing_subs.failed_at, now()) WHEN EXCLUDED.status = 'active' THEN NULL ELSE billing_subs.failed_at END, updated_at = now()`,
    [sub.id, mode(), userId, kind, meta.gid || null, tier, interval, sub.status, ts(sub.trial_end), ts(periodEnd), !!(sub.cancel_at_period_end || sub.cancel_at), meta.founding === '1',
      typeof sub.customer === 'string' ? sub.customer : sub.customer && sub.customer.id]);
  return (await q('SELECT * FROM billing_subs WHERE id = $1', [sub.id])).rows[0];
}

/* Turn subscriptions into Pro / Group Pro on the member's profile or the group. */
async function applyUser(userId){
  if (!userId) return;
  const s = await settings(), rows = (await q(`SELECT * FROM billing_subs WHERE user_id = $1 AND kind = 'pro' AND mode = $2`, [userId, mode()])).rows;
  const live = rows.some(r => liveRow(r, s)), pid = 'u_' + userId;
  const { changes } = await d.db.withTx(async tx => {
    const p = await tx.get('profiles', pid); if (!p) return;
    if (live){ if (p.plan !== 'pro' || p.proSource !== 'stripe') await tx.update('profiles', pid, { plan: 'pro', proSource: 'stripe', proSince: p.plan === 'pro' ? p.proSince || Date.now() : Date.now() }); }
    else if (p.plan === 'pro' && p.proSource === 'stripe'){ await d.logic.dropPro(tx, pid); await tx.update('profiles', pid, { proSource: null, proEndedTs: Date.now() }); }
  });
  d.broadcast(changes);
}
async function applyGroup(gid){
  if (!gid) return;
  const s = await settings(), rows = (await q(`SELECT * FROM billing_subs WHERE gid = $1 AND kind = 'group' AND mode = $2 ORDER BY updated_at DESC`, [gid, mode()])).rows;
  const live = rows.find(r => liveRow(r, s));
  const { changes } = await d.db.withTx(async tx => {
    const g = await tx.get('groups', gid); if (!g) return;
    if (live){ if (!g.groupPro || g.groupProSource !== 'stripe' || g.groupTier !== live.tier) await tx.update('groups', gid, { groupPro: true, groupProSource: 'stripe', groupTier: live.tier, groupProSince: g.groupPro ? g.groupProSince || Date.now() : Date.now() }); }
    else if (g.groupPro && g.groupProSource === 'stripe') await tx.update('groups', gid, { groupPro: false, groupProSource: null, groupProEndedTs: Date.now() });
  });
  d.broadcast(changes);
}
const applyRow = r => r && (r.kind === 'share' ? applyShare(r) : r.kind === 'group' ? applyGroup(r.gid) : applyUser(r.user_id));

/* Billing messages always reach the member (item 183): push, email or both, as they chose, never off. */
async function tell(userId, title, body, url, emailLines, button){
  if (!userId) return;
  const p = (await q('SELECT data FROM doc_profiles WHERE id = $1', ['u_' + userId])).rows[0], ch = (((p && p.data.notif) || {}).ch || {}).account || 'both';
  let pushed = 0;
  if (ch !== 'email' && d.push) pushed = await d.push.send(d.pool, ['u_' + userId], { title, body, url, tag: 'billing-' + Date.now() }, 'account').catch(() => 0);
  if ((ch !== 'push' || !pushed) && d.em) await d.em.notice(userId, 'billing', title, emailLines || [body], button || { label: 'Open Pocket', url: config.appUrl + (url || '/#/billing') }).catch(e => console.error('billing email', e.message));
}

/* ---------- starting, changing and managing plans ---------- */
async function groupFor(userId, gid){
  const g = (await q('SELECT data FROM doc_groups WHERE id = $1', [gid])).rows[0]; if (!g) throw fail('Group not found.');
  if (g.data.ownerPid !== 'u_' + userId) throw fail("Only the group's Owner can manage its plan.");
  return Object.assign({ id: gid }, g.data);
}
async function fullMembers(gid){ return (await q(`SELECT count(*)::int n FROM doc_memberships WHERE data->>'gid' = $1 AND data->>'role' <> 'observer'`, [gid])).rows[0].n; }
async function liveSubs(userId, kind, gid){
  const s = await settings();
  return (await q(`SELECT * FROM billing_subs WHERE mode = $1 AND kind = $2 AND ${kind === 'group' ? 'gid = $3' : 'user_id = $3'}`, [mode(), kind, kind === 'group' ? gid : userId])).rows.filter(r => liveRow(r, s));
}

async function start(userId, o = {}){
  if (!config.billing.on) throw fail("Paid plans aren't switched on yet.");
  if (!features.isOn('billing')) throw fail('Starting new plans is paused for a moment. Try again later.');
  const kind = o.kind === 'group' ? 'group' : 'pro', interval = o.interval === 'year' ? 'year' : 'month';
  let plan = 'pro', gid = null, tier = null;
  if (kind === 'group'){
    const g = await groupFor(userId, String(o.gid || '')); gid = g.id; tier = TIERS[o.tier] ? o.tier : 'small'; plan = tier;
    if ((await liveSubs(userId, 'group', gid)).length) throw fail('This group already has Group Pro.');
    const n = await fullMembers(gid), seats = TIERS[tier].seats; if (seats && n > seats) throw fail(`${g.name} has ${n} full members. The ${TIERS[tier].label} plan allows ${seats}. Pick a bigger plan.`);
  } else if ((await liveSubs(userId, 'pro')).length) throw fail('You already have Pro.');
  const s = await settings(), price = await priceId(plan, interval), customer = await customerFor(userId);
  const trial = s.trialDays > 0 && !(await trialUsed(userId, kind)), founding = await foundingFor(userId, kind);
  const meta = { user_id: userId, kind, gid: gid || '', tier: tier || '', founding: founding ? '1' : '' };
  const cpn = founding ? await coupon() : null;
  if (trial && !o.card){
    const sub = await stripe('POST', 'subscriptions', { customer, items: [{ price }], trial_period_days: s.trialDays, trial_settings: { end_behavior: { missing_payment_method: 'cancel' } },
      payment_settings: { save_default_payment_method: 'on_subscription' }, coupon: cpn || undefined, metadata: meta },
      { idem: `trial-${mode()}-${userId}-${kind}-${gid || ''}-${Math.floor(Date.now() / 60000)}` });
    await q('INSERT INTO billing_trials (user_id, kind, mode) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, kind, mode()]);
    const row = await upsertSub(sub); await applyRow(row);
    return { trial: true, trialEnd: row.trial_end };
  }
  const back = gid ? '#/group/' + gid + '/plan' : '#/billing';
  const session = await stripe('POST', 'checkout/sessions', { mode: 'subscription', customer, client_reference_id: userId, line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: meta, trial_period_days: trial ? s.trialDays : undefined }, discounts: cpn ? [{ coupon: cpn }] : undefined, allow_promotion_codes: cpn ? undefined : true,
    metadata: meta, success_url: config.appUrl + '/?billing=done&s={CHECKOUT_SESSION_ID}' + back, cancel_url: config.appUrl + '/?billing=cancel' + back });
  if (trial) await q('INSERT INTO billing_trials (user_id, kind, mode) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, kind, mode()]);
  return { url: session.url };
}

async function change(userId, o = {}){
  if (!config.billing.on) throw fail("Paid plans aren't switched on yet.");
  const r = (await q('SELECT * FROM billing_subs WHERE id = $1 AND mode = $2', [String(o.sub || ''), mode()])).rows[0]; if (!r) throw fail('Plan not found.');
  if (r.kind === 'group') await groupFor(userId, r.gid); else if (r.user_id !== userId) throw fail('Plan not found.');
  const interval = o.interval === 'year' || o.interval === 'month' ? o.interval : r.billing_interval;
  const tier = r.kind === 'group' ? (TIERS[o.tier] ? o.tier : r.tier) : null, plan = r.kind === 'group' ? tier : 'pro';
  if (interval === r.billing_interval && tier === r.tier) return { unchanged: true };
  if (r.kind === 'group'){ const n = await fullMembers(r.gid), seats = TIERS[tier].seats; if (seats && n > seats) throw fail(`The group has ${n} full members. The ${TIERS[tier].label} plan allows ${seats}.`); }
  const sub = await stripe('GET', 'subscriptions/' + r.id), item = sub.items.data[0];
  const next = await stripe('POST', 'subscriptions/' + r.id, { items: [{ id: item.id, price: await priceId(plan, interval) }], proration_behavior: 'create_prorations',
    metadata: Object.assign({}, sub.metadata || {}, { tier: tier || '' }) });
  await applyRow(await upsertSub(next));
  return { ok: true };
}

async function portal(userId, o = {}){
  if (!config.billing.on) throw fail("Paid plans aren't switched on yet.");
  const c = (await q('SELECT customer_id FROM billing_customers WHERE user_id = $1 AND mode = $2', [userId, mode()])).rows[0];
  if (!c) throw fail("You don't have a paid plan yet.");
  const key = 'billingPortal_' + mode();
  let cfg = await d.getSetting(key, null);
  if (!cfg){
    const made = await stripe('POST', 'billing_portal/configurations', { business_profile: { headline: 'Pocket Investing: your plan and payments', privacy_policy_url: 'https://pocketinvesting.com/privacy', terms_of_service_url: 'https://pocketinvesting.com/subscription-terms' },
      features: { invoice_history: { enabled: true }, payment_method_update: { enabled: true }, customer_update: { enabled: true, allowed_updates: ['email', 'address'] },
        subscription_cancel: { enabled: true, mode: 'at_period_end', cancellation_reason: { enabled: true, options: ['too_expensive', 'missing_features', 'unused', 'other'] } } } });
    cfg = made.id; await d.setSetting(key, cfg);
  }
  const back = o.gid ? '/#/group/' + String(o.gid).replace(/[^A-Za-z0-9_]/g, '') + '/plan' : '/#/billing';
  const s = await stripe('POST', 'billing_portal/sessions', { customer: c.customer_id, configuration: cfg, return_url: config.appUrl + back,
    flow_data: o.addCard ? { type: 'payment_method_update' } : undefined });
  return { url: s.url };
}

/* After Checkout: Stripe sends a webhook too, but this makes the plan show up the moment the member is back. */
async function sync(userId){
  if (!config.billing.on) return { subs: [] };
  const c = (await q('SELECT customer_id FROM billing_customers WHERE user_id = $1 AND mode = $2', [userId, mode()])).rows[0]; if (!c) return { subs: [] };
  const list = await stripe('GET', 'subscriptions', { customer: c.customer_id, status: 'all', limit: 20 });
  for (const sub of list.data || []) await applyRow(await upsertSub(sub));
  return mine(userId);
}

async function mine(userId){
  const s = await settings(), on = config.billing.on;
  const rows = on ? (await q(`SELECT b.*, g.data->>'name' AS group_name FROM billing_subs b LEFT JOIN doc_groups g ON g.id = b.gid WHERE b.mode = $1 AND (b.user_id = $2 OR b.gid IN (SELECT id FROM doc_groups WHERE data->>'ownerPid' = $3)) ORDER BY b.created_at DESC`, [mode(), userId, 'u_' + userId])).rows : [];
  const subs = rows.filter(r => !['canceled', 'incomplete_expired'].includes(r.status) || Date.now() - new Date(r.updated_at).getTime() < 30 * 86400000)
    .map(r => ({ id: r.id, kind: r.kind, gid: r.gid, groupName: r.group_name, tier: r.tier, interval: r.billing_interval, status: r.status, live: liveRow(r, s), trialEnd: r.trial_end, periodEnd: r.period_end,
      cancelAtPeriodEnd: r.cancel_at_period_end, graceUntil: graceUntil(r, s), founding: r.founding }));
  return { on, test: on && mode() === 'test', paused: !features.isOn('billing'), subs,
    trial: { pro: on ? !(await trialUsed(userId, 'pro')) : false, group: on ? !(await trialUsed(userId, 'group')) : false },
    founding: { pro: on ? await foundingFor(userId, 'pro') : false, group: on ? await foundingFor(userId, 'group') : false },
    hasCustomer: on ? !!(await q('SELECT 1 FROM billing_customers WHERE user_id = $1 AND mode = $2', [userId, mode()])).rows.length : false };
}
/* Prices for screens (part of /api/me). */
async function publicInfo(){
  const s = await settings();
  return { on: !!config.billing.on, test: !!config.billing.on && mode() === 'test', prices: s.prices, trialDays: s.trialDays, founding: !!s.founding.on && !(s.founding.ends && new Date().toISOString().slice(0, 10) > s.founding.ends),
    tiers: Object.fromEntries(Object.entries(TIERS).map(([k, t]) => [k, { label: t.label, seats: t.seats }])), grace: s.grace };
}

/* ---------- webhook ---------- */
async function webhook(req, res){
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!config.billing.on || !config.billing.webhookSecret) return res.status(503).json({ error: 'Billing is not set up on this site.' });
  if (!verify(raw, req.headers['stripe-signature'], config.billing.webhookSecret)) return res.status(400).json({ error: 'Bad signature.' });
  let ev; try { ev = JSON.parse(raw); } catch (e){ return res.status(400).json({ error: 'Bad body.' }); }
  const fresh = (await q('INSERT INTO billing_events (id, type) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id', [ev.id, ev.type])).rows.length;
  if (!fresh) return res.json({ received: true, duplicate: true });
  try { await handle(ev); res.json({ received: true }); }
  catch (e){
    console.error('stripe webhook', ev.type, e.message);
    await q('UPDATE billing_events SET ok = false, note = $2 WHERE id = $1', [ev.id, String(e.message).slice(0, 300)]).catch(() => {});
    /* let Stripe retry: forget the event so the retry is processed */
    await q('DELETE FROM billing_events WHERE id = $1', [ev.id]).catch(() => {});
    res.status(500).json({ error: 'Retry later.' });
  }
}
async function handle(ev){
  const o = (ev.data && ev.data.object) || {};
  const subOf = async id => applyRow(await upsertSub(await stripe('GET', 'subscriptions/' + id)));
  if (ev.type.startsWith('customer.subscription.')){
    await subOf(o.id);
    if (ev.type === 'customer.subscription.trial_will_end'){
      const r = (await q('SELECT * FROM billing_subs WHERE id = $1', [o.id])).rows[0];
      if (r && r.status === 'trialing' && !r.cancel_at_period_end){
        const what = r.kind === 'group' ? 'Group Pro trial' + (r.gid ? '' : '') : 'Pro trial', end = r.trial_end ? new Date(r.trial_end).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : 'soon';
        await tell(r.user_id, `Your ${what} ends ${end}`, 'Add a payment method to keep it. If you don’t, it ends and nothing is charged.', r.kind === 'group' ? '/#/group/' + r.gid + '/plan' : '/#/billing',
          [`Your ${what} ends on ${end}.`, 'To keep it, add a payment method. If you don’t, the plan simply ends and you won’t be charged. Everything on the Free plan stays yours.'], { label: 'Add a payment method', url: config.appUrl + (r.kind === 'group' ? '/#/group/' + r.gid + '/plan' : '/#/billing') });
      }
    }
    if (ev.type === 'customer.subscription.deleted'){
      const r = (await q('SELECT * FROM billing_subs WHERE id = $1', [o.id])).rows[0];
      if (r) await tell(r.user_id, r.kind === 'group' ? 'Group Pro has ended' : 'Pro has ended', r.kind === 'group' ? 'Your group and its records are still here. Start Group Pro again any time to add members.' : 'You’re on the Free plan. Your money, trades and records are all still here.',
        r.kind === 'group' ? '/#/group/' + r.gid + '/plan' : '/#/billing');
    }
  } else if (ev.type === 'invoice.paid' || ev.type === 'invoice.payment_succeeded'){
    if (o.subscription){ if (Number(o.amount_paid) > 0) await q('UPDATE billing_subs SET paid_once = true, failed_at = NULL WHERE id = $1', [o.subscription]); await subOf(o.subscription);
      const r = (await q('SELECT * FROM billing_subs WHERE id = $1', [o.subscription])).rows[0]; if (r && r.kind === 'share' && Number(o.amount_paid) > 0) await creditOwner(r, o); }
  } else if (ev.type === 'invoice.payment_failed'){
    if (o.subscription){
      await q('UPDATE billing_subs SET failed_at = COALESCE(failed_at, now()) WHERE id = $1', [o.subscription]); await subOf(o.subscription);
      const r = (await q('SELECT * FROM billing_subs WHERE id = $1', [o.subscription])).rows[0], s = await settings();
      if (r){ const g = graceUntil(r, s), until = g ? g.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : null;
        await tell(r.user_id, 'Your payment didn’t go through', until ? `Update your payment method by ${until} to keep ${r.kind === 'group' ? 'Group Pro' : 'Pro'}.` : 'Update your payment method to start your plan.', r.kind === 'group' ? '/#/group/' + r.gid + '/plan' : '/#/billing',
          [until ? `We couldn't charge your payment method for ${r.kind === 'group' ? 'Group Pro' : 'Pro'}. Your plan stays on until ${until} while you update it.` : `We couldn't charge your payment method, so ${r.kind === 'group' ? 'Group Pro' : 'Pro'} didn't start.`]); }
    }
  } else if (ev.type === 'checkout.session.completed'){
    if (o.mode === 'payment' && (o.metadata || {}).kind === 'gift' && o.payment_status === 'paid') await giftPaid(o);
    if (o.subscription) await subOf(typeof o.subscription === 'string' ? o.subscription : o.subscription.id);
  }
}

/* Grace periods run out on their own; check every 10 minutes. */
async function tick(){
  if (!config.billing.on) return;
  await checkShares().catch(e => console.error('billing shares', e.message));
  await giftTick().catch(e => console.error('billing gifts', e.message));
  const rows = (await q(`SELECT * FROM billing_subs WHERE mode = $1 AND status = 'past_due'`, [mode()])).rows;
  for (const r of rows) await applyRow(r).catch(e => console.error('billing tick', e.message));
}

/* Before paid plans, Pro and Group Pro were free switches. When billing is turned on, those stay on as "beta"
   (shown in Beta admin) until an admin ends them, so nobody loses a group mid-beta. */
async function markBeta(){
  if (!config.billing.on) return;
  const { changes } = await d.db.withTx(async tx => {
    for (const p of await tx.find('profiles', { plan: 'pro' })) if (!p.proSource && p.kind !== 'demo') await tx.update('profiles', p.id, { proSource: 'beta' });
    for (const g of await tx.find('groups', {})) if (g.groupPro && !g.groupProSource) await tx.update('groups', g.id, { groupProSource: 'beta' });
  });
  d.broadcast(changes);
}

/* ---------- Group Pro cost splitting ----------
   The Owner turns splitting on and sets a monthly share (at least $2). Full members who opt in pay that share with
   their own card; each paid share is credited to the Owner's Stripe balance, so it comes off the Owner's next Group Pro
   bill. The Owner stays responsible for the full price. A share stops when the member leaves the group, the Owner
   turns splitting off or raises the share (members are asked to opt in again), or Group Pro ends. */
const MIN_SHARE = 2;
async function migrateShares(qq){ await qq(`CREATE TABLE IF NOT EXISTS billing_share_credits (invoice_id text PRIMARY KEY, sub_id text, gid text, from_user text, owner_user text, amount_cents integer NOT NULL, ts timestamptz NOT NULL DEFAULT now())`); }
async function sharePrice(amt){
  const c = cents(amt), lk = `pocket_share_month_${c}`;
  if (priceCache.has(lk)) return priceCache.get(lk);
  let p = ((await stripe('GET', 'prices', { lookup_keys: [lk], active: true, limit: 1 })).data || [])[0];
  if (!p){ const prod = PRODUCTS.share;
    try { await stripe('GET', 'products/' + prod.id); } catch (e){ if (e.status !== 404) throw e; await stripe('POST', 'products', { id: prod.id, name: prod.name }, { idem: 'prod-' + prod.id }); }
    p = await stripe('POST', 'prices', { product: prod.id, unit_amount: c, currency: 'usd', recurring: { interval: 'month' }, lookup_key: lk, nickname: `Group Pro share, $${(c / 100).toFixed(2)} a month` }, { idem: 'price-' + lk }); }
  priceCache.set(lk, p.id); return p.id;
}
async function groupLive(gid){ return (await q(`SELECT * FROM billing_subs WHERE gid = $1 AND kind = 'group' AND mode = $2 ORDER BY updated_at DESC`, [gid, mode()])).rows.find(r => liveRow(r, { grace: { group: 30, pro: 30 } })); }
async function shareRows(gid, live){ const s = await settings(); return (await q(`SELECT * FROM billing_subs WHERE gid = $1 AND kind = 'share' AND mode = $2`, [gid, mode()])).rows.filter(r => !live || (liveRow(r, s) && !r.cancel_at_period_end)); }
async function applyShare(r){
  if (!r || !r.gid || !r.user_id) return;
  const s = await settings(), live = liveRow(r, s) && !r.cancel_at_period_end, pid = 'u_' + r.user_id, payers = (await shareRows(r.gid, true)).length;
  const { changes } = await d.db.withTx(async tx => {
    const m = await tx.get('memberships', r.gid + '__' + pid);
    if (m){ const want = live ? { since: (m.chipIn && m.chipIn.since) || Date.now() } : null; if (JSON.stringify(m.chipIn || null) !== JSON.stringify(want)) await tx.update('memberships', m.id, { chipIn: want }); }
    const g = await tx.get('groups', r.gid); if (g && g.split && g.split.payers !== payers) await tx.update('groups', g.id, { split: Object.assign({}, g.split, { payers }) });
  });
  d.broadcast(changes);
}
async function creditOwner(r, inv){
  const g = (await q('SELECT data FROM doc_groups WHERE id = $1', [r.gid])).rows[0]; if (!g) return;
  const owner = String(g.data.ownerPid || '').replace(/^u_/, ''); if (!owner || owner === r.user_id) return;
  const amt = Math.round(Number(inv.amount_paid)); if (!(amt > 0)) return;
  if (!(await q('INSERT INTO billing_share_credits (invoice_id, sub_id, gid, from_user, owner_user, amount_cents) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING invoice_id', [inv.id, r.id, r.gid, r.user_id, owner, amt])).rows.length) return;
  const name = ((await q('SELECT display_name FROM users WHERE id = $1', [r.user_id])).rows[0] || {}).display_name || 'A member';
  try { await stripe('POST', 'customers/' + (await customerFor(owner)) + '/balance_transactions', { amount: -amt, currency: 'usd', description: `Group Pro share from ${name} for ${g.data.name}` }, { idem: 'credit-' + inv.id }); }
  catch (e){ await q('DELETE FROM billing_share_credits WHERE invoice_id = $1', [inv.id]); throw e; }
}
async function cancelShare(r, why){
  const sub = await stripe('POST', 'subscriptions/' + r.id, { cancel_at_period_end: true, metadata: { stop_reason: why || '' } });
  await applyRow(await upsertSub(sub));
}
async function splitSettings(userId, b){
  if (!config.billing.on) throw fail("Paid plans aren't switched on yet.");
  const g = await groupFor(userId, String(b.gid || '')), live = await groupLive(g.id);
  if (!live || g.groupProSource !== 'stripe') throw fail('Start Group Pro first. Then members can chip in.');
  const s = await settings(), price = Number(s.prices[priceKey(g.groupTier || live.tier || 'small', 'month')]) || 19.99;
  const on = !!b.on, share = on ? Math.round(Number(b.share) * 100) / 100 : (g.split && g.split.share) || null;
  if (on && !(share >= MIN_SHARE)) throw fail(`The share has to be at least $${MIN_SHARE} a month.`);
  if (on && share > price) throw fail(`The share can't be more than the plan's monthly price ($${price.toFixed(2)}).`);
  const prev = g.split || {}, payers = await shareRows(g.id, true);
  let stopped = 0, lowered = 0;
  for (const r of payers){
    if (!on || share > (prev.share || 0) + 1e-9){ await cancelShare(r, on ? 'share raised' : 'splitting off'); stopped++;
      await tell(r.user_id, on ? `${g.name}: the Group Pro share went up` : `${g.name} stopped splitting Group Pro`, on ? `The Owner raised the share to $${share.toFixed(2)} a month. Yours stops at the end of this period; chip in again if you'd like to.` : 'Your share stops at the end of this period. Nothing else changes.', '/#/group/' + g.id + '/members'); }
    else if (share < prev.share - 1e-9){ const sub = await stripe('GET', 'subscriptions/' + r.id); await stripe('POST', 'subscriptions/' + r.id, { items: [{ id: sub.items.data[0].id, price: await sharePrice(share) }], proration_behavior: 'none' }); lowered++;
      await tell(r.user_id, `${g.name}: your Group Pro share went down`, `From your next payment it's $${share.toFixed(2)} a month.`, '/#/group/' + g.id + '/members'); }
  }
  const { changes } = await d.db.withTx(async tx => { await tx.update('groups', g.id, { split: on ? { on: true, share, payers: payers.length - stopped, setTs: Date.now() } : { on: false, share, payers: 0 } }); });
  d.broadcast(changes);
  return { on, share, stopped, lowered };
}
async function joinSplit(userId, b){
  if (!config.billing.on) throw fail("Paid plans aren't switched on yet.");
  if (!features.isOn('billing')) throw fail('Starting new plans is paused for a moment. Try again later.');
  const gid = String(b.gid || ''), gr = (await q('SELECT data FROM doc_groups WHERE id = $1', [gid])).rows[0]; if (!gr) throw fail('Group not found.');
  const g = gr.data, m = (await q('SELECT data FROM doc_memberships WHERE id = $1', [gid + '__u_' + userId])).rows[0];
  if (!m || m.data.role === 'observer') throw fail('Full members can chip in.');
  if (g.ownerPid === 'u_' + userId) throw fail('As the Owner, you already pay for Group Pro.');
  if (!g.split || !g.split.on) throw fail("This group isn't splitting Group Pro.");
  const live = await groupLive(gid); if (!live) throw fail("This group's Group Pro isn't active.");
  if ((await shareRows(gid, true)).some(r => r.user_id === userId)) throw fail("You're already chipping in.");
  /* members never pay more, together, than the Owner's monthly cost (after any founding discount) */
  const sp = await settings(), tierPrice = Number(sp.prices[priceKey(live.tier || 'small', live.billing_interval)]) || 0;
  const cost = (live.billing_interval === 'year' ? tierPrice / 12 : tierPrice) * (live.founding ? 0.5 : 1), payers = (await shareRows(gid, true)).length;
  if ((payers + 1) * g.split.share > cost + 1e-6) throw fail('Members already cover the full cost of Group Pro, so no more shares are needed right now.');
  const customer = await customerFor(userId), price = await sharePrice(g.split.share), meta = { user_id: userId, kind: 'share', gid };
  const trialEnd = live.status === 'trialing' && live.trial_end && new Date(live.trial_end).getTime() > Date.now() + 3 * 86400000 ? Math.floor(new Date(live.trial_end).getTime() / 1000) : undefined;
  const back = '#/group/' + gid + '/members';
  const session = await stripe('POST', 'checkout/sessions', { mode: 'subscription', customer, client_reference_id: userId, line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: meta, trial_end: trialEnd }, metadata: meta, success_url: config.appUrl + '/?billing=done&s={CHECKOUT_SESSION_ID}' + back, cancel_url: config.appUrl + '/?billing=cancel' + back });
  return { url: session.url };
}
async function leaveSplit(userId, b){
  const rows = (await shareRows(String(b.gid || ''), true)).filter(r => r.user_id === userId); if (!rows.length) throw fail("You aren't chipping in for this group.");
  for (const r of rows) await cancelShare(r, 'member stopped');
  return { ok: true };
}
async function splitInfo(userId, gid){
  const g = (await q('SELECT data FROM doc_groups WHERE id = $1', [gid])).rows[0]; if (!g) throw fail('Group not found.');
  const owner = g.data.ownerPid === 'u_' + userId, rows = await shareRows(gid, false), s = await settings();
  const mineRow = rows.find(r => r.user_id === userId && liveRow(r, s));
  const out = { split: g.data.split || { on: false }, mine: mineRow ? { periodEnd: mineRow.period_end, stopping: mineRow.cancel_at_period_end } : null, min: MIN_SHARE };
  if (owner){
    const names = new Map((await q(`SELECT id, display_name FROM users WHERE id = ANY($1)`, [rows.map(r => r.user_id)])).rows.map(r => [r.id, r.display_name]));
    out.payers = rows.filter(r => liveRow(r, s)).map(r => ({ name: names.get(r.user_id) || 'Member', stopping: r.cancel_at_period_end, status: r.status }));
    out.credited = Number((await q(`SELECT coalesce(sum(amount_cents), 0)::int AS c FROM billing_share_credits WHERE gid = $1 AND ts > now() - interval '31 days'`, [gid])).rows[0].c) / 100;
  }
  return out;
}
/* Every 10 minutes: shares stop for people who left, and everywhere Group Pro or splitting has ended. */
async function checkShares(){
  const s = await settings();
  for (const r of (await q(`SELECT * FROM billing_subs WHERE kind = 'share' AND mode = $1 AND NOT cancel_at_period_end AND status IN ('active', 'trialing', 'past_due')`, [mode()])).rows){
    if (!liveRow(r, s)) continue;
    const g = (await q('SELECT data FROM doc_groups WHERE id = $1', [r.gid])).rows[0], m = (await q('SELECT data FROM doc_memberships WHERE id = $1', [r.gid + '__u_' + r.user_id])).rows[0];
    const why = !g ? 'group deleted' : !m || m.data.role === 'observer' ? 'left the group' : !(g.data.split && g.data.split.on) ? 'splitting off' : !(await groupLive(r.gid)) ? 'group pro ended' : g.data.ownerPid === 'u_' + r.user_id ? 'now the owner' : null;
    if (why) await cancelShare(r, why).catch(e => console.error('share stop', e.message));
  }
}

/* ---------- #165 gift Pro ----------
   A member buys 3, 6 or 12 months of Pro as a one-time payment and gets a code to give. The person who redeems it
   gets Pro for that long (no card needed); if they already pay for Pro, the gift's value comes off their next bills.
   Codes don't expire. Gift purchases are one-time payments, not subscriptions. */
const GIFT_MONTHS = [3, 6, 12];
async function giftPrice(months){ const s = await settings(); return months === 12 ? cents(s.prices.proYear) : cents(s.prices.proMonth * months); }
const giftCode = () => 'GIFT-' + require('crypto').randomBytes(5).toString('hex').toUpperCase();
async function buyGift(userId, b){
  if (!config.billing.on) throw fail("Paid plans aren't switched on yet.");
  if (!features.isOn('billing')) throw fail('Payments are paused for a moment. Try again later.');
  const months = Number(b.months); if (!GIFT_MONTHS.includes(months)) throw fail('Pick 3, 6 or 12 months.');
  const amt = await giftPrice(months), customer = await customerFor(userId);
  const meta = { kind: 'gift', user_id: userId, months: String(months), to_name: String(b.toName || '').slice(0, 60), note: String(b.note || '').slice(0, 200) };
  const session = await stripe('POST', 'checkout/sessions', { mode: 'payment', customer, client_reference_id: userId, line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: amt, product_data: { name: `Pocket Investing Pro, ${months} months (gift)` } } }],
    metadata: meta, payment_intent_data: { metadata: meta }, success_url: config.appUrl + '/?billing=gift#/billing', cancel_url: config.appUrl + '/?billing=cancel#/billing' });
  return { url: session.url };
}
async function giftPaid(o){
  const m = o.metadata || {}, months = Number(m.months); if (!GIFT_MONTHS.includes(months) || !m.user_id) return;
  const code = giftCode();
  const r = await q(`INSERT INTO billing_gifts (code, mode, session_id, buyer_user, months, amount_cents, to_name, note) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (session_id) DO NOTHING RETURNING code`,
    [code, mode(), o.id, m.user_id, months, Number(o.amount_total) || await giftPrice(months), m.to_name || null, m.note || null]);
  if (r.rows.length) await tell(m.user_id, 'Your Pro gift is ready', `Share the code ${code} or its link. It's good for ${months} months of Pro.`, '/#/billing',
    [`Thanks! Your gift of ${months} months of Pocket Investing Pro is ready.`, `Gift code: ${code}`, `Or share this link: ${config.appUrl}/#/gift/${code}`, 'Codes don\u2019t expire. You can see it any time under Profile, Plan.']);
}
async function gifts(userId){
  return (await q(`SELECT code, months, to_name, created_at, redeemed_at FROM billing_gifts WHERE buyer_user = $1 AND mode = $2 ORDER BY created_at DESC`, [userId, mode()])).rows
    .map(r => ({ code: r.code, months: r.months, toName: r.to_name, created: r.created_at, redeemed: !!r.redeemed_at, link: config.appUrl + '/#/gift/' + r.code }));
}
async function giftInfo(code){ const r = (await q(`SELECT g.months, g.redeemed_at, u.display_name FROM billing_gifts g LEFT JOIN users u ON u.id = g.buyer_user WHERE g.code = $1`, [String(code || '').toUpperCase().trim()])).rows[0];
  return r ? { months: r.months, from: r.display_name || 'A Pocket member', redeemed: !!r.redeemed_at } : null; }
async function redeemGift(userId, b){
  const code = String(b.code || '').toUpperCase().trim(), g = (await q('SELECT * FROM billing_gifts WHERE code = $1', [code])).rows[0];
  if (!g) throw fail("That gift code isn't valid. Check it and try again.");
  if (g.redeemed_at) throw fail('That gift code has already been used.');
  if (g.buyer_user === userId) throw fail('This is a gift you bought. Share it with someone else.');
  const pid = 'u_' + userId, s = await settings(), proSub = (await liveSubs(userId, 'pro'))[0];
  let as;
  if (proSub){
    /* already paying: the gift's value comes off the next bills */
    await stripe('POST', 'customers/' + (await customerFor(userId)) + '/balance_transactions', { amount: -g.amount_cents, currency: 'usd', description: `Pro gift ${code} (${g.months} months)` }, { idem: 'giftcredit-' + code });
    as = 'credit';
  } else {
    const { changes } = await d.db.withTx(async tx => {
      const p = await tx.get('profiles', pid); if (!p) throw fail('Set up your profile first.');
      if (p.plan === 'pro' && ['comp', 'beta'].includes(p.proSource)) throw fail('You already have Pro at no charge. Keep the code and redeem it when that ends.');
      const from = p.proSource === 'gift' && p.proUntil > Date.now() ? p.proUntil : Date.now(), until = new Date(from); until.setUTCMonth(until.getUTCMonth() + g.months);
      await tx.update('profiles', pid, { plan: 'pro', proSource: 'gift', proUntil: until.getTime(), proSince: p.plan === 'pro' ? p.proSince || Date.now() : Date.now() });
    });
    d.broadcast(changes); as = 'pro';
  }
  const done = await q(`UPDATE billing_gifts SET redeemed_by = $2, redeemed_at = now(), redeemed_as = $3 WHERE code = $1 AND redeemed_at IS NULL RETURNING code`, [code, userId, as]);
  if (!done.rows.length) throw fail('That gift code has already been used.');
  const who = ((await q('SELECT display_name FROM users WHERE id = $1', [userId])).rows[0] || {}).display_name || 'Someone';
  await tell(g.buyer_user, 'Your Pro gift was redeemed', `${who} redeemed your gift of ${g.months} months of Pro.`, '/#/billing');
  return { as, months: g.months, credit: as === 'credit' ? g.amount_cents / 100 : null };
}
/* Gift Pro ends on its date (every 10 minutes, with the other billing checks). */
async function giftTick(){
  const { changes } = await d.db.withTx(async tx => {
    for (const p of await tx.find('profiles', { proSource: 'gift' })) if (p.plan === 'pro' && p.proUntil && p.proUntil < Date.now()){ await d.logic.dropPro(tx, p.id); await tx.update('profiles', p.id, { proSource: null, proEndedTs: Date.now() }); }
  });
  d.broadcast(changes);
}

/* ---------- admin ---------- */
async function adminView(){
  const s = await settings(), on = config.billing.on;
  const rows = on ? (await q(`SELECT b.*, u.username, g.data->>'name' AS group_name FROM billing_subs b LEFT JOIN users u ON u.id = b.user_id LEFT JOIN doc_groups g ON g.id = b.gid WHERE b.mode = $1 ORDER BY b.updated_at DESC LIMIT 200`, [mode()])).rows : [];
  const last = on ? (await q(`SELECT type, ok, note, ts FROM billing_events ORDER BY ts DESC LIMIT 12`)).rows : [];
  const prof = (await q(`SELECT data->>'proSource' AS src, count(*)::int n FROM doc_profiles WHERE data->>'plan' = 'pro' AND coalesce(data->>'kind', '') <> 'demo' GROUP BY 1`)).rows;
  const grp = (await q(`SELECT data->>'groupProSource' AS src, count(*)::int n FROM doc_groups WHERE (data->>'groupPro')::boolean GROUP BY 1`)).rows;
  const P = Object.fromEntries(s.prices ? Object.entries(s.prices) : []);
  const liveR = rows.filter(r => r.kind !== 'share' && liveRow(r, s));
  const mrr = liveR.filter(r => r.status === 'active' || r.status === 'past_due').reduce((t, r) => t + (r.billing_interval === 'year' ? Number(P[priceKey(r.kind === 'group' ? r.tier : 'pro', 'year')]) / 12 : Number(P[priceKey(r.kind === 'group' ? r.tier : 'pro', 'month')])) * (r.founding ? 0.5 : 1), 0);
  return { configured: on, mode: on ? mode() : null, webhookSecret: !!config.billing.webhookSecret, webhookUrl: config.appUrl + '/api/stripe/webhook', paused: !features.isOn('billing'), settings: s, tiers: TIERS,
    counts: { pro: liveR.filter(r => r.kind === 'pro' && r.status !== 'trialing').length, proTrials: liveR.filter(r => r.kind === 'pro' && r.status === 'trialing').length,
      group: liveR.filter(r => r.kind === 'group' && r.status !== 'trialing').length, groupTrials: liveR.filter(r => r.kind === 'group' && r.status === 'trialing').length, pastDue: rows.filter(r => r.status === 'past_due').length, mrr: Math.round(mrr * 100) / 100 },
    sources: { pro: Object.fromEntries(prof.map(r => [r.src || 'none', r.n])), group: Object.fromEntries(grp.map(r => [r.src || 'none', r.n])) },
    subs: rows.map(r => ({ id: r.id, username: r.username, kind: r.kind, group: r.group_name, tier: r.tier, interval: r.billing_interval, status: r.status, live: liveRow(r, s), founding: r.founding, trialEnd: r.trial_end, periodEnd: r.period_end, cancel: r.cancel_at_period_end, graceUntil: graceUntil(r, s), updated: r.updated_at })),
    events: last };
}
async function saveSettings(b){
  const s = await settings(), num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };
  const prices = Object.assign({}, s.prices);
  for (const k of Object.keys(DEFAULTS.prices)) if (b.prices && b.prices[k] != null){ const v = num(b.prices[k], 0.5, 10000); if (v == null) throw fail('Prices must be numbers.'); prices[k] = Math.round(v * 100) / 100; }
  const date = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null;
  const next = { prices, trialDays: b.trialDays != null ? Math.round(num(b.trialDays, 0, 60) || 0) : s.trialDays,
    grace: { pro: b.grace && b.grace.pro != null ? Math.round(num(b.grace.pro, 0, 30) || 0) : s.grace.pro, group: b.grace && b.grace.group != null ? Math.round(num(b.grace.group, 0, 30) || 0) : s.grace.group },
    founding: b.founding ? { on: !!b.founding.on, ends: date(b.founding.ends), joinedBefore: date(b.founding.joinedBefore) } : s.founding };
  await d.setSetting('billing', next);
  return next;
}
/* Free Pro or Group Pro given by an admin (for testers, partners or leaders), or the end of beta plans. */
async function comp(b){
  if (b.gid){
    const { changes } = await d.db.withTx(async tx => { const g = await tx.get('groups', String(b.gid)); if (!g) throw fail('Group not found.');
      if (b.on) await tx.update('groups', g.id, { groupPro: true, groupProSource: 'comp', groupTier: TIERS[b.tier] ? b.tier : 'community' });
      else if (g.groupProSource !== 'stripe') await tx.update('groups', g.id, { groupPro: false, groupProSource: null }); });
    d.broadcast(changes); return;
  }
  const u = (await q('SELECT id FROM users WHERE lower(username) = $1', [String(b.username || '').toLowerCase().replace(/^@/, '')])).rows[0]; if (!u) throw fail('No member with that username.');
  const pid = 'u_' + u.id;
  const { changes } = await d.db.withTx(async tx => { const p = await tx.get('profiles', pid); if (!p) throw fail('That member has no profile yet.');
    if (b.on){ if (p.proSource !== 'stripe') await tx.update('profiles', pid, { plan: 'pro', proSource: 'comp', proSince: Date.now() }); }
    else if (p.proSource === 'comp' || p.proSource === 'beta'){ await d.logic.dropPro(tx, pid); await tx.update('profiles', pid, { proSource: null }); } });
  d.broadcast(changes);
}
async function endBeta(kind){
  const { changes } = await d.db.withTx(async tx => {
    let n = 0;
    if (kind === 'group'){ for (const g of await tx.find('groups', { groupProSource: 'beta' })){ await tx.update('groups', g.id, { groupPro: false, groupProSource: null, groupProEndedTs: Date.now() }); n++; } }
    else for (const p of await tx.find('profiles', { proSource: 'beta' })){ await d.logic.dropPro(tx, p.id); await tx.update('profiles', p.id, { proSource: null, proEndedTs: Date.now() }); n++; }
    return n;
  });
  d.broadcast(changes);
}

function mount(app, deps){
  d = deps;
  const { wrap, ok, bad, needUser, needAdmin } = deps;
  app.get('/api/billing/me', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; ok(res, await mine(u.id)); }));
  app.post('/api/billing/start', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; if (u.acting_admin) return bad(res, "Plans can't be started while acting as a test account.");
    try { ok(res, await start(u.id, req.body || {})); } catch (e){ if (e.userFacing) throw e; console.error('billing start', e.message); bad(res, "We couldn't reach our payment provider. Try again in a minute."); } }));
  app.post('/api/billing/change', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return;
    try { ok(res, await change(u.id, req.body || {})); } catch (e){ if (e.userFacing) throw e; console.error('billing change', e.message); bad(res, "We couldn't change the plan right now. Try again in a minute."); } }));
  app.post('/api/billing/portal', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return;
    try { ok(res, await portal(u.id, req.body || {})); } catch (e){ if (e.userFacing) throw e; console.error('billing portal', e.message); bad(res, "We couldn't open the billing page right now. Try again in a minute."); } }));
  app.post('/api/billing/gift', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; if (u.acting_admin) return bad(res, "Gifts can't be bought while acting as a test account."); ok(res, await buyGift(u.id, req.body || {})); }));
  app.get('/api/billing/gifts', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; ok(res, { gifts: config.billing.on ? await gifts(u.id) : [], prices: Object.fromEntries(await Promise.all(GIFT_MONTHS.map(async m => [m, (await giftPrice(m)) / 100]))) }); }));
  app.get('/api/billing/gift/:code', wrap(async (req, res) => { const g = await giftInfo(req.params.code); if (!g) return bad(res, "That gift code isn't valid.", 404); ok(res, g); }));
  app.post('/api/billing/gift/redeem', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; ok(res, await redeemGift(u.id, req.body || {})); }));
  app.get('/api/billing/split/:gid', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; ok(res, await splitInfo(u.id, String(req.params.gid))); }));
  app.post('/api/billing/split', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; ok(res, await splitSettings(u.id, req.body || {})); }));
  app.post('/api/billing/split/join', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; if (u.acting_admin) return bad(res, "Plans can't be started while acting as a test account."); ok(res, await joinSplit(u.id, req.body || {})); }));
  app.post('/api/billing/split/leave', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return; ok(res, await leaveSplit(u.id, req.body || {})); }));
  app.post('/api/billing/sync', wrap(async (req, res) => { const u = await needUser(req, res); if (!u) return;
    try { ok(res, await sync(u.id)); } catch (e){ console.error('billing sync', e.message); ok(res, await mine(u.id)); } }));
  app.get('/api/admin/billing', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; ok(res, await adminView()); }));
  app.post('/api/admin/billing/settings', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; ok(res, { settings: await saveSettings(req.body || {}) }); }));
  app.post('/api/admin/billing/comp', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; await comp(req.body || {}); ok(res); }));
  app.post('/api/admin/billing/end-beta', wrap(async (req, res) => { const a = await needAdmin(req, res); if (!a) return; if (!(await deps.adminStepUp(req, res, a))) return; await endBeta(req.body.kind === 'group' ? 'group' : 'pro'); ok(res); }));
  app.post('/api/admin/billing/test', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return;
    try { ok(res, await testTool(String(req.body.op || ''), req.body.id)); } catch (e){ if (e.userFacing) throw e; console.error('billing test', e.message); bad(res, 'Stripe said: ' + e.message); } }));
  app.post('/api/admin/billing/tick', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; await tick(); ok(res); }));
  app.post('/api/admin/billing/sync-sub', wrap(async (req, res) => { if (!(await needAdmin(req, res))) return; if (!config.billing.on) return bad(res, 'Billing is off.');
    await applyRow(await upsertSub(await stripe('GET', 'subscriptions/' + String(req.body.id || '').replace(/[^A-Za-z0-9_]/g, '')))); ok(res); }));
}
/* Item 215: test-mode tools so every billing path can be tried without real money. Refused with live keys. */
async function testTool(op, subId){
  if (!config.billing.on || mode() !== 'test') throw fail('Test tools only work with Stripe test keys.');
  const r = (await q('SELECT * FROM billing_subs WHERE id = $1 AND mode = $2', [String(subId || ''), 'test'])).rows[0]; if (!r) throw fail('Subscription not found.');
  const card = async pm => {
    const att = await stripe('POST', `payment_methods/${pm}/attach`, { customer: r.customer_id });
    await stripe('POST', 'customers/' + r.customer_id, { invoice_settings: { default_payment_method: att.id } });
    await stripe('POST', 'subscriptions/' + r.id, { default_payment_method: att.id });
  };
  let note = '';
  if (op === 'card'){ await card('pm_card_visa'); note = 'Added a working test card (Visa 4242).'; }
  else if (op === 'failcard'){ await card('pm_card_chargeCustomerFail'); note = 'The next payment will fail. Use End trial now or Renew now to try it.'; }
  else if (op === 'endtrial'){ if (r.status !== 'trialing') throw fail('That subscription is not in a trial.'); await stripe('POST', 'subscriptions/' + r.id, { trial_end: 'now', proration_behavior: 'none' }); note = 'Trial ended.'; }
  else if (op === 'renew'){ if (r.status === 'trialing') await stripe('POST', 'subscriptions/' + r.id, { trial_end: 'now', proration_behavior: 'none' });
    else await stripe('POST', 'subscriptions/' + r.id, { billing_cycle_anchor: 'now', proration_behavior: 'none' }); note = 'Billed the next period now.'; }
  else throw fail('Unknown test tool.');
  /* Stripe sends webhooks for what happened; read the result right away too. */
  const row = await upsertSub(await stripe('GET', 'subscriptions/' + r.id));
  if (op === 'endtrial' || op === 'renew'){
    const inv = ((await stripe('GET', 'invoices', { subscription: r.id, limit: 1 }).catch(() => ({ data: [] }))).data || [])[0];
    if (inv && inv.status === 'paid' && Number(inv.amount_paid) > 0) await q('UPDATE billing_subs SET paid_once = true, failed_at = NULL WHERE id = $1', [r.id]);
    else if (inv && inv.status === 'open' && inv.attempted) await q('UPDATE billing_subs SET failed_at = COALESCE(failed_at, now()) WHERE id = $1', [r.id]);
  }
  await applyRow((await q('SELECT * FROM billing_subs WHERE id = $1', [r.id])).rows[0] || row);
  const now = (await q('SELECT status FROM billing_subs WHERE id = $1', [r.id])).rows[0];
  return { note, status: now && now.status };
}
function start_(deps){ setInterval(() => tick().catch(e => console.error('billing tick', e.message)), 10 * 60000); markBeta().catch(e => console.error('billing beta', e.message)); }

module.exports = { migrate, mount, start: start_, webhook, publicInfo, TIERS, DEFAULTS, verify, form, liveRow, _test: { settings, upsertSub } };
