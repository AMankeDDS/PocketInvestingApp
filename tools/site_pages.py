"""Builds the website's extra pages from the homepage's styles, header and footer.
Run: python3 tools/site_pages.py   (writes public/site/*.html and public/legal.json)"""
import re, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import legal
SITE = os.path.join(os.path.dirname(__file__), '..', 'public', 'site')
home = open(os.path.join(SITE, 'index.html')).read()
style = home[home.index('<style>'):home.index('</style>') + 8]
FOOT_LINKS = [('Features', '/site/features.html'), ('Pricing', '/site/pricing.html'), ('Help', '/site/help/'), ('Club handbook', '/site/help/clubs.html'), ('FAQ', '/site/faq.html'), ('About', '/site/about.html'), ('Contact', '/site/contact.html'), ('Security', '/site/security.html'), ('Disclosures', '/site/disclosures.html'), ('Community guidelines', '/site/guidelines.html'), ('Status', '/status'), ('Privacy', '/site/privacy.html'), ('Terms', '/site/terms.html')]
FOOTER = '''<footer><div class="wrap">
  <div class="row"><a class="brand" href="/"><img src="/icons/icon-192.png" alt="">Pocket Investing</a><span><a href="https://demo.pocketinvesting.com">Try the demo</a> &nbsp; <a href="/#invite">Request early access</a> &nbsp; <a href="https://app.pocketinvesting.com">Sign in</a></span></div>
  <nav class="footlinks" aria-label="Site">''' + ' '.join(f'<a href="{h}">{l}</a>' for l, h in FOOT_LINKS) + '''</nav>
  <p class="legal">Brokerage services are provided by Alpaca Securities LLC, member FINRA/SIPC. Accounts are opening to early-access members first. Pocket Practice uses practice money. Pocket Investing, Inc. is not a broker-dealer or investment adviser and does not provide investment, legal or tax advice. Investing involves risk, including the possible loss of principal. Past performance does not guarantee future results.</p>
  <p class="legal">© 2026 Pocket Investing, Inc.<span data-co-addr></span></p>
</div></footer>
<script>fetch('/api/site').then(r => r.ok ? r.json() : {}).then(s => { const a = s.company && s.company.address; if (a){ document.querySelectorAll('[data-co-addr]').forEach(e => { e.textContent = ' · ' + a; }); document.querySelectorAll('[data-co-addr-inline]').forEach(e => { e.textContent = a; }); } }).catch(() => {});</script>'''
EXTRA_CSS = '''<style>
.footlinks{display:flex;flex-wrap:wrap;gap:6px 16px;margin:14px 0 4px;font-size:14px}.footlinks a{color:inherit;opacity:.85}
.page{max-width:820px;margin:0 auto;padding:36px 20px 56px}.page h1{font-family:var(--f-head);font-size:clamp(30px,5vw,42px);margin:0 0 10px}.page h2{font-family:var(--f-head);margin:32px 0 10px;font-size:22px}
.page p,.page li{color:var(--text);line-height:1.6}.page .lead{color:var(--muted);font-size:18px}.page .card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px 20px;margin:12px 0}
.tbl{width:100%;border-collapse:collapse;font-size:15px}.tbl th,.tbl td{border-bottom:1px solid var(--line);padding:10px 8px;text-align:left;vertical-align:top}.tbl th{font-family:var(--f-head)}
.draft{background:#b3541e;color:#fff;font-weight:700;text-align:center;padding:10px 14px;position:sticky;top:0;z-index:50}.pending{display:inline-block;font-size:13px;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--ember) 20%,transparent);color:var(--ember-ink)}
@media (prefers-color-scheme: dark){.pending{color:var(--ember)}}
details.q{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 18px;margin:10px 0}details.q summary{cursor:pointer;font-weight:600}
</style>'''
def header():
    h = home[home.index('<header class="top">'):home.index('</header>') + 9]
    h = re.sub(r'href="#(\w+)"', lambda m: f'href="/#{m.group(1)}"', h)
    return h.replace('href="/#top"', 'href="/"')
def page(slug, title, desc, body, draft=False, folder=''):
    meta = f'<meta name="robots" content="noindex,nofollow">' if draft else ''
    html = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{title} · Pocket Investing</title><meta name="description" content="{desc}">{meta}
<meta property="og:title" content="{title} · Pocket Investing"><meta property="og:description" content="{desc}"><meta property="og:image" content="https://pocketinvesting.com/site/img/og.png"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icons/favicon.png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
{style}{EXTRA_CSS}</head><body>{'<div class="draft">DRAFT. Not in effect. Pending legal review.</div>' if draft else ''}{header()}<main class="page">{body}</main>{FOOTER}</body></html>'''
    d = os.path.join(SITE, folder); os.makedirs(d, exist_ok=True); open(os.path.join(d, slug + '.html'), 'w').write(html)
P = 'Pending legal review'
PAGES = {}
PAGES['pricing'] = ('Pricing', 'Free, Pro and Group Pro plans on Pocket Investing.', '''<h1>Pricing</h1><p class="lead">Free to start. Upgrade for tools across your accounts, copying investors in your account, or to run a group.</p>
<div class="card"><b>Founding member offer.</b> Members who join during early access get 50% off their first year of Pro or Group Pro.</div>
<table class="tbl"><thead><tr><th></th><th>Free</th><th>Pro</th><th>Group Pro</th></tr></thead><tbody>
<tr><td>Price</td><td>$0</td><td>$9.99 a month, or $99 a year</td><td>Per group, by size: $19.99 a month (up to 10 members), $39.99 (up to 50) or $79.99 (no limit)</td></tr>
<tr><td>Free trial</td><td></td><td>14 days, no card needed</td><td>14 days, no card needed</td></tr>
<tr><td>Practice trading in Pocket Practice</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Open or connect an account with one of our brokerage partners and trade it from Pocket</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Trade 23/5 in your account: extended hours and the overnight session</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Link your other brokerage accounts and see them in one place</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Trade in your linked accounts at other brokerages</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Follow investors, watchlists, alerts, posting</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Observe groups</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Copy investors in Pocket Practice</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Copy investors in your account, with your approval on every trade</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Investor track records: past 3 months</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Full track records, win rates and side-by-side compare</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Money tools: all accounts together, idle cash, dividend income, tax lots, realized gains report, wash-sale warnings</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Trade journal</td><td>5 notes</td><td>✓</td><td>✓</td></tr>
<tr><td>Extra practice portfolios to test strategies</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Values filters for copies and lists</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>"What if I'd copied them" view on investor profiles</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Lessons, predictions and trending stocks</td><td>✓</td><td>✓</td><td>✓</td></tr>
<tr><td>Insider-trade alerts, earnings reminders and a news digest on your holdings</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Early access to new features and priority support</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Full group membership: vote and get copy requests</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Recurring buys and advanced statements</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Auto-invest: scheduled buys and target-mix rebalancing in your accounts (rolling out)</td><td></td><td>✓</td><td>✓</td></tr>
<tr><td>Run a group: rules, voting, pooled club books, K-1 worksheets</td><td></td><td></td><td>✓</td></tr>
</tbody></table>
<h2>Good to know</h2><ul><li>If a subscription ends, you keep everything on the Free plan, including your money, statements, tax documents and club records.</li><li>Cancel any time from Profile. Pro stays on until the end of the period you paid for.</li><li>Group Pro can be split among a group's members.</li><li>You can give Pro as a gift: 3, 6 or 12 months, paid once.</li><li>Prices may change. We'll tell you before a change affects your plan.</li></ul>''')
PAGES['faq'] = ('FAQ', 'Answers about Pocket Investing: money, copying, groups, plans and security.', f'''<h1>Frequently asked questions</h1>
<h2>Your money</h2>
<details class="q"><summary>Who holds my money?</summary><p>Your money and investments are held by our brokerage partner, Alpaca Securities LLC, a registered broker-dealer and member of FINRA and SIPC, in an account in your name. Pocket doesn't hold customer money.</p></details>
<details class="q"><summary>When can I trade?</summary><p>In your own account, 23 hours a day on weekdays, from Sunday 8:00 PM to Friday 8:00 PM ET: the overnight session (8:00 PM to 4:00 AM), pre-market (4:00 to 9:30 AM), the regular market (9:30 AM to 4:00 PM) and after hours (4:00 to 8:00 PM). Outside regular hours you place limit orders with Extended hours turned on; they last for the day. Some stocks don't trade overnight, and there's no overnight session before a market holiday. Copied and group trades happen in regular market hours. Trading outside regular hours carries extra risks; see <a href="/site/disclosures.html">Disclosures</a>.</p></details>
<details class="q"><summary>What is Pocket Practice?</summary><p>Pocket Practice, at app.pocketinvesting.com, is the practice-money version of Pocket: try trading, copying, groups and leagues with nothing at risk. It's separate from your account, and practice results are always labeled as practice.</p></details>
<details class="q"><summary>How do deposits and withdrawals work?</summary><p>Your money moves in and out in your brokerage account, the same way it does today. Pocket shows your balance and holdings but can't move money for you.</p></details>
<details class="q"><summary>What happens to my account if Pocket closes?</summary><p>Your brokerage account is at Alpaca, in your name, so your money and investments stay there. You'd be able to access or transfer them through Alpaca.</p></details>
<details class="q"><summary>Can I use my existing brokerage account?</summary><p>Yes. Connect an account you already have with one of our brokerage partners, or link accounts at other brokerages to see them in one place. If you don't have one yet, you can open an account with one of our brokerage partners in a few minutes. You sign in with your broker on their own secure page, so Pocket never sees your brokerage password.</p></details>
<h2>Copying and approvals</h2>
<details class="q"><summary>Does anything trade without my OK?</summary><p>No. When someone you copy trades, or your group decides on a trade, you get a request, and nothing happens in your account until you approve it. If you set up auto-invest, Pocket places only the orders you chose, and you can pause it any time.</p></details>
<details class="q"><summary>How big is a copied trade?</summary><p>Copies are sized to your account, in proportion to the leader's trade. You can approve the full size, half, or decline.</p></details>
<h2>Groups and clubs</h2>
<details class="q"><summary>What's the difference between a group and a pooled club?</summary><p>In a group, each member invests in their own account and approves copies of the group's trades. In a pooled club, members put money into one shared account and own units of it; trades happen only by member vote, and Pocket keeps the books. Pooled club books use practice money; Pocket doesn't hold club money. A club with a shared account at its own brokerage can keep its books, votes and records on Pocket.</p></details>
<h2>Plans and fees</h2>
<details class="q"><summary>What does Pocket cost?</summary><p>Trading in your own account is free. Pro and Group Pro are optional paid plans; see <a href="/site/pricing.html">Pricing</a>.</p></details>
<details class="q"><summary>How does Pocket Investing make money?</summary><p>Trading on your own is free. We earn money from Pro and Group Pro subscriptions and from our brokerage partnerships. If you open an account through a partner brokerage link in the app, that partner may pay Pocket. We don't charge commissions on your own trades.</p></details>
<h2>Security</h2>
<details class="q"><summary>How is my account protected?</summary><p>Two-step sign-in (required for your account), approval on every copied trade, fresh codes for withdrawals and bank changes, and alerts for sign-ins and security changes. See <a href="/site/security.html">Security</a>.</p></details>
<details class="q"><summary>How is Pocket regulated? <span class="pending">{P}</span></summary><p>This answer is being reviewed with our lawyers and will be published before accounts open.</p></details>
<h2>The app</h2>
<details class="q"><summary>Is there an app?</summary><p>Pocket works in your phone's browser today. Add it to your Home Screen and it opens full screen, with notifications for approvals and alerts. iPhone and Android apps are coming soon.</p></details>
<h2>Your account</h2>
<details class="q"><summary>How do I delete my account?</summary><p>In Profile, choose Delete account. If you have an account with one of our brokerage partners, sell your holdings and withdraw your balance first. Records the law requires us or our brokerage partner to keep are kept; your profile, posts and activity are removed.</p></details>''')
PAGES['about'] = ('About', 'What Pocket Investing is and why it exists.', '''<h1>About Pocket</h1><p class="lead">Investing is more fun, and often wiser, with other people. Pocket makes that easy without giving up control.</p>
<h2>What Pocket is</h2><p>Pocket is a social investing app. You can invest on your own, follow investors you trust and copy their trades with your approval, or invest together with friends, family or an investment club that votes on what to buy.</p>
<h2>What we believe</h2><ul><li><b>Your money, your call.</b> You choose who to follow and how copying works. Today, every copied trade waits for your approval.</li><li><b>Groups need structure.</b> Clear roles, voting rules and shared records keep groups fair.</li><li><b>Honesty about risk.</b> No hype, no promises, and sample data is always labeled.</li></ul>
<h2>Contact</h2><p>Questions, ideas or press: <a href="mailto:andrew@pocketinvesting.com">andrew@pocketinvesting.com</a>. Pocket Investing, Inc. is a Delaware corporation based in Connecticut.</p>''')
PAGES['contact'] = ('Contact', 'How to reach Pocket Investing.', '''<h1>Contact us</h1><p class="lead">We read every message.</p>
<div class="card"><b>Help with your account</b><br>Email <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a>, or tap Feedback or Help in the app. Include your username, not your password. We'll never ask for your password or sign-in codes.</div>
<div class="card"><b>Brokerage accounts</b><br>For an account opened through Pocket, contact us at <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a>. For an account you linked from another brokerage, like Webull or Robinhood, contact that brokerage about your money, statements or taxes. You can disconnect a linked account any time in Pocket.</div>
<div class="card"><b>Privacy and data requests</b><br>To get a copy of your data, correct it or delete your account, use Settings in the app or email <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a>. See the <a href="/site/privacy.html">Privacy Policy</a>.</div>
<div class="card"><b>Security concerns</b><br>If you think someone got into your account, change your password and email <a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a> with "Security" in the subject.</div>
<div class="card"><b>Partners, investors and press</b><br><a href="mailto:andrew@pocketinvesting.com">andrew@pocketinvesting.com</a></div>
<h2>Mailing address</h2><p>Pocket Investing, Inc., a Delaware corporation based in Connecticut.<br><span data-co-addr-inline></span></p>''')
PAGES['security'] = ('Security', 'How Pocket Investing protects your account.', '''<h1>Security</h1><p class="lead">How we protect your account, and what you can do.</p>
<div class="card"><b>Approval on every copied trade.</b> Nothing trades in your account without your OK.</div>
<div class="card"><b>Two-step sign-in.</b> Use an authenticator app for a code at sign-in. It's required for your account and for Pocket admins, and you get backup codes in case you lose your phone.</div>
<div class="card"><b>Extra checks for money.</b> Withdrawals and bank changes need a fresh code. If two-step sign-in is ever reset, money moves are paused for 48 hours.</div>
<div class="card"><b>Alerts and an activity log.</b> You're told about new sign-ins, password and two-step changes, and lockouts, and you can review recent security events in Profile.</div>
<div class="card"><b>Brokerage custody.</b> Your money and investments are held by our brokerage partner, Alpaca Securities LLC, member FINRA/SIPC, in your name. Pocket doesn't hold customer money.</div>
<div class="card"><b>Encryption.</b> Connections to Pocket are encrypted, and sensitive settings like two-step secrets are stored encrypted.</div>
<h2>What you can do</h2><ul><li>Use a unique password and turn on two-step sign-in.</li><li>Save your backup codes somewhere safe.</li><li>Pocket will never ask for your password or codes by email, text or phone.</li></ul>''')
PAGES['disclosures'] = ('Disclosures', 'Important disclosures about investing with Pocket.', legal.DISCLOSURES)
PAGES['guidelines'] = ('Community guidelines', 'The rules for posts, comments, groups and profiles on Pocket Investing.', '''<h1>Community guidelines</h1><p class="lead">Pocket works when people can trust what they read. These rules apply to posts, comments, groups, profiles and photos.</p>
<h2>Don't</h2><ul>
<li><b>Hype or pump.</b> No "guaranteed" gains, "to the moon," coordinated buying, or anything meant to push a price.</li>
<li><b>Mislead.</b> Don't present opinions as facts, or sample or practice results as real ones.</li>
<li><b>Impersonate.</b> Don't pretend to be another person, a company or Pocket.</li>
<li><b>Harass.</b> No insults, threats, hate or pile-ons.</li>
<li><b>Share private information.</b> Not yours, not anyone else's: account numbers, addresses, phone numbers.</li>
<li><b>Spam or sell.</b> No ads, paid signals, or links to schemes.</li></ul>
<h2>Do</h2><ul><li>Explain your reasoning, and say when something is your opinion.</li><li>Disagree about ideas, not people.</li><li>Report anything that breaks these rules. Reports are anonymous.</li></ul>
<h2>What happens</h2><p>The Pocket team reviews reports. Content that breaks the rules is removed, and the author is told why. Repeat or serious problems can lead to a pause on posting, or closing an account.</p>
<p class="legal-note">Effective ''' + legal.EFFECTIVE + '''. These guidelines are part of the <a href="/site/terms.html">Terms of Service</a>.</p>''')
DRAFTS = {}
LEGAL_CSS = '<style>.only-real{border-left:3px solid var(--line);padding-left:14px}.only-real>h2:first-child{margin-top:24px}.only-practice{border-left:3px solid var(--line);padding-left:14px}.legal-note{font-size:14px;color:var(--muted)}</style>'
PAGES['terms'] = ('Terms of Service', 'The terms for using Pocket Investing.', LEGAL_CSS + legal.TERMS)
PAGES['privacy'] = ('Privacy Policy', 'What Pocket Investing collects, how we use it, and your choices.', LEGAL_CSS + legal.PRIVACY)
PAGES['subscription-terms'] = ('Subscription terms', 'Terms for Pocket Pro and Group Pro.', legal.SUBSCRIPTION)
PAGES['referral-terms'] = ('Referral program terms', 'Terms for the Pocket Investing referral program.', legal.REFERRAL)
import guide  # batch 7: features page, help guide and club officer handbook
PAGES['features'] = ('Features', 'Every Pocket Investing feature, what it does, and which plan it is on.', guide.CSS + guide.FEATURES)
for slug, (t, d, b) in guide.help_pages().items(): page(slug, t, d, b, folder='help')
_t, _d, _b = guide.help_index(); page('index', _t, _d, _b, folder='help')
page('clubs', 'Club officer handbook', 'Running a group or investment club on Pocket: roles, votes, books, statements and documents.', guide.CSS + guide.CLUBS, folder='help')
for slug, (t, d, b) in PAGES.items(): page(slug, t, d, b)
for slug, (t, b) in DRAFTS.items(): page(slug, t, 'Draft, not in effect.', b, draft=True, folder='drafts')
# The app shows the same text (item 131-132), with the sections for its own site.
import json
json.dump({'version': legal.VERSION, 'effective': legal.EFFECTIVE, 'changes': legal.CHANGES, 'terms': legal.TERMS, 'privacy': legal.PRIVACY, 'subscription': legal.SUBSCRIPTION, 'referral': legal.REFERRAL, 'disclosures': legal.DISCLOSURES},
          open(os.path.join(SITE, '..', 'legal.json'), 'w'))
print('pages:', len(PAGES), 'drafts:', len(DRAFTS))
