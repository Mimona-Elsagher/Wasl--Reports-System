/* A schedule row left behind by a save that failed has no lessons under it. Saving that pair
   again must fill that row in with what she typed now, and never make a second row. */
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
/* the leftover row exactly as it is on her sheet */
const book = ctx.openSchedulesBook();
const sh = book.getSheetByName('Schedules') || book.insertSheet('Schedules');
sh.getRange(1, 1, 1, 14).setValues([['schedule_id','student','teacher','days','time','length','start_date','period','state','created_at','created_by','updated_at','end_date','tz']]);
sh.appendRow(['sch629761950784','Haroun Alqirsh','Aziza Elnelly','0,1,2,3,4,5,6','23:35',30,'2026-12-20','weekly','active','2026-12-18 23:36:03','Rabab','2026-12-18 23:36:03','2026-12-24','Africa/Cairo']);

const saved = call(ctx, { action: 'scheduleSave', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly',
  days: '0,2,4', time: '17:00', length: 45, start_date: '2026-12-20', end_date: '2026-12-26', tz: 'Africa/Cairo' });
ok('the save is accepted', saved && saved.ok === true, JSON.stringify(saved).slice(0, 160));
ok('it filled the leftover row rather than adding a second', saved && saved.filled === true && saved.schedule_id === 'sch629761950784', JSON.stringify(saved && saved.schedule_id));

const rows = ctx.readSchedules().filter(r => r.schedule_id);
ok('there is still exactly one row for that pair', rows.length === 1, JSON.stringify(rows.map(r => r.schedule_id)));
const row = rows[0] || {};
ok('the row now carries what she typed: days, time, length and range',
  row.days === '0,2,4' && row.time === '17:00' && Number(row.length) === 45
  && row.start_date === '2026-12-20' && row.end_date === '2026-12-26',
  JSON.stringify([row.days, row.time, row.length, row.start_date, row.end_date]));

const lessons = ctx.readLessons().filter(l => l.schedule_id === 'sch629761950784');
ok('and it made the lessons at the new time', lessons.length > 0 && lessons.every(l => l.time === '17:00' && Number(l.length) === 45),
  JSON.stringify(lessons.map(l => [l.date, l.time])));

/* a pair that already has lessons keeps its row untouched and only gains dates */
const second = call(ctx, { action: 'scheduleSave', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly',
  days: '0,2,4', time: '19:00', length: 30, start_date: '2027-01-01', end_date: '2027-01-07', tz: 'Africa/Cairo' });
ok('a later save adds dates without touching the row she set', second && second.ok === true && second.bulk === true, JSON.stringify(second && second.bulk));
const after = ctx.readSchedules().filter(r => r.schedule_id)[0] || {};
ok('the row kept its own time and length', after.time === '17:00' && Number(after.length) === 45, JSON.stringify([after.time, after.length]));

console.log(fails ? fails + ' FAILED' : 'all checks passed');
process.exit(fails ? 1 : 0);
