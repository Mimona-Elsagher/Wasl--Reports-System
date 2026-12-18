/* A tab trimmed to fewer columns than the code writes used to fail the whole save:
   "the range has 17 columns but the data has 18". The code must widen the tab itself. */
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
const tok = ctx.saveToken('Head', 'admin').token;
/* the Lessons tab as it really is on her sheet: 17 columns, ending at marked_role */
const book = ctx.openLessonsBook();
const lessons = book.getSheetByName('Lessons') || book.insertSheet('Lessons');
lessons.getRange(1, 1, 1, 17).setValues([[ 'lesson_id', 'schedule_id', 'date', 'time', 'length', 'teacher', 'student',
  'status', 'marked_by', 'created_at', 'report_id', 'trial', 'start_utc', 'tz', 'marked_role', 'absent_teacher', 'apologized_teacher' ]]);
lessons.__width = 17;

const saved = call(ctx, { action: 'scheduleSave', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly',
  days: '0,2,4', time: '23:41', length: 30, start_date: '2026-12-18', end_date: '2026-12-25', tz: 'Africa/Cairo' });
ok('a save into a tab that is one column too narrow is not refused', saved && saved.ok === true, JSON.stringify(saved).slice(0, 200));
ok('the save made the lessons it promised', saved && Number(saved.created) > 0, JSON.stringify(saved && saved.created));

const after = lessons.getRange(1, 1, 1, 18).getDisplayValues()[0];
ok('the tab was widened and now carries the late_report label', String(after[17]).trim() === 'late_report', JSON.stringify(after.slice(15)));

/* the row itself must be exactly as wide as the labels, or Sheets refuses the write */
const grid = lessons.getRange(1, 1, lessons.getLastRow(), 18).getDisplayValues();
const header = grid[0];
const firstRow = grid[1] || [];
ok('a lesson row is as wide as the labels', firstRow.length === header.length, JSON.stringify([firstRow.length, header.length]));
const at = n => String(firstRow[header.indexOf(n)] || '').trim();
ok('every value sits under its own label',
  at('lesson_id') !== '' && at('schedule_id') !== '' && at('date') !== '' && at('time') === '23:41'
  && at('teacher') === 'Aziza Elnelly' && at('student') === 'Haroun Alqirsh'
  && at('tz') === 'Africa/Cairo' && at('late_report') === '',
  JSON.stringify({ id: at('lesson_id'), time: at('time'), tz: at('tz'), late: at('late_report'), role: at('marked_role') }));

console.log(fails ? fails + ' FAILED' : 'all checks passed');
process.exit(fails ? 1 : 0);
