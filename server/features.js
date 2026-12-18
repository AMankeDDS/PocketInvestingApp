/* Item 196: guardrails shared by every feature.
   - Feature switches: each site (demo, practice, real money) keeps its own on/off list in its own database,
     so a feature can be paused on one site without a new build.
   - Disclosures: one place for the short notices shown around the app. Admin can reword them; the
     defaults below are used until then.
   - Records: how long notification and content logs are kept. */
const FEATURES = [
  { key: 'copyInvestors', label: 'Copying investors', hint: 'Copy an investor or a portfolio. Groups keep working.' },
  { key: 'groupCreate', label: 'Creating new groups', hint: 'Existing groups keep working.' },
  { key: 'linkedBrokerages', label: 'Linking other brokerages', hint: 'Connecting accounts through SnapTrade. Accounts already linked stay visible.' },
  { key: 'linkedTrading', label: 'Trading in linked accounts', hint: 'Orders placed in accounts at other brokerages.' },
  { key: 'mentions', label: '@mentions', hint: 'Mentioning members in posts, comments, proposals and agendas.' },
  { key: 'news', label: 'Stock news', hint: 'News on stock pages and news alerts.' },
  { key: 'billing', label: 'Starting paid plans', hint: 'New trials and checkouts. Current subscriptions keep working.' },
  /* Item 167: newer features can be On, Off, or "Pro early access" (on for Pro members only) */
  { key: 'leagues', label: 'Leagues', hint: 'Practice-money leagues among friends.', early: true },
  { key: 'challenges', label: 'Group challenges', hint: 'Practice-money challenges between groups.', early: true },
  { key: 'famous', label: 'Famous portfolios', hint: '13F filings on Explore and trying a mix.', early: true },
  { key: 'journal', label: 'Trade journal', hint: 'Private notes on trades.', early: true },
  { key: 'strategies', label: 'Extra practice portfolios', hint: 'Pro: test strategies side by side.', early: true },
  { key: 'moneyTools', label: 'Money tools', hint: 'Analysis across accounts, dividend income, tax lots and gains, wash-sale warnings.', early: true },
  /* Batch 6 */
  { key: 'autoInvest', label: 'Auto-invest and rebalancing', hint: 'Scheduled buys and target-mix rebalancing that place orders for members. Off until the lawyer review is done; turn on to test.', early: true, dflt: false },
  /* Item 219 */
  { key: 'extHours', label: 'Extended hours and overnight trading', hint: 'Limit orders in pre-market, after hours and the overnight session (23/5) in a member\'s own Alpaca account. Copied and group trades stay in regular hours.', early: true, dflt: false },
  { key: 'predictions', label: 'Predictions', hint: 'Members post price calls that Pocket scores.', early: true },
  { key: 'household', label: 'Household view', hint: 'Two members see their accounts together.', early: true },
  { key: 'vault', label: 'Group document vault', hint: 'Folders and files for each group, and draft templates.', early: true },
  { key: 'partners', label: 'Partner brokerage cards', hint: 'Cards that link to partner brokerages. Add partners under Partner brokerages, further down this page.' }
];
const DISCLOSURES = {
  notAdvice: { label: 'Not advice', text: "Pocket Investing provides information and tools, not investment advice. Nothing here is a recommendation to buy or sell." },
  risk: { label: 'Investing risk', text: 'Investing involves risk, including loss of principal.' },
  pastResults: { label: 'Past results', text: "Past results aren't a guarantee of future results." },
  copying: { label: 'Copying trades', text: "Copying a trade doesn't guarantee the same price or result." },
  practice: { label: 'Practice money', text: "Practice results don't reflect real trading." },
  notBroker: { label: 'Not a broker', text: 'Pocket Investing, Inc. is not a broker-dealer. Trades in linked accounts are placed with, and held by, your brokerage.' },
  linkedTrading: { label: 'Linked accounts', text: 'Which accounts can trade depends on your brokerage. Some brokerages only allow viewing.' },
  extHours: { label: 'Extended hours', text: 'Trading outside regular hours carries extra risks: fewer buyers and sellers, wider gaps between bid and ask prices, and bigger price swings. Your order may fill only partly, or not at all.' },
  billing: { label: 'Paid plans', text: 'Cancel any time from Profile. Your plan stays on until the end of the period you paid for.' }
};
const RETENTION = { notifDays: 400, contentYears: 3 };

function create(getSetting, setSetting){
  let flags = {}, words = {}, retention = Object.assign({}, RETENTION), loaded = false;
  async function load(){
    flags = (await getSetting('features', {})) || {};
    words = (await getSetting('disclosures', {})) || {};
    retention = Object.assign({}, RETENTION, (await getSetting('retention', {})) || {});
    loaded = true;
  }
const dflt = key => { const f = FEATURES.find(x => x.key === key); return !(f && f.dflt === false); };
  const raw = key => flags[key] === undefined ? dflt(key) : flags[key];
  const on = key => !loaded ? dflt(key) : raw(key) !== false;
  const state = key => !loaded ? dflt(key) : raw(key) === 'pro' ? 'pro' : raw(key) !== false;
  const allowed = (key, pro) => { const v = state(key); return v === true || (v === 'pro' && !!pro); };
  const text = key => (words[key] && words[key].trim()) || (DISCLOSURES[key] ? DISCLOSURES[key].text : '');
  const all = () => Object.fromEntries(FEATURES.map(f => [f.key, state(f.key)]));
  const disclosures = () => Object.fromEntries(Object.keys(DISCLOSURES).map(k => [k, text(k)]));
  async function setFlag(key, value){ if (!FEATURES.some(f => f.key === key)) throw Object.assign(new Error('Unknown feature.'), { userFacing: true }); const f = FEATURES.find(x => x.key === key); flags = Object.assign({}, flags, { [key]: value === 'pro' && f.early ? 'pro' : !!value }); await setSetting('features', flags); }
  async function setText(key, value){ if (!DISCLOSURES[key]) throw Object.assign(new Error('Unknown disclosure.'), { userFacing: true });
    const v = String(value || '').trim().slice(0, 400); words = Object.assign({}, words); if (!v || v === DISCLOSURES[key].text) delete words[key]; else words[key] = v; await setSetting('disclosures', words); }
  async function setRetention(o){ const n = (v, lo, hi, d) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
    retention = { notifDays: n(o.notifDays, 30, 3650, retention.notifDays), contentYears: n(o.contentYears, 1, 10, retention.contentYears) }; await setSetting('retention', retention); }
  const admin = () => ({ features: FEATURES.map(f => Object.assign({}, f, { on: state(f.key) !== false, state: state(f.key) })),
    disclosures: Object.entries(DISCLOSURES).map(([k, d]) => ({ key: k, label: d.label, text: text(k), standard: d.text, changed: !!words[k] })), retention });
  return { load, on, state, allowed, text, all, disclosures, setFlag, setText, setRetention, admin, get retention(){ return retention; } };
}

/* For server code that only needs a quick check (logic.js runs inside transactions without the settings helpers). */
let shared = null;
const use = f => { shared = f; };
const isOn = key => !shared || shared.on(key);
const allowed = (key, pro) => !shared || shared.allowed(key, pro);
const stateOf = key => !shared ? true : shared.state(key);
const say = key => shared ? shared.text(key) : (DISCLOSURES[key] || {}).text || '';

module.exports = { FEATURES, DISCLOSURES, RETENTION, create, use, isOn, allowed, stateOf, say };
