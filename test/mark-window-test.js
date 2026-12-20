/* The bridge's mark window for a teacher, read out of the bridge's own source and run here with a
   fixed clock: a lesson can be recorded from its start until its notification expires, which is
   the same week the page shows it for. node test/mark-window-test.js */
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'bridge', 'Code.gs'), 'utf8');

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

/* the two pieces of the bridge this rule lives in */
function grab(re) {
  const m = src.match(re);
  if (!m) throw new Error('not found: ' + re);
  return m[0];
}
const daysConst = grab(/var NOTIFICATION_DAYS = \d+;/);
const fn = grab(/function markWindow_\(l\) \{[\s\S]*?\n\}/);

const NOW = new Date('2026-12-20T14:00:00Z').getTime();   /* 16:00 in Cairo */
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(NOW); else super(...a); }
  static now() { return NOW; }
}
const Utilities = {
  formatDate(d, tz, fmt) {
    /* the sheet's zone is Cairo, two hours ahead of UTC */
    const t = new RealDate(d.getTime() + 2 * 3600 * 1000);
    return t.toISOString().slice(0, 10);
  }
};
const Session = { getScriptTimeZone: () => 'Africa/Cairo' };
const startUtcOf = () => null;

const run = new Function('Date', 'Utilities', 'Session', 'startUtcOf',
  daysConst + '\n' + fn + '\nreturn markWindow_;')(FixedDate, Utilities, Session, startUtcOf);

function w(date, extra) {
  return run(Object.assign({ date, tz: 'Africa/Cairo' }, extra || {}));
}

ok('yesterday, whose notification is on screen, can be recorded', w('2026-12-19') === 'open', w('2026-12-19'));
ok('a week ago today is still open', w('2026-12-13') === 'open', w('2026-12-13'));
ok('eight days ago, whose notification has expired, is refused', w('2026-12-12') === 'day-passed', w('2026-12-12'));
ok('today, before its start, is too early',
   w('2026-12-20', { start_utc: '2026-12-20T15:00:00Z' }) === 'too-early',
   w('2026-12-20', { start_utc: '2026-12-20T15:00:00Z' }));
ok('today, after its start, is open',
   w('2026-12-20', { start_utc: '2026-12-20T13:00:00Z' }) === 'open',
   w('2026-12-20', { start_utc: '2026-12-20T13:00:00Z' }));
ok('tomorrow is too early', w('2026-12-21') === 'too-early', w('2026-12-21'));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
