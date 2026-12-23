/* Who may see whose pay, enforced in the bridge rather than by hiding blocks on the page.
   A teacher's request is scoped to their own identity from the token: their row, their total,
   and nothing else, whatever name the request carries. Administration and support see everyone.
   node test/money-scope-test.js */
const path = require('path');
process.chdir(__dirname + '/..');
const { fixture } = require('./_head.js');

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

const { ctx } = fixture();

/* a token for whoever is asking, exactly as the bridge mints one at sign-in */
function call(role, name, body) {
  const tok = ctx.saveToken(name, role).token;
  const res = ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: tok }, body)) } });
  const txt = res && res.getContent ? res.getContent() : String(res);
  try { return JSON.parse(txt); } catch (e) { return { raw: txt }; }
}

/* two teachers, one paid lesson each: an absence pays, so no report is needed to prove the money */
call('admin', 'Mimona Elsagher', { action: 'rateSet', teacher: 'Menna Nour', rate: 100, lang: 'ar', from_date: '2026-09-01' });
call('admin', 'Mimona Elsagher', { action: 'rateSet', teacher: 'Aziza Elnelly', rate: 120, lang: 'ar', from_date: '2026-09-01' });

const m = call('admin', 'Mimona Elsagher', { action: 'lessonAdd', student: 'Haroun Alqirsh', teacher: 'Menna Nour',
  date: '2026-12-19', time: '10:00', length: 30 });
call('admin', 'Mimona Elsagher', { action: 'lessonMark', lesson_id: m.lesson_id, status: 'absent' });

const a = call('admin', 'Mimona Elsagher', { action: 'lessonAdd', student: 'Salem KSA', teacher: 'Aziza Elnelly',
  date: '2026-12-19', time: '11:00', length: 30 });
call('admin', 'Mimona Elsagher', { action: 'lessonMark', lesson_id: a.lesson_id, status: 'absent' });

const RANGE = { from: '2026-12-01', to: '2026-12-31' };

/* ---------- a teacher sees his own pay and no one else's ---------- */
let mine = call('teacher', 'Menna Nour', Object.assign({ action: 'earnings' }, RANGE));
ok('a teacher gets one row, his own',
   mine.ok && (mine.teachers || []).length === 1 && mine.teachers[0].teacher === 'Menna Nour',
   JSON.stringify((mine.teachers || []).map(t => t.teacher)));
ok('his amount is his own lesson only', mine.total && mine.total.amount === 50, JSON.stringify(mine.total));

/* asking for someone else by name changes nothing: the name in the request is not the identity */
let other = call('teacher', 'Menna Nour', Object.assign({ action: 'earnings', teacher: 'Aziza Elnelly' }, RANGE));
ok('a teacher naming another teacher still gets only himself',
   other.ok && (other.teachers || []).length === 1 && other.teachers[0].teacher === 'Menna Nour'
   && other.total.amount === 50,
   JSON.stringify({ rows: (other.teachers || []).map(t => t.teacher), total: other.total }));

/* a request that claims to be administration is still the teacher's own token */
let spoof = call('teacher', 'Menna Nour', Object.assign({ action: 'earnings', __role: 'admin', __staff: 'Aziza Elnelly' }, RANGE));
ok('a request claiming another role or name is still scoped to the token',
   spoof.ok && (spoof.teachers || []).length === 1 && spoof.teachers[0].teacher === 'Menna Nour',
   JSON.stringify((spoof.teachers || []).map(t => t.teacher)));

/* ---------- administration and support see everyone ---------- */
let admin = call('admin', 'Mimona Elsagher', Object.assign({ action: 'earnings' }, RANGE));
ok('administration sees every teacher', admin.ok && (admin.teachers || []).length === 2,
   JSON.stringify((admin.teachers || []).map(t => t.teacher)));
ok('and the total is everybody\'s', admin.total && admin.total.amount === 110, JSON.stringify(admin.total));

/* support reads the money only through the accounting door: a bare support token gets nothing,
   and the unlock itself is covered by accounting-door-test.js */
const support = call('support', 'Rabab', Object.assign({ action: 'earnings' }, RANGE));
ok('support without the accounting password gets no money',
   support.ok === false && support.error === 'accounting-locked', JSON.stringify(support));
/* the student accounting page reads lessons, which a support phone may see without the door */
const supportList = call('support', 'Rabab', Object.assign({ action: 'lessonList' }, RANGE));
ok('support can still read the lessons of the range', supportList.ok === true,
   JSON.stringify((supportList.lessons || []).length));

/* administration may still narrow to one teacher by name, which is what the picker does */
let picked = call('admin', 'Mimona Elsagher', Object.assign({ action: 'earnings', teacher: 'Aziza Elnelly' }, RANGE));
ok('administration can narrow to one teacher', picked.ok && (picked.teachers || []).length === 1
   && picked.teachers[0].teacher === 'Aziza Elnelly' && picked.total.amount === 60,
   JSON.stringify({ rows: (picked.teachers || []).map(t => t.teacher), total: picked.total }));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
