/* Item 183: one list of notification categories. Each member picks Push, Email, Both or Off per category
   (some categories can't be turned off, only moved between push and email). Used by the server and mirrored
   in the app's settings screen. Older settings (separate push switches and email switches) still work. */
const CATS = {
  mentions:  { label: 'Mentions and replies', options: ['push', 'email', 'both', 'off'], dflt: 'both', push: 'mentions', email: 'mentions' },
  chat:      { label: 'Posts in my groups', options: ['push', 'email', 'both', 'off'], dflt: 'push', push: 'chat', email: 'chat' },
  follows:   { label: 'Trades by investors I follow', options: ['push', 'email', 'both', 'off'], dflt: 'push', push: 'follows', email: 'follows' },
  votes:     { label: 'Group votes, proposals and meetings', options: ['push', 'email', 'both', 'off'], dflt: 'both', push: 'votes', email: 'votes' },
  approvals: { label: 'Copy requests', options: ['push', 'email', 'both'], dflt: 'both', push: 'approvals', email: 'approvals' },
  social:    { label: 'Followers, copiers and join requests', options: ['push', 'email', 'both', 'off'], dflt: 'push', push: 'social', email: 'social' },
  alerts:    { label: 'Price alerts', options: ['push', 'email', 'both', 'off'], dflt: 'both', push: 'alerts', email: 'alerts' },
  news:      { label: 'News on stocks I own or watch', options: ['push', 'off'], dflt: 'off', push: 'news' },
  reminders: { label: 'Earnings reminders and insider trades (Pro)', options: ['push', 'email', 'both', 'off'], dflt: 'push', push: 'reminders', email: 'reminders' },
  digest:    { label: 'News digest on my holdings (Pro)', options: ['push', 'email', 'both', 'off'], dflt: 'email', push: 'digest', email: 'digest' },
  recap:     { label: 'Weekly recaps', options: ['push', 'email', 'both', 'off'], dflt: 'email', push: 'weeklyRecap', email: 'recap' },
  support:   { label: 'Replies to support requests', options: ['push', 'email', 'both'], dflt: 'both', push: 'support', email: 'support' },
  product:   { label: 'Pocket news and partner offers', options: ['email', 'off'], dflt: 'off', email: 'product' },
  setup:     { label: 'Account setup reminders', options: ['email', 'off'], dflt: 'email', email: 'setup' },
  account:   { label: 'Orders, deposits, security, billing and statements', options: ['push', 'email', 'both'], dflt: 'both', push: 'account', email: 'account' }
};
/* Push "kinds" used around the server, mapped to a category. */
const KIND_CAT = { reminders: 'reminders', digest: 'digest', chat: 'chat', follows: 'follows', approvals: 'approvals', votes: 'votes', social: 'social', mentions: 'mentions', alerts: 'alerts', news: 'news', recap: 'recap', weeklyRecap: 'recap',
  support: 'support', setup: 'setup', account: 'account', orders: 'account', billing: 'account', product: 'product' };
const NEVER_OFF = ['approvals', 'account', 'support'];

/* The member's choice for every category. notif = profile.notif, emailPrefs = users.email_prefs (may be null). */
function chOf(notif, emailPrefs){
  const n = notif || {}, e = emailPrefs || {}, saved = n.ch || {};
  const legacy = !n.ch && (Object.keys(n).some(k => ['approvals', 'votes', 'social', 'news', 'weeklyRecap'].includes(k)) || Object.keys(e).length > 0);
  const out = {};
  for (const [k, c] of Object.entries(CATS)){
    if (c.options.includes(saved[k])){ out[k] = saved[k]; continue; }
    /* new categories (not in the older settings) start at their default */
    if (!legacy || (!(c.push && c.push in n) && !(c.email && c.email in e))){ out[k] = c.dflt; continue; }
    const p = c.push ? (c.push === 'news' ? n.news === true : n[c.push] !== false) : false;
    const m = c.email ? (c.email === 'product' ? e.product === true : e[c.email] !== false) : false;
    let v = p && m ? 'both' : p ? 'push' : m ? 'email' : 'off';
    if (!c.options.includes(v)){
      if (v === 'both') v = c.options.includes('push') ? 'push' : 'email';
      else if (v !== 'off' && c.options.includes('off')) v = 'off';
      else v = c.dflt;
    }
    out[k] = v;
  }
  return out;
}
const wantsPush = (ch, cat) => ['push', 'both'].includes(ch[cat]);
const wantsEmail = (ch, cat) => ['email', 'both'].includes(ch[cat]);
/* Per-group choice: 'all' (default), 'email' (email only) or 'mute'. Older settings kept a list of muted groups. */
function groupMode(notif, gid){
  const n = notif || {}; if (!gid) return 'all';
  const m = (n.groupMode || {})[gid]; if (['all', 'email', 'mute'].includes(m)) return m;
  return (n.mutedGroups || []).includes(gid) ? 'mute' : 'all';
}
function clean(ch){
  const out = {};
  for (const [k, c] of Object.entries(CATS)) out[k] = c.options.includes(ch && ch[k]) ? ch[k] : c.dflt;
  return out;
}
module.exports = { CATS, KIND_CAT, NEVER_OFF, chOf, wantsPush, wantsEmail, groupMode, clean };
