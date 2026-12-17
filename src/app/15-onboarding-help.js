/* Onboarding, the getting-started checklist, Help and legal pages. */

/* ---------- help ---------- */
function vHelp(){
  const Q = [
    [Store.site.realMoney ? 'Where is my money held?' : 'Is this practice money?', Store.site.realMoney ? (isTestBroker() ? 'This is the test environment: accounts, deposits and trades are simulated by the brokerage and no money moves. On the live site, your account is held at our brokerage partner, Alpaca Securities LLC, member FINRA/SIPC.' : 'At our brokerage partner, Alpaca Securities LLC, member FINRA/SIPC, in an account in your name. Pocket never holds your money. Every trade and transfer you approve happens in that account, and you can download statements and tax documents any time.') : 'Yes. Pocket Practice uses practice money, so you can try everything with nothing at risk. Your own account is opened with one of our brokerage partners.'],
    ['Will anyone trade in my account?', "No. When someone you copy or your group's Lead Trader trades, you get a request sized to your account. Nothing happens until you approve it."],
    ['How do groups work?', 'Groups have roles, proposals and votes. Join one from Groups, or start your own from a template. Members approve each copied trade; a pooled club trades its shared account only by member vote.'],
    ['What are club books and statements?', 'Clubs can track dues, withdrawals and valuations with unit values, run meetings, and send members monthly statements. Find them on the Club books tab of a group, and your statements in Profile, Statements.'],
    ['Is there an app?', 'Pocket works in your phone\'s browser. Add it to your Home Screen and it opens full screen, with notifications for approvals and alerts. iPhone and Android apps are coming soon.'],
    ['Can I use my existing brokerage account?', Store.site.linkedBrokerages ? 'Yes. Link accounts at other brokerages from Portfolio to see them in one place. You sign in with your broker on their own page, so Pocket never sees your brokerage password.' + (Store.site.alpacaConnect ? ' If your account is at Alpaca, you can connect it and trade from Pocket.' : '') : Store.site.alpacaConnect ? 'Yes, if it is at Alpaca: connect it from Portfolio. Pocket never sees your Alpaca password, and your money stays at Alpaca.' : 'Not on this site. Practice accounts use simulated money.'],
    ['How do I protect my account?', 'Turn on two-step sign-in in your Profile. It adds a code from an authenticator app when you sign in, and it is required for club officers and for withdrawals.'],
    ['I found a problem or have an idea', 'Use the Feedback button on any screen. It sends your note straight to the Pocket team, with the page you were on.']
  ];
  return `<div class="pagehead"><div><h1>Help</h1><p class="muted">Quick answers. The full help guide has step-by-step topics.</p></div></div>
  <a class="panel" href="#/glossary" style="display:flex;gap:12px;align-items:center;padding:14px 18px;margin-bottom:16px;color:var(--text)"><div class="grow"><b>Investing terms</b><div class="small muted">Plain-English meanings for P/E, dividend yield, limit orders and more</div></div><span class="muted" aria-hidden="true">›</span></a>
    <div class="list">${Q.map(([q, a]) => `<details class="row" style="display:block"><summary style="cursor:pointer;font-weight:600">${esc(q)}</summary><p class="muted" style="margin:8px 0 0">${esc(a)}</p></details>`).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><a class="btn sm" href="/site/help/" target="_blank" rel="noopener">Full help guide</a><a class="btn sm ghost" href="/site/help/clubs.html" target="_blank" rel="noopener">Club officer handbook</a>${Store.site.realMoney ? '<a class="btn sm ghost" href="https://app.pocketinvesting.com" target="_blank" rel="noopener">Pocket Practice</a>' : ''}<button class="btn sm ghost" data-act="walkthrough">Take the tour again</button><a class="btn sm ghost" href="#/badges">Badges</a><a class="btn sm ghost" href="/site/guidelines.html" target="_blank">Community guidelines</a><a class="btn sm ghost" href="/status" target="_blank">Status</a></div>
    ${mySupportSection()}
    <p class="hint" style="margin-top:18px">Pocket Investing, Inc.${(Store.site.company || {}).address ? ' · ' + esc(Store.site.company.address) : ''}</p>
    <p class="hint" style="margin-top:16px">Still stuck? Email <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a>. See also the <a href="#/terms">Terms of use</a> and <a href="#/privacy">Privacy policy</a>.</p>`;
}

/* ---------- getting started checklist (beta testers) ---------- */
function gettingStarted(){
  if (!Store.signedIn || !Store.canWrite) return '';
  let off = ''; try { off = localStorage.getItem('pi_onb_off') || ''; } catch(e){}
  if (off === Store.myPid) return '';
  const p = Store.get('profiles', Store.myPid) || {}, me = Store.myPid;
  const items = [['Add a short bio to your profile', !!(p.bio && p.bio.trim()), '#/u/' + me], Store.site.realMoney ? [Store.site.alpacaConnect ? 'Open or connect your account and make a first trade' : 'Open your brokerage account and make a first trade', !!(ui.real && ui.real.orders && ui.real.orders.length), '#/portfolio'] : ['Make a practice trade', Store.all('trades').some(t => t.pid === me), '#/markets'],
    ['Follow an investor', Store.all('follows').some(f => f.from === me), '#/discover'], ['Join or start a group', Store.myGroups().length > 0, '#/groups'], ['Turn on two-step sign-in', Store.twofa, '#/u/' + me]];
  const done = items.filter(i => i[1]).length; if (done === items.length) return '';
  return `<section class="block"><header style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2>Getting started</h2><span class="small muted">${done} of ${items.length} done · <button class="linkbtn small" data-act="onboff">Hide</button></span></header>
    <div class="list">${items.map(([t, ok, href]) => `<a class="row" href="${href}"><span aria-hidden="true" style="width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;${ok ? 'background:var(--gain);color:var(--surface)' : 'border:1.5px solid var(--line)'}">${ok ? '✓' : ''}</span><div class="grow" style="${ok ? 'color:var(--muted);text-decoration:line-through' : ''}">${t}</div></a>`).join('')}</div>
    <p class="hint">Questions? See <a href="#/help">Help</a>.</p></section>`;
}

function securityActivity(){
  if (!ui.secEv){ ui.secEv = 'loading'; Store.http('GET', '/api/security-events').then(r => { ui.secEv = r.events; render(); }, () => { ui.secEv = []; }); }
  const E = Array.isArray(ui.secEv) ? ui.secEv : []; if (!E.length) return '';
  const W = { 'sign-in': 'Signed in', password: 'Password', 'two-step': 'Two-step sign-in', lockout: 'Sign-in paused', freeze: 'Sign-in paused', lock: 'Account locked', unlock: 'Account unlocked', 'sign-out': 'Signed out', bank: 'Bank linked', withdrawal: 'Withdrawal', email: 'Email address' };
  return `<section class="block"><header><h2>Recent security activity</h2></header><div class="list">${E.slice(0, 8).map(e => `<div class="row"><div class="grow"><b>${esc(W[e.kind] || e.kind)}</b> <span class="small muted">${esc(e.detail || '')}</span></div><span class="small muted">${ago(new Date(e.ts).getTime())} ago</span></div>`).join('')}</div>
    <p class="hint">Don't recognize something? Change your password, which signs out every other device.</p></section>`;
}


/* ---------- views ---------- */
function vOnboard(){
  /* Item 119: the intro fits the site: the demo, the beta (practice money, real prices) or the real-money site. */
  const S = Store.site, real = S.realMoney, test = isTestBroker();
  const practice = S.demoSite || !S.realPrices ? 'simulated cash' : 'practice money, with real market prices';
  const steps = [
    { h:'Invest on your own, or together.', p:real ? 'Trade in your own brokerage account, follow investors, and join groups where members vote on strategy and copy the Lead Trader\'s trades.' : `Trade, follow investors, and join groups where members vote on strategy and copy the Lead Trader's trades. You start with ${usd(Store.START_CASH, 0)} in ${practice}.` },
    { h:'Your money, your call.', p:'You choose who to follow and how copying works. Today, when a Lead Trader or an investor you copy makes a trade, you get a request sized to your own account, and you approve, take half, or skip it within the time window the group sets. Late-day trades can be bought at the next open.' },
    { h:'How do you like to invest?', p:'We use this to suggest groups that fit your style. You can change it any time.' },
    real && S.alpacaConnect ? { h:'Your brokerage account.', p:`After you sign up, connect the brokerage account you already have at Alpaca, or open one there first. Your money stays at Alpaca and Pocket never sees your Alpaca password.${S.alpacaConnect.env === 'paper' ? ' This is the test environment, so it connects an Alpaca paper trading account.' : ''}` }
    : real ? { h:'Your brokerage account.', p:`After you sign up, open your account with one of our brokerage partners, which holds your money and verifies your identity. It takes a few minutes.${test ? ' This is the test environment, so the account, deposits and trades are simulated.' : ''}` }
      : { h:'Welcome to Pocket Practice.', p:`Everything here uses ${practice}, so you can learn with nothing at risk. Your own account is opened with one of our brokerage partners, which holds your money and verifies your identity.` }
  ];
  const i = Math.min(ui.onb, steps.length - 1), s = steps[i];
  return `<div class="panel" style="padding:28px;max-width:580px">
    <div class="mark" style="width:48px;height:48px;font-size:22px;border-radius:14px">P</div>
    <div class="small muted" style="margin-top:18px">Step ${i + 1} of ${steps.length}</div>
    <h1 style="margin-top:6px">${s.h}</h1><p class="muted">${s.p}</p>
    ${i === 2 ? `<div class="list" style="margin:16px 0">${Object.entries(RISK).map(([k, [a, b]]) => `<button class="row" data-act="risk" data-k="${k}" style="width:100%;text-align:left;border:0;border-top:1px solid var(--line);background:${ui.risk === k ? 'var(--blue-soft)' : 'transparent'}" aria-pressed="${ui.risk === k}"><div class="grow"><b>${a}</b><div class="small muted">${b}</div></div>${ui.risk === k ? '<span class="tag blue">Selected</span>' : ''}</button>`).join('')}</div>` : ''}
    ${i === 3 ? (real ? `<div class="list" style="margin:16px 0">${S.alpacaConnect ? `<div class="row"><div class="grow"><b>Your Alpaca account</b><div class="small muted">Connect it securely at Alpaca. You approve every trade.</div></div><span class="tag">Connect after sign-up</span></div>` : `<div class="row"><div class="grow"><b>${test ? 'Test brokerage account' : 'Brokerage account'}</b><div class="small muted">Held by our broker partner, with identity verification</div></div><span class="tag">Open after sign-up</span></div>`}
      <div class="row"><div class="grow"><b>Practice account</b><div class="small muted">${usd(Store.START_CASH, 0)} of practice money, included</div></div><span class="tag blue">Ready</span></div></div>`
      : `<div class="list" style="margin:16px 0"><div class="row"><div class="grow"><b>Practice account</b><div class="small muted">${usd(Store.START_CASH, 0)} to practice with</div></div><span class="tag blue">Ready</span></div>
      <div class="row"><div class="grow"><b>Brokerage account</b><div class="small muted">With one of our brokerage partners, with identity verification</div></div><span class="tag">Early access</span></div></div>`) : ''}
    <div style="display:flex;gap:10px;margin-top:8px">${i > 0 ? `<button class="btn ghost" data-act="onb" data-k="${i - 1}">Back</button>` : ''}
    ${i < steps.length - 1 ? `<button class="btn" data-act="onb" data-k="${i + 1}">Next</button>` : `<button class="btn" data-act="start">Create my account</button>`}</div>
    <p class="small" style="margin-top:14px">Already have an account? <button class="linkbtn" data-act="signin">Sign in</button></p>
    <p class="hint" style="margin-top:14px">${real ? (test ? 'Test environment: accounts, deposits and trades are simulated by the brokerage. No money moves.' : 'Investing involves risk, including the possible loss of money you invest.') : S.demoSite ? 'Sample people and simulated prices. Nothing here uses your money.' : 'Pocket Practice uses practice money only.'}</p></div>`;
}

function starterCard(prof, groups){
  let off = false; try { off = localStorage.getItem('pi_starter_off') === '1'; } catch(e){}
  const me = Store.myPid, following = Store.all('follows').filter(f => f.from === me).map(f => f.to);
  const watch = prof.watchlist || [];
  if (off || !Store.canWrite || (following.length && groups.length && watch.length)) return '';
  const style = prof.riskProfile || 'balanced';
  const tagFor = { conservative:['Index','Long-term','Value'], balanced:['Index','Value','Long-term'], growth:['Growth','Tech'], dividends:['Dividends','Income','Long-term'] }[style];
  const people = Store.all('profiles').filter(p => p.id !== me && !following.includes(p.id)).map(p => ({ p, f: Store.all('follows').filter(x => x.to === p.id).length + ((p.tags || []).some(t => tagFor.includes(t)) ? 3 : 0) })).sort((a, b) => b.f - a.f).slice(0, 3).map(x => x.p);
  const g = groups.length ? null : Store.all('groups').filter(x => !Store.rulesOf(x).hidden && (x.riskLevel === style || (style === 'dividends' && divHeavy(x.leadPid))) && Store.rulesOf(x).joinMode === 'open').sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0))[0];
  const syms = STYLE_WATCH[style].filter(sym => !watch.includes(sym));
  return `<section class="panel" style="padding:18px 20px;margin-bottom:18px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2>Picks for you</h2><button class="linkbtn small" data-act="starteroff">Hide</button></div>
    <p class="muted small" style="margin:4px 0 12px">A few picks to fill your feed, based on your ${esc(RISK[style][0].toLowerCase())} style.</p>
    ${people.length && !following.length ? `<div class="small muted" style="margin:0 0 6px">Investors to follow</div><div class="list" style="margin-bottom:12px">${people.map(personRow).join('')}</div>` : ''}
    ${g ? `<div class="small muted" style="margin:0 0 6px">A group to try</div><div class="list" style="margin-bottom:12px">${groupRow(g)}</div>` : ''}
    ${syms.length && !watch.length ? `<div class="small muted" style="margin:0 0 6px">Stocks to watch</div><div class="list">${syms.map(sym => stockRow(sym, `<button class="btn sm" data-act="watch" data-k="${sym}">Watch</button>`)).join('')}</div>` : ''}
  </section>`;
}

function explainerCard(){
  let done = []; try { done = JSON.parse(localStorage.getItem('pi_explain_off') || '[]'); } catch(e){}
  const left = EXPLAINERS.filter(x => !done.includes(x[0])); if (!left.length) return '';
  const x = left[Math.floor(Date.now() / 86400000) % left.length];
  return `<section class="block"><div class="panel" style="padding:16px 18px;display:flex;gap:14px;align-items:flex-start"><span class="avatar" style="background:var(--blue-soft);color:var(--blue);border-radius:12px">?</span>
    <div style="flex:1"><b>${esc(x[1])}</b><div class="small" style="margin-top:4px">${esc(x[2])}</div></div><button class="linkbtn small" data-act="explainoff" data-k="${x[0]}">Got it</button></div></section>`;
}

function showInstallTip(){
  let off = false; try { off = localStorage.getItem('pi_install_tip') === 'off'; } catch(e){}
  const mobile = window.matchMedia && window.matchMedia('(max-width: 760px)').matches;
  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  let visits = 0; try { visits = +localStorage.getItem('pi_visits') || 0; } catch(e){}
  if (off || !mobile || standalone || visits < 2) return '';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent || '');
  return `<div class="banner" style="margin-bottom:16px"><div style="flex:1"><b>Keep Pocket on your home screen</b><div class="small">${ios ? 'Tap Share, then Add to Home Screen.' : 'Open your browser menu, then Add to Home screen.'} It opens with one tap during meetings.</div></div><button class="btn sm ghost" data-act="tipoff">Got it</button></div>`;
}

/* Terms, Privacy and the other legal pages (items 131-136): the same text as pocketinvesting.com/terms, with the
   sections for this site (real-money sections on my., practice sections elsewhere). */
function legalHtml(html){
  const t = document.createElement('div'); t.innerHTML = html;
  t.querySelectorAll(Store.site.realMoney ? '.only-practice' : '.only-real').forEach(e => e.remove());
  const a = Store.site.company && Store.site.company.address; if (a) t.querySelectorAll('[data-co-addr-inline]').forEach(e => { e.textContent = a; });
  const IN_APP = { '/site/terms.html': '#/terms', '/site/privacy.html': '#/privacy', '/site/disclosures.html': '#/disclosures', '/site/subscription-terms.html': '#/legal/subscription', '/site/referral-terms.html': '#/legal/referral' };
  t.querySelectorAll('a[href]').forEach(e => { const h = e.getAttribute('href'); if (IN_APP[h]) e.setAttribute('href', IN_APP[h]); else if (h.startsWith('/site/')) { e.target = '_blank'; e.rel = 'noopener'; } });
  return t.innerHTML;
}
function vLegal(kind){
  if (!ui.legal){ if (!ui.legalLoading){ ui.legalLoading = true; fetch('/legal.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { ui.legal = j; render(); }, () => { ui.legalLoading = false; ui.legalErr = true; render(); }); }
    return ui.legalErr ? `<div class="panel empty">Couldn't load this page. Read it at <a href="/site/${kind === 'subscription' || kind === 'referral' ? kind + '-terms' : kind}.html">pocketinvesting.com</a>.</div>` : '<div class="loading" style="min-height:30vh">Loading…</div>'; }
  const body = ui.legal[kind]; if (!body) return '<div class="panel empty">Page not found.</div>';
  return `<article class="panel legal" style="padding:24px;max-width:760px">${legalHtml(body)}
    <p class="hint" style="margin-top:22px">Questions: <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a> · <a href="#/terms">Terms</a> · <a href="#/privacy">Privacy</a> · <a href="#/disclosures">Disclosures</a></p></article>`;
}
/* Item 134: when the Terms or Privacy Policy change in a material way, ask once to accept the new version. */
function termsUpdateSheet(L){
  if (!L || document.querySelector('#modal .tu-sheet')) return;
  openModal(`<div class="tu-sheet"><header><h2>We updated our terms</h2></header><p class="muted" style="margin-top:0">Our Terms of Service and Privacy Policy changed, effective ${esc(L.effective)}. What's new:</p>
    <ul style="margin:0 0 12px;padding-left:18px">${(L.changes || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    <p style="margin:0 0 14px"><a href="/site/terms.html" target="_blank" rel="noopener">Read the Terms of Service</a> · <a href="/site/privacy.html" target="_blank" rel="noopener">Read the Privacy Policy</a></p>
    <div class="hint" id="tu-e" style="color:var(--loss);min-height:1.2em"></div>
    <button class="btn" id="tu-go" style="width:100%">I agree</button>
    <p class="small muted" style="margin:12px 0 0">If you don't agree, you can stop using Pocket and <a href="#/settings/security" data-close>delete your account</a>.</p></div>`, sh => {
    sh.querySelector('#tu-go').onclick = async () => { try { await Store.http('POST', '/api/legal/accept', { version: L.version }); closeModal(); toast('Thanks. You agreed to the updated terms.'); } catch(e){ sh.querySelector('#tu-e').textContent = e.message; } };
  });
}
