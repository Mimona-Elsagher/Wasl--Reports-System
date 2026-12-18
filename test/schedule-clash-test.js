/* Schedules: a save that would double book a teacher or a student is refused.
   node test/schedule-clash-test.js */
const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync(__dirname + '/../bridge/Code.gs', 'utf8');

/* ---- a small sheet emulator: enough of the SpreadsheetApp surface Code.gs uses ---- */
function makeSheet(name, rows) {
  const grid = (rows || []).map(r => r.slice());
  function cell(r, c) {
    while (grid.length < r) grid.push([]);
    const row = grid[r - 1];
    while (row.length < c) row.push('');
    return { get value() { return row[c - 1]; }, set value(v) { row[c - 1] = v; } };
  }
  const sheet = {
    name, frozen: false,
    getSheetName: () => name,
    getLastRow: () => { let n = 0; grid.forEach((r, i) => { if (r.some(v => String(v || '') !== '')) n = i + 1; }); return n; },
    getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
    setFrozenRows() { sheet.frozen = true; },
    setColumnWidth() {},
    deleteRow(r) { grid.splice(r - 1, 1); },
    appendRow(vals) { const r = sheet.getLastRow() + 1; vals.forEach((v, i) => { cell(r, i + 1).value = v; }); },
    getRange(a, b, c, d) {
      let r0, c0, nr, nc;
      if (typeof a === 'string') {
        const colOf = (letters) => letters.split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
        const whole = a.match(/^([A-Z]+):([A-Z]+)$/);
        const one = a.match(/^([A-Z]+)(\d+)$/);
        if (whole) { r0 = 1; c0 = colOf(whole[1]); nr = 2000; nc = colOf(whole[2]) - c0 + 1; }
        else { r0 = Number(one[2]); c0 = colOf(one[1]); nr = b || 1; nc = c || 1; }
      } else { r0 = a; c0 = b; nr = c || 1; nc = d || 1; }
      const range = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r0 + i, c0 + j).value)),
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(cell(r0 + i, c0 + j).value == null ? '' : cell(r0 + i, c0 + j).value))),
        getValue: () => cell(r0, c0).value,
        getDisplayValue: () => String(cell(r0, c0).value == null ? '' : cell(r0, c0).value),
        setValue: v => { cell(r0, c0).value = v; return range; },
        setValues: vals => { vals.forEach((row, i) => row.forEach((v, j) => { cell(r0 + i, c0 + j).value = v; })); return range; },
        setNumberFormat: () => range,
        setFontWeight: () => range,
        setBackground: () => range,
        clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) cell(r0 + i, c0 + j).value = ''; return range; }
      };
      return range;
    },
    _grid: grid
  };
  return sheet;
}

function boot(sheets) {
  const cache = {}, props = {};
  const book = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n, [])) };
  const ctx = {
    Utilities: { getUuid: () => 'uuid-' + Math.random().toString(16).slice(2), formatDate: (d, tz, fmt) => {
      const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d)
        .reduce((o, x) => (o[x.type] = x.value, o), {});
      const day = p.year + '-' + p.month + '-' + p.day;
      if (String(fmt).indexOf('HH') >= 0) return day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
      return day;
    } },
    Session: { getScriptTimeZone: () => 'Africa/Cairo' },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
    SpreadsheetApp: { openById: () => book },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [] },
    Logger: { log() {} }, console
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx;
}

let fails = 0;
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

function iso(d) { const p = n => ('0' + n).slice(-2); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function plusDays(key, n) {
  const p = String(key).split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  d.setDate(d.getDate() + n);
  return iso(d);
}
/* the next date with this weekday that is still ahead of today, so the test never rots */
function nextDow(dow) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 2);
  while (d.getDay() !== dow) d.setDate(d.getDate() + 1);
  return iso(d);
}

function fixture() {
  const settings = makeSheet('Settings', [
    ['Setting', 'Value'],
    ['Delete password', 'delpass1'],
    ['Admin password', 'adminpass1'],
    ['Support & supervision password', 'supportpass1']
  ]);
  const staff = makeSheet('Staff', [
    ['الدور', 'الاسم', 'مفعّل', 'أضيف في'],
    ['admin', 'Mimona Elsagher', 'نعم', '2026-12-01'],
    ['support', 'Rabab', 'نعم', '2026-12-01']
  ]);
  const teacher = makeSheet('Teacher', [['الاسم'], ['Menna Nour'], ['Aziza Elnelly'], ['Hagar AbdulMoneam']]);
  const student = makeSheet('Student', [['الاسم'], ['Haroun Alqirsh'], ['Muhammad Abdullah'], ['Salma Adel']]);
  return { ctx: boot({ Settings: settings, Staff: staff, Teacher: teacher, Student: student }) };
}

const SUN = nextDow(0);
/* the Tuesday inside the week that starts on SUN, which is the one the save actually makes:
   "the next Tuesday from today" can fall before SUN once the clock passes midnight */
const TUE = plusDays(SUN, 2);
const admin = { __role: 'admin' };

/* ---- 1. a teacher's own lesson in the same window blocks the save ---- */
{
  const { ctx } = fixture();
  const first = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0', time: '19:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('the first schedule saves', first.ok === true && first.created === 1, 'created ' + first.created);

  const before = { schedules: ctx.scheduleList(admin).schedules.length, lessons: ctx.lessonList(admin).lessons.length };
  const clash = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Muhammad Abdullah', teacher: 'Menna Nour', days: '0', time: '19:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('a second student in the teacher\'s window is refused', clash.ok === false && clash.error === 'conflict', JSON.stringify(clash && clash.error));
  const c = (clash.conflicts || [])[0] || {};
  ok('it names the teacher', c.kind === 'teacher' && c.teacher === 'Menna Nour', JSON.stringify(c.kind) + ' ' + c.teacher);
  ok('it names the other student', c.student === 'Haroun Alqirsh', c.student);
  ok('it names the date', c.date === SUN, c.date);
  ok('it names the real interval, start plus length', c.from === '19:00' && c.to === '19:30', c.from + '-' + c.to);
  ok('it names the other schedule\'s period', c.period_start === SUN && c.period_end === SUN, c.period_start + ' to ' + c.period_end);
  ok('nothing was added: no schedule row', ctx.scheduleList(admin).schedules.length === before.schedules, ctx.scheduleList(admin).schedules.length + ' vs ' + before.schedules);
  ok('nothing was added: no lesson row', ctx.lessonList(admin).lessons.length === before.lessons, ctx.lessonList(admin).lessons.length + ' vs ' + before.lessons);

  /* a quarter of an hour later still overlaps 19:00-19:30 */
  const quarter = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Muhammad Abdullah', teacher: 'Menna Nour', days: '0', time: '19:15', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('19:15 for 30 minutes overlaps 19:00-19:30 and is refused', quarter.ok === false && quarter.error === 'conflict',
    JSON.stringify((quarter.conflicts || [])[0] || {}));

  /* the interval, not the clock hour: 19:45 for 30 minutes starts after 19:30 */
  const after = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Muhammad Abdullah', teacher: 'Menna Nour', days: '0', time: '19:45', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('19:45 for 30 minutes does not overlap and saves', after.ok === true && after.created === 1, JSON.stringify(after.error || after.created));

}

/* ---- 1b. touching ends are not a clash, one minute of overlap is ---- */
{
  const { ctx } = fixture();
  ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0', time: '19:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  const touching = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Salma Adel', teacher: 'Menna Nour', days: '0', time: '19:30', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('19:30 straight after a 19:00-19:30 lesson is allowed', touching.ok === true && touching.created === 1,
    JSON.stringify(touching.error || touching.created));
  const before = ctx.scheduleList(admin).schedules.length;
  const minute = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Muhammad Abdullah', teacher: 'Menna Nour', days: '0', time: '19:29', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('19:29 for 30 minutes overlaps by one minute and is refused', minute.ok === false && minute.error === 'conflict',
    JSON.stringify((minute.conflicts || [])[0] || {}));
  ok('and it wrote nothing', ctx.scheduleList(admin).schedules.length === before);
}

/* ---- 2. a student's own lesson with another teacher blocks the save ---- */
{
  const { ctx } = fixture();
  ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly', days: '0', time: '18:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  const before = { schedules: ctx.scheduleList(admin).schedules.length, lessons: ctx.lessonList(admin).lessons.length };
  const clash = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Hagar AbdulMoneam', days: '0', time: '18:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('the student\'s lesson with another teacher blocks the save', clash.ok === false && clash.error === 'conflict');
  const c = (clash.conflicts || [])[0] || {};
  ok('it is reported as the student\'s clash', c.kind === 'student', c.kind);
  ok('it names the student', c.student === 'Haroun Alqirsh', c.student);
  ok('it names the other teacher', c.teacher === 'Aziza Elnelly', c.teacher);
  ok('it names the date and the interval', c.date === SUN && c.from === '18:00' && c.to === '18:30', c.date + ' ' + c.from + '-' + c.to);
  ok('it names the other schedule\'s period', c.period_start === SUN && c.period_end === SUN, c.period_start + ' to ' + c.period_end);
  ok('still one schedule and one lesson', ctx.scheduleList(admin).schedules.length === before.schedules
    && ctx.lessonList(admin).lessons.length === before.lessons);

  /* the same student at a free hour is fine */
  const free = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Hagar AbdulMoneam', days: '0', time: '20:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('the same student at a free hour saves', free.ok === true && free.created === 1, JSON.stringify(free.error || free.created));
}

/* ---- 3. a save that clashes with nothing still behaves as it did ---- */
{
  const { ctx } = fixture();
  const one = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Salma Adel', teacher: 'Hagar AbdulMoneam', days: '0,2', time: '17:00', length: 45,
    start_date: SUN, end_date: plusDays(SUN, 6)
  }));
  ok('a free save goes through and makes every date', one.ok === true && one.added === true && one.created === 2,
    JSON.stringify({ created: one.created, error: one.error }));

  /* the same details again is the same schedule: it extends, it does not clash with itself */
  const again = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Salma Adel', teacher: 'Hagar AbdulMoneam', days: '0,2', time: '17:00', length: 45,
    start_date: SUN, end_date: plusDays(SUN, 6)
  }));
  ok('saving the same details again adds no lessons and does not clash',
    again.ok === true && again.bulk === true && again.created === 0,
    JSON.stringify({ bulk: again.bulk, created: again.created, error: again.error }));
  ok('and it is still one schedule', ctx.scheduleList(admin).schedules.length === 1);

  /* an extension that reaches a busy date is refused, and the schedule keeps its old period */
  ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Muhammad Abdullah', teacher: 'Hagar AbdulMoneam', days: '0', time: '17:00', length: 45,
    start_date: plusDays(SUN, 7), end_date: plusDays(SUN, 7)
  }));
  const grow = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Salma Adel', teacher: 'Hagar AbdulMoneam', days: '0,2', time: '17:00', length: 45,
    start_date: SUN, end_date: plusDays(SUN, 13)
  }));
  ok('an extension onto a busy date is refused', grow.ok === false && grow.error === 'conflict');
  const kept = ctx.scheduleList(admin).schedules.filter(s => s.student === 'Salma Adel')[0];
  ok('the refused extension left the period as it was', kept.end_date === plusDays(SUN, 6), kept.end_date);
}

/* ---- 4. more than three clashes: three shown, the rest counted ---- */
{
  const { ctx } = fixture();
  ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,2', time: '19:00', length: 30,
    start_date: SUN, end_date: plusDays(SUN, 13)
  }));
  const many = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Muhammad Abdullah', teacher: 'Menna Nour', days: '0,2', time: '19:00', length: 30,
    start_date: SUN, end_date: plusDays(SUN, 13)
  }));
  ok('every busy date is counted', many.ok === false && many.total === 4, 'total ' + many.total);
  ok('three are shown and the rest are counted', (many.conflicts || []).length === 3 && many.more === 1,
    (many.conflicts || []).length + ' shown, ' + many.more + ' more');
  /* the shown clashes come in date order, whatever order the week put the seeded dates in */
  var shownDates = (many.conflicts || []).map(c => c.date);
  var wanted = [SUN, TUE, plusDays(SUN, 7)].sort();
  ok('the shown ones are in date order', shownDates.join(',') === wanted.join(','),
    JSON.stringify([shownDates, wanted]));
}

/* ---- 5. support is held to the same rule, and a stopped schedule makes nothing to check ---- */
{
  const { ctx } = fixture();
  ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0', time: '19:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  const support = ctx.scheduleSave(Object.assign({ __role: 'support' }, {
    student: 'Muhammad Abdullah', teacher: 'Menna Nour', days: '0', time: '19:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  ok('support is refused the same clash', support.ok === false && support.error === 'conflict');
  ok('a teacher still cannot save at all', (function () {
    try { ctx.scheduleSave(Object.assign({ __role: 'teacher' }, { student: 'Salma Adel', teacher: 'Menna Nour', days: '0', time: '19:00', length: 30, start_date: SUN, end_date: SUN })); return false; }
    catch (e) { return e.message === 'not-admin'; }
  })());
}

/* ---- 6. a session added by hand, and a trial, are checked on their one date ---- */
{
  const { ctx } = fixture();
  const who = { __role: 'admin', __staff: 'Mimona Elsagher' };
  ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0', time: '19:00', length: 30,
    start_date: SUN, end_date: SUN
  }));
  const count = () => ({ schedules: ctx.scheduleList(admin).schedules.length, lessons: ctx.lessonList(admin).lessons.length });
  const before = count();

  const byTeacher = ctx.lessonAdd(Object.assign({}, who, { student: 'Muhammad Abdullah', teacher: 'Menna Nour', date: SUN, time: '19:15', length: 30 }));
  ok('a hand-added session on the teacher\'s busy window is refused',
    byTeacher.ok === false && byTeacher.error === 'conflict' && (byTeacher.conflicts || [])[0].kind === 'teacher',
    JSON.stringify(byTeacher.conflicts || byTeacher.error));
  ok('it names the teacher, the other student, the date, the interval and the period',
    (function () { const c = (byTeacher.conflicts || [])[0] || {};
      return c.teacher === 'Menna Nour' && c.student === 'Haroun Alqirsh' && c.date === SUN
        && c.from === '19:00' && c.to === '19:30' && c.period_start === SUN && c.period_end === SUN; })(),
    JSON.stringify((byTeacher.conflicts || [])[0]));

  const byStudent = ctx.lessonAdd(Object.assign({}, who, { student: 'Haroun Alqirsh', teacher: 'Hagar AbdulMoneam', date: SUN, time: '19:00', length: 30 }));
  ok('a hand-added session on the student\'s busy window is refused',
    byStudent.ok === false && byStudent.error === 'conflict' && (byStudent.conflicts || [])[0].kind === 'student'
    && (byStudent.conflicts || [])[0].teacher === 'Menna Nour',
    JSON.stringify((byStudent.conflicts || [])[0]));

  const trial = ctx.lessonAdd(Object.assign({}, who, { student: 'Muhammad Abdullah', teacher: 'Menna Nour', date: SUN, time: '19:00', length: 30, trial: true }));
  ok('a trial is checked the same way', trial.ok === false && trial.error === 'conflict',
    JSON.stringify(trial.conflicts || trial.error));

  ok('a trial with no student named is still refused, the form asks for one',
    err(() => ctx.lessonAdd(Object.assign({}, who, { student: '', teacher: 'Menna Nour', date: SUN, time: '21:00', length: 30, trial: true }))) === 'missing student');

  ok('none of those four wrote anything', count().lessons === before.lessons && count().schedules === before.schedules,
    JSON.stringify([count(), before]));

  const free = ctx.lessonAdd(Object.assign({}, who, { student: 'Salma Adel', teacher: 'Hagar AbdulMoneam', date: SUN, time: '19:30', length: 30 }));
  ok('a free slot still saves', free.ok === true && !!free.lesson_id, JSON.stringify(free.error || free.lesson_id));
  const trialFree = ctx.lessonAdd(Object.assign({}, who, { student: 'Muhammad Abdullah', teacher: 'Menna Nour', date: SUN, time: '21:00', length: 30, trial: true }));
  ok('a trial in a free hour saves', trialFree.ok === true && trialFree.trial === true,
    JSON.stringify(trialFree.error || trialFree.lesson_id));
  ok('the two that saved are the only new rows', count().lessons === before.lessons + 2, count().lessons + ' vs ' + before.lessons);

  /* an edit is not a clash with itself, but it may not land on someone else */
  const salma = ctx.lessonList(admin).lessons.filter(l => l.student === 'Salma Adel')[0];
  const same = ctx.lessonEdit(Object.assign({}, who, { lesson_id: salma.lesson_id, date: SUN, time: '19:30', length: 30 }));
  ok('an edit to the time it already has is not a clash with itself', same.ok === true, JSON.stringify(same.error || ''));
  const moved = ctx.lessonEdit(Object.assign({}, who, { lesson_id: salma.lesson_id, date: SUN, time: '20:30', length: 30 }));
  ok('an edit into a free hour saves', moved.ok === true, JSON.stringify(moved.error || ''));
  const ontoBusy = ctx.lessonEdit(Object.assign({}, who, { lesson_id: salma.lesson_id, date: SUN, time: '19:00', length: 30, teacher: 'Menna Nour' }));
  ok('an edit onto a busy hour is refused', ontoBusy.ok === false && ontoBusy.error === 'conflict',
    JSON.stringify(ontoBusy.conflicts || ontoBusy.error));
  const after = ctx.lessonList(admin).lessons.filter(l => l.lesson_id === salma.lesson_id)[0];
  ok('the refused edit changed nothing', after.time === '20:30' && after.teacher === 'Hagar AbdulMoneam', after.time + ' ' + after.teacher);
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
