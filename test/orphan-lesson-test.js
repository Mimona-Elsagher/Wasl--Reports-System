/* A lesson is a lesson whatever became of its schedule.
   A lesson added by hand has no schedule, and a lesson whose schedule row is gone keeps
   pointing at an id that matches nothing. Both are normal: they stay in every list, in every
   count and in the pay, and nothing treats them as a fault.
   node test/orphan-lesson-test.js */
const path = require('path');
process.chdir(__dirname + '/..');
const { fixture } = require('./_head.js');

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}
function call(ctx, body) {
  const tok = ctx.saveToken('Head', 'admin').token;
  const res = ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: tok, __role: 'admin', __staff: 'Mimona Elsagher' }, body)) } });
  const txt = res && res.getContent ? res.getContent() : String(res);
  try { return JSON.parse(txt); } catch (e) { return { raw: txt }; }
}

const { ctx } = fixture();

/* a rate, so the pay has something to work with */
call(ctx, { action: 'rateSet', teacher: 'Menna Nour', rate: 60, lang: 'en', from_date: '2026-12-01' });

/* a schedule that makes its own lessons */
const sch = call(ctx, {
  action: 'scheduleSave', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1,3',
  time: '19:00', times: JSON.stringify({ '1': '19:00', '3': '19:00' }), length: 30,
  start_date: '2026-12-21', end_date: '2026-12-27', tz: 'Africa/Cairo'
});
ok('a schedule makes its lessons', sch && sch.ok === true && sch.created === 2, JSON.stringify(sch.created));

/* a lesson added by hand: it belongs to no schedule at all */
const added = call(ctx, {
  action: 'lessonAdd', student: 'Haroun Alqirsh', teacher: 'Menna Nour',
  date: '2026-12-23', time: '16:00', length: 45, tz: 'Africa/Cairo'
});
ok('a hand-added lesson is accepted', added && added.ok === true && !!added.lesson_id, JSON.stringify(added).slice(0, 100));

/* a lesson whose schedule row is gone: write one straight into the sheet */
const sh = ctx.lessonTab();
const hdr = sh.getRange(1, 1, 1, 18).getValues()[0];
const row = new Array(18).fill('');
row[hdr.indexOf('lesson_id')] = 'lesGONE000001';
row[hdr.indexOf('schedule_id')] = 'schGONE123456';
row[hdr.indexOf('date')] = '2026-12-24';
row[hdr.indexOf('time')] = '17:00';
row[hdr.indexOf('length')] = 30;
row[hdr.indexOf('teacher')] = 'Menna Nour';
row[hdr.indexOf('student')] = 'Haroun Alqirsh';
row[hdr.indexOf('created_at')] = '2026-12-19 01:00:00';
sh.getRange(sh.getLastRow() + 1, 1, 1, 18).setValues([row]);

const list = call(ctx, { action: 'lessonList', from: '2026-12-01', to: '2026-12-31' });
const lessons = (list && list.lessons) || [];
ok('the list is served without an error', !!list && list.ok === true && lessons.length === 4, String(lessons.length));
const hand = lessons.filter(l => l.lesson_id === added.lesson_id)[0] || null;
const gone = lessons.filter(l => l.lesson_id === 'lesGONE000001')[0] || null;
ok('the hand-added lesson is in the list, with no schedule of its own', !!hand && !hand.schedule_id, JSON.stringify(hand && hand.schedule_id));
ok('the lesson whose schedule is gone is in the list too', !!gone, JSON.stringify(!!gone));
ok('it is not called a fault, only marked as not matching a schedule now', !!gone && gone.on_schedule === false, JSON.stringify(gone && gone.on_schedule));

/* the pay counts both of them: 2 from the schedule, one by hand, one orphan */
const pay = call(ctx, { action: 'earnings', teacher: 'Menna Nour', from: '2026-12-01', to: '2026-12-31' });
const row2 = (pay && pay.teachers && pay.teachers[0]) || (pay && pay.rows && pay.rows[0]) || null;
ok('the pay is served without an error', !!pay && pay.ok === true, JSON.stringify(pay).slice(0, 120));
ok('all four lessons are counted in the pay, the hand-added and the orphan among them',
  !!row2 && Number(row2.waiting) === 4, JSON.stringify(row2));

/* the schedule row goes away: the lessons stay */
const stop = call(ctx, { action: 'scheduleStop', schedule_id: sch.schedule_id, state: 'stopped' });
const after = call(ctx, { action: 'lessonList', from: '2026-12-01', to: '2026-12-31' });
ok('stopping the schedule leaves every lesson in the list', !!after && after.ok === true && (after.lessons || []).length === 4,
  String(((after || {}).lessons || []).length));

/* the teacher and the student see it exactly like any other lesson of theirs */
function as(ctx, name, role, body) {
  const tok = ctx.saveToken(name, role).token;
  const res = ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: tok }, body)) } });
  const txt = res && res.getContent ? res.getContent() : String(res);
  try { return JSON.parse(txt); } catch (e) { return { raw: txt }; }
}
const teacherView = as(ctx, 'Menna Nour', 'teacher', { action: 'lessonList', from: '2026-12-01', to: '2026-12-31' });
const studentView = as(ctx, 'Haroun Alqirsh', 'student', { action: 'lessonList', from: '2026-12-01', to: '2026-12-31' });
const inTeacher = ((teacherView || {}).lessons || []).filter(l => l.lesson_id === 'lesGONE000001').length;
const inStudent = ((studentView || {}).lessons || []).filter(l => l.lesson_id === 'lesGONE000001').length;
ok('the teacher sees the lesson whose schedule is gone', !!teacherView && teacherView.ok === true && inTeacher === 1, String(inTeacher));
ok('the student sees it too', !!studentView && studentView.ok === true && inStudent === 1, String(inStudent));

/* deleting a range of one schedule leaves another schedule's lessons alone */
const delRange = call(ctx, { action: 'scheduleDeleteLessons', schedule_id: 'schGONE123456', from: '2026-12-01', to: '2026-12-31', confirm: true });
const afterDel = call(ctx, { action: 'lessonList', from: '2026-12-01', to: '2026-12-31' });
/* a delete by range is an action on a schedule, and a schedule that is not there cannot be
   chosen on the page: the request is refused as such, and not one lesson is touched */
ok('a delete by range names a schedule that is not there, and refuses for that reason alone',
  !!delRange && delRange.ok === false && delRange.error === 'schedule not found', JSON.stringify(delRange).slice(0, 120));
ok('and every lesson is still listed afterwards', !!afterDel && (afterDel.lessons || []).length === 4,
  String(((afterDel || {}).lessons || []).length));

console.log(fails ? fails + ' FAILED' : 'all checks passed');
process.exit(fails ? 1 : 0);
