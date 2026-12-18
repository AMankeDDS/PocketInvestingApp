/* Item 219: US stock trading sessions, 23/5.
   Eastern Time, Sunday evening to Friday evening:
     overnight   8:00 PM - 4:00 AM (the evening before the trade date)
     pre         4:00 AM - 9:30 AM
     regular     9:30 AM - 4:00 PM (1:00 PM on early-close days)
     after       4:00 PM - 8:00 PM (5:00 PM on early-close days)
   The overnight session doesn't run the evening before a market holiday or a weekend day.
   The same rules live in the app (99-core.js, Clock.ext) so the label and the server agree. */

/* NYSE full holidays and early closes, from nyse.com/trade/hours-calendars (2026-2028). */
const HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25'
]);
const EARLY = new Set(['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24']);

const LABEL = { overnight: 'Overnight session', pre: 'Pre-market', regular: 'Market open', after: 'After hours', closed: 'Market closed' };

function etParts(ms){
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const o = {}; for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { date: `${o.year}-${o.month}-${o.day}`, wd: o.weekday, mins: (+o.hour % 24) * 60 + (+o.minute) };
}
/* The calendar day after an ET date, as YYYY-MM-DD (noon UTC avoids daylight-saving edges). */
function nextDate(date){ const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
function weekdayOf(date){ return new Date(date + 'T12:00:00Z').getUTCDay(); }
function tradingDay(date){ const w = weekdayOf(date); return w >= 1 && w <= 5 && !HOLIDAYS.has(date); }

function session(now = Date.now()){
  const e = etParts(now), m = e.mins;
  const out = key => ({ key, label: LABEL[key], extended: key === 'overnight' || key === 'pre' || key === 'after', open: key === 'regular' });
  if (tradingDay(e.date)){
    const early = EARLY.has(e.date), close = early ? 780 : 960, afterEnd = early ? 1020 : 1200;
    if (m < 240) return out('overnight');
    if (m < 570) return out('pre');
    if (m < close) return out('regular');
    if (m < afterEnd) return out('after');
    if (m < 1200) return out('closed');
  } else if (m < 1200) return out('closed');
  /* 8:00 PM onward: the overnight session for the next trade date, if there is one tomorrow */
  return tradingDay(nextDate(e.date)) ? out('overnight') : out('closed');
}

module.exports = { session, tradingDay, HOLIDAYS, EARLY, LABEL, etParts };
