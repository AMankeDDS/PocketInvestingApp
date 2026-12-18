/* Real-money accounts on the broker (opening, transfers, orders, documents). */

function loadReal(){ if (ui.realLoading) return; ui.realLoading = true; Store.real.summary().then(r => { ui.real = r; ui.realTs = Date.now(); }, e => { ui.real = { error: e.userFacing ? e.message : "Couldn't load your account." }; }).finally(() => { ui.realLoading = false; render(); }); }

function brokerLine(){
  /* Connect mode: the member's own Alpaca account. */
  if (Store.site.alpacaConnect) return `<p class="hint" style="margin-top:22px">Your brokerage account is held at Alpaca Securities LLC, member FINRA/SIPC. Pocket Investing, Inc. is not a broker-dealer or investment adviser and is not affiliated with Alpaca. ${isTestBroker() ? '<b>' + TEST_NOTE + '</b> ' : ''}Investing involves risk, including loss of principal.</p>`;
  return `<p class="hint" style="margin-top:22px">Brokerage services are provided by Alpaca Securities LLC, member FINRA/SIPC. Pocket Investing, Inc. is not a broker-dealer. ${isTestBroker() ? '<b>' + TEST_NOTE + '</b> ' : ''}Investing involves risk, including loss of principal.</p>`; }

const ALPACA_APP = 'https://app.alpaca.markets', ALPACA_SIGNUP = 'https://app.alpaca.markets/signup', POCKET_ABOUT = 'https://pocketinvesting.com/site/about.html';
function isConnectSite(){ return !!(Store.site.realMoney && Store.site.alpacaConnect); }
function connectPaper(){ const c = Store.site.alpacaConnect; return !!(c && c.env === 'paper'); }
const extLink = (href, text, cls = '') => `<a ${cls ? `class="${cls}" ` : ''}href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
/* Where the member is in connecting (item 126): 1 open an Alpaca account, 2 get approved, 3 connect. */
function connectStep(){
  const F = (ui.real && ui.real.funnel) || {};
  return F.haveAt ? 3 : F.signupAt ? 2 : 1;
}
const connDay = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
function waitingList(){
  return `<div class="list" style="margin-top:12px">
    <a class="row" href="#/explore"><div class="grow"><b>Find investors to follow</b><div class="small muted">See what they buy and sell, free</div></div><span class="muted" aria-hidden="true">›</span></a>
    <a class="row" href="#/groups"><div class="grow"><b>Browse groups and clubs</b><div class="small muted">Find people who invest the way you do</div></div><span class="muted" aria-hidden="true">›</span></a>
    <a class="row" href="#/feed"><div class="grow"><b>Read the feed</b><div class="small muted">Ideas and trades from the community</div></div><span class="muted" aria-hidden="true">›</span></a></div>`;
}
function connectCard(){
  const step = connectStep(), F = (ui.real && ui.real.funnel) || {};
  const sub = step === 1 ? 'Pocket works with the brokerage account you already have at Alpaca. Your money stays at Alpaca, you approve every trade Pocket places, and Pocket never sees your Alpaca password.'
    : step === 2 ? `You opened Alpaca's sign-up on ${connDay(F.signupAt)}. Once Alpaca approves your account, connect it here in about a minute.`
    : 'Your Alpaca account is ready. Connect it here in about a minute.';
  return `<div class="panel" style="padding:24px">${step > 1 ? `<span class="tag blue">Step ${step} of 3</span>` : ''}<h2 style="${step > 1 ? 'margin-top:12px' : ''}">${step === 1 ? 'Connect your Alpaca account' : step === 2 ? 'Waiting on Alpaca?' : 'Ready to connect'}</h2><p class="muted">${sub}</p>
    <a class="btn" href="#/connect">${step === 1 ? 'Connect Alpaca' : 'Continue'}</a>
    ${step === 1 ? `<p class="hint" style="margin:14px 0 0">No Alpaca account yet? <a href="#/connect">We'll walk you through opening one</a>.</p>` : ''}</div>
    <section class="block"><header><h2>While you wait</h2></header>${waitingList()}</section>`;
}
/* The disclosure Alpaca requires on the screen where members connect (Alpaca Connect terms). */
function alpacaDisclosure(){
  return `<div class="panel" style="padding:18px;background:var(--blue-soft);border-color:color-mix(in srgb, var(--blue) 35%, var(--line))" role="note" aria-labelledby="ad-h"><h3 id="ad-h" style="margin:0 0 6px">Authorize Pocket Investing</h3>
    <p style="margin:0">By allowing Pocket Investing to access your Alpaca account, you are granting Pocket Investing access to your account information and authorization to place transactions in your account at your direction. Alpaca does not warrant or guarantee that Pocket Investing will work as advertised or expected. Before authorizing, ${extLink(POCKET_ABOUT, 'learn more about Pocket Investing')}.</p></div>`;
}
const CONNECT_RESULT = {
  ok: ['Your Alpaca account is connected', "You'll see your balance and holdings in Portfolio, and you can trade from Pocket.", 'blue'],
  viewonly: ['Connected with view-only access', "Pocket can see your account but can't place trades. To trade from Pocket, connect again and allow trading.", 'ember'],
  denied: ['Nothing was connected', "You canceled on Alpaca's page. Connect again whenever you're ready.", ''],
  expired: ['That connection link expired', 'Connection links last 15 minutes. Start again below.', 'ember'],
  taken: ['That Alpaca account is already connected', 'It is connected to a different Pocket login. Disconnect it there first, then try again.', 'ember'],
  hasaccount: ['You already have a brokerage account', 'Your account opened through Pocket is already set up, so there is nothing to connect.', ''],
  openorders: ['Finish your open orders first', 'You have open orders on the Alpaca account that is connected now. Wait for them to finish or cancel them, then connect a different account.', 'ember'],
  error: ['Something went wrong', "Alpaca didn't finish the connection. Please try again.", 'ember'],
  signin: ['Sign in first', 'Sign in to Pocket, then connect your Alpaca account again.', 'ember'],
  off: ["Connecting isn't switched on yet", 'Please check back soon.', '']
};
function vConnect(result){
  if (!Store.site.realMoney) return '<div class="empty">Brokerage accounts are on my.pocketinvesting.com.</div>';
  if (!Store.signedIn) return vProfile(null);
  if (!isConnectSite()) return `<div class="empty">Open your brokerage account from <a href="#/portfolio">Portfolio</a>.</div>`;
  const R = ui.real; if (!R && !ui.realLoading) loadReal();
  if (result === 'ok' || result === 'viewonly'){ if (R && !R.account && !ui.realLoading){ ui.real = null; loadReal(); } }
  const msg = CONNECT_RESULT[result];
  const head = `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Connect your Alpaca account</h1><p class="muted">Pocket uses the brokerage account you already have at Alpaca. It takes about a minute.</p></div></div>`;
  const banner = msg ? `<div class="banner ${msg[2] === 'blue' ? '' : 'text'}" role="status" style="margin-bottom:14px;max-width:640px"><div><b>${msg[0]}.</b> ${msg[1]}${result === 'ok' || result === 'viewonly' ? ' <a href="#/portfolio">Go to Portfolio</a>' : ''}</div></div>` : '';
  const test = connectPaper() ? '<div class="banner text" style="margin-bottom:14px;max-width:640px;font-size:14px"><b>Test environment.</b>&nbsp;This connects an Alpaca paper trading account. No real money moves.</div>' : '';
  if (Store.site.require2fa && !Store.twofa) return head + `<div class="panel" style="padding:24px;max-width:640px"><h2>Turn on two-step sign-in first</h2><p class="muted">Your brokerage connection needs a second step when you sign in: a 6-digit code from an authenticator app.</p><a class="btn" href="#/security">Set up two-step sign-in</a></div>`;
  const A = R && R.account, connected = A && A.connect && A.status === 'ACTIVE';
  if (connected && !msg) return head + test + `<div class="panel" style="padding:24px;max-width:640px"><span class="tag blue">${A.connect.tradingOn ? 'Trading on' : 'View only'}</span><h2 style="margin-top:12px">Your Alpaca account is connected</h2>
    <p class="muted">${A.accountNumber ? `Account ending ${esc(String(A.accountNumber).slice(-4))}. ` : ''}Connected ${new Date(A.connect.connectedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="#/portfolio">Go to Portfolio</a><button class="btn ghost" data-act="alpdisconnect">Disconnect</button></div></div>${brokerLine()}`;
  if (!ui.connectViewed){ ui.connectViewed = true; Store.real.event('viewed').catch(() => {}); }
  const cur = A && A.status === 'RECONNECT' ? 3 : connectStep(), F = (R && R.funnel) || {};
  const mark = n => n < cur ? '<span class="tag blue" aria-label="Done">✓</span>' : `<span class="tag ${n === cur ? 'blue' : ''} num" style="min-width:26px;text-align:center" aria-hidden="true">${n}</span>`;
  const stepRow = (n, h, p, extra = '') => `<div class="row" style="align-items:flex-start${n > cur ? ';opacity:.6' : ''}"${n === cur ? ' aria-current="step"' : ''}>${mark(n)}<div class="grow"><b>${h}</b><div class="small muted">${p}</div>${n === cur ? extra : ''}</div></div>`;
  const s1 = F.signupAt ? `Done: you opened Alpaca's sign-up on ${connDay(F.signupAt)}.` : F.haveAt ? 'Done: you already have an Alpaca account.' : "Open a free account at Alpaca, our brokerage partner. You'll verify your identity there, the way you would at any brokerage.";
  const bar = `<div class="small muted" style="margin:0 0 8px">Step ${cur} of 3</div><div role="progressbar" aria-label="Connecting Alpaca" aria-valuemin="1" aria-valuemax="3" aria-valuenow="${cur}" style="height:6px;border-radius:3px;background:var(--line);margin-bottom:14px;overflow:hidden"><div style="height:100%;width:${Math.round(cur / 3 * 100)}%;background:var(--blue)"></div></div>`;
  return head + banner + test + `<div style="max-width:640px">${bar}
    <div class="list" style="margin-bottom:14px">
      ${stepRow(1, 'Open your Alpaca account', s1, `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><a class="btn sm" href="${ALPACA_SIGNUP}" target="_blank" rel="noopener noreferrer" data-act="alpsignup">Open an Alpaca account</a><button class="btn sm ghost" data-act="alphave">I already have one</button></div>`)}
      ${stepRow(2, 'Get approved at Alpaca', "Alpaca checks your details. It can take a few minutes or a few days. You can add money in Alpaca now or later. We'll remind you to come back.", `<div style="margin-top:10px"><button class="btn sm ghost" data-act="alphave">My account is approved</button></div>`)}
      ${stepRow(3, 'Connect it to Pocket', "Sign in at Alpaca and approve access. Pocket never sees your Alpaca password.")}</div>
    ${cur === 3 ? alpacaDisclosure() + `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px"><button class="btn" data-act="alpconnect">${A && A.status === 'RECONNECT' ? 'Reconnect at Alpaca' : 'Continue to Alpaca'}</button><a class="btn ghost" href="#/portfolio">Not now</a></div>`
      : `<p class="small muted" style="margin:0 0 10px">Already approved? <button class="linkbtn" data-act="alphave">Skip to connecting</button></p>`}
    <p class="hint" style="margin-top:14px">You can disconnect any time in Settings. While you wait, you can follow investors, browse groups and read the feed.</p></div>${brokerLine()}`;
}
/* Trade buttons before a member can trade with real money (item 127): explain the next step instead of a dead end. */
function connectFirstSheet(sym){
  const A = ui.real && ui.real.account;
  const why = A && A.status === 'RECONNECT' ? ["Reconnect your Alpaca account", "Pocket lost access to your Alpaca account, so it can't place trades right now. Your money and holdings at Alpaca aren't affected.", 'Reconnect']
    : A && A.connect && !A.connect.tradingOn ? ['Allow trading first', 'Pocket has view-only access to your Alpaca account. Connect again and allow trading to place orders from Pocket.', 'Allow trading']
    : ['Open or connect an account to trade', `To buy or sell${sym ? ' ' + esc(sym) : ''}, open or connect an account with one of our brokerage partners. It takes about a minute once your account is approved.`, connectStep() > 1 ? 'Continue' : 'Get started'];
  openModal(`<header><h2>${why[0]}</h2><button class="x" data-close aria-label="Close">×</button></header><p>${why[1]}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="#/connect" data-close>${why[2]}</a>${sym ? `<a class="btn ghost" href="#/alerts" data-close>Set a price alert instead</a>` : ''}<button class="btn ghost" data-close>Not now</button></div>`);
}
function disconnectSheet(){
  const A = ui.real && ui.real.account;
  openModal(`<header><h2>Disconnect your Alpaca account?</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p>Pocket will stop seeing your Alpaca account and can't place trades in it. Your Alpaca account, money and holdings aren't affected.</p>
    <ul class="small muted" style="margin:0 0 12px;padding-left:18px"><li>Pending copy requests are canceled.</li><li>Orders that are still open keep running at Alpaca. Check them there.</li><li>To fully remove access, also remove Pocket Investing in your Alpaca dashboard under Alpaca Connect.</li></ul>
    ${A && A.accountNumber ? `<p class="small muted">Account ending ${esc(String(A.accountNumber).slice(-4))}</p>` : ''}
    <div style="display:flex;gap:10px"><button class="btn" data-act="alpdisconnectgo" style="background:var(--loss);border-color:var(--loss)">Disconnect</button><button class="btn ghost" data-close>Keep connected</button></div>`);
}
/* Settings, Account tab: the brokerage account opened through Pocket. Matches what Portfolio shows. */
function brokerSettingsSub(){
  const R = ui.real; if (!R && !ui.realLoading) loadReal();
  if (!R) return 'Loading…';
  if (R.error) return "Couldn't load right now: see Portfolio";
  const A = R.account;
  if (!A) return 'Not opened yet: open it from Portfolio, starting at $0';
  if (A.status === 'ACTIVE') return 'Open: see your balance and statements in Portfolio';
  if (A.status === 'REJECTED') return esc(A.label || 'Not approved') + ': see Portfolio for next steps';
  if (A.status === 'ACTION_REQUIRED') return esc(A.label || 'More information needed') + ': see Portfolio';
  if (['DISABLED', 'ACCOUNT_CLOSED'].includes(A.status)) return esc(A.label || 'Closed');
  return esc(A.label || 'Submitted') + ': your application is being reviewed';
}
/* Settings, Account tab: the Alpaca connection row. */
function alpacaSettingsRow(){
  const R = ui.real; if (!R && !ui.realLoading) loadReal();
  const A = R && R.account;
  const wrapRow = (t, sub, right) => `<div class="row"><div class="grow"><b>${t}</b><div class="small muted">${sub}</div></div>${right}</div>`;
  if (!R) return wrapRow('Alpaca account', 'Loading…', '');
  if (A && A.connect && A.status === 'RECONNECT') return wrapRow('Alpaca account', "Reconnect needed: Pocket can't reach your Alpaca account", '<a class="btn sm" href="#/connect">Reconnect</a>');
  if (A && A.connect) return wrapRow('Alpaca account', `Connected${A.accountNumber ? ', ending ' + esc(String(A.accountNumber).slice(-4)) : ''} · <span class="tag ${A.connect.tradingOn ? 'blue' : ''}">${A.connect.tradingOn ? 'Trading on' : 'View only'}</span>`, '<button class="btn sm ghost" data-act="alpdisconnect">Disconnect</button>');
  if (A) return wrapRow('Brokerage account', 'Opened through Pocket: see your balance and statements in Portfolio', '<a class="small" href="#/portfolio">View</a>');
  return wrapRow('Alpaca account', 'Not connected. Connect the Alpaca account you already have.', '<a class="btn sm" href="#/connect">Connect</a>');
}

function vReal(){
  const R = ui.real;
  if (!R){ loadReal(); return '<div class="loading" style="min-height:30vh">Loading your account…</div>'; }
  if (R.error) return `<div class="panel empty">${esc(R.error)} <button class="linkbtn" data-act="realrefresh">Try again</button></div>`;
  const env = R.alpacaEnv === 'sandbox' ? '<div class="banner text" style="margin-bottom:14px"><b>Test environment.</b>&nbsp;Accounts, deposits and trades here are simulated by the brokerage. No money moves.</div>' : '';
  if (R.require2fa && !R.twofa) return env + `<div class="panel" style="padding:24px"><h2>Turn on two-step sign-in first</h2><p class="muted">Your brokerage account needs a second step when you sign in: a 6-digit code from an authenticator app such as Google Authenticator or 1Password.</p><a class="btn" href="#/security">Set up two-step sign-in</a></div>`;
  if (!R.account && isConnectSite()) return env + realCopySection() + connectCard() + linkedSection() + brokerLine();
  if (!R.account) return env + `<div class="panel" style="padding:24px"><h2>Open your brokerage account</h2><p class="muted">It takes about five minutes. Your account is held at our brokerage partner, Alpaca, and you approve every trade that touches it. You'll need your Social Security number and address.</p><a class="btn" href="#/open">Open an account</a>${linkedOn() ? '' : '<p class="hint" style="margin:14px 0 0">Already invest somewhere else? Connecting your existing brokerage account is coming soon.</p>'}</div>${linkedSection()}${brokerLine()}`;
  if (R.account.status !== 'ACTIVE'){
    if (R.account.status === 'RECONNECT') return env + `<div class="panel" style="padding:24px"><span class="tag ember">Reconnect needed</span><h2 style="margin-top:12px">Reconnect your Alpaca account</h2><p class="muted">Pocket can't reach your Alpaca account anymore. This happens when access is removed in Alpaca. Your money and holdings at Alpaca aren't affected.</p><a class="btn" href="#/connect">Reconnect</a></div>${linkedSection()}${brokerLine()}`;
    const msg = { REJECTED:"The brokerage couldn't approve this application. Contact the Pocket team and we'll help you understand why.", ACTION_REQUIRED:'The brokerage needs more information. Contact the Pocket team and we will help.', DISABLED:'This account is disabled. Contact the Pocket team.', ACCOUNT_CLOSED:'This account is closed.' }[R.account.status] || "Your application is being reviewed. Most are approved within a few minutes; some take a business day. We'll update this screen automatically.";
    return env + `<div class="panel" style="padding:24px"><span class="tag ${R.account.status === 'REJECTED' ? '' : 'ember'}">${esc(R.account.label)}</span><h2 style="margin-top:12px">Brokerage account</h2><p class="muted">${msg}</p><button class="btn ghost sm" data-act="realrefresh">Refresh</button></div>${linkedSection()}${brokerLine()}`;
  }
  const B = R.balances, dayCh = B.lastEquity ? B.equity / B.lastEquity - 1 : 0, bank = (R.banks || [])[0];
  const openOrders = R.orders.filter(o => ROPEN.includes(o.status));
  const inst = R.instant || {};
  if (R.account.connect) return env + realCopySection() + connectedAccount(R) + linkedSection() + brokerLine();
  const paused = R.paused ? '<div class="banner ember" style="margin-bottom:14px">Trading is paused right now. Deposits and withdrawals still work.</div>' : '';
  const bankSec = `<section class="block"><header><h2>Bank account</h2></header><div class="list">${bank ? `<div class="row"><div class="grow"><b>${esc(bankLabel(bank))}</b><div class="small muted">${esc(bank.status === 'APPROVED' ? 'Linked' : bank.status)}</div></div><button class="btn sm ghost" data-act="runbank" data-id="${esc(bank.id)}">Remove</button></div>`
    : `<div class="row"><div class="grow"><b>No bank linked</b><div class="small muted">Link a bank account to deposit and withdraw.</div></div><button class="btn sm" data-act="rbank">Link a bank</button></div>`}</div></section>`;
  /* Item 145: with linked brokerages, every account in one list under a combined total; this account's own sections follow. */
  if (linkedOn() && ui.linked && linkedAccounts().length) return env + realCopySection() + paused + linkedSection({ alpaca: true })
    + (inst.outstanding ? `<p class="hint">${usd(inst.outstanding)} of instant deposit is available to invest and becomes withdrawable when your bank transfer clears.</p>` : '')
    + (openOrders.length ? `<section class="block"><header><h2>Open orders · ${acctName()}</h2></header><div class="list">${openOrders.map(o => orderRow(o, true)).join('')}</div></section>` : '')
    + bankSec.replace('<h2>Bank account</h2>', `<h2>Bank account · ${acctName()}</h2>`)
    + `<section class="block"><header><h2>Activity · ${acctName()}</h2><a class="small" href="#/documents">Brokerage statements and tax documents</a></header><div class="list">
    ${R.transfers.map(t => `<div class="row"><div class="grow"><b>${t.direction === 'INCOMING' ? 'Deposit' : 'Withdrawal'}</b><div class="small muted">${new Date(t.createdAt).toLocaleDateString('en-US', { month:'short', day:'numeric' })}, ${esc(TSTATUS[t.status] || t.status)}</div></div><b class="num">${t.direction === 'INCOMING' ? '+' : '−'}${usd(t.amount)}</b></div>`).join('')}
    ${R.orders.filter(o => !ROPEN.includes(o.status)).slice(0, 15).map(o => orderRow(o, false)).join('')}
    ${!R.transfers.length && !R.orders.length ? '<div class="empty">No activity yet.</div>' : ''}</div></section>` + brokerLine();
  return env + realCopySection() + `${paused}
  <div class="panel hero" style="border-color:color-mix(in srgb, var(--blue) 40%, var(--line))"><div style="display:flex;justify-content:space-between;align-items:center"><span class="muted">${acctName()}</span>${isTestBroker() ? '<span class="tag">Test</span>' : ''}</div>
    <div class="value num">${usd(B.equity)}</div>
    <div class="num"><span class="${sgn(dayCh)}">${pct(dayCh)}</span> <span class="muted">today</span></div>
    <div class="kv" style="padding:14px 0 0"><div><span>Buying power</span><b>${usd(B.buyingPower)}</b></div><div><span>Cash</span><b>${usd(B.cash)}</b></div><div><span>Withdrawable</span><b>${usd(B.withdrawable)}</b></div></div>
    <div class="actions"><button class="btn" data-act="rtrade">Trade</button><button class="btn ghost" data-act="rdeposit">Deposit</button><button class="btn ghost" data-act="rwithdraw">Withdraw</button></div>
    ${inst.outstanding ? `<p class="hint" style="margin:10px 0 0">${usd(inst.outstanding)} of instant deposit is available to invest and becomes withdrawable when your bank transfer clears.</p>` : ''}</div>
  <section class="block"><header><h2>Holdings</h2></header><div class="list">${R.positions.length ? R.positions.map(p => `<div class="row"><div class="grow"><div class="sym">${esc(p.sym)}</div><div class="small muted">${shs(p.qty)} shares, average ${usd(p.avgPrice)}</div></div><div class="r"><div class="num">${usd(p.value)}</div><div class="small num ${sgn(p.plPct)}">${pct(p.plPct)}</div></div></div>`).join('') : '<div class="empty">No holdings yet. Deposit money, then place your first trade.</div>'}</div></section>
  ${openOrders.length ? `<section class="block"><header><h2>Open orders</h2></header><div class="list">${openOrders.map(o => orderRow(o, true)).join('')}</div></section>` : ''}
  <section class="block"><header><h2>Bank account</h2></header><div class="list">${bank ? `<div class="row"><div class="grow"><b>${esc(bankLabel(bank))}</b><div class="small muted">${esc(bank.status === 'APPROVED' ? 'Linked' : bank.status)}</div></div><button class="btn sm ghost" data-act="runbank" data-id="${esc(bank.id)}">Remove</button></div>`
    : `<div class="row"><div class="grow"><b>No bank linked</b><div class="small muted">Link a bank account to deposit and withdraw.</div></div><button class="btn sm" data-act="rbank">Link a bank</button></div>`}</div></section>
  <section class="block"><header><h2>Activity</h2><a class="small" href="#/documents">Brokerage statements and tax documents</a></header><div class="list">
    ${R.transfers.map(t => `<div class="row"><div class="grow"><b>${t.direction === 'INCOMING' ? 'Deposit' : 'Withdrawal'}</b><div class="small muted">${new Date(t.createdAt).toLocaleDateString('en-US', { month:'short', day:'numeric' })}, ${esc(TSTATUS[t.status] || t.status)}</div></div><b class="num">${t.direction === 'INCOMING' ? '+' : '−'}${usd(t.amount)}</b></div>`).join('')}
    ${R.orders.filter(o => !ROPEN.includes(o.status)).slice(0, 15).map(o => orderRow(o, false)).join('')}
    ${!R.transfers.length && !R.orders.length ? '<div class="empty">No activity yet.</div>' : ''}</div></section>
  ${linkedSection()}${brokerLine()}`;
}

/* A member's own Alpaca account, connected through Alpaca Connect: balances, holdings and orders come from
   Alpaca; money moves in and out in Alpaca. */
function connectedAccount(R){
  const B = R.balances, dayCh = B.lastEquity ? B.equity / B.lastEquity - 1 : 0, C = R.account.connect;
  const openOrders = R.orders.filter(o => ROPEN.includes(o.status));
  return `${R.paused ? '<div class="banner ember" style="margin-bottom:14px">Trading in Pocket is paused right now. Your Alpaca account still works as usual.</div>' : ''}
  <div class="panel hero" style="border-color:color-mix(in srgb, var(--blue) 40%, var(--line))"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="muted">${acctName()} at Alpaca${R.account.accountNumber ? ' · ending ' + esc(String(R.account.accountNumber).slice(-4)) : ''}</span><span class="tag ${C.tradingOn ? 'blue' : ''}">${C.tradingOn ? 'Trading on' : 'View only'}</span></div>
    <div class="value num">${usd(B.equity)}</div>
    <div class="num"><span class="${sgn(dayCh)}">${pct(dayCh)}</span> <span class="muted">today</span></div>
    <div class="kv" style="padding:14px 0 0"><div><span>Buying power</span><b>${usd(B.buyingPower)}</b></div><div><span>Cash</span><b>${usd(B.cash)}</b></div><div><span>Holdings</span><b>${R.positions.length}</b></div></div>
    <div class="actions">${C.tradingOn ? '<button class="btn" data-act="rtrade">Trade</button>' : '<a class="btn" href="#/connect">Allow trading</a>'}${extLink(ALPACA_APP, 'Add money in Alpaca', 'btn ghost')}</div></div>
  <section class="block"><header><h2>Holdings</h2></header><div class="list">${R.positions.length ? R.positions.map(p => `<div class="row"><div class="grow"><div class="sym">${esc(p.sym)}</div><div class="small muted">${shs(p.qty)} shares, average ${usd(p.avgPrice)}</div></div><div class="r"><div class="num">${usd(p.value)}</div><div class="small num ${sgn(p.plPct)}">${pct(p.plPct)}</div></div></div>`).join('') : '<div class="empty">No holdings yet. Add money in Alpaca, then place your first trade here.</div>'}</div></section>
  ${openOrders.length ? `<section class="block"><header><h2>Open orders</h2></header><div class="list">${openOrders.map(o => orderRow(o, true)).join('')}</div></section>` : ''}
  <section class="block"><header><h2>Money in and out</h2></header><div class="list"><div class="row"><div class="grow"><b>Deposits and withdrawals happen in Alpaca</b><div class="small muted">Your money stays in your Alpaca account. Pocket can't move money for you.</div></div>${extLink(ALPACA_APP, 'Open Alpaca', 'btn sm ghost')}</div></div></section>
  <section class="block"><header><h2>Trades placed in Pocket</h2>${extLink(ALPACA_APP, 'Statements and tax forms are in Alpaca', 'small')}</header><div class="list">
    ${R.orders.filter(o => !ROPEN.includes(o.status)).slice(0, 15).map(o => orderRow(o, false)).join('') || '<div class="empty">No trades placed in Pocket yet.</div>'}</div></section>`;
}

function vOpenAccount(){
  if (!Store.site.realMoney) return '<div class="empty">Brokerage accounts open on my.pocketinvesting.com.</div>';
  if (isConnectSite() && !Store.isTest) return vConnect(null);
  if (!Store.signedIn) return vProfile(null);
  if (Store.site.require2fa && !Store.twofa) return `<div class="panel" style="padding:24px"><h2>Turn on two-step sign-in first</h2><a class="btn" href="#/security">Set up two-step sign-in</a></div>`;
  const E = Store.email || {};
  if (!Store.isTest && (!E.address || !E.verified)) return `<div class="panel" style="padding:24px;max-width:560px"><h2>Confirm your email first</h2><p class="muted">Your brokerage account uses your confirmed Pocket email for statements and notices.${E.address ? ` We sent a link to ${esc(E.address)}.` : ''}</p>${E.address ? '<button class="btn" data-act="emailresend">Send the link again</button> ' : ''}<button class="btn ghost" data-act="emailchange">${E.address ? 'Change email' : 'Add your email'}</button></div>`;
  const f = ui.openForm = ui.openForm || { citizenship:'USA', employment:'employed', funding:['employment_income'] }, st = ui.openStep || 0;
  if (E.address && !Store.isTest) f.email = E.address;
  const inp = (k, label, attrs = '', hint = '') => `<div class="field"><label for="o-${k}">${label}</label><input class="input" id="o-${k}" data-of="${k}" value="${esc(f[k] || '')}" ${attrs}>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
  const yn = (k, q) => `<div class="row"><div class="grow small">${q}</div><div class="seg"><button class="${f[k] ? 'on' : ''}" data-act="ofyn" data-k="${k}" data-v="1">Yes</button><button class="${f[k] ? '' : 'on'}" data-act="ofyn" data-k="${k}" data-v="0">No</button></div></div>`;
  const steps = ['About you', 'Contact', 'Work and money', 'Agreements'];
  let body = '';
  if (st === 0) body = `<div class="grid2">${inp('givenName', 'Legal first name', 'autocomplete="given-name"')}${inp('familyName', 'Legal last name', 'autocomplete="family-name"')}</div>
    <div class="grid2">${inp('dob', 'Date of birth', 'type="date"')}${inp('ssn', 'Social Security number', 'inputmode="numeric" autocomplete="off" maxlength="11" placeholder="123-45-6789"', "Sent securely to the brokerage to verify your identity. Pocket doesn't store it.")}</div>
    <div class="field"><label for="o-citizenship">Citizenship</label><select class="input" id="o-citizenship" data-of="citizenship"><option value="USA">United States</option></select><span class="hint">US citizens and residents only during the beta.</span></div>`;
  else if (st === 1) body = `${inp('email', 'Email', 'type="email" autocomplete="email"' + (E.address && !Store.isTest ? ' readonly' : ''), E.address && !Store.isTest ? 'Your confirmed Pocket email. To change it, use Profile.' : '')}${inp('phone', 'Mobile phone', 'type="tel" autocomplete="tel"')}${inp('street', 'Street address', 'autocomplete="address-line1"')}${inp('unit', 'Apartment or unit (optional)', 'autocomplete="address-line2"')}
    <div class="grid2">${inp('city', 'City', 'autocomplete="address-level2"')}<div class="grid2" style="gap:12px">${inp('state', 'State', 'maxlength="2" autocapitalize="characters" placeholder="CT" autocomplete="address-level1"')}${inp('postal', 'ZIP code', 'inputmode="numeric" autocomplete="postal-code" maxlength="10"')}</div></div>`;
  else if (st === 2) body = `<div class="field"><label for="o-employment">Employment</label><select class="input" id="o-employment" data-of="employment">${[['employed','Employed'],['unemployed','Not employed'],['retired','Retired'],['student','Student']].map(([k, l]) => `<option value="${k}" ${f.employment === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${f.employment === 'employed' ? `<div class="grid2">${inp('employer', 'Employer')}${inp('position', 'Job title')}</div>` : ''}
    <div class="field"><label>Where will the money you invest come from?</label><div>${[['employment_income','Job income'],['savings','Savings'],['investments','Investments'],['business_income','Business income'],['inheritance','Inheritance'],['family','Family']].map(([k, l]) => `<label style="display:inline-flex;gap:6px;align-items:center;margin:0 14px 8px 0"><input type="checkbox" class="of-fund" value="${k}" ${(f.funding || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>`;
  else body = `<div class="list" style="margin-bottom:14px">${yn('controlPerson', 'Are you a director, officer or 10% shareholder of a publicly traded company?')}${yn('finraAffiliated', 'Are you, or an immediate family member, affiliated with a stock exchange or FINRA member firm?')}${yn('politicallyExposed', 'Are you a senior political figure?')}${yn('familyExposed', 'Is an immediate family member a senior political figure?')}</div>
    <label style="display:flex;gap:10px;align-items:flex-start;margin-bottom:12px"><input type="checkbox" id="o-agree" ${f.agree ? 'checked' : ''} style="margin-top:4px"> <span class="small">I agree to the brokerage's customer and account agreements and the Pocket Investing Terms, and confirm the information above is accurate. <span class="muted">[Links to the final agreements go here.]</span></span></label>`;
  return `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Open your brokerage account</h1><p class="muted">Step ${st + 1} of ${steps.length}: ${steps[st]}</p></div>
    ${Store.site.alpacaEnv === 'sandbox' ? '<button class="btn ghost sm" data-act="oftest">Fill test details</button>' : ''}</div>
    ${Store.site.alpacaEnv === 'sandbox' ? '<div class="banner text" style="margin-bottom:14px;max-width:640px;font-size:14px"><b>Test environment.</b>&nbsp;Use made-up details here, never your real Social Security number. "Fill test details" does it for you.</div>' : ''}
    <div class="panel" style="padding:20px;max-width:640px">${body}<div class="hint" id="o-err" style="color:var(--loss);min-height:1.2em;margin:6px 0"></div>
    <div style="display:flex;gap:10px">${st > 0 ? '<button class="btn ghost" data-act="ofback">Back</button>' : ''}<button class="btn" data-act="${st < 3 ? 'ofnext' : 'ofsubmit'}">${st < 3 ? 'Continue' : 'Submit application'}</button></div></div>${brokerLine()}`;
}

function readOpenForm(){
  const f = ui.openForm || {};
  $$('[data-of]').forEach(e => { f[e.dataset.of] = e.value; });
  if ($$('.of-fund').length) f.funding = $$('.of-fund').filter(c => c.checked).map(c => c.value);
  const ag = $('#o-agree'); if (ag) f.agree = ag.checked;
  ui.openForm = f; return f;
}

function vStatements(){
  if (!Store.site.realMoney || !Store.signedIn) return '<div class="empty">Statements are available once you have a brokerage account.</div>';
  if (isConnectSite() && ui.real && ui.real.account && ui.real.account.connect) return `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Statements and tax documents</h1></div></div><div class="panel" style="padding:20px;max-width:640px"><p style="margin-top:0">Your monthly statements, trade confirmations and tax forms come from Alpaca, because your account is held there.</p>${extLink(ALPACA_APP, 'Open Alpaca', 'btn')}</div>`;
  if (!ui.docs){ ui.docs = 'loading'; Store.real.docs().then(r => { ui.docs = r.documents; render(); }, e => { ui.docs = []; errToast(e); render(); }); }
  const D = Array.isArray(ui.docs) ? ui.docs : null;
  return `<div class="pagehead"><div>${backLink('#/portfolio', 'Portfolio')}<h1 style="margin-top:6px">Statements and tax documents</h1><p class="muted">Monthly statements, trade confirmations and tax forms from the brokerage.</p></div></div>
  <div class="list">${D ? (D.map(d => `<div class="row"><div class="grow"><b>${esc(d.name || d.type)}</b><div class="small muted">${esc(String(d.date || '').slice(0, 10))}</div></div><a class="btn sm ghost" href="/api/real/documents/${encodeURIComponent(d.id)}" download>Download</a></div>`).join('') || '<div class="empty">No documents yet. Your first monthly statement arrives after your first month.</div>') : '<div class="empty">Loading…</div>'}</div>`;
}

/* Item 144: one order screen for every account: the one opened through Pocket (or connected Alpaca) and linked
   brokerages that can trade. acctId picks the account; otherwise the default from Settings, then the last one used,
   and for a sell, the account that holds the stock. */
function rTradeSheet(sym, side, acctId){
  const R = ui.real, first = pickTradeAccount(sym, side, acctId); if (!first) return false;
  const st = { sym: sym || 'AAPL', side: side || 'buy', by: side === 'sell' ? 'shares' : 'dollars', amt: '', step: 'edit', type: 'market', lp: '', tif: 'day', ext: false, chip: null, acct: first, offer: null, aud: defaultAudience() };
  /* Item 219: extended hours (23/5) for limit orders in the member's own Alpaca account */
  const extOK = () => !!A().alpaca && feat('extHours');
  if (!ui.rsess || Date.now() - ui.rsess.t > 60000) Store.real.session().then(r => { ui.rsess = Object.assign(r, { t: Date.now() }); }).catch(() => {});
  const A = () => tradeAccounts().find(a => a.id === st.acct) || tradeAccounts().find(a => a.canTrade);
  if (!A().notional) st.by = 'shares';
  const held = () => +(((A().positions || []).find(p => p.sym === st.sym) || {}).qty || 0);
  const px = () => (ui.rquotes && ui.rquotes[st.sym]) || Market.price(st.sym);
  openModal('<div id="rts"></div>', sh => {
    const root = sh.querySelector('#rts'), q = id => root.querySelector('#' + id);
    const refreshQuote = () => Store.real.quotes([st.sym]).then(r => { ui.rquotes = Object.assign(ui.rquotes || {}, r.quotes); if (st.step === 'edit'){ const el = q('r-px'); if (el) el.textContent = usd(px()); upd(); } }).catch(() => {});
    function upd(){
      /* Item 155: viewing linked accounts is free; trading in them is part of Pro. */
      if (!A().alpaca && !Store.isPro()){ whyNot(q('r-after'), q('r-rev'), 'Trading in linked accounts is part of Pro. Your Alpaca account trades free.'); return; }
      const lim = st.type === 'limit' ? parseFloat(st.lp) || 0 : 0, a = parseFloat(st.amt) || 0, p = lim > 0 ? lim : px(), shares = st.by === 'dollars' ? a / p : a, dollars = st.by === 'dollars' ? a : a * p;
      q('r-est').textContent = st.by === 'dollars' ? '≈ ' + shs(Math.floor(shares * 1000) / 1000) + ' shares at ' + usd(p) : '≈ ' + usd(dollars);
      let ok = a > 0, after = '';
      const bp = +A().bp || 0, pendIn = !A().alpaca ? 0 : ((R && R.transfers) || []).filter(t => t.direction === 'INCOMING' && ['QUEUED', 'SENT_TO_CLEARING', 'APPROVAL_PENDING', 'PENDING', 'SUBMITTED'].includes(t.status)).reduce((s, t) => s + Number(t.amount || 0), 0);
      let why = a > 0 ? '' : 'Enter an amount to continue.';
      if (st.side === 'buy'){ const left = bp - dollars; after = 'Buying power left: ' + usd(Math.max(0, left));
        if (left < -0.01){ ok = false; why = why || (bp < 0.01 ? (pendIn > 0 ? `Your ${usd(pendIn)} deposit is still on its way, so you don't have buying power yet. You can trade as soon as it arrives, usually within 1 to 3 business days.` : "You don't have any buying power yet. Add money to your account to start trading.")
          : `That's more than the ${usd(bp)} of buying power in ${A().label}. Lower the amount, or tap Max to use all of it.` + (pendIn > 0 ? ` Your ${usd(pendIn)} deposit is still on its way and will add to it.` : '')); } if (st.by === 'dollars' && a > 0 && a < 1){ ok = false; after = 'The minimum order is $1.'; } }
      else { const h = held(); if (!h){ ok = false; why = `You don't own any ${st.sym} in ${A().label}, so there's nothing to sell. Switch to Buy, pick a stock you own, or choose another account.`; } else if (shares > h + 1e-6){ ok = false; why = why || `You own ${shs(h)} shares of ${st.sym}. Lower the amount, or tap Max to sell all of them.`; } else after = "You'll keep " + shs(Math.max(0, h - shares)) + ' shares.'; }
      if (st.by === 'dollars' && !A().notional){ ok = false; why = why || `${A().institution || 'This brokerage'} doesn't take dollar amounts. Switch to Shares to continue.`; }
      if (st.type === 'limit' && st.by === 'dollars'){ ok = false; why = why || 'Limit orders are placed in shares. Switch to Shares to continue.'; }
      if (st.type === 'limit' && !(lim > 0)){ ok = false; why = why || 'Enter a limit price to continue.'; }
      if (st.type === 'limit' && st.tif === 'gtc' && a > 0 && Math.abs(a - Math.round(a)) > 1e-9){ ok = false; why = why || 'Good till canceled orders need whole shares. Enter a whole number, or choose Day for fractional shares.'; }
      whyNot(q('r-after'), q('r-rev'), ok && !why ? '' : (why || after), after);
    }
    function draw(){
      const TA = tradeAccounts();
      root.innerHTML = `<header><h2>${isTestBroker() ? 'Order (test)' : 'Order'}</h2><button class="x" data-close aria-label="Close">×</button></header>
        ${TA.length > 1 ? `<div class="field"><label for="r-acct">Account</label><select class="input" id="r-acct">${TA.map(a => `<option value="${esc(a.id)}"${a.id === st.acct ? ' selected' : ''}${a.canTrade ? '' : ' disabled'}>${a.label}${a.canTrade ? (a.bp != null ? ' · ' + usd(a.bp) + ' buying power' : '') : ' · ' + a.why}</option>`).join('')}</select></div>` : `<p class="small muted" style="margin-top:0">Account: ${A().label}</p>`}
        <div class="field"><label for="r-q">Stock</label>
          <div style="display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface-2)">${logo(st.sym)}<span class="sym">${esc(st.sym)}</span><span class="grow muted ellip" style="flex:1">${esc((Market.MAP[st.sym] || {}).n || '')}</span><b class="num" id="r-px">${usd(px())}</b></div>
          ${lowPriceNote(st.sym)}<input class="input" id="r-q" data-nofocus placeholder="Search name or ticker" autocomplete="off" aria-label="Search for a stock" style="margin-top:8px"><div id="r-res" class="list" style="display:none;margin-top:6px"></div></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px"><div class="seg" id="r-side"><button data-k="buy" class="${st.side === 'buy' ? 'on' : ''}">Buy</button><button data-k="sell" class="${st.side === 'sell' ? 'on' : ''}">Sell</button></div><div class="seg" id="r-by"><button data-k="dollars" class="${st.by === 'dollars' ? 'on' : ''}"${A().notional ? '' : ' disabled title="This brokerage takes whole shares only"'}>Dollars</button><button data-k="shares" class="${st.by === 'shares' ? 'on' : ''}">Shares</button></div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px" id="r-chips">${quickChips(st.side, st.by).map(([k, l]) => `<button class="btn sm ${st.chip === k ? '' : 'ghost'}" data-k="${k}" ${st.side === 'sell' && !held() ? 'disabled' : ''}>${l}</button>`).join('')}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px"><div class="seg" id="r-type"><button data-k="market" class="${st.type === 'market' ? 'on' : ''}">Market</button><button data-k="limit" class="${st.type === 'limit' ? 'on' : ''}">Limit</button></div>${st.type === 'limit' && !(st.ext && extOK()) ? `<div class="seg" id="r-tif"><button data-k="day" class="${st.tif === 'day' ? 'on' : ''}">Day</button><button data-k="gtc" class="${st.tif === 'gtc' ? 'on' : ''}">Good till canceled</button></div>` : ''}</div>
        ${extOK() ? extRow(st) : ''}
        ${st.type === 'limit' ? `<div class="field"><label for="r-lp">Limit price ($)</label><input class="input num" id="r-lp" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(st.lp)}"><div class="hint">${st.side === 'buy' ? 'Buys only at this price or lower.' : 'Sells only at this price or higher.'} ${st.ext && extOK() ? 'Can fill in any session today and cancels at 8:00 PM ET if it hasn\'t filled.' : st.tif === 'gtc' ? 'Stays open until it fills or you cancel it.' : 'Cancels at the end of the day if it hasn\'t filled.'}</div></div>` : ''}
        <div class="field"><label for="r-amt">${st.by === 'dollars' ? 'Amount in dollars' : 'Number of shares'}</label><input class="input num" id="r-amt" type="number" min="0" step="any" inputmode="decimal" value="${esc(st.amt)}"></div>
        <div class="est"><span>Estimate</span><b class="num" id="r-est">—</b></div><div class="hint" id="r-after" style="margin:-6px 0 14px"></div>
        ${washSlot(st.sym, st.side, st.acct === 'alpaca' ? 'alpaca' : st.acct ? 'snap:' + st.acct : null)}
        ${audiencePicker('r-aud', st.aud)}
        ${!A().alpaca && !Store.isPro() ? `<div class="banner" style="margin:0 0 12px"><div style="flex:1"><b>Trade in your linked accounts with Pro</b><div class="small">Viewing them stays free.${Store.billing.on && Store.billing.trialDays ? ` Try Pro free for ${Store.billing.trialDays} days.` : ''}</div></div><button class="btn sm ember" id="r-pro">${Store.billing.on && Store.billing.trialDays ? 'Start free trial' : 'See Pro'}</button></div>` : ''}
        <button class="btn" id="r-rev" style="width:100%">Review order</button>`;
      if (q('r-acct')) q('r-acct').onchange = () => { st.acct = q('r-acct').value; st.chip = null; if (!A().notional && st.by === 'dollars'){ st.amt = convertAmount(st.amt, 'shares', px(), true); st.by = 'shares'; } draw(); };
      wireStockSearch(q('r-q'), q('r-res'), { current: () => st.sym, held: () => (A().positions || []).filter(p => p.qty > 0 && p.kind !== 'crypto').map(p => p.sym),
        onPick: sym => { st.sym = sym; if (st.side === 'sell'){ st.amt = ''; st.chip = null; } if (st.type === 'limit') st.lp = px().toFixed(2); draw(); refreshQuote(); } });
      q('r-side').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.k === st.side) return; st.side = b.dataset.k; st.by = st.side === 'sell' || st.type === 'limit' ? 'shares' : 'dollars'; st.amt = ''; st.chip = null; draw(); };
      q('r-by').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled || b.dataset.k === st.by) return; const p = st.type === 'limit' ? (parseFloat(st.lp) || px()) : px();
        st.amt = st.chip === '1' && st.side === 'sell' ? quickAmount('1', { side: 'sell', by: b.dataset.k, price: p, held: held() }) : convertAmount(st.amt, b.dataset.k, p, st.type === 'limit' && st.tif === 'gtc'); st.by = b.dataset.k; if (st.side === 'buy') st.chip = null; draw(); };
      q('r-chips').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const k = b.dataset.k; st.chip = k;
        st.amt = quickAmount(k, { side: st.side, by: st.by, power: +A().bp || 0, price: st.type === 'limit' ? (parseFloat(st.lp) || px()) : px(), held: held(), whole: st.type === 'limit' }); draw(); };
      q('r-amt').oninput = () => { st.amt = q('r-amt').value; st.chip = null; upd(); };
      q('r-type').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.k === st.type) return; st.type = b.dataset.k; if (st.type === 'limit' && extOK() && Clock.ext().extended){ st.ext = true; st.tif = 'day'; } if (st.type === 'limit'){ if (!st.lp) st.lp = px().toFixed(2); if (st.by === 'dollars'){ st.amt = convertAmount(st.amt, 'shares', parseFloat(st.lp), true); st.by = 'shares'; } if (st.side === 'buy') st.chip = null; } draw(); };
      if (q('r-tif')) q('r-tif').onclick = e => { const b = e.target.closest('button'); if (!b) return; st.tif = b.dataset.k; draw(); };
      if (q('r-ext')) q('r-ext').onchange = () => { st.ext = q('r-ext').checked; if (st.ext) st.tif = 'day'; draw(); };
      if (q('r-golimit')) q('r-golimit').onclick = () => { st.type = 'limit'; st.ext = true; st.tif = 'day'; if (!st.lp) st.lp = px().toFixed(2); if (st.by === 'dollars'){ st.amt = convertAmount(st.amt, 'shares', parseFloat(st.lp), true); st.by = 'shares'; } if (st.side === 'buy') st.chip = null; draw(); };
      if (q('r-lp')) q('r-lp').oninput = () => { st.lp = q('r-lp').value; upd(); };
      if (q('r-aud')) q('r-aud').onchange = () => { st.aud = q('r-aud').value; q('r-aud-h').textContent = audienceHint(st.aud); };
      q('r-rev').onclick = review; if (q('r-pro')) q('r-pro').onclick = () => { closeModal(); proSheet(() => rTradeSheet(st.sym, st.side, st.acct), 'linked'); }; upd();
    }
    function review(){
      const a = parseFloat(st.amt) || 0, p = px();
      st.step = 'review';
      root.innerHTML = `<header><h2>Review order</h2><button class="x" data-close aria-label="Close">×</button></header>
        <div class="list">${[['Account', A().label], ['Order', (st.side === 'buy' ? 'Buy ' : 'Sell ') + st.sym + (st.type === 'limit' ? ` with a limit of ${usd(parseFloat(st.lp))} (${st.ext && extOK() ? 'day, extended hours' : st.tif === 'gtc' ? 'good till canceled' : 'day'})` : ' at market')], st.side === 'sell' && st.chip === '1' ? ['Shares', 'All ' + shs(held())] : [st.by === 'dollars' ? 'Amount' : 'Shares', st.by === 'dollars' ? usd(a) : shs(a)], ['Latest price', usd(p)], ['Estimated ' + (st.by === 'dollars' ? 'shares' : (st.side === 'buy' ? 'cost' : 'proceeds')), st.by === 'dollars' ? shs(Math.floor(a / p * 1000) / 1000) : usd(a * p)]].map(([x, y]) => `<div class="row"><div class="grow muted">${x}</div><b class="num">${y}</b></div>`).join('')}</div>
        <p class="hint" style="margin:14px 0">${A().alpaca && st.type === 'limit' && st.ext && extOK() ? `This order can fill in pre-market, after hours or the overnight session, and cancels at 8:00 PM ET if it hasn't filled. ${esc(Store.disclosures && Store.disclosures.extHours || '')} ${disclose()}`
          : A().alpaca ? `${term('market', 'Market orders')} fill at the next available price, which can differ from the estimate. Orders placed while the market is closed fill after it opens. ${disclose()}`
          : `${st.type === 'market' && !Clock.session().open ? '<b>The market is closed.</b> ' + esc(A().institution || 'Your brokerage') + ' may hold this order until the market opens, or reject it. ' : ''}${st.type === 'market' ? 'Market orders fill at the next available price, which can differ from the estimate. ' : ''}This order goes to your ${esc(A().institution || 'brokerage')} account, and its terms apply. Pocket isn't a broker-dealer.`}</p>
        <div id="r-offer"></div>
        <div style="display:flex;gap:10px"><button class="btn ghost" id="r-back">Back</button><button class="btn" id="r-place" style="flex:1">Place ${st.side} order</button></div>`;
      q('r-back').onclick = () => { st.step = 'edit'; draw(); };
      q('r-place').onclick = async () => {
        q('r-place').disabled = true;
        try { const o = { sym: st.sym, side: st.side, audience: st.aud }; if (st.side === 'sell' && st.chip === '1') o.qty = held(); else if (st.by === 'dollars') o.notional = a; else o.qty = a; if (st.type === 'limit'){ o.type = 'limit'; o.limitPrice = parseFloat(st.lp); o.tif = st.tif; if (st.ext && extOK() && A().alpaca){ o.ext = true; o.tif = 'day'; } }
          const acc = A(); rememberTradeAccount(acc.id);
          if (acc.alpaca && o.ext && !(ui.rsess && ui.rsess.accepted)){ q('r-place').disabled = false; return extAckSheet(() => rTradeSheetResume(st)); }
          if (acc.alpaca){ await Store.real.order(o); closeModal(); toast(`Order sent: ${st.side === 'buy' ? 'buy' : 'sell'} ${st.by === 'dollars' ? usd(a) + ' of' : shs(a)} ${st.sym}. We'll tell you when it fills.`); loadReal(); return; }
          const r = await Store.real.linkOrder(Object.assign({ accountId: acc.snapId, price: px() }, o)); closeModal();
          toast(r.order.status === 'filled' ? `Filled in ${r.order.label || 'your brokerage'}: ${st.side === 'buy' ? 'bought' : 'sold'} ${st.sym}.` : `Order sent to ${r.order.label || 'your brokerage'}. We'll tell you when it fills.`, { ms: 6000 });
          setTimeout(() => loadLinked(true), 1500);
        } catch(e){ q('r-place').disabled = false;
          if (e.code === 'pro'){ closeModal(); return proSheet(() => rTradeSheet(st.sym, st.side, st.acct), 'linked'); }
          if (e.code === 'ext_ack'){ return extAckSheet(() => rTradeSheetResume(st)); }
          if (e.code === 'notional'){ const acc = A(); if (ui.linked) ui.linked.connections.forEach(c => { if (c.accounts.some(x => 'snap:' + x.id === acc.id)) c.noNotional = true; });
            const n = e.shares || 0; q('r-offer').innerHTML = `<div class="banner" style="margin-bottom:12px">${esc(e.message)} ${n >= 1 ? `<div style="margin-top:8px"><button class="btn sm" id="r-whole">Use ${n} whole share${n === 1 ? '' : 's'} (about ${usd(n * (e.price || px()))})</button></div>` : '<div style="margin-top:6px">That amount is less than one share.</div>'}</div>`;
            const w = q('r-whole'); if (w) w.onclick = () => { st.by = 'shares'; st.amt = String(n); st.chip = null; review(); }; return; }
          errToast(e); }
      };
    }
    draw(); refreshQuote();
    root.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(); });
  });
}

/* Item 219: the extended-hours row on the order screen, the one-time risk sheet, and reopening the order after it. */
function extRow(st){
  const X = Clock.ext(), now = X.extended ? `It's the ${X.label.toLowerCase()} now, until ${X.until}.` : X.key === 'regular' ? 'The market is open now.' : 'Trading is closed right now. Your order waits for the next session.';
  if (st.type !== 'limit') return X.extended ? `<div class="banner" style="margin:0 0 12px;font-size:14px"><div style="flex:1">It's the ${esc(X.label.toLowerCase())}. Market orders wait for the 9:30 AM ET open. To trade now, use a limit order with extended hours.</div><button class="btn sm" id="r-golimit">Use a limit order</button></div>` : '';
  return `<label class="row" style="cursor:pointer;margin:0 0 12px;border:1px solid var(--line);border-radius:12px"><div class="grow"><b>Extended hours</b>${earlyTag('extHours')}<div class="small muted">Lets this order fill in pre-market, after hours and the overnight session, 23 hours a day on weekdays. ${esc(now)}</div></div><input type="checkbox" id="r-ext" ${st.ext ? 'checked' : ''} style="width:22px;height:22px" aria-label="Extended hours"></label>`;
}
function extAckSheet(then){
  openModal(`<header><h2>Before you trade outside regular hours</h2><button class="x" data-close aria-label="Close">×</button></header>
    <p style="margin-top:0">${esc((Store.disclosures && Store.disclosures.extHours) || 'Trading outside regular hours carries extra risks.')}</p>
    <ul class="small" style="margin:0 0 12px;padding-left:20px;line-height:1.6"><li>Only limit orders, and they last for the day: unfilled orders cancel at 8:00 PM ET.</li><li>Prices can differ a lot from the regular session, and from the price you see.</li><li>Some stocks don't trade overnight, and any stock can be paused.</li><li>Copied and group trades stay in regular market hours.</li></ul>
    <p class="small muted">Your account is held at Alpaca Securities LLC, member FINRA/SIPC, and Alpaca's extended-hours and overnight trading risk disclosure applies. ${extLink('https://files.alpaca.markets/disclosures/library/ExtHrsOvernightRisk.pdf', 'Read Alpaca\'s extended-hours and overnight risk disclosure', '')}</p>
    <div style="display:flex;gap:10px"><button class="btn ghost" data-close>Not now</button><button class="btn" id="ea-ok" style="flex:1">I understand</button></div>`, sh => {
    sh.querySelector('#ea-ok').onclick = async () => { const b = sh.querySelector('#ea-ok'); b.disabled = true;
      try { await Store.real.extAck(); ui.rsess = Object.assign(ui.rsess || {}, { accepted: true }); closeModal(); then(); } catch (e){ b.disabled = false; errToast(e); } };
  });
}
function rTradeSheetResume(st){ rTradeSheet(st.sym, st.side, st.acct); toast('Thanks. Set your order again and tap Review.'); }

function rTransferSheet(dir){
  const R = ui.real, inst = R.instant || {}, out = dir === 'out';
  if (!(R.banks || []).length) return rBankSheet();
  openModal(`<header><h2>${out ? 'Withdraw to your bank' : 'Deposit from your bank'}</h2><button class="x" data-close aria-label="Close">×</button></header>
    <div class="field"><label for="tr-a">Amount</label><input class="input num" id="tr-a" type="number" min="1" step="0.01" inputmode="decimal" placeholder="0.00"><span class="hint">${out ? 'Available to withdraw: ' + usd(R.balances.withdrawable) : 'From ' + esc(R.banks[0].nickname || 'your bank') + ' ending ' + esc(R.banks[0].last4)}</span></div>
    ${!out ? (inst.enabled ? (inst.eligible ? `<div class="banner" style="margin-bottom:12px;font-size:14px">Pro: up to ${usd(inst.perDeposit, 0)} of this deposit is available to invest right away. The rest is available when the transfer clears.</div>` : `<p class="hint">Instant deposits: ${esc(inst.reason || 'not available')}.</p>`) : '<p class="hint">Deposits usually take 1 to 3 business days to clear. Instant deposits for Pro members are coming soon.</p>') : '<p class="hint">Withdrawals usually arrive in 1 to 3 business days.</p>'}
    <button class="btn" id="tr-go" style="width:100%">${out ? 'Withdraw' : 'Deposit'}</button>`, sh => {
    sh.querySelector('#tr-go').onclick = async () => { const b = sh.querySelector('#tr-go'); b.disabled = true;
      try { const r = await Store.real.transfer(dir, Number(sh.querySelector('#tr-a').value), out ? askCode('Enter the 6-digit code from your authenticator app to confirm this withdrawal.') : undefined); closeModal(); toast(out ? 'Withdrawal requested.' : (r.instant ? `Deposit started. ${usd(r.instant)} is available to invest now.` : 'Deposit started. It usually clears in 1 to 3 business days.')); loadReal(); }
      catch(e){ b.disabled = false; if (e.contact && out){ const amt = sh.querySelector('#tr-a').value; closeModal(); toast(e.message); supportSheet({ topic: 'money', body: `I'd like to withdraw more than the daily limit. Amount: $${amt}. Reason: ` }); } else errToast(e); } };
  });
}

function rBankSheet(){
  const sandbox = ui.real && ui.real.alpacaEnv === 'sandbox';
  openModal(`<header><h2>Link your bank</h2><button class="x" data-close aria-label="Close">×</button></header>
    ${sandbox ? `<p class="muted" style="margin-top:0">Test environment: enter test bank details. In the live app, you'll sign in to your bank securely through Plaid instead.</p>
      <div class="field"><label for="bk-o">Account owner's name</label><input class="input" id="bk-o" value="${esc(Store.displayName(Store.myPid))}"></div>
      <div class="grid2"><div class="field"><label for="bk-r">Routing number</label><input class="input num" id="bk-r" inputmode="numeric" maxlength="9" value="121000358"></div><div class="field"><label for="bk-a">Account number</label><input class="input num" id="bk-a" inputmode="numeric" maxlength="17" value="32131231abc"></div></div>
      <div class="field"><label for="bk-t">Account type</label><select class="input" id="bk-t"><option value="CHECKING">Checking</option><option value="SAVINGS">Savings</option></select></div>
      <button class="btn" id="bk-go" style="width:100%">Link bank</button>`
    : `<p class="muted" style="margin-top:0">You'll sign in to your bank through Plaid, a secure service used by most finance apps. Pocket never sees your bank password.</p><button class="btn" disabled style="width:100%">Connect with Plaid (coming next)</button>`}`, sh => {
    const go = sh.querySelector('#bk-go'); if (!go) return;
    sh.querySelector('#bk-a').value = '123456789';
    go.onclick = async () => { go.disabled = true; try { await Store.real.bank({ code: askCode('Enter the 6-digit code from your authenticator app to confirm this bank account.'), owner: sh.querySelector('#bk-o').value, routing: sh.querySelector('#bk-r').value, account: sh.querySelector('#bk-a').value, type: sh.querySelector('#bk-t').value, nickname: 'Checking' }); closeModal(); toast('Bank linked.'); loadReal(); } catch(e){ go.disabled = false; errToast(e); } };
  });
}

/* Real-money copy requests: nothing is placed until the member approves. */
/* "Checking ending 6789"; a nickname or bank name is added only when it says something new. */
function bankLabel(b){ if (!b) return 'Bank account'; const ty = String(b.type || '').toLowerCase(), Ty = ty ? ty[0].toUpperCase() + ty.slice(1) : 'Account', core = `${b.bankName ? esc(b.bankName) + ' ' + ty : Ty} ending ${b.last4 || ''}`.trim(), nick = String(b.nickname || '').trim();
  return nick && nick.toLowerCase() !== ty && nick.toLowerCase() !== 'bank account' ? `${nick} · ${core}` : core; }
function realCopySection(pendingOnly){
  if (ui.realReq == null){ ui.realReq = 'loading'; Store.real.copyRequests().then(r => { ui.realReq = r.requests; render(); }, () => { ui.realReq = []; }); }
  const L = Array.isArray(ui.realReq) ? ui.realReq : [], pend = L.filter(r => r.status === 'pending'), recent = L.filter(r => r.status !== 'pending').slice(0, 5);
  const S = { placed: 'Order placed', filled: 'Filled', declined: 'Declined', expired: 'Expired', failed: "Couldn't place" };
  if (pendingOnly && !pend.length) return ''; if (!pend.length && !recent.length) return '';
  return `${pend.length ? `<section class="block"><header><h2>Waiting for your approval</h2>${isTestBroker() ? '<span class="tag">Test</span>' : ''}</header>${pend.map(r => `<article class="post" style="border-color:var(--ember)">
      <div class="meta"><div class="grow"><b>${esc(r.leader)} ${r.side === 'buy' ? 'bought' : 'sold'} ${esc(r.sym)}</b> <span class="small muted">at ${usd(r.leaderPrice)}${r.gid ? ' for ' + esc((Store.get('groups', r.gid) || {}).name || 'your group') : ''}</span></div><span class="tag ember">${timeLeft(r.expiresTs)}</span></div>
      <p style="margin:8px 0">Approve to ${r.side} <b>${shs(r.suggested)}</b> shares of ${esc(r.sym)} (about ${usd(r.suggested * Market.price(r.sym))}), sized to your account. Nothing happens unless you approve.</p>${typeof copyAccountPicker === 'function' ? copyAccountPicker(r) : ''}
      <div class="acts"><button class="btn ember" data-act="rcopy" data-id="${r.id}" data-k="full">Approve</button><button class="btn ghost" data-act="rcopy" data-id="${r.id}" data-k="half">Half size</button><button class="btn ghost" data-act="rcopy" data-id="${r.id}" data-k="decline">Decline</button></div></article>`).join('')}</section>` : ''}
    ${recent.length && !pendingOnly ? `<section class="block"><header><h2>Recent copies</h2></header><div class="list">${recent.map(r => `<div class="row"><div class="grow"><b>${r.side === 'buy' ? 'Buy' : 'Sell'} ${esc(r.sym)}</b> <span class="small muted">copying ${esc(r.leader)}</span>${r.reason ? `<div class="small muted">${esc(r.reason)}</div>` : ''}</div><span class="small">${S[r.status] || r.status}${r.fillPrice ? ' at ' + usd(r.fillPrice) : ''}</span></div>`).join('')}</div></section>` : ''}`;
}
