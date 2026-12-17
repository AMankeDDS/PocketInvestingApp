/* Item 216: real-money trades post to the member's profile and feed, following their privacy choice
   (Public, Followers or Only me, per trade or by default). Real-money posts never show dollar amounts or
   share counts: only the stock, buy or sell, and (by default) the trade's size as a % of the portfolio. */
const LEVELS = ['public', 'followers', 'private'];
let d = null;
const use = deps => { d = deps; };
async function realFill({ userId, sym, side, qty, px, equity, audience, accountLabel }){
  if (!d || !userId) return;
  const pid = 'u_' + userId;
  const { changes } = await d.db.withTx(async tx => {
    const p = await tx.get('profiles', pid); if (!p) return;
    const pr = p.privacy || {}, aud = LEVELS.includes(audience) ? audience : (LEVELS.includes(pr.trades) ? pr.trades : 'public');
    if (aud === 'private') return;
    const tr = { sym, side: side === 'sell' ? 'sell' : 'buy', real: true };
    if ((pr.tradeDetail || 'pct') !== 'side' && equity > 0 && qty > 0 && px > 0) tr.pct = Math.max(0.1, Math.min(100, Math.round(qty * px / equity * 1000) / 10));
    await tx.set('posts', tx.newId(), Object.assign({ pid, ts: Date.now(), groupId: null, text: '', trade: tr }, aud !== 'public' ? { audience: aud } : {}, accountLabel ? { via: accountLabel } : {}));
  });
  d.broadcast(changes);
}
module.exports = { use, realFill };
