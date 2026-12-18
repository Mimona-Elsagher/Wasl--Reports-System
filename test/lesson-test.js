/* Lessons: generation, marking, correction, pay counts. node test/lesson-test.js */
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
        if (a.indexOf(':') > -1) {          /* a whole column, C:C */
          const colName = a.split(':')[0];
          const col = colName.split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
          r0 = 1; c0 = col; nr = Math.max(1, sheet.getLastRow()); nc = 1;
          const range = {
            getValues: () => Array.from({ length: nr }, (_, i) => [cell(r0 + i, c0).value]),
            getDisplayValues: () => Array.from({ length: nr }, (_, i) => [String(cell(r0 + i, c0).value == null ? '' : cell(r0 + i, c0).value)]),
            getValue: () => cell(r0, c0).value,
            getDisplayValue: () => String(cell(r0, c0).value == null ? '' : cell(r0, c0).value),
            setValue: v => { cell(r0, c0).value = v; return range; },
            setValues: vals => { vals.forEach((row, i) => row.forEach((v, j) => { cell(r0 + i, c0 + j).value = v; })); return range; },
            setNumberFormat: () => range, setFontWeight: () => range, setBackground: () => range,
            clearContent: () => { for (let i = 0; i < nr; i++) cell(r0 + i, c0).value = ''; return range; }
          };
          return range;
        }
        const m = a.match(/^([A-Z]+)(\d+)$/);
        const col = m[1].split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
        r0 = Number(m[2]); c0 = col; nr = b || 1; nc = c || 1;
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
    Utilities: { getUuid: () => 'uuid-' + Math.random().toString(16).slice(2),
               parseDate: (str, tz, fmt) => {
                 const m = String(str).match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
                 if (!m) return new Date(NaN);
                 const [y, mo, d, hh, mm] = m.slice(1).map(Number);
                 let guess = Date.UTC(y, mo - 1, d, hh, mm, 0);
                 for (let i = 0; i < 3; i++) {
                   const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(guess));
                   const g = t => Number(parts.find(p => p.type === t).value);
                   const asIfUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
                   guess += Date.UTC(y, mo - 1, d, hh, mm, 0) - asIfUtc;
                 }
                 return new Date(guess);
               },
               formatDate: (d, tz, fmt) => {
                 const p = n => ('0' + n).slice(-2);
                 /* a made-up zone throws here, the way Apps Script throws */
                 new Intl.DateTimeFormat('en-US', { timeZone: String(tz) });
                 if (String(tz) === 'UTC') {
                   const iso = d.toISOString();
                   if (fmt === 'yyyy-MM-dd') return iso.slice(0, 10);
                   return iso.slice(0, 10) + 'T' + iso.slice(11, 19) + 'Z';
                 }
                 if (fmt === 'yyyy-MM-dd') return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
                 return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
               } },
    Session: { getScriptTimeZone: () => 'Africa/Cairo' },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
    SpreadsheetApp: { openById: () => book },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create: () => ({}) }) }) }) }) },
    Logger: { log() {} }, console
  };
  /* the clock is settable, so a test can stand on the day a lesson happens */
  const RealDate = Date;
  let FIXED = null;
  class ClockDate extends RealDate {
    constructor(...a) { if (a.length === 0 && FIXED) { super(FIXED.getTime()); } else { super(...a); } }
    static now() { return FIXED ? FIXED.getTime() : RealDate.now(); }
  }
  ctx.Date = ClockDate;
  ctx.__setNow = v => { FIXED = v ? new RealDate(v) : null; };
  ctx.__getNow = () => (FIXED ? FIXED.toISOString() : null);
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  /* The teacher may record a lesson only on its own day, from its start time. A test that means
     "the teacher records this lesson" stands on that day; the window itself is tested directly. */
  const rawMark = ctx.lessonMark;
  ctx.__rawMark = rawMark;
  ctx.lessonMark = function (b) {
    if (!b || b.__role !== 'teacher' || b.status === '') return rawMark(b);
    let l = null;
    try { l = (ctx.lessonList({ __role: 'admin' }).lessons || []).filter(x => x.lesson_id === b.lesson_id)[0]; } catch (e) {}
    if (!l || !l.date) return rawMark(b);
    ctx.__setNow(l.date + 'T23:30:00+02:00');
    try { return rawMark(b); } finally { ctx.__setNow(null); }
  };
  /* a report written in a test lands on the lesson's own day, so the six-hour rule does not
     quietly turn every test lesson into a late one. The lateness tests set the clock themselves. */
  const rawReport = ctx.saveReport;
  ctx.__rawReport = rawReport;
  ctx.saveReport = function (b) {
    if (!b || !b.lesson_id) return rawReport(b);
    let l = null;
    try { l = (ctx.lessonList({ __role: 'admin' }).lessons || []).filter(x => x.lesson_id === b.lesson_id)[0]; } catch (e) {}
    if (!l || !l.date) return rawReport(b);
    /* an hour after the lesson starts: on time, so the six-hour rule is not in play */
    const hh = Number(String(l.time || '10:00').slice(0, 2)) || 10;
    const mm = Number(String(l.time || '10:00').slice(3, 5)) || 0;
    const mins = hh * 60 + mm + 60;
    const dd = new Date(l.date + 'T00:00:00Z');
    dd.setUTCDate(dd.getUTCDate() + Math.floor(mins / 1440));
    const stamp = dd.toISOString().slice(0, 10) + 'T'
      + ('0' + Math.floor((mins % 1440) / 60)).slice(-2) + ':'
      + ('0' + (mins % 60)).slice(-2) + ':00+02:00';
    /* a test that set the clock on purpose keeps it: this only fills in a day when none was set */
    const already = ctx.__getNow();
    if (!already) ctx.__setNow(stamp);
    try { return rawReport(b); } finally { if (!already) ctx.__setNow(null); }
  };
  return ctx;
}

function setup(adminRolePass, staffRolePass) {
  const settings = makeSheet('Settings', [
    ['Setting', 'Value'],
    ['Delete password', 'delpass1'],
    ['Admin password', adminRolePass || ''],
    ['Support & supervision password', staffRolePass || '']
  ]);
  /* a Staff tab made by the older build: four columns */
  const staff = makeSheet('Staff', [
    ['الدور', 'الاسم', 'مفعّل', 'أضيف في'],
    ['admin', 'Head', 'نعم', '2026-12-01'],
    ['support', 'رباب', 'نعم', '2026-12-01'],
    ['supervision', 'Vis1', 'نعم', '2026-12-01']
  ]);
  const ctx = boot({ Settings: settings, Staff: staff });
  return { ctx, settings, staff };
}




let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
function iso(d) { const p = n => ('0' + n).slice(-2); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); }
function daysAhead(n) { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); }

function fixture() {
  const settings = makeSheet('Settings', [
    ['Setting', 'Value'],
    ['Delete password', 'delpass1'],
    ['Admin password', 'adminpass1'],
    ['Support & supervision password', 'supportpass1']
  ]);
  const staff = makeSheet('Staff', [['الدور', 'الاسم', 'مفعّل', 'أضيف في'], ['admin', 'Mimona Elsagher', 'نعم', '2026-12-01'], ['support', 'Rabab', 'نعم', '2026-12-01']]);
  const teacher = makeSheet('Teacher', [['الاسم'], ['Menna Nour'], ['Aziza Elnelly']]);
  const student = makeSheet('Student', [['الاسم'], ['Haroun Alqirsh'], ['Muhammad Abdullah']]);
  const daily = makeSheet('Daily', [['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id']]);
  const monthly = makeSheet('Monthly', [['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id']]);
  const ctx = boot({ Settings: settings, Staff: staff, Teacher: teacher, Student: student, Daily: daily, Monthly: monthly });
  return { ctx };
}

{
  const { ctx } = fixture();
  const admin = { __role: 'admin' };

  /* a schedule that started two weeks ago, every day, so there is history and future */
  const sch = ctx.scheduleSave(Object.assign({ __role: 'admin' }, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
    time: '17:30', length: 45, start_date: daysAgo(14), period: 'weekly'
  }));
  ok('a daily schedule is in place', sch.ok === true);

  /* saving the schedule already made its lessons, for its whole period */
  ok('saving the schedule makes its lessons at once', sch.created >= 300, 'created ' + sch.created);
  const gen = ctx.generateLessons(admin);
  ok('running generation again makes nothing', gen.created === 0);
  const sched = ctx.scheduleList({ __role: 'admin' }).schedules[0];
  ok('a schedule carries its own end date', /^\d{4}-\d{2}-\d{2}$/.test(sched.end_date), sched.end_date);
  const whole = ctx.lessonList({ __role: 'admin' }).lessons;
  ok('the lessons run to the schedule end date', whole.some(l => l.date === sched.end_date) && whole.every(l => l.date <= sched.end_date),
     'last ' + whole.map(l => l.date).sort().slice(-1)[0] + ', end ' + sched.end_date);

  const lessons = ctx.lessonList(admin).lessons;
  ok('no lesson is dated before today', lessons.every(l => l.date >= daysAgo(0)), JSON.stringify(lessons.map(l => l.date).slice(-3)));
  ok('every lesson starts unmarked', lessons.every(l => l.status === ''), JSON.stringify(lessons.map(l => l.status).slice(0, 3)));

  /* a teacher marks their own lesson, once */
  const today = lessons.filter(l => l.date === daysAgo(0))[0];
  const marked = ctx.lessonMark({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: today.lesson_id, status: 'done' });
  ok('a teacher marks their own lesson', marked.ok === true && marked.status === 'done');
  ok('another teacher cannot mark it', err(() => ctx.lessonMark({ __role: 'teacher', __staff: 'Aziza Elnelly', name: 'Aziza Elnelly', lesson_id: lessons[1].lesson_id, status: 'done' })) === 'not-your-lesson');
  ok('support corrects a lesson the teacher recorded',
    (function () { const r = ctx.lessonEdit({ __role: 'support', __staff: 'Rabab', lesson_id: today.lesson_id, status: 'absent' });
      return r.ok === true; })());
  ok('support corrects a mark the teacher set',
    (function () { const r = ctx.lessonMark({ __role: 'support', __staff: 'Rabab', lesson_id: today.lesson_id, status: 'absent' });
      return r.ok === true && r.status === 'absent' && r.recorded_role === 'support'; })());
  ok('a made up status is refused', err(() => ctx.lessonMark({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: lessons[1].lesson_id, status: 'maybe' })) === 'bad status');

  /* administration may correct a recorded lesson; support may not */
  const fixed = ctx.lessonEdit(Object.assign({}, admin, { lesson_id: today.lesson_id, status: 'absent' }));
  ok('administration can correct a recorded lesson', fixed.ok === true);

  ok('a teacher cannot', err(() => ctx.lessonEdit({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: today.lesson_id, status: 'done' })) === 'not-admin');

  /* money: done needs a report, absent counts, apologized does not */
  const sum1 = ctx.lessonSummary(admin).summary;
  ok('an absent lesson is paid without a report', sum1.paid === 1 && sum1.absent === 1, JSON.stringify(sum1));
  const second = lessons.filter(l => l.status === '')[0];
  ctx.lessonMark({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: second.lesson_id, status: 'done' });
  const sum2 = ctx.lessonSummary(admin).summary;
  ok('a done lesson with no report is not paid yet', sum2.unpaid_done === 1 && sum2.paid === 1, JSON.stringify(sum2));

  /* the report that makes it count */
  ctx.saveReport({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', kind: 'daily', date: second.date, teacher: second.teacher, student: second.student, report: 'a real report', lesson_id: second.lesson_id });
  const sum3 = ctx.lessonSummary(admin).summary;
  ok('the same lesson is paid once its report is saved', sum3.paid === 2 && sum3.unpaid_done === 0, JSON.stringify(sum3));
  ok('the paid minutes add up', sum3.paid_minutes === 90, String(sum3.paid_minutes));
  const listed = ctx.lessonList(admin).lessons.filter(l => l.lesson_id === second.lesson_id)[0];
  ok('the lesson knows it has a report', listed.has_report === true);
  const reportRow = ctx.findReports('daily', {}).filter(r => r.lesson_id === second.lesson_id)[0];
  ok('the report carries the lesson id', !!reportRow && reportRow.lesson_id === second.lesson_id);

  /* who sees what */
  const mine = ctx.lessonList({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' }).lessons;
  ok('a teacher sees their own lessons', mine.length > 0 && mine.every(l => l.teacher === 'Menna Nour'));
  ok('another teacher sees none', ctx.lessonList({ __role: 'teacher', __staff: 'Nobody Else', name: 'Nobody Else' }).lessons.length === 0);
  const stud = ctx.lessonList({ __role: 'student', __staff: 'Haroun Alqirsh', name: 'Haroun Alqirsh' }).lessons;
  ok('a student sees their own lessons', stud.length > 0 && stud.every(l => l.student === 'Haroun Alqirsh'));
  ok('a stranger cannot list lessons', err(() => ctx.lessonList({ __role: 'guest' })) === 'not-admin');

  /* the teacher's own students: a list to pick from, not typing */
  const my = ctx.myStudents({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' });
  ok('a teacher gets the students of their own schedules', my.ok && my.students.indexOf('Haroun Alqirsh') > -1, JSON.stringify(my.students));
  ok('a teacher with no schedule gets an empty list', ctx.myStudents({ __role: 'teacher', __staff: 'Nobody Else', name: 'Nobody Else' }).students.length === 0);

  /* one lesson, for the report form opened from a lesson card */
  const one = ctx.lessonGet({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: second.lesson_id });
  ok('the lesson opens for its own teacher', one.ok && one.lesson.lesson_id === second.lesson_id);
  ok('another teacher cannot open it', err(() => ctx.lessonGet({ __role: 'teacher', __staff: 'Nobody Else', name: 'Nobody Else', lesson_id: second.lesson_id })) === 'not-admin');

  /* there is no interval any more: every schedule is weekly from its start to its end */
  const { ctx: ctx2 } = fixture();
  const made2 = ctx2.scheduleSave(Object.assign({ __role: 'admin' }, {
    student: 'Muhammad Abdullah', teacher: 'Aziza Elnelly', days: '0,1,2,3,4,5,6',
    time: '10:00', length: 30, start_date: daysAgo(14), period: 'biweekly'
  }));
  const l2 = ctx2.lessonList({ __role: 'admin' }).lessons;
  const week1 = l2.filter(l => l.date >= daysAgo(0) && l.date <= daysAhead(6)).length;
  const week2 = l2.filter(l => l.date >= daysAhead(7) && l.date <= daysAhead(13)).length;
  ok('a schedule is weekly, whatever interval is sent', made2.ok === true && week1 === 7 && week2 === 7,
     'this week ' + week1 + ', next week ' + week2);
  ok('the schedule stores itself as weekly',
     ctx2.scheduleList({ __role: 'admin' }).schedules[0].period === 'weekly');

  /* administration removes a lesson that should not be there */
  const all = ctx.lessonList({ __role: 'admin' }).lessons;
  const doomed = all[0].lesson_id;
  ctx.lessonMark(Object.assign({ __role: 'admin' }, { lesson_id: doomed, status: 'done' }));
  ok('support cannot delete a lesson the teacher recorded',
    (function () { const r = ctx.lessonDelete({ __role: 'support', __staff: 'Rabab', lesson_id: doomed });
      return r.ok === false && r.error === 'locked'; })());
  const del = ctx.lessonDelete({ __role: 'admin', lesson_id: doomed });
  ok('administration deletes the lesson', del.ok && !ctx.lessonList({ __role: 'admin' }).lessons.some(l => l.lesson_id === doomed));

  /* the size of a real load: 30 students, two lessons a week, eight weeks ahead.
     Each one gets its own teacher and hour, because two lessons in the same slot for one
     teacher is exactly what the save now refuses. */
  const { ctx: ctx3 } = fixture();
  let total = 0;
  for (let i = 0; i < 30; i++) {
    const saved = ctx3.scheduleSave(Object.assign({ __role: 'admin' }, {
      student: 'Student ' + i, teacher: 'Teacher ' + (i % 6), days: '0,3',
      time: ('0' + (8 + (i % 5))).slice(-2) + ':00', length: 60, start_date: daysAgo(1), period: 'weekly'
    }));
    total += saved.created || 0;
  }
  const big = { created: total };
  console.log('typical load -> ' + big.created + ' lesson rows for 30 students, two lessons a week, a whole year');
  ok('a full year for 30 students stays small', big.created > 2900 && big.created < 3300, 'created ' + big.created);

  /* a schedule that runs for months, then is changed in the middle of its period */
  {
    const { ctx: ctx4 } = fixture();
    const A = { __role: 'admin' };
    const start = daysAgo(60), end = daysAhead(30);
    const first = ctx4.scheduleSave(Object.assign({ __role: 'admin' }, {
      student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1,3',
      time: '17:00', length: 60, start_date: start, end_date: end, period: 'weekly'
    }));
    const before = ctx4.lessonList(A).lessons;
    ok('the period she set is the period of lessons', before.length > 0 && before.every(l => l.date <= end), 'n ' + before.length + ', end ' + end);

    /* one future lesson the teacher marked, one future lesson with a report */
    const future = before.filter(l => l.date > daysAgo(0)).sort((a, b) => (a.date < b.date ? -1 : 1));
    const markedLesson = future[0];
    ctx4.lessonMark({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: markedLesson.lesson_id, status: 'absent' });
    const reportDay = future[1];
    ctx4.saveReport({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', kind: 'daily', date: reportDay.date,
                      teacher: 'Menna Nour', student: 'Haroun Alqirsh', report: 'a real report', lesson_id: reportDay.lesson_id });

    /* she edits it: different days and time, and it now runs much longer */
    const newEnd = daysAhead(180);
    const edit = ctx4.scheduleSave(Object.assign({ __role: 'admin' }, {
      schedule_id: first.schedule_id, student: 'Haroun Alqirsh', teacher: 'Menna Nour',
      days: '0,4', time: '19:00', length: 45, start_date: start, end_date: newEnd, period: 'weekly'
    }));
    const after = ctx4.lessonList(A).lessons;
    ok('an edit keeps every row it already had', before.every(l => after.some(x => x.lesson_id === l.lesson_id)),
       'written in place ' + edit.replaced + ', before ' + before.length + ', after ' + after.length);
    const markedStill = after.filter(l => l.lesson_id === markedLesson.lesson_id)[0];
    ok('a future lesson the teacher already marked is kept exactly as it was',
       !!markedStill && markedStill.status === 'absent' && markedStill.date === markedLesson.date,
       JSON.stringify(markedStill && { date: markedStill.date, status: markedStill.status }));
    const reportStill = after.filter(l => l.lesson_id === reportDay.lesson_id)[0];
    ok('a future lesson that already has a report is kept too', !!reportStill && reportStill.has_report === true);
    ok('a kept lesson that no longer fits the schedule says so', markedStill && markedStill.on_schedule === false);
    const onSched = after.filter(l => l.on_schedule).map(l => l.date).sort();
    ok('the new pattern runs up to the new end date',
       onSched.length > 0 && onSched[onSched.length - 1] <= newEnd && onSched[onSched.length - 1] >= daysAhead(174),
       'last ' + onSched[onSched.length - 1] + ', end ' + newEnd);
    const oldIds = {};
    before.forEach(l => { oldIds[l.lesson_id] = 1; });
    const plainFuture = after.filter(l => oldIds[l.lesson_id] && l.date >= daysAgo(0) && !l.status && !l.has_report);
    ok('an existing future lesson follows the new time and length where it stands',
       plainFuture.length > 0 && plainFuture.every(l => l.time === '19:00' && Number(l.length) === 45),
       plainFuture.length + ' rows, e.g. ' + JSON.stringify(plainFuture.slice(0, 2).map(l => l.date + ' ' + l.time)));
    ok('a lesson that is already a record keeps its own time',
       after.filter(l => l.lesson_id === markedLesson.lesson_id)[0].time === '17:00');
    ok('the dates made now carry the new values',
       after.filter(l => !oldIds[l.lesson_id]).every(l => l.time === '19:00' && Number(l.length) === 45),
       JSON.stringify(after.filter(l => !oldIds[l.lesson_id]).slice(0, 3).map(l => l.date + ' ' + l.time)));
    ok('nothing is made before today', after.every(l => l.date >= daysAgo(0)));
  }

  /* a one-off lesson, and a trial that never counts for money */
  {
    const { ctx: ctx5 } = fixture();
    const A = { __role: 'admin' };
    const one = ctx5.lessonAdd(Object.assign({ __role: 'admin' }, {
      date: daysAhead(2), time: '11:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh'
    }));
    ok('administration adds a single session', one.ok === true && one.trial === false);
    const trial = ctx5.lessonAdd(Object.assign({ __role: 'admin' }, {
      date: daysAhead(2), time: '13:00', length: 60, teacher: 'Menna Nour', student: 'Muhammad Abdullah', trial: true
    }));
    ok('administration adds a trial session', trial.ok === true && trial.trial === true);
    ok('a trial is marked as one in the list',
       ctx5.lessonList(A).lessons.filter(l => l.lesson_id === trial.lesson_id)[0].trial === true);
    ok('support can add a one-off lesson too',
       ctx5.lessonAdd({ __role: 'support', date: daysAhead(3), time: '15:00', length: 30, teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh' }).ok === true);
    ok('the same lesson twice is refused',
       err(() => ctx5.lessonAdd({ __role: 'admin', date: daysAhead(2), time: '11:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh' })) === 'duplicate-lesson');

    /* the ordinary one-off: marked done, report saved, it pays */
    ctx5.lessonMark({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: one.lesson_id, status: 'done' });
    ctx5.saveReport({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', kind: 'daily', date: daysAhead(2), teacher: 'Menna Nour', student: 'Haroun Alqirsh', report: 'a real report', lesson_id: one.lesson_id });
    const afterOne = ctx5.lessonSummary(A).summary;
    ok('an ordinary one-off lesson pays once its report is saved', afterOne.paid === 1 && afterOne.paid_minutes === 60, JSON.stringify(afterOne));

    /* the trial: done and with a report, and still nothing */
    ctx5.lessonMark({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: trial.lesson_id, status: 'done' });
    ctx5.saveReport({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', kind: 'daily', date: daysAhead(2), teacher: 'Menna Nour', student: 'Muhammad Abdullah', report: 'a real report', lesson_id: trial.lesson_id });
    const afterTrial = ctx5.lessonSummary(A).summary;
    ok('a trial marked done with a report adds nothing to the money',
       afterTrial.paid === 1 && afterTrial.paid_minutes === 60, JSON.stringify(afterTrial));
    ok('the trial is counted as a trial, not as work', afterTrial.trial === 1 && afterTrial.done === 1, JSON.stringify(afterTrial));

    /* and an absent trial is not paid either */
    const trial2 = ctx5.lessonAdd(Object.assign({ __role: 'admin' }, {
      date: daysAhead(4), time: '09:00', length: 45, teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: true
    }));
    ctx5.lessonMark({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', lesson_id: trial2.lesson_id, status: 'absent' });
    const afterAbsent = ctx5.lessonSummary(A).summary;
    ok('an absent trial adds nothing to the money', afterAbsent.paid === 1 && afterAbsent.paid_minutes === 60, JSON.stringify(afterAbsent));
  }

  /* the teachers screen is the same for administration and support; every other door stays shut */
  {
    const { ctx: c } = fixture();
    const S = { __role: 'support', __staff: 'Rabab' };
    ok('support renames a teacher',
       c.renameName(Object.assign({}, S, { kind: 'teacher', from: 'Menna Nour', to: 'Menna Nour Ali' })).ok === true);
    ok('support sets both rates on that teacher',
       c.rateSet(Object.assign({}, S, { teacher: 'Menna Nour Ali', rate: 90, lang: 'ar', from_date: '2026-12-01' })).ok === true &&
       c.rateSet(Object.assign({}, S, { teacher: 'Menna Nour Ali', rate: 110, lang: 'en', from_date: '2026-12-01' })).ok === true);
    ok('support reads those rates on the teacher screen', (c.rateList(S).rates || []).length === 2);
    ok('support sets where a teacher is',
       c.zoneSet(Object.assign({}, S, { name: 'Menna Nour Ali', role: 'teacher', zone: 'Africa/Cairo' })).ok === true);
    /* deleting a user of any kind is administration's alone now; support keeps the edit */
    ok('support cannot delete a teacher',
       err(() => c.deleteName(Object.assign({}, S, { kind: 'teacher', name: 'Menna Nour Ali' }))) === 'only-admin-deletes');
    ok('administration deletes that teacher',
       c.deleteName({ __role: 'admin', kind: 'teacher', name: 'Menna Nour Ali' }).deleted === true);
    ok('support renames a student',
       c.renameName(Object.assign({}, S, { kind: 'student', from: 'Haroun Alqirsh', to: 'Haroun A' })).ok === true);
    ok('support cannot delete a student',
       err(() => c.deleteName(Object.assign({}, S, { kind: 'student', name: 'Haroun A' }))) === 'only-admin-deletes');
    ok('support still cannot see the money totals',
       err(() => c.earnings(Object.assign({}, S, { from: '2026-12-01', to: '2026-12-31' }))) === 'not-admin');
    ok('support still cannot edit a lesson that is not there',
       err(() => c.lessonEdit(Object.assign({}, S, { lesson_id: 'x', status: 'done' }))) === 'lesson not found');
  }

  /* money: rates that take effect on a date, and who may see what */
  {
    const { ctx: ctx6 } = fixture();
    const A = { __role: 'admin' };
    const T = { __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' };

    ctx6.rateSet(Object.assign({ __role: 'admin' }, { teacher: 'Menna Nour', rate: 100, from_date: '2026-01-01' }));
    ctx6.rateSet(Object.assign({ __role: 'admin' }, { teacher: 'Menna Nour', rate: 150, from_date: '2026-12-01' }));
    ok('support sets a rate exactly as administration does',
       ctx6.rateSet({ __role: 'support', teacher: 'Menna Nour', rate: 150, from_date: '2026-12-01' }).ok === true);
    ok('supervision cannot set a rate', err(() => ctx6.rateSet({ __role: 'supervision', teacher: 'Menna Nour', rate: 1, from_date: '2026-12-01' })) === 'not-admin');
    ok('a teacher cannot set a rate', err(() => ctx6.rateSet(Object.assign({}, T, { rate: 1, from_date: '2026-12-01' }))) === 'not-admin');
    ok('setting the same date again replaces the rate',
       ctx6.rateList(A).rates.filter(r => r.from_date === '2026-12-01').length === 1);

    const add = (date, time, status, trial, withReport) => {
      const r = ctx6.lessonAdd(Object.assign({ __role: 'admin' }, { date: date, time: time, length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: !!trial }));
      if (status) ctx6.lessonMark(Object.assign({}, T, { lesson_id: r.lesson_id, status: status }));
      if (withReport) ctx6.saveReport(Object.assign({}, T, { kind: 'daily', date: date, teacher: 'Menna Nour', student: 'Haroun Alqirsh', report: 'a real report', lesson_id: r.lesson_id }));
      return r;
    };
    add('2026-11-10', '10:00', 'absent', false, false);          /* 100/h, absence pays */
    add('2026-11-11', '10:00', 'done', false, false);            /* 100/h, no report, pays nothing */
    add('2026-12-02', '10:00', 'done', false, true);             /* 150/h, done with a report */
    add('2026-12-03', '10:00', 'apologized', false, false);      /* never pays */
    add('2026-12-04', '10:00', '', false, false);                /* not recorded */
    add('2026-12-05', '10:00', 'done', true, true);              /* a trial never pays */

    const nov = ctx6.earnings(Object.assign({ __role: 'admin' }, { from: '2026-11-01', to: '2026-11-30' }));
    /* the 11-11 done lesson has no report and its six hours are long gone, so it pays 90% of
       100: the absence pays 100 and the late one 90, and the 10 cut is named */
    ok('the November rate is the one in force then', nov.total.amount === 190 && nov.total.paid === 2
       && nov.teachers[0].late_report === 1 && nov.teachers[0].late_deduction === 10, JSON.stringify(nov.total) + ' rows ' + JSON.stringify(ctx6.lessonList(A).lessons.filter(l => l.date < '2026-12-01').map(l => [l.date, l.time, l.status, l.marked_role, l.has_report])));
    const dec = ctx6.earnings(Object.assign({ __role: 'admin' }, { from: '2026-12-01', to: '2026-12-31' }));
    ok('the December rate is the new one', dec.total.amount === 150 && dec.total.paid === 1, JSON.stringify(dec.total));
    const both = ctx6.earnings(Object.assign({ __role: 'admin' }, { from: '2026-11-01', to: '2026-12-31' }));
    ok('an old month keeps the rate it had', both.total.amount === 340, JSON.stringify(both.total));
    ok('an apology, a trial and an unrecorded lesson pay nothing',
       both.teachers[0].apologized === 1 && both.teachers[0].trial === 1 && both.teachers[0].waiting === 1, JSON.stringify(both.teachers[0]));
    ok('a done lesson whose report never came pays 90% and is counted as late',
       both.teachers[0].unpaid_done === 0 && both.teachers[0].late_report === 1
       && both.teachers[0].late_deduction === 10, JSON.stringify(both.teachers[0]));

    const mine = ctx6.earnings(Object.assign({}, T, { from: '2026-11-01', to: '2026-12-31' }));
    ok('a teacher sees his own earnings only', mine.teachers.length === 1 && mine.total.amount === 340);
    ok('supervision cannot see the money',
       err(() => ctx6.earnings({ __role: 'supervision', from: '2026-11-01', to: '2026-12-31' })) === 'not-admin');

    /* supervision sees the lesson, never the status */
    const sup = ctx6.lessonList({ __role: 'supervision' }).lessons;
    ok('supervision gets the lessons', sup.length > 0);
    ok('supervision never gets a status', sup.every(l => l.status === undefined && l.has_report === undefined && l.marked_by === undefined));
    ok('supervision cannot ask for the money total',
       err(() => ctx6.lessonSummary({ __role: 'supervision' })) === 'not-admin');
    const stud = ctx6.lessonList({ __role: 'student', __staff: 'Haroun Alqirsh', name: 'Haroun Alqirsh' }).lessons;
    ok('a student gets his lessons without a status', stud.length > 0 && stud.every(l => l.status === undefined));
    ok('a teacher still gets the status of his own', ctx6.lessonList(T).lessons.every(l => 'status' in l));
  }

  /* one period that contains a rate change: every lesson pays at the rate in force on its own
     date, each teacher's total adds those up, and the grand total is the sum of the teachers */
  {
    const { ctx: ctxR } = fixture();
    ctxR.rateSet({ __role: 'admin', teacher: 'Menna Nour', rate: 100, from_date: '2026-12-01' });
    ctxR.rateSet({ __role: 'admin', teacher: 'Menna Nour', rate: 120, from_date: '2026-12-15' });
    ctxR.rateSet({ __role: 'admin', teacher: 'Aziza Elnelly', rate: 200, from_date: '2026-12-01' });
    ctxR.rateSet({ __role: 'admin', teacher: 'Aziza Elnelly', rate: 240, from_date: '2026-12-15' });
    const add = (teacher, date, time, length, status, withReport) => {
      const r = ctxR.lessonAdd({ __role: 'admin', date: date, time: time, length: length, teacher: teacher, student: 'Haroun Alqirsh' });
      ctxR.lessonMark({ __role: 'teacher', __staff: teacher, name: teacher, lesson_id: r.lesson_id, status: status });
      if (withReport) {
        ctxR.saveReport({ __role: 'teacher', __staff: teacher, name: teacher, kind: 'daily', date: date,
                          teacher: teacher, student: 'Haroun Alqirsh', report: 'a real report', lesson_id: r.lesson_id });
      }
      return r;
    };
    add('Menna Nour', '2026-12-10', '09:00', 60, 'done', true);      /* 1.00h at 100 = 100 */
    add('Menna Nour', '2026-12-20', '09:00', 30, 'done', true);      /* 0.50h at 120 =  60 */
    add('Menna Nour', '2026-12-22', '09:00', 60, 'absent', false);   /* 1.00h at 120 = 120 */
    add('Aziza Elnelly', '2026-12-12', '11:00', 45, 'done', true);   /* 0.75h at 200 = 150 */
    add('Aziza Elnelly', '2026-12-18', '11:00', 45, 'done', true);   /* 0.75h at 240 = 180 */

    const dec = ctxR.earnings({ __role: 'admin', from: '2026-12-01', to: '2026-12-31' });
    const by = {};
    dec.teachers.forEach(t => { by[t.teacher] = t; });
    ok('a period with a rate change pays each lesson at the rate in force on its own date',
       by['Menna Nour'] && by['Menna Nour'].amount === 280, by['Menna Nour'] && JSON.stringify(by['Menna Nour']));
    ok("the other teacher's total uses her own two rates", by['Aziza Elnelly'] && by['Aziza Elnelly'].amount === 330,
       by['Aziza Elnelly'] && JSON.stringify(by['Aziza Elnelly']));
    ok('the grand total is the sum of the teachers', dec.total.amount === 610, JSON.stringify(dec.total));
    ok('the paid lessons and minutes add up too', dec.total.paid === 5 && dec.total.paid_minutes === 240,
       JSON.stringify(dec.total));
    const a = ctxR.earnings({ __role: 'admin', from: '2026-12-01', to: '2026-12-14' });
    const b = ctxR.earnings({ __role: 'admin', from: '2026-12-15', to: '2026-12-31' });
    ok('cutting the range at the rate change gives the same totals',
       Math.round((a.total.amount + b.total.amount) * 100) / 100 === dec.total.amount,
       a.total.amount + ' + ' + b.total.amount + ' vs ' + dec.total.amount);
  }

  /* the money page's count block: five numbers, and the two splits read from marked_role */
  {
    const { ctx: ctxC } = fixture();
    const A = { __role: 'admin' };
    const T = { __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' };
    const S = { __role: 'support', __staff: 'Rabab' };
    const add = (date, time) => ctxC.lessonAdd({ __role: 'admin', date: date, time: time, length: 60,
                                                teacher: 'Menna Nour', student: 'Haroun Alqirsh' });
    const mark = (who, id, status) => ctxC.lessonMark(Object.assign({}, who, { lesson_id: id, status: status }));

    const a1 = add('2026-12-02', '09:00');
    mark(T, a1.lesson_id, 'absent');                       /* an absence the teacher recorded */
    const a2 = add('2026-12-03', '09:00');
    mark(S, a2.lesson_id, 'absent');                       /* an absence support recorded */
    const a3 = add('2026-12-04', '09:00');
    mark(T, a3.lesson_id, 'apologized');                   /* an apology the teacher recorded */
    const a4 = add('2026-12-05', '09:00');
    mark(T, a4.lesson_id, 'done');
    ctxC.saveReport(Object.assign({}, T, { kind: 'daily', date: '2026-12-05', teacher: 'Menna Nour',
                                           student: 'Haroun Alqirsh', report: 'a real report', lesson_id: a4.lesson_id }));
    const a5 = add('2026-12-06', '09:00');
    mark(T, a5.lesson_id, 'done');                         /* attended, no saved report */
    add('2026-12-07', '09:00');                            /* still has no status */

    const e = ctxC.earnings({ __role: 'admin', from: '2026-12-01', to: '2026-12-31' });
    const t0 = e.teachers.filter(x => x.teacher === 'Menna Nour')[0];
    ok('attended counts the lessons marked done', t0 && t0.done === 2, t0 && JSON.stringify(t0));
    ok('absent counts both absences and how many the teacher recorded',
       t0 && t0.absent === 2 && t0.absent_teacher === 1, t0 && (t0.absent + '/' + t0.absent_teacher));
    ok('apology counts the apology and that the teacher recorded it',
       t0 && t0.apologized === 1 && t0.apologized_teacher === 1, t0 && (t0.apologized + '/' + t0.apologized_teacher));
    ok('not recorded counts the lesson with no status', t0 && t0.waiting === 1, t0 && t0.waiting);
    ok('done without a report counts the attended lesson with no saved report',
       t0 && (t0.unpaid_done + t0.late_report) === 1, t0 && [t0.unpaid_done, t0.late_report]);
    ok('the split reads marked_role, not a name',
       t0 && t0.absent_teacher === 1 && t0.apologized_teacher === 1 && t0.done === 2);
  }

  /* the instant behind the wall clock: Cairo keeps 16:00 across its daylight saving change */
  {
    const { ctx: ctx7 } = fixture();
    const A = { __role: 'admin' };
    const winter = ctx7.lessonAdd(Object.assign({ __role: 'admin' }, {
      date: '2027-01-15', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', tz: 'Africa/Cairo'
    }));
    const summer = ctx7.lessonAdd(Object.assign({ __role: 'admin' }, {
      date: '2027-07-15', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', tz: 'Africa/Cairo'
    }));
    const all = ctx7.lessonList(A).lessons;
    const w = all.filter(l => l.lesson_id === winter.lesson_id)[0];
    const s2 = all.filter(l => l.lesson_id === summer.lesson_id)[0];
    ok('a winter lesson at 16:00 Cairo is 14:00 UTC', w.start_utc === '2027-01-15T14:00:00Z', w.start_utc);
    ok('a summer lesson at 16:00 Cairo is 13:00 UTC', s2.start_utc === '2027-07-15T13:00:00Z', s2.start_utc);
    ok('the lesson remembers the zone its wall clock belongs to', w.tz === 'Africa/Cairo', w.tz);

    /* the same wall clock in another zone is a different instant */
    /* another teacher: Menna already has that hour on that date, which the save now refuses */
    const ny = ctx7.lessonAdd(Object.assign({ __role: 'admin' }, {
      date: '2027-01-15', time: '16:00', length: 60, teacher: 'Aziza Elnelly', student: 'Malak Ibrahim', tz: 'America/New_York'
    }));
    const nyRow = ctx7.lessonList(A).lessons.filter(l => l.lesson_id === ny.lesson_id)[0];
    ok('the same 16:00 in New York is a different instant', nyRow.start_utc === '2027-01-15T21:00:00Z', nyRow.start_utc);

    /* a schedule carries its own zone, and its lessons inherit it */
    const sch = ctx7.scheduleSave(Object.assign({ __role: 'admin' }, {
      student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly', days: '0', time: '10:00', length: 45,
      start_date: '2027-01-01', end_date: '2027-12-31', period: 'weekly', tz: 'Asia/Riyadh'
    }));
    const made = ctx7.lessonList(A).lessons.filter(l => l.schedule_id === sch.schedule_id);
    ok('a schedule keeps the zone it was made in', made.length > 0 && made.every(l => l.tz === 'Asia/Riyadh'));
    ok('its lessons carry an instant', made.every(l => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(l.start_utc)));
  }

  /* where a person is: the zone sits beside the name, and a lesson says what the student's clock reads */
  {
    const { ctx: ctx8 } = fixture();
    const A = { __role: 'admin' };
    ok('a new student can carry a place with the name',
       ctx8.addName({ __role: 'admin', kind: 'student', name: 'Salem KSA', zone: 'Asia/Riyadh' }).ok === true);
    const zones = ctx8.zoneList(A).zones;
    const salem = zones.filter(z => z.name === 'Salem KSA')[0];
    ok('the place is stored beside the name', !!salem && salem.zone === 'Asia/Riyadh', JSON.stringify(salem));
    ok('a student with no place is not listed as somewhere else',
       !zones.filter(z => z.name === 'Haroun Alqirsh' && z.zone).length);
    ok('changing the place works', ctx8.zoneSet({ __role: 'admin', name: 'Salem KSA', role: 'student', zone: 'Asia/Dubai' }).ok === true
       && ctx8.zoneList(A).zones.filter(z => z.name === 'Salem KSA')[0].zone === 'Asia/Dubai');
    ok('a made-up zone is refused',
       err(() => ctx8.zoneSet({ __role: 'admin', name: 'Salem KSA', role: 'student', zone: 'Mars/Olympus' })) === 'bad zone');
    ok('support can set a place too',
       ctx8.zoneSet({ __role: 'support', name: 'Salem KSA', role: 'student', zone: 'Asia/Qatar' }).ok === true);
    ok('a teacher cannot set a place',
       err(() => ctx8.zoneSet({ __role: 'teacher', __staff: 'Salem KSA', name: 'Salem KSA', role: 'student', zone: 'Asia/Qatar' })) === 'not-admin');

    /* the age sits beside the name too */
    ok('an age can be saved with the person',
       ctx8.zoneSet({ __role: 'admin', name: 'Salem KSA', role: 'student', zone: 'Asia/Qatar', age: 11 }).ok === true);
    const withAge = ctx8.zoneList(A).zones.filter(z => z.name === 'Salem KSA')[0];
    ok('the age comes back with the place', String(withAge.age) === '11', JSON.stringify(withAge));
    ok('a made-up age is refused',
       err(() => ctx8.zoneSet({ __role: 'admin', name: 'Salem KSA', role: 'student', zone: 'Asia/Qatar', age: 400 })) === 'bad age');
    ok('a new student can be added with an age',
       ctx8.addName({ __role: 'admin', kind: 'student', name: 'Yara', zone: 'Africa/Cairo', age: 8 }).ok === true);
    ok('that age is stored beside the name',
       String(ctx8.zoneList(A).zones.filter(z => z.name === 'Yara')[0].age) === '8');

    /* the lesson says where its student is, so a teacher can see that student's clock */
    ctx8.lessonAdd({ __role: 'admin', date: '2027-03-01', time: '17:00', length: 60, teacher: 'Menna Nour', student: 'Salem KSA', tz: 'Africa/Cairo' });
    const les = ctx8.lessonList(A).lessons.filter(l => l.student === 'Salem KSA')[0];
    ok('the lesson knows the student zone', les.student_zone === 'Asia/Qatar', les.student_zone);
    ok('the lesson keeps its own instant', les.start_utc === '2027-03-01T15:00:00Z', les.start_utc);
  }

  /* two languages, two rates: the student's language picks the rate */
  {
    const { ctx: ctx9 } = fixture();
    const A = { __role: 'admin' };
    const T = { __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' };

    /* an Arab student and a foreign one */
    ctx9.addName({ __role: 'admin', kind: 'student', name: 'Arab Student', zone: 'Africa/Cairo', lang: 'ar' });
    ctx9.addName({ __role: 'admin', kind: 'student', name: 'Foreign Student', zone: 'America/New_York', lang: 'en' });
    ok('a student keeps the language she is given',
       ctx9.zoneList(A).zones.filter(z => z.name === 'Foreign Student')[0].lang === 'en');
    ok('a student with nothing set is Arabic',
       ctx9.zoneList(A).zones.filter(z => z.name === 'Arab Student')[0].lang === 'ar');

    /* 100 for Arabic, 120 for English, from the same date */
    ctx9.rateSet({ __role: 'admin', teacher: 'Menna Nour', rate: 100, from_date: '2026-01-01', lang: 'ar' });
    ctx9.rateSet({ __role: 'admin', teacher: 'Menna Nour', rate: 120, from_date: '2026-01-01', lang: 'en' });

    const put = (date, time, student) => {
      const r = ctx9.lessonAdd({ __role: 'admin', date: date, time: time, length: 60, teacher: 'Menna Nour', student: student });
      ctx9.lessonMark(Object.assign({}, T, { lesson_id: r.lesson_id, status: 'absent' }));
      return r;
    };
    put('2026-12-02', '10:00', 'Arab Student');
    put('2026-12-03', '10:00', 'Foreign Student');

    const dec = ctx9.earnings(Object.assign({ __role: 'admin' }, { from: '2026-12-01', to: '2026-12-31' }));
    ok('the Arabic lesson is paid the Arabic rate and the English one the English rate',
       dec.total.amount === 220, JSON.stringify(dec.total));
    ok('the teacher total says how many of each', dec.teachers[0].arabic === 1 && dec.teachers[0].english === 1,
       JSON.stringify(dec.teachers[0]));
    ok('a teacher priced for both languages is not flagged', dec.teachers[0].needs_two_rates === false);

    /* a newer rate for English only, from December: history stays per language */
    ctx9.rateSet({ __role: 'admin', teacher: 'Menna Nour', rate: 150, from_date: '2026-12-01', lang: 'en' });
    const dec2 = ctx9.earnings(Object.assign({ __role: 'admin' }, { from: '2026-12-01', to: '2026-12-31' }));
    ok('the English rate changed and the Arabic one did not', dec2.total.amount === 250, JSON.stringify(dec2.total));

    /* a teacher with one rate only covers both languages, and is flagged when she teaches both */
    ctx9.rateSet({ __role: 'admin', teacher: 'Aziza Elnelly', rate: 90, from_date: '2026-01-01', lang: 'ar' });
    const az = (date, time, student) => {
      const r = ctx9.lessonAdd({ __role: 'admin', date: date, time: time, length: 60, teacher: 'Aziza Elnelly', student: student });
      ctx9.lessonMark({ __role: 'teacher', __staff: 'Aziza Elnelly', name: 'Aziza Elnelly', lesson_id: r.lesson_id, status: 'absent' });
    };
    az('2026-12-04', '11:00', 'Arab Student');
    az('2026-12-05', '11:00', 'Foreign Student');
    const both = ctx9.earnings(Object.assign({ __role: 'admin' }, { from: '2026-12-01', to: '2026-12-31' }));
    const azRow = both.teachers.filter(t => t.teacher === 'Aziza Elnelly')[0];
    ok('a teacher with only one rate is paid it for both languages', azRow.amount === 180, JSON.stringify(azRow));
    ok('and is flagged rather than silently paid one rate', azRow.needs_two_rates === true, JSON.stringify(azRow));

    /* the teacher sees her own total the same way */
    const mine = ctx9.earnings(Object.assign({}, T, { from: '2026-12-01', to: '2026-12-31' }));
    ok('the teacher own total uses both rates', mine.total.amount === 250, JSON.stringify(mine.total));
  }

  /* stopping a schedule stops new lessons */
  const before = ctx.generateLessons(admin).created;
  ctx.scheduleStop({ __role: 'admin', schedule_id: sch.schedule_id });
  ok('a stopped schedule makes no more lessons', ctx.generateLessons(admin).created === 0, 'was ' + before);
}

/* ---- the first-recorder rule: whoever recorded a status may change it, admin above all ---- */
{
  const { ctx } = fixture();
  const A = { __role: 'admin', __staff: 'Mimona Elsagher' };
  const S = { __role: 'support', __staff: 'Rabab' };
  const T = { __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' };
  ctx.scheduleSave(Object.assign({}, A, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,2', time: '17:00', length: 45,
    start_date: daysAgo(1), end_date: daysAhead(40)
  }));
  const mine = ctx.lessonList(A).lessons.filter(l => l.teacher === 'Menna Nour' && l.date > daysAgo(0));
  const one = mine[0], two = mine[1], three = mine[2], four = mine[3];

  const t1 = ctx.lessonMark(Object.assign({}, T, { lesson_id: one.lesson_id, status: 'done' }));
  ok('a teacher records their own lesson, and the row keeps the role', t1.ok === true && t1.recorded_role === 'teacher');
  const t2 = ctx.lessonMark(Object.assign({}, T, { lesson_id: one.lesson_id, status: 'absent' }));
  ok('a teacher cannot change a mark once it is set', t2.ok === false && t2.error === 'mark-final', JSON.stringify(t2));
  const t2b = ctx.lessonMark(Object.assign({}, T, { lesson_id: one.lesson_id, status: '' }));
  ok('and cannot take the choice back', t2b.ok === false && t2b.error === 'mark-final', JSON.stringify(t2b));
  ok('a teacher cannot change a status support recorded',
    (function () {
      ctx.lessonMark(Object.assign({}, S, { lesson_id: two.lesson_id, status: 'done' }));
      const r = ctx.lessonMark(Object.assign({}, T, { lesson_id: two.lesson_id, status: 'absent' }));
      return r.ok === false && r.error === 'mark-final' && r.recorded_role === 'support';
    })());
  ok('a teacher cannot change a status administration recorded',
    (function () {
      ctx.lessonMark(Object.assign({}, A, { lesson_id: three.lesson_id, status: 'done' }));
      const r = ctx.lessonMark(Object.assign({}, T, { lesson_id: three.lesson_id, status: 'absent' }));
      return r.ok === false && r.error === 'mark-final' && r.recorded_role === 'admin';
    })());
  ok('support records a lesson nobody recorded yet, and changes it again',
    (function () {
      const first = ctx.lessonMark(Object.assign({}, S, { lesson_id: four.lesson_id, status: 'done' }));
      const again = ctx.lessonMark(Object.assign({}, S, { lesson_id: four.lesson_id, status: 'apologized' }));
      return first.ok === true && first.recorded_role === 'support' && again.ok === true && again.status === 'apologized';
    })());
  ok('support cannot change a status administration recorded',
    (function () {
      const r = ctx.lessonMark(Object.assign({}, S, { lesson_id: three.lesson_id, status: 'absent' }));
      return r.ok === false && r.error === 'locked' && r.recorded_role === 'admin';
    })());
  ok('administration changes any of them',
    (function () {
      const a = ctx.lessonMark(Object.assign({}, A, { lesson_id: one.lesson_id, status: 'done' }));
      const b = ctx.lessonMark(Object.assign({}, A, { lesson_id: two.lesson_id, status: 'absent' }));
      const c = ctx.lessonMark(Object.assign({}, A, { lesson_id: three.lesson_id, status: 'apologized' }));
      return a.ok && b.ok && c.ok;
    })());
  ok('only administration clears a status back to still scheduled',
    (function () {
      const teacher = ctx.lessonMark(Object.assign({}, T, { lesson_id: one.lesson_id, status: '' }));
      const support = ctx.lessonMark(Object.assign({}, S, { lesson_id: four.lesson_id, status: '' }));
      const admin = ctx.lessonMark(Object.assign({}, A, { lesson_id: four.lesson_id, status: '' }));
      const back = ctx.lessonList(A).lessons.filter(l => l.lesson_id === four.lesson_id)[0];
      return teacher.error === 'mark-final' && support.error === 'only-admin-clears'
        && admin.ok === true && admin.status === '' && back.status === '' && back.marked_by === '' && back.marked_role === '';
    })());
  ok('support cannot delete a lesson the teacher recorded',
    (function () { const r = ctx.lessonDelete(Object.assign({}, S, { lesson_id: one.lesson_id })); return r.ok === false && r.error === 'locked'; })());
  ok('support can delete a lesson nobody recorded',
    (function () {
      let free = ctx.lessonList(A).lessons.filter(l => !l.status)[0];
      if (!free) {
        const made = ctx.lessonAdd({ __role: 'admin', date: daysAhead(120), time: '09:00', length: 30,
                                     teacher: 'Menna Nour', student: 'Haroun Alqirsh' });
        free = { lesson_id: made.lesson_id };
      }
      return ctx.lessonDelete(Object.assign({}, S, { lesson_id: free.lesson_id })).ok === true;
    })());
  ok('administration deletes a lesson the teacher recorded',
    (function () { return ctx.lessonDelete(Object.assign({}, A, { lesson_id: one.lesson_id })).ok === true; })());
  ok('a teacher deletes nothing', err(() => ctx.lessonDelete(Object.assign({}, T, { lesson_id: two.lesson_id }))) === 'not-admin');
  ok('support cannot edit a lesson administration recorded, and administration can',
    (function () {
      const s = ctx.lessonEdit(Object.assign({}, S, { lesson_id: two.lesson_id, time: '18:00' }));
      const a = ctx.lessonEdit(Object.assign({}, A, { lesson_id: two.lesson_id, time: '18:00' }));
      return s.ok === false && s.error === 'locked' && a.ok === true;
    })());
  ok('support edits a lesson nobody recorded',
    (function () {
      const free = ctx.lessonList(A).lessons.filter(l => !l.status && l.teacher === 'Menna Nour')[0];
      return ctx.lessonEdit(Object.assign({}, S, { lesson_id: free.lesson_id, length: 60 })).ok === true;
    })());

  /* the two statuses the teacher records about himself: five in all, outside the pay for now */
  const five = ctx.lessonList(A).lessons.filter(l => !l.status && !l.trial).slice(0, 2);
  const before5 = ctx.lessonSummary(A).summary;
  ok('a teacher records a teacher absence',
    (function () { const r = ctx.lessonMark(Object.assign({}, T, { lesson_id: five[0].lesson_id, status: 'teacher-absent' }));
      return r.ok === true && r.status === 'teacher-absent' && r.recorded_role === 'teacher'; })());
  ok('a teacher records a teacher apology',
    (function () { const r = ctx.lessonMark(Object.assign({}, T, { lesson_id: five[1].lesson_id, status: 'teacher-apology' }));
      return r.ok === true && r.status === 'teacher-apology' && r.recorded_role === 'teacher'; })());
  ok('the teacher absence is not paid and not counted as an absence',
    (function () { const t = ctx.lessonSummary(A).summary;
      return t.teacher_absent === 1 && t.teacher_apology === 1
        && t.absent === before5.absent && t.paid === before5.paid && t.paid_minutes === before5.paid_minutes; })());
  ok('support records a teacher absence too, and the role says support',
    (function () { const free = ctx.lessonList(A).lessons.filter(l => !l.status && !l.trial)[0];
      const r = ctx.lessonMark(Object.assign({}, S, { lesson_id: free.lesson_id, status: 'teacher-absent' }));
      return r.ok === true && r.recorded_role === 'support' && ctx.lessonSummary(A).summary.teacher_absent === 2; })());
  ok('administration records a teacher apology, and it pays nothing',
    (function () { const free = ctx.lessonList(A).lessons.filter(l => !l.status && !l.trial)[0];
      const before = ctx.lessonSummary(A).summary;
      const r = ctx.lessonMark(Object.assign({}, A, { lesson_id: free.lesson_id, status: 'teacher-apology' }));
      const after = ctx.lessonSummary(A).summary;
      return r.ok === true && r.recorded_role === 'admin'
        && after.teacher_apology === before.teacher_apology + 1 && after.paid === before.paid; })());
  ok('a made up sixth status is still refused',
    err(() => ctx.lessonMark(Object.assign({}, A, { lesson_id: five[0].lesson_id, status: 'teacher-maybe' })) ) === 'bad status');

  /* the five statuses priced one by one, then a period mixing all five, on lessons of its own */
  const mix = [];
  for (let i = 0; i < 6; i++) {
    const d = daysAhead(2 + i), tm = '1' + i + ':00';
    const made = ctx.lessonAdd({ __role: 'admin', date: d, time: tm, length: 30,
                                 teacher: 'Menna Nour', student: 'Haroun Alqirsh' });
    if (made && made.ok) mix.push({ lesson_id: made.lesson_id, date: d, time: tm,
                                    teacher: 'Menna Nour', student: 'Haroun Alqirsh' });
  }
  ok('six lessons made for the mixed period', mix.length === 6, mix.length + ' made');
  function earnNow() {
    return ctx.earnings(Object.assign({}, A, { from: daysAgo(1), to: daysAhead(9) }));
  }
  function mennaRow(e) { return e.teachers.filter(t => t.teacher === 'Menna Nour')[0] || { paid: 0, amount: 0 }; }
  const payable = t => Number(t.paid || 0) + Number(t.no_rate || 0);
  const e0 = earnNow();
  const r1 = ctx.lessonMark(Object.assign({}, A, { lesson_id: mix[0].lesson_id, status: 'done' }));
  const e1 = earnNow();
  ok('done without a report is priced at nothing yet',
    r1.ok === true && mennaRow(e1).paid === mennaRow(e0).paid && mennaRow(e1).unpaid_done === mennaRow(e0).unpaid_done + 1,
    JSON.stringify(mennaRow(e1)));

  const r2 = ctx.lessonMark(Object.assign({}, A, { lesson_id: mix[1].lesson_id, status: 'absent' }));
  const e2 = earnNow();
  ok('the student absence is paid',
    r2.ok === true && mennaRow(e2).absent === mennaRow(e1).absent + 1
      && payable(mennaRow(e2)) === payable(mennaRow(e1)) + 1,
    JSON.stringify(mennaRow(e2)));

  const r3 = ctx.lessonMark(Object.assign({}, A, { lesson_id: mix[2].lesson_id, status: 'apologized' }));
  const e3 = earnNow();
  ok('the student apology is not paid',
    r3.ok === true && mennaRow(e3).paid === mennaRow(e2).paid && mennaRow(e3).apologized === mennaRow(e2).apologized + 1,
    JSON.stringify(mennaRow(e3)));

  const r4 = ctx.lessonMark(Object.assign({}, A, { lesson_id: mix[3].lesson_id, status: 'teacher-absent' }));
  const e4 = earnNow();
  ok('a teacher absence is counted on its own line and paid nothing',
    r4.ok === true && mennaRow(e4).paid === mennaRow(e3).paid
      && mennaRow(e4).teacher_absent === mennaRow(e3).teacher_absent + 1
      && mennaRow(e4).absent === mennaRow(e3).absent
      && mennaRow(e4).amount === mennaRow(e3).amount,
    JSON.stringify(mennaRow(e4)));

  const r5 = ctx.lessonMark(Object.assign({}, A, { lesson_id: mix[4].lesson_id, status: 'teacher-apology' }));
  const e5 = earnNow();
  ok('a teacher apology is counted on its own line and paid nothing',
    r5.ok === true && mennaRow(e5).paid === mennaRow(e4).paid
      && mennaRow(e5).teacher_apology === mennaRow(e4).teacher_apology + 1
      && mennaRow(e5).apologized === mennaRow(e4).apologized
      && mennaRow(e5).amount === mennaRow(e4).amount,
    JSON.stringify(mennaRow(e5)));

  const r6 = ctx.lessonMark(Object.assign({}, T, { lesson_id: mix[5].lesson_id, status: 'done' }));
  ctx.saveReport({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour', kind: 'daily', date: mix[5].date,
    teacher: mix[5].teacher, student: mix[5].student, report: 'a real report', lesson_id: mix[5].lesson_id });
  const e6 = earnNow();
  ok('done with its report is paid, and the five statuses share one period',
    r6.ok === true && payable(mennaRow(e6)) === payable(mennaRow(e5)) + 1
      && mennaRow(e6).done === mennaRow(e5).done + 1
      && mennaRow(e6).teacher_absent === 1 && mennaRow(e6).teacher_apology === 1
      && mennaRow(e6).absent === mennaRow(e5).absent && mennaRow(e6).apologized === mennaRow(e5).apologized,
    JSON.stringify(mennaRow(e6)));
  ok('the grand total is the sum of the teachers and leaves the two teacher statuses out',
    (function () {
      const g = e6.total, sum = e6.teachers.reduce((x, t) => x + Number(t.amount || 0), 0);
      return Math.abs(Number(g.amount) - sum) < 0.005
        && g.paid === e6.teachers.reduce((x, t) => x + Number(t.paid || 0), 0)
        && Number(g.teacher_absent || 0) === e6.teachers.reduce((x, t) => x + Number(t.teacher_absent || 0), 0);
    })(), JSON.stringify(e6.total));

  const ADM = { __role: 'admin' };
  const TCH = { __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' };
  const SUP = { __role: 'support', __staff: 'Rabab' };
  const raw = ctx.__rawMark;
  const wl = [];
  for (let i = 0; i < 4; i++) {
    const d = daysAhead(60 + i);
    const made = ctx.lessonAdd({ __role: 'admin', date: d, time: '09:00', length: 30,
                                 teacher: 'Menna Nour', student: 'Haroun Alqirsh' });
    if (made && made.ok) wl.push({ lesson_id: made.lesson_id, date: d });
  }
  ok('four lessons made for the window', wl.length === 4, wl.length + ' made');

  ok('a teacher cannot record a lesson before its own day',
    (function () { ctx.__setNow(daysAhead(59) + 'T12:00:00+02:00');
      const r = raw(Object.assign({}, TCH, { lesson_id: wl[0].lesson_id, status: 'done' }));
      ctx.__setNow(null);
      return r.ok === false && r.error === 'too-early' && r.date === wl[0].date; })());

  ok('a teacher cannot record it before its start time on its own day',
    (function () { ctx.__setNow(wl[0].date + 'T08:00:00+02:00');
      const r = raw(Object.assign({}, TCH, { lesson_id: wl[0].lesson_id, status: 'done' }));
      ctx.__setNow(null);
      return r.ok === false && r.error === 'too-early'; })());

  ok('a teacher records it once its start time has come',
    (function () { ctx.__setNow(wl[0].date + 'T10:00:00+02:00');
      const r = raw(Object.assign({}, TCH, { lesson_id: wl[0].lesson_id, status: 'done' }));
      ctx.__setNow(null);
      return r.ok === true && r.status === 'done' && r.recorded_role === 'teacher'; })());

  ok('a teacher cannot record a lesson once its day has passed',
    (function () { ctx.__setNow(daysAhead(70) + 'T12:00:00+02:00');
      const r = raw(Object.assign({}, TCH, { lesson_id: wl[1].lesson_id, status: 'absent' }));
      ctx.__setNow(null);
      return r.ok === false && r.error === 'day-passed'; })());

  ok('a recorded lesson answers with that, not with the date',
    (function () { ctx.__setNow(daysAhead(80) + 'T12:00:00+02:00');
      const r = raw(Object.assign({}, TCH, { lesson_id: wl[0].lesson_id, status: 'absent' }));
      ctx.__setNow(null);
      return r.ok === false && r.error === 'mark-final'; })());

  ok('support records a lesson on a day that has passed',
    (function () { ctx.__setNow(daysAhead(90) + 'T12:00:00+02:00');
      const r = raw(Object.assign({}, SUP, { lesson_id: wl[2].lesson_id, status: 'teacher-absent' }));
      ctx.__setNow(null);
      return r.ok === true && r.status === 'teacher-absent' && r.recorded_role === 'support'; })());

  ok('administration records a lesson that has not come yet',
    (function () { const r = raw(Object.assign({}, ADM, { lesson_id: wl[3].lesson_id, status: 'teacher-apology' }));
      return r.ok === true && r.recorded_role === 'admin'; })());

  /* the six hours a report may be missing, in a context of its own: measured from the lesson's
     own start, so a late-evening lesson crosses midnight and its window ends in the small hours */
  {
    const { ctx: c6 } = fixture();
    const A6 = { __role: 'admin' };
    c6.rateSet(Object.assign({}, A6, { teacher: 'Menna Nour', rate: 120, from_date: daysAgo(30) }));
    const six = [];
    for (let i = 0; i < 3; i++) {
      const d = daysAhead(2 + i);
      const made = c6.lessonAdd(Object.assign({}, A6, { date: d, time: '22:00', length: 60,
                                 teacher: 'Menna Nour', student: 'Haroun Alqirsh' }));
      if (made && made.ok) {
        c6.__setNow(d + 'T23:00:00+02:00');
        c6.lessonMark(Object.assign({}, A6, { lesson_id: made.lesson_id, status: 'done' }));
        c6.__setNow(null);
        six.push({ lesson_id: made.lesson_id, date: d });
      }
    }
    ok('three late-evening lessons made for the six-hour test', six.length === 3, six.length + ' made');

    function totalsAt(nowIso) {
      c6.__setNow(nowIso);
      const e = c6.earnings(Object.assign({}, A6, { from: daysAgo(1), to: daysAhead(9) }));
      c6.__setNow(null);
      return e.teachers.filter(t => t.teacher === 'Menna Nour')[0] || {};
    }

    const insideHour = totalsAt(six[0].date + 'T23:30:00+02:00');
    ok('an hour after the lesson the report is only overdue, not late',
       insideHour.late_report === 0 && insideHour.unpaid_done === 3, JSON.stringify(insideHour));

    const beforeMidnight = totalsAt(six[0].date + 'T23:59:00+02:00');
    ok('still not late just before midnight', beforeMidnight.late_report === 0, JSON.stringify(beforeMidnight));

    const justBefore = totalsAt(six[1].date + 'T03:59:00+02:00');
    ok('one minute before its window closes the first lesson is still only overdue',
       justBefore.late_report === 0, JSON.stringify(justBefore));

    const justAfter = totalsAt(six[1].date + 'T04:01:00+02:00');
    ok('one minute after 04:00 the first lesson is late, and only that one',
       justAfter.late_report === 1 && justAfter.late_deduction === 12, JSON.stringify(justAfter));

    const muchLater = totalsAt(daysAhead(9) + 'T12:00:00+02:00');
    ok('all three are late once their hours have passed, each cut by a tenth',
       muchLater.late_report === 3 && muchLater.late_deduction === 36
       && muchLater.amount === 324, JSON.stringify(muchLater));

    /* a report written after the six hours keeps the cut for good */
    const late = six[0];
    c6.__setNow(daysAhead(8) + 'T12:00:00+02:00');
    c6.saveReport(Object.assign({}, A6, { kind: 'daily', date: late.date, teacher: 'Menna Nour',
      student: 'Haroun Alqirsh', report: 'written very late', lesson_id: late.lesson_id }));
    c6.__setNow(null);
    const afterLate = totalsAt(daysAhead(9) + 'T13:00:00+02:00');
    ok('a report written late keeps the 10% cut', afterLate.late_report === 3 && afterLate.amount === 324,
       JSON.stringify(afterLate));
    ok('and the lesson carries the lateness as a fact of its own',
       c6.lessonList(A6).lessons.filter(l => l.lesson_id === late.lesson_id)[0].late_report === 'yes',
       JSON.stringify(c6.lessonList(A6).lessons.filter(l => l.lesson_id === late.lesson_id)[0].late_report));
  }
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
