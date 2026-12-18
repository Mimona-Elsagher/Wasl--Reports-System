/* A schedule whose days do not all start at the same time: each day keeps its own time and
   every lesson it makes takes its own day's time. */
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
/* Sunday and Tuesday at 17:00, Thursday at 19:00, 19 to 25 December 2026 */
const saved = call(ctx, {
  action: 'scheduleSave', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly',
  days: '0,2,4', time: '17:00', times: JSON.stringify({ '0': '17:00', '2': '17:00', '4': '19:00' }),
  length: 30, start_date: '2026-12-19', end_date: '2026-12-25', tz: 'Africa/Cairo'
});
ok('the save is accepted', saved && saved.ok === true, JSON.stringify(saved).slice(0, 120));

const row = ctx.readSchedules().filter(r => r.schedule_id === saved.schedule_id)[0] || {};
ok('the row keeps the times of its days', row.times === '{"0":"17:00","2":"17:00","4":"19:00"}', JSON.stringify(row.times));
ok('no single time is written as if it spoke for every day', row.time === '', JSON.stringify(row.time));

const lessons = ctx.readLessons().filter(l => l.schedule_id === saved.schedule_id);
const byDate = {};
lessons.forEach(l => { byDate[l.date] = l.time; });
ok('each lesson takes its own day\'s time',
  byDate['2026-12-20'] === '17:00' && byDate['2026-12-22'] === '17:00' && byDate['2026-12-24'] === '19:00',
  JSON.stringify(byDate));
ok('the length is one value for the whole schedule', lessons.every(l => Number(l.length) === 30), JSON.stringify(lessons.map(l => l.length)));

/* a schedule whose days are all alike is stored exactly as it always was */
const same = call(ctx, {
  action: 'scheduleSave', student: 'Salem KSA', teacher: 'Menna Nour', days: '1,3', time: '16:00',
  times: JSON.stringify({ '1': '16:00', '3': '16:00' }), length: 45,
  start_date: '2026-12-21', end_date: '2026-12-27', tz: 'Africa/Cairo'
});
const row2 = ctx.readSchedules().filter(r => r.schedule_id === same.schedule_id)[0] || {};
ok('a schedule with one time for all days keeps that one time', row2.time === '16:00', JSON.stringify([row2.time, row2.times]));

/* a length for each day as well: Monday 30, Wednesday 45, Friday 60 */
const mixed = call(ctx, {
  action: 'scheduleSave', student: 'Hagar Tester', teacher: 'Hagar AbdulMoneam', days: '1,3,5',
  time: '18:00', times: JSON.stringify({ '1': '18:00', '3': '18:00', '5': '18:00' }),
  length: 30, lengths: JSON.stringify({ '1': 30, '3': 45, '5': 60 }),
  start_date: '2026-12-21', end_date: '2026-12-27', tz: 'Africa/Cairo'
});
ok('a save with per-day lengths is accepted', mixed && mixed.ok === true, JSON.stringify(mixed).slice(0, 120));
const row3 = ctx.readSchedules().filter(r => r.schedule_id === mixed.schedule_id)[0] || {};
ok('only the days that differ from the one length are written down', row3.lengths === '{"3":45,"5":60}', JSON.stringify(row3.lengths));
ok('the one length stays the one length', Number(row3.length) === 30, JSON.stringify(row3.length));
const les3 = ctx.readLessons().filter(l => l.schedule_id === mixed.schedule_id);
const lenByDate = {};
les3.forEach(l => { lenByDate[l.date] = Number(l.length); });
ok('each lesson takes its own day\'s length',
  lenByDate['2026-12-21'] === 30 && lenByDate['2026-12-23'] === 45 && lenByDate['2026-12-25'] === 60,
  JSON.stringify(lenByDate));

/* a day with no length of its own takes the schedule's one length */
const partial = call(ctx, {
  action: 'scheduleSave', student: 'Hagar Tester', teacher: 'Aziza Elnelly', days: '1,3',
  time: '14:00', times: JSON.stringify({ '1': '14:00', '3': '14:00' }),
  length: 40, lengths: JSON.stringify({ '3': 50 }),
  start_date: '2026-12-21', end_date: '2026-12-27', tz: 'Africa/Cairo'
});
const row4 = ctx.readSchedules().filter(r => r.schedule_id === partial.schedule_id)[0] || {};
const les4 = ctx.readLessons().filter(l => l.schedule_id === partial.schedule_id);
const len4 = {};
les4.forEach(l => { len4[l.date] = Number(l.length); });
ok('a day without its own length falls back to the one length',
  len4['2026-12-21'] === 40 && len4['2026-12-23'] === 50, JSON.stringify([row4.lengths, len4]));

/* a length outside the allowed range is refused by falling back, never stored */
const silly = call(ctx, {
  action: 'scheduleSave', student: 'Salem KSA', teacher: 'Hagar AbdulMoneam', days: '2',
  time: '11:00', times: JSON.stringify({ '2': '11:00' }),
  length: 30, lengths: JSON.stringify({ '2': 5 }),
  start_date: '2026-12-22', end_date: '2026-12-22', tz: 'Africa/Cairo'
});
const les5 = ctx.readLessons().filter(l => l.schedule_id === silly.schedule_id);
ok('a day length under 15 minutes is not stored', les5.every(l => Number(l.length) === 30), JSON.stringify(les5.map(l => l.length)));

console.log(fails ? fails + ' FAILED' : 'all checks passed');
process.exit(fails ? 1 : 0);
