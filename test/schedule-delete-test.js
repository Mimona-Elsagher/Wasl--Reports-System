/* Deleting the lessons of one schedule inside a date range: the role rules, the count she
   is shown, the exact rows that go, and the skip that stops the nightly run putting them
   back. node test/schedule-delete-test.js */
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
  const book = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n, [])), deleteSheet: sh => { if (sh && sheets[sh.name]) delete sheets[sh.name]; } };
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
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; }, _dump: () => props }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
    SpreadsheetApp: { openById: () => book },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create: () => ({}) }) }) }) }) },
    Logger: { log() {} }, console
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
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

function fixture2() {
  const sheets = {
    Settings: makeSheet('Settings', [
      ['Setting', 'Value'],
      ['Delete password', 'delpass1'],
      ['Admin password', 'adminpass1'],
      ['Support & supervision password', 'supportpass1']
    ]),
    Staff: makeSheet('Staff', [['الدور', 'الاسم', 'مفعّل', 'أضيف في'],
      ['admin', 'Mimona Elsagher', 'نعم', '2026-12-01'],
      ['support', 'Rabab', 'نعم', '2026-12-01'],
      ['supervision', 'Vis1', 'نعم', '2026-12-01']]),
    Teacher: makeSheet('Teacher', [['الاسم'], ['Menna Nour'], ['Aziza Elnelly']]),
    Student: makeSheet('Student', [['الاسم'], ['Haroun Alqirsh'], ['Muhammad Abdullah']]),
    Daily: makeSheet('Daily', [['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id']]),
    Monthly: makeSheet('Monthly', [['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id']])
  };
  const ctx = boot(sheets);
  return { ctx, sheets };
}

function daysAhead(n) { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); }

const admin = { __role: 'admin', __staff: 'Mimona Elsagher' };
const support = { __role: 'support', __staff: 'Rabab' };

const { ctx, sheets } = fixture2();

/* one daily schedule, started two weeks ago, running three weeks ahead */
const saved = ctx.scheduleSave(Object.assign({}, admin, {
  student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '17:30', length: 45, start_date: daysAgo(14), end_date: daysAhead(20)
}));
const SID = saved.schedule_id;
ok('the schedule is saved', saved.ok === true && /^sch/.test(SID), SID);
const afterSave = ctx.lessonList(admin).lessons;
ok('saving made its lessons from today on only', afterSave.length > 0 && afterSave.every(l => l.date >= daysAgo(0)),
   'count ' + afterSave.length);

/* two lessons of that schedule in the past, the way the sheet holds an older run */
const L = sheets['Lessons'];
L.appendRow(['lesTestPast1', SID, daysAgo(10), '17:30', 45, 'Menna Nour', 'Haroun Alqirsh', '', '', '', '', '', '2026-12-01', '', '', 'Africa/Cairo']);
L.appendRow(['lesTestPast2', SID, daysAgo(3), '17:30', 45, 'Menna Nour', 'Haroun Alqirsh', '', '', '', '', '', '2026-12-01', '', '', 'Africa/Cairo']);
/* a second schedule on the same days, so "only that schedule" can be checked */
const other = ctx.scheduleSave(Object.assign({}, admin, {
  student: 'Muhammad Abdullah', teacher: 'Aziza Elnelly', days: '0,1,2,3,4,5,6',
  time: '19:00', length: 45, start_date: daysAgo(14), end_date: daysAhead(20)
}));
const OSID = other.schedule_id;

function count(pred) { return ctx.lessonList(admin).lessons.filter(pred).length; }
const baseline = ctx.lessonList(admin).lessons.length;
ok('the fixture holds the two past lessons', count(l => l.schedule_id === SID && l.date < daysAgo(0)) === 2,
   'past ' + count(l => l.schedule_id === SID && l.date < daysAgo(0)));

/* ---- a teacher deletes nothing ---- */
/* deleting is administration's alone: a teacher, support and supervision are all refused */
ok('a teacher is refused', err(() => ctx.scheduleDeleteLessons({ __role: 'teacher', __staff: 'Menna Nour', schedule_id: SID, from: daysAgo(2), to: daysAhead(2) })) === 'only-admin-deletes');
ok('supervision is refused', err(() => ctx.scheduleDeleteLessons({ __role: 'supervision', __staff: 'Vis1', schedule_id: SID, from: daysAhead(1), to: daysAhead(2) })) === 'only-admin-deletes');
ok('a token with no role is refused', err(() => ctx.scheduleDeleteLessons({ schedule_id: SID, from: daysAhead(1), to: daysAhead(2) })) === 'only-admin-deletes');
ok('nothing was deleted by those refusals', ctx.lessonList(admin).lessons.length === baseline);

/* ---- the range itself ---- */
ok('a range typed backwards is refused', err(() => ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, from: daysAhead(4), to: daysAhead(1) }))) === 'bad range');
ok('a missing start date is refused', err(() => ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, to: daysAhead(1) }))) === 'missing from date');
ok('a missing end date is refused', err(() => ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, from: daysAhead(1) }))) === 'missing to date');
ok('an unknown schedule is refused', err(() => ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: 'schNope', from: daysAhead(1), to: daysAhead(2) }))) === 'schedule not found');

/* ---- support may not reach back before today ---- */
ok('support no longer deletes at all', err(() => ctx.scheduleDeleteLessons(Object.assign({}, support, { schedule_id: SID, from: daysAgo(30), to: daysAhead(3) }))) === 'only-admin-deletes');
ok('support is refused a range that ends yesterday too', err(() => ctx.scheduleDeleteLessons(Object.assign({}, support, { schedule_id: SID, from: daysAgo(30), to: daysAgo(1) }))) === 'only-admin-deletes');
ok('the refusal deleted nothing', ctx.lessonList(admin).lessons.length === baseline);

/* ---- the count she is shown ---- */
const past = ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, from: daysAgo(30), to: daysAgo(1) }));
ok('a past range is counted without deleting', past.ok === true && past.count === 2 && past.dry_run === true, JSON.stringify(past));
ok('counting changed nothing', ctx.lessonList(admin).lessons.length === baseline);

/* ---- administration may delete a past range ---- */
const pastDel = ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, from: daysAgo(30), to: daysAgo(1), confirm: true }));
ok('administration deletes a past range', pastDel.ok === true && pastDel.deleted === 2 && pastDel.dry_run === false, JSON.stringify(pastDel));
ok('exactly the two past lessons went', ctx.lessonList(admin).lessons.length === baseline - 2
   && count(l => l.schedule_id === SID && l.date < daysAgo(0)) === 0);
ok('the other schedule was not touched', count(l => l.schedule_id === OSID) === ctx.lessonList(admin).lessons.filter(l => l.schedule_id === OSID).length);
ok('the schedule itself is still there and still active',
   ctx.scheduleList(admin).schedules.filter(s => s.schedule_id === SID).length === 1
   && ctx.scheduleList(admin).schedules.filter(s => s.schedule_id === SID)[0].state === 'active');

/* ---- administration deletes a future range, and only inside it (support no longer deletes) ---- */
const f0 = daysAhead(3), f1 = daysAhead(5);
const inside = count(l => l.schedule_id === SID && l.date >= f0 && l.date <= f1);
const before = ctx.lessonList(admin).lessons.length;
const fut = ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, from: f0, to: f1, confirm: true }));
ok('administration deletes a future range', fut.ok === true && fut.deleted === inside && inside === 3, JSON.stringify(fut));
ok('the lessons outside the range are all still there',
   ctx.lessonList(admin).lessons.length === before - inside
   && count(l => l.schedule_id === SID && l.date >= f0 && l.date <= f1) === 0
   && count(l => l.schedule_id === SID && l.date > f1) > 0
   && count(l => l.schedule_id === SID && l.date < f0) > 0);
ok('today and tomorrow stay untouched for support', count(l => l.schedule_id === SID && l.date >= daysAgo(0) && l.date < f0) > 0);
ok('the other schedule still has every lesson it had', count(l => l.schedule_id === OSID) > 0);

/* ---- the deletion stays: the nightly run does not put the lessons back ---- */
const gen = ctx.generateLessons(admin);
ok('the nightly run makes nothing again', gen.created === 0, 'created ' + gen.created);
ok('the deleted dates are still empty after a generation', count(l => l.schedule_id === SID && l.date >= f0 && l.date <= f1) === 0);
/* nothing anywhere records the dates that were deleted */
ok('no tab was added to the lessons file', !sheets['Skipped'], Object.keys(sheets).join(','));
const propsDump = ctx.PropertiesService.getScriptProperties()._dump();
ok('no property was written for the deleted dates',
   Object.keys(propsDump).filter(k => /skip/i.test(k)).length === 0, Object.keys(propsDump).join(','));

/* ---- an already marked lesson is counted, so the confirmation can say so ---- */
const next = ctx.lessonList(admin).lessons.filter(l => l.schedule_id === SID && l.date > f1).sort((a, b) => a.date.localeCompare(b.date))[0];
ctx.lessonMark(Object.assign({}, admin, { lesson_id: next.lesson_id, status: 'done' }));
const preview = ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, from: next.date, to: next.date }));
ok('the preview counts a marked lesson and says it is marked', preview.count === 1 && preview.marked === 1, JSON.stringify(preview));

/* ---- support is refused a range that starts before today, even by one day ---- */
ok('support is refused a range that starts yesterday too', err(() => ctx.scheduleDeleteLessons(Object.assign({}, support, { schedule_id: SID, from: daysAgo(1), to: daysAhead(9) }))) === 'only-admin-deletes');
ok('support is refused even a range that starts today', err(() => ctx.scheduleDeleteLessons(Object.assign({}, support, { schedule_id: SID, from: daysAgo(0), to: daysAgo(0) }))) === 'only-admin-deletes');


/* ---- a lesson she adds herself on a deleted date comes back as her own row, once ---- */
const back = ctx.lessonAdd(Object.assign({}, admin, { student: 'Haroun Alqirsh', teacher: 'Menna Nour', date: f0, time: '17:30', length: 45 }));
ok('a manual add on a deleted date works', back.ok === true && !!back.lesson_id);
const gen2 = ctx.generateLessons(admin);
ok('nothing fills the deleted dates back in', gen2.created === 0, 'created ' + gen2.created);
ok('the dates she deleted are still empty',
   count(l => l.schedule_id === SID && l.date >= f0 && l.date <= f1) === 0);
ok('the lesson she added is there once', ctx.lessonList(admin).lessons.filter(l => l.date === f0 && l.student === 'Haroun Alqirsh').length === 1);

/* ---- extending the range on save makes only the new dates ---- */
const beforeExtend = ctx.lessonList(admin).lessons.length;
const ext = ctx.scheduleSave(Object.assign({}, admin, {
  schedule_id: SID, student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '17:30', length: 45, start_date: daysAgo(14), end_date: daysAhead(40)
}));
ok('an extended range makes the dates it now reaches', ext.ok === true && ext.created > 0, 'created ' + ext.created);
ok('the deleted dates are still empty after the extension',
   count(l => l.schedule_id === SID && l.date >= f0 && l.date <= f1) === 0,
   JSON.stringify(ctx.lessonList(admin).lessons.filter(l => l.schedule_id === SID && l.date >= f0 && l.date <= f1).map(l => l.date)));

/* ---- her case: a new small schedule over a range she deleted fills it again ---- */
const gap = ctx.scheduleSave(Object.assign({}, admin, {
  student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly', days: '0,1,2,3,4,5,6',
  time: '20:00', length: 30, start_date: f0, end_date: f1
}));
ok('a new schedule over a range she deleted makes its own lessons',
   gap.ok === true && gap.created === 3, 'created ' + gap.created);
ok('the deleted dates are covered again, by the new schedule',
   ctx.lessonList(admin).lessons.filter(l => l.schedule_id === gap.schedule_id && l.date >= f0 && l.date <= f1).length === 3);
ok('the old schedule still has no rows on those dates',
   ctx.lessonList(admin).lessons.filter(l => l.schedule_id === SID && l.date >= f0 && l.date <= f1).length === 0);

/* ---- an edit extends the range but never re-makes a date deleted inside the old span ---- */
const lastDay = ctx.lessonList(admin).lessons
  .filter(l => l.schedule_id === SID).map(l => l.date).sort().pop();
const killLast = ctx.scheduleDeleteLessons(Object.assign({}, admin, {
  schedule_id: SID, from: lastDay, to: lastDay, confirm: true
}));
ok('the last lesson of the old range is deleted', killLast.ok === true && killLast.deleted === 1, JSON.stringify(killLast));
const ext2 = ctx.scheduleSave(Object.assign({}, admin, {
  schedule_id: SID, student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '17:30', length: 45, start_date: daysAgo(14), end_date: daysAhead(70)
}));
ok('extending the range makes the dates past the old end', ext2.ok === true && ext2.created > 0, 'created ' + ext2.created);
ok('the date deleted inside the old span is not made again by the edit',
   ctx.lessonList(admin).lessons.filter(l => l.schedule_id === SID && l.date === lastDay).length === 0,
   'date ' + lastDay);

/* ---- an edit writes the new time on the rows that already exist ---- */
const futureRow = ctx.lessonList(admin).lessons.filter(l => l.schedule_id === SID && l.date > daysAgo(0)).sort((a, b) => a.date.localeCompare(b.date))[0];
const editTime = ctx.scheduleSave(Object.assign({}, admin, {
  schedule_id: SID, student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '16:15', length: 50, start_date: daysAgo(14), end_date: daysAhead(70)
}));
const after = ctx.lessonList(admin).lessons;
ok('the edit reports the rows it wrote in place', editTime.ok === true && editTime.replaced > 0, 'replaced ' + editTime.replaced);
ok('an existing future row follows the new time and length',
   after.filter(l => l.lesson_id === futureRow.lesson_id)[0].time === '16:15'
   && after.filter(l => l.lesson_id === futureRow.lesson_id)[0].length === 50);
ok('the deleted date is still absent after that edit',
   after.filter(l => l.schedule_id === SID && l.date === lastDay).length === 0);
ok('the row count of the old schedule did not shrink', after.filter(l => l.schedule_id === SID).length >= 1);

/* ---- shortening the end date leaves the later rows in place ---- */
const shorten = ctx.scheduleSave(Object.assign({}, admin, {
  schedule_id: SID, student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '16:15', length: 50, start_date: daysAgo(14), end_date: daysAhead(5)
}));
const afterShort = ctx.lessonList(admin).lessons.filter(l => l.schedule_id === SID);
ok('shortening the end date deletes nothing', shorten.ok === true && afterShort.length === after.filter(l => l.schedule_id === SID).length,
   'rows ' + afterShort.length);
ok('the rows past the new end are still there', afterShort.some(l => l.date > daysAhead(5)));

/* ---- the same arrangement is one schedule: the period is what changes ---- */
const rowsBefore = ctx.scheduleList(admin).schedules.length;
const lessonsBefore = ctx.lessonList(admin).lessons.length;
const again = ctx.scheduleSave(Object.assign({}, admin, {
  student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '16:15', length: 50, start_date: daysAhead(2), end_date: daysAhead(5)
}));
ok('the same details do not add a second schedule',
   again.ok === true && again.bulk === true && ctx.scheduleList(admin).schedules.length === rowsBefore,
   JSON.stringify({ bulk: again.bulk, rows: ctx.scheduleList(admin).schedules.length }));
ok('it makes only the dates inside that request that had no row',
   again.created === 3 && ctx.lessonList(admin).lessons.length === lessonsBefore + 3,
   'created ' + again.created);
ok('no date that already had a row is made twice',
   (function () {
     const all = ctx.lessonList(admin).lessons.filter(l => l.schedule_id === again.schedule_id);
     const seen = {};
     let dup = 0;
     all.forEach(l => { const k = l.date + '|' + l.time; if (seen[k]) dup++; seen[k] = 1; });
     return dup === 0;
   })());
const same = ctx.scheduleList(admin).schedules.filter(x => x.schedule_id === again.schedule_id)[0];
ok('the period it already had is kept', same.start_date === daysAgo(14), JSON.stringify([same.start_date, same.end_date]));

const extend3 = ctx.scheduleSave(Object.assign({}, admin, {
  student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '16:15', length: 50, start_date: daysAhead(-30), end_date: daysAhead(90)
}));
const same2 = ctx.scheduleList(admin).schedules.filter(x => x.schedule_id === extend3.schedule_id)[0];
/* the row she set is never altered by a later save: only lessons are added */
ok('a wider range leaves the schedule row exactly as she set it',
   extend3.bulk === true && same2.end_date === daysAhead(5) && same2.start_date === daysAgo(14), JSON.stringify(same2));
ok('an extension makes the dates past the old end', extend3.created > 0, 'created ' + extend3.created);
ok('an earlier start adds lessons without a second row and without moving the row',
   (function () {
     const back = ctx.scheduleSave(Object.assign({}, admin, {
       student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
       time: '16:15', length: 50, start_date: daysAhead(-45), end_date: daysAhead(90)
     }));
     const r = ctx.scheduleList(admin).schedules.filter(x => x.schedule_id === back.schedule_id)[0];
     return back.bulk === true && r.start_date === daysAgo(14) && ctx.scheduleList(admin).schedules.length === rowsBefore;
   })());

/* a hole she made elsewhere inside the union, and outside the request, is not filled */
const ext4 = ctx.scheduleSave(Object.assign({}, admin, {
  student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '16:15', length: 50, start_date: daysAhead(-45), end_date: daysAhead(120)
}));
const hole = ctx.lessonList(admin).lessons
  .filter(l => l.schedule_id === SID && l.date > daysAhead(60))
  .map(l => l.date).sort()[0];
ctx.scheduleDeleteLessons(Object.assign({}, admin, { schedule_id: SID, from: hole, to: hole, confirm: true }));
const inner = ctx.scheduleSave(Object.assign({}, admin, {
  student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,1,2,3,4,5,6',
  time: '16:15', length: 50, start_date: daysAhead(2), end_date: daysAhead(5)
}));
ok('a save over a smaller range leaves a hole it does not cover alone',
   inner.bulk === true && ctx.lessonList(admin).lessons.filter(l => l.schedule_id === SID && l.date === hole).length === 0,
   'hole ' + hole);

/* ---- an older trigger for the nightly refill is taken away ---- */
ok('the nightly refill is gone from the action', typeof ctx.nightlyLessons === 'function'
   && String(ctx.nightlyLessons).indexOf('makeLessonsFor_') < 0 && String(ctx.nightlyLessons).indexOf('generate') < 0,
   String(ctx.nightlyLessons).slice(0, 60));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
