"""Features page, member help guide and club officer handbook (batch 7). Built by site_pages.py into public/site/."""

CSS = '''<style>
.ftag{display:inline-block;font-size:12.5px;font-weight:600;padding:1px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted);white-space:nowrap;margin:2px 4px 2px 0}
.ftag.pro{background:color-mix(in srgb,var(--blue) 12%,transparent);border-color:transparent;color:var(--blue)}
.ftag.gpro{background:color-mix(in srgb,var(--ember) 18%,transparent);border-color:transparent;color:var(--ember-ink)}
.ftag.ea{background:color-mix(in srgb,var(--gain) 14%,transparent);border-color:transparent;color:var(--gain)}
@media (prefers-color-scheme: dark){.ftag.gpro{color:var(--ember)}}
.ftbl td:first-child{width:34%;font-weight:600;color:var(--ink)} .ftbl td:last-child{width:150px}
@media (max-width:640px){.ftbl td{display:block;width:auto!important;border:0;padding:4px 0}.ftbl tr{display:block;border-bottom:1px solid var(--line);padding:10px 0}.ftbl thead{display:none}}
.toc{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 6px}.toc a{border:1px solid var(--line);border-radius:999px;padding:4px 12px;text-decoration:none;font-size:14.5px;color:var(--ink);background:var(--surface)}
.topics{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-top:18px}.topics a{display:block;text-decoration:none;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px 18px;color:var(--text)}
.topics a b{display:block;color:var(--ink);font-family:var(--f-head);font-size:17px;margin-bottom:4px}.topics a span{color:var(--muted);font-size:14.5px}
.search{width:100%;font:16px var(--f-body);padding:12px 14px;border:1.5px solid var(--line);border-radius:12px;background:var(--surface);color:var(--text);margin-top:14px}
.crumb{font-size:14px;margin:0 0 10px}.crumb a{text-decoration:none}
.steps2{counter-reset:n;list-style:none;padding:0}.steps2 li{counter-increment:n;position:relative;padding-left:38px;margin:12px 0}.steps2 li::before{content:counter(n);position:absolute;left:0;top:1px;width:26px;height:26px;border-radius:50%;background:var(--navy);color:#fff;font:700 13px var(--f-head);display:flex;align-items:center;justify-content:center}
@media (prefers-color-scheme: dark){.steps2 li::before{background:var(--blue)}}
.next{display:flex;justify-content:space-between;gap:12px;margin-top:36px;padding-top:18px;border-top:1px solid var(--line);font-weight:600}
.page p{margin:0 0 12px}.page h2 + p, .page .lead{margin-top:0}
.page h3{font-family:var(--f-head);font-size:18px;margin:22px 0 6px;color:var(--ink)}
</style>'''

F, P, G, EA = '<span class="ftag">Free</span>', '<span class="ftag pro">Pro</span>', '<span class="ftag gpro">Group Pro</span>', '<span class="ftag ea">Early access</span>'
def table(rows):
    return '<table class="tbl ftbl"><thead><tr><th>Feature</th><th>What it does</th><th>Plan</th></tr></thead><tbody>' + ''.join(f'<tr><td>{a}</td><td>{b}</td><td>{c}</td></tr>' for a, b, c in rows) + '</tbody></table>'

FEATURE_AREAS = [
  ('accounts', 'Accounts and trading', [
    ('Your own brokerage account', 'Open or connect an account with one of our brokerage partners, in your name. Today that is Alpaca Securities LLC, member FINRA/SIPC. Deposits, withdrawals, statements and tax documents.', F + EA),
    ('Link your other brokerages', 'See accounts at other brokerages next to your account, with balances and holdings refreshed for you. Read-only unless you turn on trading.', F + EA),
    ('Trade in linked accounts', 'Place orders in a linked account from Pocket, where the brokerage allows it.', P + EA),
    ('Stocks and ETFs', 'Market and limit orders, and fractional shares by dollar amount.', F),
    ('Trade 23/5', 'Extended hours and the overnight session: limit orders in your account from Sunday 8:00 PM to Friday 8:00 PM ET. Copied and group trades stay in regular hours.', F + EA),
    ('Pocket Practice', 'A practice-money version of Pocket to learn the app, test ideas and join leagues, with nothing at risk.', F),
    ('Watchlist, price alerts and news', 'Follow stocks, get an alert when a price crosses a level, and see news on what you own.', F),
    ('Portfolio check', 'Concentration, fund fees, overlapping funds and dividends, in about 30 seconds.', F),
    ('Goals', 'Set a target, like $10,000 by 2028, and see your progress and what to put in each month.', F),
  ]),
  ('copying', 'Following and copying investors', [
    ('Follow investors', 'See an investor\'s trades and posts in your feed.', F),
    ('Track records', 'Results with the time period always shown, worst drop, yearly swings, typical holding time and trades a month. Free members see the past 3 months.', F),
    ('Full records and compare', 'Every month since an investor started, win rate, best and worst months, and up to three investors side by side.', P),
    ('"What if I\'d copied them"', 'A hypothetical: what an amount you choose would have done copying an investor over a period, next to the S&amp;P 500.', P),
    ('Copy in Pocket Practice', 'Copy an investor\'s trades with practice money.', F),
    ('Copy in your account', 'Each trade arrives as a request sized to your account: approve it, take half, or decline. Nothing copies on its own.', P + EA),
    ('Copy controls', 'Cap how much a copied buy can spend, scale copies down, skip stocks or sectors, or pause copying.', F),
    ('Values filters', 'Leave out companies in categories you\'d rather not own, in copies and lists.', P),
    ('Famous portfolios', 'Holdings from well-known investors\' public 13F filings, with a practice "try this mix".', F),
  ]),
  ('groups', 'Groups and investment clubs', [
    ('Observe a group', 'Watch a group\'s activity and performance without joining as a member.', F),
    ('Full group membership', 'Vote on proposals and get the Lead Trader\'s trades as approval requests.', P),
    ('Run a group', 'Templates for clubs, families, friends and pooled clubs, with roles, join rules and invite links.', G),
    ('Proposals and votes', 'Trade ideas and rule changes with a quorum and a pass rule you choose. Group rules are checked before a trade goes out.', G),
    ('Roles', 'Owner, Admin, Lead Trader, Junior Trader, Analyst, Risk Manager, Moderator, Treasurer and Assistant Treasurer, with stand-ins.', G),
    ('Meetings', 'A live agenda with open votes, what changed since last time, attendance and minutes.', G),
    ('Ideas and research', 'A shared watchlist and stock studies that become proposals when the group is ready.', G),
    ('Channels and chat', 'Topic channels inside a group, plus an optional feed to your group\'s Discord or Slack.', G),
    ('Club books', 'Unit values, dues and withdrawals with two approvals, a monthly close a second officer signs off, member statements and K-1 worksheets.', G),
    ('Documents', 'A vault for your agreement, minutes and tax files, and draft templates to start from.', G),
    ('Challenges and outlook', 'Practice-money challenges between groups, and a weekly group outlook vote. No prizes.', G),
    ('Split the cost', 'Share the Group Pro price among members.', G),
  ]),
  ('pro', 'Pro tools across your accounts', [
    ('Money tools', 'Every account together: value, gains, uninvested cash and what it earns, sectors and top holdings.', P),
    ('Dividend income', 'Estimated yearly income and a 12-month calendar.', P),
    ('Gains and taxes', 'Realized gains by year, open tax lots, possible wash sales across brokerages, and a CSV for your tax preparer. Information, not a tax form.', P),
    ('Auto-invest', 'Scheduled buys and a target mix that shows the orders to rebalance, or places them if you choose. Pause any time.', P + EA),
    ('Household', 'See your accounts together with a partner. Each of you shares nothing, totals, or totals and holdings.', P),
    ('Insider trades and reminders', 'Form 4 insider buys and sales on stocks you own or watch, earnings reminders and a news digest.', P),
    ('Trade journal', 'Private notes on why you bought and how it went. Free members keep 5.', F + P),
    ('Strategy portfolios', 'Up to five extra practice portfolios to test ideas side by side.', P),
    ('Gift Pro', 'Give 3, 6 or 12 months of Pro, paid once.', F),
  ]),
  ('community', 'Community and learning', [
    ('Feed, posts and comments', 'Share ideas and trades, mention members, and save posts.', F),
    ('Profiles', 'A public profile with your record if you choose, badges, and what you\'re watching.', F),
    ('Lessons', 'Eight short lessons with quizzes, and Learner and Scholar badges.', F),
    ('Predictions', 'Public price calls scored on the closing price on the date you pick.', F),
    ('Leagues', 'Practice-money competitions with friends. Bragging rights only.', F),
    ('Trending on Pocket', 'Most bought, watched and discussed this week, counted by members, with the method shown.', F),
    ('Creators', 'Founding Leaders build a group around their investing; followers choose whether to copy each trade.', F),
  ]),
  ('safety', 'Safety and privacy', [
    ('Two-step sign-in', 'An authenticator code at sign-in, backup codes, and fresh codes for withdrawals and bank changes. Required for your account.', F),
    ('Who sees your trades', 'Show each trade to everyone, your followers, or only you. Hide your holdings from your profile.', F),
    ('Security alerts', 'Alerts for new sign-ins and security changes, and a log of recent events.', F),
    ('Notifications you control', 'Choose push and email for each kind of notification, with group chatter bundled.', F),
    ('Your data', 'Download your data or delete your account from Settings.', F),
  ]),
]

FEATURES = '<h1>Everything in Pocket Investing</h1><p class="lead">Every feature, what it does, and which plan it\'s on.</p>' + \
  '<nav class="toc" aria-label="Areas">' + ''.join(f'<a href="#{k}">{t}</a>' for k, t, _ in FEATURE_AREAS) + '</nav>' + \
  f'<p>{F} on every plan · {P} Pocket Pro, $9.99 a month · {G} per group, from $19.99 a month · {EA} opening to early-access members first</p>' + \
  ''.join(f'<h2 id="{k}">{t}</h2>' + table(rows) for k, t, rows in FEATURE_AREAS) + \
  '<div class="card" style="margin-top:28px"><b>Good to know.</b> Brokerage services are provided by our brokerage partner, Alpaca Securities LLC, member FINRA/SIPC. Pocket Investing, Inc. is not a broker-dealer or investment adviser, and nothing on Pocket is a recommendation. Track records show their time period, and past results don\'t predict future returns. <a href="/site/pricing.html">Compare plans</a> · <a href="/site/help/">Help guide</a> · <a href="/site/disclosures.html">Disclosures</a></div>'

# ---------------- help guide ----------------
def crumb(t): return f'<p class="crumb"><a href="/site/help/">Help</a> › {t}</p>'
HELP_TOPICS = [
 ('getting-started', 'Getting started', 'Sign up, add Pocket to your Home Screen, and set up your profile.', '''
<h2>Get in</h2><p>Request early access at <a href="/#invite">pocketinvesting.com</a>, or use an invite link from a member of a group. You can try the <a href="https://demo.pocketinvesting.com">demo</a> any time without an account: it uses sample people and simulated prices.</p>
<h2>Add Pocket to your Home Screen</h2><p>Pocket runs in your phone's browser. Add it to your Home Screen and it opens full screen, with notifications for approvals and alerts.</p>
<ol class="steps2"><li><b>iPhone:</b> open pocketinvesting.com in Safari, tap Share, then <i>Add to Home Screen</i>.</li><li><b>Android:</b> open it in Chrome, tap the menu, then <i>Install app</i> or <i>Add to Home screen</i>.</li><li>Open Pocket from the new icon and allow notifications when asked.</li></ol>
<h2>Set up your account</h2><ol class="steps2"><li>Turn on two-step sign-in in Profile. It's required before you open your account.</li><li>Add a short bio and choose who sees your trades (Settings, Privacy).</li><li>Make a first trade, follow an investor, or join a group. The Getting started list on Home tracks your progress.</li></ol>
<h2>Pocket Practice</h2><p>Pocket Practice, at <a href="https://app.pocketinvesting.com">app.pocketinvesting.com</a>, uses practice money so you can learn, test ideas, copy investors and join leagues with nothing at risk. It has its own sign-in, separate from your account, and practice balances have no cash value.</p>'''),
 ('accounts', 'Your brokerage accounts', 'Open or connect an account with one of our brokerage partners, link other brokerages, and move money.', '''
<h2>Open or connect an account with a brokerage partner</h2><p>Your account is held by our brokerage partner, today Alpaca Securities LLC, member FINRA/SIPC, in your name. Pocket never holds your money.</p>
<ol class="steps2"><li>Go to Portfolio and choose <i>Open your account</i>, or <i>Connect</i> if you already have an Alpaca account.</li><li>Answer the account questions and agree to Alpaca's agreements. Approval usually takes minutes, sometimes a business day.</li><li>Link a bank and add money. Deposits and withdrawals need a fresh two-step code.</li></ol>
<h2>Link accounts at other brokerages</h2><p>See your other brokerage accounts in one place. You sign in with your broker on their own secure page through our connection partner, so Pocket never sees your brokerage password.</p>
<ol class="steps2"><li>Portfolio, <i>Link a brokerage</i>.</li><li>Pick your brokerage and sign in there.</li><li>Back in Pocket, your balances and holdings appear under Your accounts. Use <i>Refresh</i> any time; <i>Disconnect</i> removes the link.</li></ol>
<p>Linked accounts are visible only to you. With Pro, you can trade in a linked account where the brokerage allows it. For money, statements and taxes on a linked account, contact that brokerage.</p>
<h2>Statements and tax documents</h2><p>Monthly statements and tax documents for your account are in Portfolio, under Brokerage statements and tax documents.</p>'''),
 ('trading', 'Trading', 'Buy and sell, order types, alerts, and the portfolio check.', '''
<h2>Place an order</h2><ol class="steps2"><li>Open a stock or ETF and tap <i>Buy</i> or <i>Sell</i>.</li><li>Choose dollars or shares, and a market or limit order. Fractional shares are available by dollar amount for many stocks.</li><li>Pick the account if you have more than one, review, and confirm.</li></ol>
<p>Market orders fill at the next available price, which can differ from the price you saw.</p>
<h2>Trade 23/5: extended hours and overnight</h2><p>In your account you can trade 23 hours a day on weekdays, from Sunday 8:00 PM to Friday 8:00 PM ET:</p>
<ul><li><b>Overnight session:</b> 8:00 PM to 4:00 AM ET</li><li><b>Pre-market:</b> 4:00 AM to 9:30 AM ET</li><li><b>Regular market:</b> 9:30 AM to 4:00 PM ET</li><li><b>After hours:</b> 4:00 PM to 8:00 PM ET</li></ul>
<p>Outside regular hours, choose <i>Limit</i> and turn on <i>Extended hours</i>. These orders last for the day and cancel at 8:00 PM ET if they haven't filled. Some stocks don't trade overnight, and there's no overnight session before a market holiday. The first time, Pocket shows the risks and asks you to confirm. Copied and group trades always stay in regular market hours. Extended-hours trading carries extra risk; see <a href="/site/disclosures.html">Disclosures</a>.</p>
<h2>Watchlist and alerts</h2><p>Tap <i>Watch</i> on a stock to follow it, and <i>Set alert</i> to be told when the price crosses a level.</p>
<h2>Portfolio check</h2><p>From Portfolio, run the free check: how concentrated you are, what your funds charge, which funds overlap, and your dividend income. It's information, not a recommendation.</p>
<h2>Goals</h2><p>Set a goal on Home, like $10,000 by 2028, and Pocket shows your progress and what you'd need to put in each month.</p>'''),
 ('copying', 'Following and copying', 'Track records, copy requests, and copy controls.', '''
<h2>Read a track record</h2><p>Every record shows its time period. You'll see the change since the investor started (or the past 3 months on Free), their worst drop, yearly swings, typical holding time and how often they trade. Practice-money results are labeled. Past results don't predict future returns.</p>
<h2>Start copying</h2><ol class="steps2"><li>Open the investor's profile and tap <i>Copy trades</i>.</li><li>Pick the account and your copy controls: a cap per buy, a size (for example half), stocks or sectors to skip.</li><li>When they trade, you get a request sized to your account.</li></ol>
<h2>Approve a request</h2><p>Each request shows the trade, the size for your account and how long it stays open. Choose <i>Approve</i>, <i>Half size</i> or <i>Decline</i>. If you don't answer in time, it expires and nothing happens. Your copy fills at the price when you approve, which can differ from the leader's.</p>
<p>Copying in Pocket Practice is free. Copying in your account is part of Pro.</p>
<h2>Copy a portfolio</h2><p>To catch up with someone's current holdings, use <i>Copy their portfolio</i> and choose an amount. Pocket shows the orders before you confirm.</p>
<h2>"What if I'd copied them"</h2><p>Pro members see a hypothetical on investor profiles: what an amount would have done copying them over a period, next to the S&amp;P 500. It assumes every trade was copied in proportion and is never shown in ads.</p>'''),
 ('groups', 'Groups', 'Join a group, vote, and get the Lead Trader\'s trades.', '''
<h2>Join or observe</h2><p>Find groups in Groups, Discover. Anyone can observe a group to see its activity and performance. Full members vote and receive the Lead Trader's trades as approval requests; full membership is part of Pro. Some groups ask you to request to join, or are invite-only.</p>
<h2>Proposals and votes</h2><p>Members with the right role pitch a trade idea or a rule change. Each group sets its quorum (how many must vote) and pass rule (majority or two-thirds) and how long voting stays open. Results and who voted are shown when voting closes.</p>
<h2>Trades from the Lead Trader</h2><p>When the Lead Trader trades for the group, each member gets a request sized to their own account, the same as copying an investor. Some groups have a Risk Manager review trades against the group's rules first.</p>
<h2>Channels, ideas and meetings</h2><p>Groups can have topic channels, a shared watchlist and stock studies, and meetings with an agenda and minutes. Running a group? See the <a href="/site/help/clubs.html">Club officer handbook</a>.</p>
<h2>Leagues and challenges</h2><p>Leagues are practice-money competitions among friends. Groups can challenge other groups. Both use practice money only, with no prizes.</p>'''),
 ('pro-tools', 'Pro tools', 'Money tools, gains and taxes, auto-invest and household.', '''
<h2>Money tools</h2><p>Portfolio, Tools, <i>Money tools</i> brings your account and linked brokerages together: value, gains, uninvested cash and the rate each brokerage pays on it, sectors and top holdings. The Dividend income tab estimates yearly income and shows a 12-month calendar.</p>
<h2>Gains and taxes</h2><p>The Gains and taxes tab lists realized gains by year (short and long term), your open tax lots with days until long-term, possible wash sales across your brokerages, and a CSV for your tax preparer. It's information for you and your preparer, not a tax form. Order screens warn you when a buy would follow a recent loss sale of the same stock.</p>
<h2>Auto-invest</h2><ol class="steps2"><li>Portfolio, Tools, <i>Auto-invest</i>, then <i>New plan</i>.</li><li>Choose a scheduled buy (one stock or fund, an amount and how often) or a target mix (stocks and funds with target percentages; the rest stays in cash).</li><li>For a target mix, choose how far a holding can drift and whether Pocket shows you the orders to approve or places them for you.</li></ol>
<p>Orders are market orders, placed during market hours. A buy is skipped if the account doesn't have the cash. Holdings that aren't in your mix are left alone. Selling to rebalance can create taxable gains. Pause or delete a plan any time.</p>
<h2>Household</h2><p>Portfolio, Tools, <i>Household</i>: invite your partner by username. Each of you chooses to share nothing, your totals, or totals and holdings, and either of you can end it. Only the two of you see it.</p>
<h2>Insider trades, reminders and the digest</h2><p>Pro members get alerts for insider buys and sales (from SEC Form 4) on stocks they own or watch, reminders before earnings, and a daily or weekly news digest. Turn each on or off in Settings, Notifications.</p>
<h2>Journal and strategies</h2><p>Keep private notes on trades in the Journal. Strategy portfolios are up to five extra practice portfolios to test ideas side by side.</p>'''),
 ('community', 'Community and learning', 'Posts, predictions, lessons and community rules.', '''
<h2>Posts and comments</h2><p>Share ideas from Home. Mention members with @, tag stocks with $, and save posts for later. Keep it honest: no hype, no promises, and label opinions. See the <a href="/site/guidelines.html">Community guidelines</a>.</p>
<h2>Predictions</h2><p>On any stock page, tap <i>Make a call</i>: above or below a price, on a date one week to one year away. Calls are public and scored on that day's closing price. You can delete a call only in its first hour.</p>
<h2>Lessons and badges</h2><p>Learn has eight short lessons with a three-question quiz. Finish three for the Learner badge and all eight for Scholar. Lessons are general education, not advice about your situation.</p>
<h2>Trending</h2><p>Explore shows the stocks most bought, watched and discussed by members this week, counted by member and shown only when at least three members count. It's a count of activity, not a recommendation.</p>
<h2>Report or block</h2><p>Use <i>Report</i> on any post, comment, profile or group, and <i>Block</i> on a profile. The Pocket team reviews every report.</p>'''),
 ('privacy-security', 'Privacy and security', 'Two-step sign-in, who sees your trades, and your data.', '''
<h2>Two-step sign-in</h2><ol class="steps2"><li>In Profile, choose <i>Turn on two-step sign-in</i>.</li><li>Scan the code with an authenticator app and enter the 6-digit code.</li><li>Save your backup codes somewhere safe.</li></ol>
<p>Withdrawals and bank changes need a fresh code. If two-step sign-in is reset, money moves pause for 48 hours. Pocket will never ask for your password or codes.</p>
<h2>Who sees your trades</h2><p>In Settings, Privacy, choose a default for your trades: everyone, your followers, or only you. You can change it on each trade. You can also hide your holdings from your profile. Linked accounts and household views are visible only to you (and your household partner, as you choose).</p>
<h2>Your data</h2><p>Download a copy of your data or delete your account from Settings. See the <a href="/site/privacy.html">Privacy Policy</a> and <a href="/site/security.html">Security</a>.</p>'''),
 ('plans-billing', 'Plans and billing', 'Free, Pro and Group Pro, trials, gifts and referrals.', '''
<h2>Plans</h2><p>Trading in your own account is free. Pro is $9.99 a month or $99 a year. Group Pro is per group, by size. See <a href="/site/pricing.html">Pricing</a> and <a href="/site/features.html">every feature</a>.</p>
<h2>Trials and cancelling</h2><p>Pro and Group Pro start with a 14-day trial, no card needed. Cancel any time from Profile; your plan stays on until the end of the period you paid for. If a plan ends, you keep everything on the Free plan, including your money, statements and records.</p>
<h2>Splitting Group Pro</h2><p>A group's Owner can split the Group Pro price among members, with a $2 minimum share.</p>
<h2>Gifts and referrals</h2><p>Give Pro as a gift for 3, 6 or 12 months, paid once. Invite friends with your referral link; rewards are described in the <a href="/site/referral-terms.html">Referral program terms</a>.</p>'''),
 ('notifications', 'Notifications', 'Push and email, and what each kind covers.', '''
<h2>Turn on notifications</h2><p>Add Pocket to your Home Screen, open it, and allow notifications. On a computer, your browser asks the first time.</p>
<h2>Choose what you get</h2><p>Settings, Notifications lists each kind (approvals, price alerts, groups, mentions, money and security, reminders, digest and more), with push and email for each. Some notices, like orders, deposits and security, can't be turned off; you choose push, email or both. Busy group chat is bundled so your phone doesn't buzz for every message.</p>'''),
]

def help_index():
    cards = ''.join(f'<a href="/site/help/{s}.html" data-k="{t.lower()} {d.lower()}"><b>{t}</b><span>{d}</span></a>' for s, t, d, _ in HELP_TOPICS)
    cards += '<a href="/site/help/clubs.html" data-k="club officer handbook treasurer books votes meetings"><b>Club officer handbook</b><span>Running a group or club: roles, votes, books, statements and documents.</span></a>'
    return ('Help', 'How to use Pocket Investing, step by step.', CSS + f'''<h1>Help</h1><p class="lead">How to use Pocket, step by step.</p>
<input class="search" id="hs" type="search" placeholder="Search help, e.g. auto-invest, two-step, votes" aria-label="Search help">
<div class="topics" id="ht">{cards}</div><p id="hn" hidden>No topics match. Try another word, or email <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a>.</p>
<h2>Still stuck?</h2><p>Use <i>Feedback</i> in the app, or email <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a> with your username (never your password). See also the <a href="/site/faq.html">FAQ</a>.</p>
<script>(() => {{ const s = document.getElementById('hs'), cards = [...document.querySelectorAll('#ht a')], none = document.getElementById('hn');
  const T = {json.dumps(dict([(s, strip(b).lower()) for s, _, _, b in HELP_TOPICS] + [('clubs', strip(CLUBS).lower())]))};
  s.addEventListener('input', () => {{ const q = s.value.trim().toLowerCase(); let n = 0;
    cards.forEach(a => {{ const slug = a.getAttribute('href').split('/').pop().replace('.html', ''); const hit = !q || a.dataset.k.includes(q) || (T[slug] || '').includes(q) || false; a.hidden = !hit; if (hit) n++; }});
    none.hidden = n > 0; }}); }})();</script>''')

import json, re, html as _h
def strip(b): return ' '.join(_h.unescape(re.sub(r'<[^>]+>', ' ', b)).split())

def help_pages():
    out = {}
    for i, (s, t, d, b) in enumerate(HELP_TOPICS):
        prev = HELP_TOPICS[i - 1] if i else None; nxt = HELP_TOPICS[i + 1] if i + 1 < len(HELP_TOPICS) else None
        nav = '<div class="next">' + (f'<a href="/site/help/{prev[0]}.html">← {prev[1]}</a>' if prev else '<span></span>') + (f'<a href="/site/help/{nxt[0]}.html">{nxt[1]} →</a>' if nxt else '<a href="/site/help/clubs.html">Club officer handbook →</a>') + '</div>'
        out[s] = (t + ' · Help', d, CSS + crumb(t) + f'<h1>{t}</h1><p class="lead">{d}</p>' + b + nav)
    return out

CLUBS = '''<h1>Club officer handbook</h1><p class="lead">Running a group or investment club on Pocket: setup, roles, votes, books and records.</p>
<nav class="toc" aria-label="Sections"><a href="#setup">Set up</a><a href="#roles">Roles</a><a href="#votes">Proposals and votes</a><a href="#trades">Trades</a><a href="#meetings">Meetings</a><a href="#ideas">Ideas</a><a href="#books">Club books</a><a href="#money">Dues and withdrawals</a><a href="#close">Monthly close</a><a href="#tax">Statements and taxes</a><a href="#docs">Documents</a><a href="#plan">Paying for it</a><a href="#handoff">Handoffs</a></nav>
<div class="card"><b>Before you start.</b> Pocket doesn't hold club money. Members invest in their own accounts and approve the group's trades, or your club keeps a shared account at its own brokerage and uses Pocket for the books, votes and records. Club books on Pocket use practice money for pooled accounts. Talk to a lawyer and a tax preparer about how your club is set up.</div>
<h2 id="setup">1. Set up your group</h2><ol class="steps2"><li>Groups, <i>Start a group</i>, and pick a template: Investment club, Family, Friends or Pooled club. Each sets sensible rules you can change.</li><li>Write your goal and rules in plain words. Members see them before joining.</li><li>Choose how people join: open, request to join, or invite only. Set a member limit and a minimum account value if you want.</li><li>Share your invite link, or an observer link for people who just want to watch.</li></ol>
<h2 id="roles">2. Roles</h2><table class="tbl"><tbody>
<tr><td><b>Owner</b></td><td>Runs the group, its plan and settings. Can do everything an Admin can.</td></tr>
<tr><td><b>Admin</b></td><td>Manages members, roles, rules and channels.</td></tr>
<tr><td><b>Lead Trader</b></td><td>Places the group's trades, which reach members as approval requests.</td></tr>
<tr><td><b>Junior Trader</b></td><td>Helps with trading under the Lead Trader.</td></tr>
<tr><td><b>Analyst</b></td><td>Researches stocks and writes studies and proposals.</td></tr>
<tr><td><b>Risk Manager</b></td><td>Reviews trades against the group's rules before they go out, if the group turns that on.</td></tr>
<tr><td><b>Moderator</b></td><td>Keeps discussion on track and handles reports.</td></tr>
<tr><td><b>Treasurer and Assistant Treasurer</b></td><td>Keep the club books: dues, withdrawals, valuations and the monthly close.</td></tr>
<tr><td><b>Member</b></td><td>Votes and receives the group's trades as requests.</td></tr>
<tr><td><b>Observer</b></td><td>Watches activity and performance. Doesn't vote or see the books.</td></tr></tbody></table>
<h2 id="votes">3. Proposals and votes</h2><p>In Settings, choose who can propose, the quorum (the share of members who must vote), the pass rule (a majority or two-thirds of votes cast) and how many days voting stays open. You can also cap any one position at a share of the portfolio and limit what the group can buy.</p>
<p>A proposal can be a trade idea or a change to strategy or policy. When voting closes, the result and turnout are posted, and a passed trade idea goes to the Lead Trader.</p>
<h2 id="trades">4. How the group's trades reach members</h2><p>When the Lead Trader trades, each member gets a request sized to their own account and approves, takes half or declines within the window your group sets. If your group uses a Risk Manager, they review the trade first. Your group page shows what share of requests members copied.</p>
<h2 id="meetings">5. Meetings</h2><p>Schedule a meeting from the Meetings tab. The agenda pulls in open votes and what changed since last time. Take attendance, record decisions, and publish the minutes, which are saved with the group's records.</p>
<h2 id="ideas">6. Ideas, studies and channels</h2><p>Use the shared watchlist and stock studies to research together; a study can become a proposal. Topic channels keep discussion organized, and you can send the group's activity to its Discord or Slack.</p>
<h2 id="books">7. Club books</h2><p>The Club books tab tracks your club's value in units. When a member adds money, they buy units at the latest unit value; their share of the club is their units divided by all units. The Treasurer records valuations, dues and withdrawals.</p>
<h2 id="money">8. Dues and withdrawals</h2><p>Record each member's dues as they come in. A withdrawal needs two approvals from money officers (Owner, Admin, Treasurer or Assistant Treasurer), and nobody approves their own. Every change is logged.</p>
<h2 id="close">9. Monthly close and annual review</h2><p>Each month an officer closes the books, and someone other than that person signs off, which locks the month. A locked month can't be edited: record a correcting entry in the current month with a note. Once a year, a member who isn't a money officer reviews the books. Club money actions need two-step sign-in.</p>
<h2 id="tax">10. Statements and taxes</h2><p>Members get a monthly statement of their units and value. At year end, Pocket prepares K-1 worksheets from the books for your club's tax preparer. They're worksheets, not filed tax forms.</p>
<h2 id="docs">11. Documents</h2><p>The Documents tab is your club's vault: folders for agreements, minutes, tax, bank and brokerage, and other files (PDF, Word, Excel, images and text, up to 10 MB each). Owners, Admins and Treasurers add and remove files; full members can open them; observers can't. Draft templates for a club agreement, meeting minutes and a dues policy are there to start from. They're drafts, not legal advice: have a lawyer licensed in your state review them.</p>
<h2 id="plan">12. Paying for it</h2><p>Running a group needs Group Pro, priced by group size. The Owner can split the cost among members. If the plan lapses, members keep their records.</p>
<h2 id="handoff">13. Handoffs</h2><p>An Owner or Lead Trader can name a stand-in for up to 90 days. If an Owner or Lead Trader is inactive for 30 days, members can vote to replace them.</p>
<div class="next"><a href="/site/help/">← Help</a><a href="/site/help/groups.html">Groups for members →</a></div>'''
CLUBS_TEXT = strip(CLUBS).lower()
