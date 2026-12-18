"""Pocket Investing legal pages (items 131-136). One source for the website pages and the in-app copies.
Sections marked class="only-real" apply to real-money accounts (my.pocketinvesting.com); class="only-practice"
sections apply to the practice beta. The app shows the sections for its own site; the website shows all, labelled.
Change VERSION and EFFECTIVE together. A new VERSION asks every member to accept again (item 134), so bump it only
for material changes, and update CHANGES with a plain summary of what changed."""

VERSION = '2026-12-11'
EFFECTIVE = 'December 11, 2026'
CHANGES = [
    'Full Terms of Service and Privacy Policy replace the short beta versions.',
    'New sections on connecting your own brokerage account, copying and approvals, subscriptions and referrals.',
    'The Privacy Policy now lists what we receive from your brokerage, every service provider we use, how long we keep data, and your choices.',
    'Delaware law applies to these terms.',
]
SUPPORT = '<a href="mailto:support@pocketinvesting.com">support@pocketinvesting.com</a>'
ADDR = '<span data-co-addr-inline>the mailing address shown at the bottom of this page</span>'

def eff(title):
    return f'<h1>{title}</h1><p class="lead">Effective {EFFECTIVE}</p>'

TERMS = eff('Terms of Service') + f'''
<p>These terms are an agreement between you and Pocket Investing, Inc. ("Pocket", "we", "us"), a Delaware corporation. They cover pocketinvesting.com, app.pocketinvesting.com (Pocket Practice), my.pocketinvesting.com, demo.pocketinvesting.com and the Pocket Investing apps (together, "Pocket"). By creating an account or using Pocket, you agree to these terms, the <a href="/site/privacy.html">Privacy Policy</a>, the <a href="/site/guidelines.html">Community guidelines</a>, the <a href="/site/disclosures.html">Disclosures</a>, and, if they apply to you, the <a href="/site/subscription-terms.html">Subscription terms</a> and <a href="/site/referral-terms.html">Referral program terms</a>. Please read them. Some sections apply only to brokerage accounts or only to Pocket Practice, and they say so.</p>

<h2>What Pocket is, and what it isn't</h2>
<p>Pocket is a social investing app. You can follow other investors, see their trades, discuss ideas, form groups and investment clubs, and practice with simulated money. On my.pocketinvesting.com you can also connect your own brokerage account and place trades in it.</p>
<p><b>Pocket is not a broker-dealer, an investment adviser or a bank.</b> We don't hold your money or securities, we don't execute trades ourselves, and we don't give investment, legal or tax advice. Posts, comments, group discussions, votes, badges, the weekly outlook and anything another member shares are that member's opinion, not a recommendation from Pocket. You decide what to buy and sell, and you are responsible for those decisions. Investing involves risk, including the loss of the money you invest.</p>

<h2>Who can use Pocket</h2>
<ul><li>You must be at least 18 years old. By creating an account, you confirm you are.</li>
<li>Pocket is offered in the United States only. A brokerage account requires you to be a U.S. resident.</li>
<li>One personal account per person. Don't create an account for someone else, share your account, or use another person's account.</li>
<li>Give us accurate information and keep it up to date, including your email address.</li>
<li>You can't use Pocket if you're barred from doing so under U.S. law, or if we've closed your account before.</li></ul>

<h2>Your account and its security</h2>
<ul><li>You need a confirmed email address. We use it to confirm it's you, reset your password, and send security alerts and account notices. Security emails can't be turned off while you have an account.</li>
<li>Keep your password and two-step sign-in codes private. Brokerage accounts must use two-step sign-in.</li>
<li>You're responsible for activity in your account. Tell us right away at {SUPPORT} if you think someone else has used it.</li>
<li>We may ask you to confirm your identity, sign in again, or enter a fresh code before sensitive actions.</li></ul>

<section class="only-real">
<h2>Your brokerage account</h2>
<p>Brokerage accounts are held by our brokerage partners, which are registered broker-dealers, not by Pocket. Today that is Alpaca Securities LLC ("Alpaca"), member FINRA/SIPC. Your account is in your name and is governed by Alpaca's own customer agreement and disclosures, which you accept with Alpaca. Pocket is not affiliated with Alpaca.</p>
<ul><li><b>Connecting your account.</b> When you connect your Alpaca account to Pocket, you authorize Pocket to access your account information (such as your balances, holdings, orders and account number) and to place transactions in your account at your direction. You approve access on Alpaca's own site; Pocket never sees your Alpaca password.</li>
<li><b>At your direction.</b> Pocket places an order only when you submit it in Pocket or approve a copy request. Orders are routed to and executed by your broker. Prices can change between the time you submit and the time an order fills, and market orders may fill at a different price than the one shown.</li>
<li><b>Money stays with your broker.</b> Deposits, withdrawals, bank links, statements, trade confirmations and tax forms are handled by your broker. Pocket can't move money in or out of your account.</li>
<li><b>Disconnecting.</b> You can disconnect at any time in Settings. Pocket then stops seeing your account and can't place orders in it. Orders that are already open keep running at your broker. To fully remove access, you can also remove Pocket in your broker's settings. If your broker stops honoring Pocket's access, we'll show that your account needs to be reconnected.</li>
<li><b>Records.</b> What Pocket shows about your account comes from your broker and may be delayed or incomplete. Your broker's records are the official record.</li>
<li><b>Availability.</b> Trading through Pocket depends on your broker, market hours and our systems. We may pause trading in Pocket at any time, for example during an outage or for security. You can always reach your account directly through your broker.</li></ul>
</section>

<h2>Copying, approvals and groups</h2>
<ul><li><b>Copy requests.</b> If you copy an investor or a group, you get a request when they trade. Today, nothing is placed in your account until you approve it. Requests are sized to your account, can be approved in full or in part, and expire if you don't respond. If we offer automatic copying in the future, it will be optional, you'll choose it yourself, and you can turn it off at any time.</li>
<li><b>No guaranteed results.</b> Your price, timing and result can differ from the leader's. A leader may trade before you, sell while you still hold, or stop trading. A leader's past results, real or practice, don't predict yours.</li>
<li><b>Leaders.</b> Leaders and group Lead Traders can't see your balance or holdings and aren't your advisers. They aren't paid by their followers through Pocket.</li>
<li><b>Groups and clubs.</b> Group decisions, votes and rules are made by the group's members, not by Pocket. Owners and Admins are responsible for running their group fairly and within these terms. An Owner or Lead Trader may name a stand-in for up to 90 days; if an Owner or Lead Trader is inactive for 30 days, members may vote to replace them, and Pocket may reassign the role if a vote isn't possible.</li>
<li><b>Club books.</b> Pooled investment club books in Pocket use practice money only. Pocket doesn't hold or pool members' money for groups.</li>
<li><b>Group documents and templates.</b> Files in a group's document vault are uploaded by the group's officers, who are responsible for them. Pocket's club agreement and policy templates are drafts to start from, not legal advice; have a lawyer licensed in your state review them before your club relies on them.</li></ul>

<h2>Auto-invest, predictions and household</h2>
<ul><li><b>Auto-invest.</b> Where available, you can set up scheduled buys and a target mix. You choose every stock or fund, amount, schedule and target, and whether rebalancing orders are placed for you or shown to you first. Pocket places the orders you set up as market orders; prices can move before they fill, a buy is skipped if your account doesn't have the cash, and selling to rebalance can create taxable gains. You can pause or delete a plan at any time. Pocket doesn't choose investments for you or tell you what your mix should be.</li>
<li><b>Predictions.</b> Price calls are members' own opinions, scored on the closing price on the date they chose. They aren't forecasts or advice from Pocket.</li>
<li><b>Household.</b> A household lets two members see each other's accounts as each chooses to share. Either of you can change what you share or end it at any time.</li>
<li><b>Lessons.</b> Lessons are general education, not advice about your situation.</li></ul>

<section class="only-practice">
<h2>Practice money</h2>
<p>Practice accounts, the beta and the demo use simulated money. Practice balances and results have no cash value, can't be withdrawn or transferred, and don't reflect real trading, real fees or real fills. Prices may be delayed. We may reset practice accounts and data, especially during the beta.</p>
</section>

<h2>Plans, billing and referrals</h2>
<p>Trading in your own account is free. Pro and Group Pro are optional paid plans, described in the <a href="/site/subscription-terms.html">Subscription terms</a>, which are part of these terms. Referral rewards are covered by the <a href="/site/referral-terms.html">Referral program terms</a>. Pro credits have no cash value. <b>Partner brokerages.</b> Pocket may show brokerages you can open an account with. Pocket may be paid when you open an account through those links. Payments don't change the order partners are listed in, and listing a partner isn't a recommendation of it. Partners have their own terms and privacy policies.</p>

<h2>Community rules</h2>
<p>Follow the <a href="/site/guidelines.html">Community guidelines</a>. In particular, you agree not to:</p>
<ul><li>manipulate markets, for example by coordinating buying or selling, "pump and dump" schemes, or spreading false information about a security;</li>
<li>promote a security, product or service you're paid to promote without clearly saying so, or offer paid signals or investment advice for a fee through Pocket;</li>
<li>present practice, sample or hypothetical results as real, or make misleading claims about your returns;</li>
<li>impersonate anyone, harass people, or post private information about anyone;</li>
<li>post anything unlawful, or anything you don't have the right to share;</li>
<li>scrape, copy or resell Pocket's data, use bots, probe or break our security, or interfere with Pocket's systems;</li>
<li>use Pocket to break any law, including securities, anti-money-laundering and sanctions laws.</li></ul>
<p>We may remove content, limit features, pause posting, or suspend or close accounts that break these terms or the guidelines, or when the law requires.</p>

<h2>Your content</h2>
<p>You own what you post. You give Pocket a non-exclusive, worldwide, royalty-free license to host, store, display, reproduce and distribute it to run, improve and promote Pocket, for as long as it's on Pocket and for a reasonable time after it's removed (for example, in backups). You're responsible for what you post and confirm you have the right to post it.</p>
<p><b>Photos.</b> You may upload a profile photo, and group Owners and Admins may upload a group photo. You must own the photo or have permission to use it. Photos may not show other people without their permission, logos you don't own, or anything offensive. We remove location data from photos.</p>
<p><b>Badges, tags and the weekly outlook.</b> Badges describe participation and roles and don't reflect investment skill or results unless a badge says so. The weekly outlook collects member opinions for fun; there are no prizes, and it isn't a prediction market. We may create, change or remove badges, tags and features.</p>
<p><b>Copyright complaints.</b> If you believe something on Pocket infringes your copyright, email {SUPPORT} with: your contact details; the work you believe is infringed; where it appears on Pocket; a statement that you have a good-faith belief the use isn't authorized; and a statement, under penalty of perjury, that your notice is accurate and that you are the owner or authorized to act for the owner, with your signature. We remove infringing content and close the accounts of repeat infringers.</p>

<h2>Pocket's content and services</h2>
<p>Pocket's software, design, names and logos belong to Pocket Investing, Inc. You may use Pocket for your own personal, non-commercial use. Market data, prices, company information, logos and news come from third parties, may be delayed or wrong, and are provided for information only. Links to other sites and services are provided for convenience; we aren't responsible for them. If you send us feedback or ideas, we may use them without owing you anything.</p>

<h2>Changes to Pocket and to these terms</h2>
<p>Pocket is changing quickly, and we may add, change or remove features. We may update these terms. If a change is material, we'll tell you in the app or by email before it takes effect and ask you to accept the updated terms. If you don't agree, you can stop using Pocket and delete your account.</p>

<h2>Ending your account</h2>
<p>You can delete your account at any time in Settings. We remove your profile, posts and activity, and keep the records the law requires us to keep. Deleting your Pocket login removes Pocket's access to a connected brokerage account; it doesn't close your account at your broker. We may suspend or close your account if you break these terms, if we're required to by law, or to protect members or Pocket. The sections on what Pocket is, your content, Pocket's content, disclaimers, limits on liability, and disputes continue after your account ends, as do the community rules for anything you did before.</p>

<h2>Disclaimers</h2>
<p>Pocket is provided "as is" and "as available." To the fullest extent the law allows, we disclaim all warranties, express or implied, including warranties of merchantability, fitness for a particular purpose, accuracy and non-infringement. We don't promise that Pocket will be uninterrupted, error-free or secure, that data will be accurate or current, or that any trade, copy or group decision will be profitable.</p>

<h2>Limits on liability</h2>
<p>To the fullest extent the law allows, Pocket and its officers, employees and agents won't be liable for any indirect, incidental, special, consequential or punitive damages, or for lost profits, trading losses, lost data or missed opportunities, arising from or related to Pocket, even if we were told they were possible. Our total liability for any claim related to Pocket is limited to the greater of the amount you paid Pocket in the 12 months before the claim or $100. Some states don't allow some of these limits, so they may not all apply to you. Nothing in these terms limits rights you have under law that can't be waived.</p>
<p>You agree to cover Pocket's reasonable losses and costs, including legal fees, from claims by others arising from your content, your use of Pocket in breach of these terms, or your breach of law.</p>

<h2>Disputes and governing law</h2>
<p>These terms are governed by the laws of the State of Delaware and applicable federal law, without regard to conflict-of-law rules. Before filing a claim, please contact us at {SUPPORT} so we can try to resolve it. Any claim must be brought in the state or federal courts located in Delaware, and you and Pocket consent to their jurisdiction, except that either of us may bring an individual claim in small claims court where you live. Consumer protections that the law of your state says can't be waived still apply.</p>

<h2>Notices by email and in the app</h2>
<p>You agree that we may give you notices, disclosures and other communications electronically, by email to your confirmed address or in the app, and that these satisfy any requirement that they be in writing. Keep your email address current. You can download or print anything we send you.</p>

<h2>Other terms</h2>
<p>These terms, and the documents they refer to, are the whole agreement between you and Pocket about Pocket. If a part is found unenforceable, the rest stays in effect. If we don't enforce a part right away, we haven't waived it. You may not transfer these terms; we may transfer them as part of a merger, acquisition or sale of assets. Headings are for convenience only.</p>

<h2>Contact</h2>
<p>Pocket Investing, Inc. Email {SUPPORT}, or write to us at {ADDR}.</p>
'''

PRIVACY = eff('Privacy Policy') + f'''
<p>This policy explains what information Pocket Investing, Inc. ("Pocket", "we") collects, how we use and share it, and the choices you have. It covers all Pocket websites and apps. We don't sell your information, and we don't show ads.</p>

<h2>What we collect</h2>
<p><b>What you give us</b></p>
<ul><li><b>Account details:</b> name, username, email address, password (stored only as a one-way hash), and your confirmation that you're 18 or older.</li>
<li><b>Two-step sign-in:</b> the secret for your authenticator app, stored encrypted, and backup codes, stored hashed.</li>
<li><b>Profile and preferences:</b> photo (stored in two sizes, with location data removed), bio, investing style, interests, goals, watchlists, price alerts, saved posts, notification and email settings.</li>
<li><b>What you post and do:</b> posts, comments, mentions, reactions, group activity, votes, weekly outlook answers, copy settings and approvals, and reports you send.</li>
<li><b>Trade journal and strategies:</b> notes you write in your trade journal and your extra practice portfolios. Only you see them unless you share a note as a post.</li>
<li><b>Household:</b> if you join a household with another member, they see what you choose to share (nothing, your account totals, or totals and holdings). You can change it or end the household any time.</li>
<li><b>Predictions:</b> price calls you post are public, with how they were scored.</li>
<li><b>Group documents:</b> files your group's officers upload to its document vault. Full members of the group can open them.</li>
<li><b>Partner links:</b> when you tap a partner brokerage's link, we record that you tapped it, and whether you later link an account at that brokerage, to count referrals. The partner may use its own cookies and tracking under its own privacy policy. Pocket may be paid when you open an account with a partner.</li>
<li><b>Values filters:</b> the categories of companies you choose to leave out. Only you see them.</li>
<li><b>Support and feedback:</b> messages, screenshots you attach, check-in answers and survey replies.</li>
<li><b>Invites and referrals:</b> the invite code you used, who invited you, and whether a qualifying referral deposit settled.</li>
<li><b>Applications:</b> if you apply to be a Founding Leader, your name, email, social handles and the details you give us.</li></ul>
<section class="only-real">
<p><b>From your brokerage, when you open or connect your account</b></p>
<ul><li>Your account number, account status, balances, buying power, holdings, and the orders placed through Pocket, plus their status and fills.</li>
<li>Your account's past buys and sells (up to about two years), so Money tools can show realized gains, tax lots and possible wash sales across your accounts. Only you see them.</li>
<li>An access token that lets Pocket read your account and place the trades you direct. We store it encrypted and delete it when you disconnect.</li>
<li>We don't receive your brokerage password, Social Security number, bank account numbers or identity documents. Your broker collects those directly.</li>
<li>If you connect a brokerage through a connection partner (for example SnapTrade), that partner passes us the same kinds of account information, and you sign in with your broker on their secure page.</li></ul>
</section>
<p><b>Collected automatically</b></p>
<ul><li><b>Sign-in and security:</b> IP address, browser and device type, sign-in times, and security events such as password changes and new devices. We use these to keep accounts safe.</li>
<li><b>Usage:</b> one record per day that you use Pocket, and basic counts of which features are used, so we can improve the product. We don't use third-party analytics or advertising trackers.</li>
<li><b>Errors:</b> technical details when something goes wrong in the app.</li>
<li><b>Notifications:</b> if you turn on phone or browser notifications, the push address your device gives us.</li>
<li><b>Cookies:</b> one cookie to keep you signed in, and browser storage for settings like dark mode. No advertising cookies.</li>
<li><b>Emails:</b> a record of the emails we send you and whether they were delivered.</li></ul>
<p><b>Payments.</b> When paid plans start, payments are handled by Stripe on the web and by Apple or Google in their app stores. We receive your plan, payment status and the last four digits of your card, never your full card number.</p>

<h2>How we use it</h2>
<ul><li>To run Pocket: your account, your feed, groups, copy requests, trades you direct, notifications and support.</li>
<li>To keep Pocket and your account safe: sign-in checks, two-step sign-in, fraud and abuse prevention, and enforcing our terms.</li>
<li>To communicate with you: security alerts and account notices (these can't be turned off), and other emails you can turn off.</li>
<li>To understand and improve Pocket.</li>
<li>To meet legal obligations, respond to lawful requests, and protect the rights and safety of members and Pocket.</li></ul>

<h2>What other members see</h2>
<ul><li>Your name, username, photo, bio, badges, posts, comments, group memberships and activity in groups you belong to.</li>
<li>Your practice portfolio returns, if you use Pocket Practice.</li>
<li>Your trades, unless you choose otherwise. By default trades are Public: members see the stock and whether you bought or sold, plus the shares and price in Pocket Practice, or the trade's size as a percentage of your portfolio for your account. You can make any trade Followers only or Only me, change what posts show, or change your default in Settings, Privacy.</li>
<li>Your holdings, as percentages of your portfolio, unless you choose otherwise. They're Public by default, and you can make them Followers only or Only me. For your account they combine your Alpaca account and, if you allow it, your linked brokerage accounts. Members who copy you and members of groups you lead can always see them.</li>
<li>Never your account balance, dollar amounts or share counts.</li>
<li>Not your email, survey answers, credits, activity times, blocks or reports. Reports are anonymous.</li></ul>

<h2>Who we share it with</h2>
<p>We share information only as needed with service providers who help run Pocket, under agreements that limit how they can use it:</p>
<ul><li><b>Alpaca Securities</b> (brokerage and market data): your connection and the orders you place.</li>
<li><b>SnapTrade</b> (brokerage connections, if you use it): what's needed to connect your account.</li>
<li><b>Railway</b> (hosting and database).</li>
<li><b>Resend</b> (email delivery): your email address and the emails we send you.</li>
<li><b>Cloudflare</b> (bot protection on sign-up and forms).</li>
<li><b>Apple, Google and browser makers</b> (push notifications), if you turn them on.</li>
<li><b>Stripe and RevenueCat</b> (payments and app subscriptions), when paid plans start.</li></ul>
<p>We may also share information if the law requires it, to respond to valid legal process, to protect the safety and rights of members or Pocket, or as part of a merger, acquisition or sale of assets, in which case this policy continues to apply. Otherwise, we share it only with your permission. We don't sell or rent your information.</p>

<h2>How we protect it</h2>
<p>Information is encrypted in transit. Passwords and backup codes are stored hashed; brokerage access tokens and two-step secrets are stored encrypted. Sessions are stored as hashes, sensitive actions ask for a fresh code, and access to member data inside Pocket is limited and logged. No system is perfectly secure. If a breach affects your information, we'll notify you and the authorities as the law requires.</p>

<h2>How long we keep it</h2>
<ul><li>While you have an account, we keep your information so Pocket works.</li>
<li>When you delete your account, we remove your profile, posts and activity, and your brokerage connection.</li>
<li>We keep what the law requires, such as records of trades placed through Pocket, for as long as the law requires.</li>
<li>Copies in database backups are overwritten on a rolling schedule.</li>
<li>Security logs are kept for a limited time to protect accounts.</li>
<li>A log of the notifications we send you (the kind and the title, not the device) is kept for about 13 months, and earlier versions of posts and comments that were edited or deleted are kept for up to 3 years, so there's a record if a dispute or a question about something said on Pocket ever comes up.</li></ul>

<h2>Your choices</h2>
<ul><li><b>Get a copy:</b> download what Pocket keeps about your account any time from Settings, Download my data.</li>
<li><b>Correct it:</b> edit your profile and settings, or ask us at {SUPPORT}.</li>
<li><b>Delete it:</b> delete your account in Settings.</li>
<li><b>Emails and notifications:</b> turn optional emails and phone notifications on or off in Settings, Notifications, or with the unsubscribe link in any optional email.</li>
<li><b>Brokerage connection:</b> disconnect any time in Settings, Account.</li></ul>
<p><b>State privacy rights.</b> Depending on where you live, you may have rights to know, access, correct, delete or get a copy of your personal information, and to opt out of its sale or use for targeted advertising (we do neither). To use these rights, email {SUPPORT} from the address on your account. We'll verify it's you and respond within the time the law requires. We won't treat you differently for using your rights. You can use an authorized agent where the law allows.</p>

<h2>Children</h2>
<p>Pocket is only for people 18 and older. We don't knowingly collect information from anyone under 18, and we close accounts we learn belong to someone under 18.</p>

<h2>Where we keep it</h2>
<p>Pocket is run in the United States, and your information is stored and processed in the United States.</p>

<h2>Changes and contact</h2>
<p>If we make a material change to this policy, we'll tell you in the app or by email before it takes effect. Questions or requests: email {SUPPORT}, or write to Pocket Investing, Inc. at {ADDR}.</p>
'''

SUBSCRIPTION = eff('Subscription terms') + f'''
<p>These terms apply to Pocket Pro and Group Pro and are part of the <a href="/site/terms.html">Terms of Service</a>. Trading in your own account is always free. During the beta, paid plans are free.</p>
<ul><li><b>Plans and prices:</b> Pro is $9.99 a month or $99 a year on the web. Group Pro is priced per group by size: Small (up to 10 full members) $19.99 a month or $199 a year, Club (up to 50) $39.99 a month or $399 a year, and Community (no limit) $79.99 a month or $799 a year. Observers don't count toward a group's size. Prices in the Apple and Google app stores may be higher. We'll always show you the price before you subscribe.</li>
<li><b>Automatic renewal:</b> plans renew automatically each month or year until you cancel. We charge the payment method on file at each renewal and remind you before an annual renewal.</li>
<li><b>Cancel any time:</b> from Profile, Plan, Manage billing. Your plan stays on until the end of the period you paid for. App store subscriptions are managed in your phone's settings.</li>
<li><b>Refunds:</b> when you cancel, you keep your plan until the end of the paid period, and we don't give partial refunds for unused time, except where the law requires. App store purchases follow Apple's and Google's refund policies.</li>
<li><b>Free trial:</b> you may get one 14-day free trial of Pro and one of Group Pro. You don't need a payment method to start a trial. If you add one before the trial ends, the plan starts when the trial ends and renews as described above. If you don't, the plan simply ends and you aren't charged. We'll remind you a few days before a trial ends.</li>
<li><b>Failed payments:</b> Pro renewals have a 5-day grace period and Group Pro a 10-day grace period to update your payment method. A first payment that fails doesn't start a plan.</li>
<li><b>Founding member offer:</b> members who joined before the full launch get 50% off their first year of Pro or Group Pro, if they subscribe within 90 days of the full launch date. The offer applies once to Pro and once to Group Pro.</li>
<li><b>Changing a group's size:</b> the Owner can move a group to a bigger or smaller size plan any time, as long as the group's full members fit. The difference is prorated.</li>
<li><b>Gift Pro:</b> you can buy 3, 6 or 12 months of Pro as a one-time payment and receive a code to give. Gift codes don't expire and can be used once. The person who redeems a code gets Pro for that many months, starting when they redeem it, without adding a payment method; it ends on its own unless they choose to subscribe. If they already pay for Pro, the gift's value is credited toward their next Pro bills instead.</li>
<li><b>Group Pro splits:</b> a group's Owner may split the cost with members who opt in, with a minimum share of $2 a month per member. Each member pays their share with their own payment method, monthly, and each payment is credited against the Owner's next Group Pro bill. The Owner remains responsible for the full price. A member can stop at any time; their share ends at the end of the period they paid for. If the Owner raises the share, current shares end at the end of their period and members are asked to opt in again. Shares also end when the member leaves the group or Group Pro ends.</li>
<li><b>If a plan ends:</b> you keep everything on the Free plan, including your money, statements, tax documents and club records.</li>
<li><b>Price changes:</b> we'll tell you before a price change takes effect, and you can cancel before it applies.</li>
<li><b>Taxes:</b> prices may not include sales tax, which we'll add where required.</li></ul>
<p>Questions: {SUPPORT}.</p>
'''

REFERRAL = eff('Referral program terms') + f'''
<p>These terms apply to Pocket's referral program and are part of the <a href="/site/terms.html">Terms of Service</a>.</p>
<ul><li><b>Who can take part:</b> members in good standing with a personal invite link.</li>
<li><b>Qualifying referral:</b> a friend who signs up through your link, connects or opens a brokerage account, and makes a deposit of more than $100 that settles.</li>
<li><b>Reward:</b> 3 months of Pro per qualifying referral, up to 4 referrals (12 months). The friend you invite doesn't get a separate reward.</li>
<li><b>Credits:</b> rewards are Pro credits. They have no cash value, can't be transferred or sold, and apply only to Pocket subscriptions.</li>
<li><b>Not eligible:</b> referring yourself or another account you control, accounts using the same bank account as yours, and deposits that are returned or reversed.</li>
<li><b>Abuse:</b> we may withhold or remove rewards for referrals that appear fraudulent or abusive, including deposits withdrawn shortly after the reward.</li>
<li><b>No paid promotion:</b> don't pay people, run ads that claim to be from Pocket, or promise investment results to get referrals.</li>
<li><b>Changes:</b> we may change or end the program. Rewards already earned stay yours.</li></ul>
'''

DISCLOSURES = eff('Disclosures') + f'''
<h2>Investing risk</h2>
<p>Investing involves risk, including the possible loss of the money you invest. Past performance, real or practice, doesn't guarantee future results. Diversification doesn't ensure a profit or protect against loss.</p>
<h2>No advice</h2>
<p>Pocket Investing, Inc. is not a broker-dealer or investment adviser and does not provide investment, legal or tax advice. Posts, group discussions, member votes, badges and the weekly outlook are member opinions, not recommendations by Pocket.</p>
<h2>Your brokerage account</h2>
<p>Brokerage accounts are held at our brokerage partner, Alpaca Securities LLC, member FINRA/SIPC, under Alpaca's own customer agreement and disclosures. Pocket is not affiliated with Alpaca. SIPC protects securities customers of its members up to $500,000 (including $250,000 for claims for cash); SIPC doesn't protect against losses from market changes. Pocket doesn't receive payment for order flow.</p>
<h2>Copying other investors</h2>
<ul><li>Copying a trade doesn't guarantee the same price or result. Copies are sized to your account and placed only when you approve them, so prices and fills can differ from the leader's.</li>
<li>A leader may sell a position while you still hold it, may stop trading, or may change how they invest at any time.</li>
<li><b>Leaders trade before you.</b> Because copy requests follow a leader's trade, the leader always trades first. In fast markets, the price you get may be worse than theirs.</li>
<li>Leaders aren't your advisers, can't see your account, and aren't paid by their followers through Pocket. A leader's results, real or practice, don't predict yours.</li></ul>
<h2>Market data</h2>
<p>Prices, charts, company information and news come from third parties and may be delayed, incomplete or wrong. Check prices before you trade.</p>
<h2>Fractional shares</h2>
<p>Fractional shares let you buy part of a share. They may not be transferable to another broker, and orders for fractional shares may be handled differently from whole-share orders. Your broker's disclosures apply.</p>
<h2>Extended hours and overnight trading</h2>
<p>Trading before or after regular market hours, including the overnight session, carries extra risks: less liquidity, wider spreads, bigger price swings, and prices that can differ a lot from the regular session. Orders may fill only partly, or not at all. Only limit orders are accepted outside regular hours, some securities don't trade overnight, and trading can be paused. Alpaca Securities LLC's <a href="https://files.alpaca.markets/disclosures/library/ExtHrsOvernightRisk.pdf" rel="noopener">Extended Hours &amp; Overnight Trading Risk Disclosure</a> applies to your account.</p>
<h2>Low-priced stocks</h2>
<p>Stocks under $5 can be very volatile and easier to manipulate.</p>
<h2>Practice money and sample data</h2>
<p>Beta and practice accounts use simulated money, and practice results don't reflect real trading, fees or fills. The demo and some screenshots use sample people and sample data, which aren't real investors or real results.</p>
'''
