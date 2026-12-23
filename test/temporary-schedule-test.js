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
  ctx.__sheets = sheets;
  return ctx;
}


let fails = 0;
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
    ['admin', 'Mimona Elsagher', 'نعم', '2026-12-01']
  ]);
  const teacher = makeSheet('Teacher', [['الاسم'], ['Menna Nour'], ['Aziza Elnelly']]);
  const student = makeSheet('Student', [['الاسم'], ['Haroun Alqirsh'], ['Salma Adel']]);
  const ctx = boot({ Settings: settings, Staff: staff, Teacher: teacher, Student: student });
  return ctx;
}

const MON = nextDow(1);
const TUE = nextDow(2);
const THU = nextDow(4);
const admin = { __role: 'admin' };
const today = iso(new Date());

/* ---- 1. the base schedule, then a temporary one for a period she picks ---- */
{
  const ctx = fixture();
  const baseEnd = plusDays(MON, 120);
  const base = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1', time: '19:00', length: 60,
    start_date: MON, end_date: baseEnd
  }));
  ok('the base schedule saves and makes its lessons', base.ok === true && base.created > 4, 'created ' + base.created);
  const baseId = base.schedule_id;
  const baseLessonsBefore = ctx.lessonList(admin).lessons.filter(l => l.schedule_id === baseId).length;

  const tempStart = plusDays(MON, 14);
  const tempEnd = plusDays(MON, 41);
  const temp = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '2,4', time: '17:00', length: 45,
    start_date: tempStart, end_date: tempEnd, mode: 'temporary'
  }));
  ok('the temporary schedule saves', temp.ok === true && temp.temporary === true, JSON.stringify(temp.error || temp.schedule_id));
  ok('it is recorded against the base schedule it stands in for', temp.base_id === baseId, String(temp.base_id));
  ok('it makes its own lessons inside the period', temp.created > 4, 'created ' + temp.created);

  const rows = ctx.readSchedules();
  const tempRow = rows.filter(r => r.schedule_id === temp.schedule_id)[0] || {};
  ok('the row is a temporary one, with its own end', tempRow.kind === 'temporary' && tempRow.end_date === tempEnd,
     tempRow.kind + ' ' + tempRow.end_date);

  const lessons = ctx.lessonList(admin).lessons;
  const baseInWindow = lessons.filter(l => l.schedule_id === baseId && l.date >= tempStart && l.date <= tempEnd);
  ok('the base makes no lesson inside the temporary period', baseInWindow.length === 0, baseInWindow.length + ' left');
  const baseAfter = lessons.filter(l => l.schedule_id === baseId && l.date > tempEnd);
  ok('the base keeps its lessons after the period, so he goes back to it', baseAfter.length > 0, baseAfter.length + ' after');
  const tempLessons = lessons.filter(l => l.schedule_id === temp.schedule_id);
  ok('every temporary lesson sits inside her period', tempLessons.every(l => l.date >= tempStart && l.date <= tempEnd),
     tempLessons.length + ' lessons');
  ok('the base keeps the lessons before the period', lessons.filter(l => l.schedule_id === baseId && l.date < tempStart).length > 0);

  /* ---- the day after the end: the temporary one is gone and the base is what shows ---- */
  const sh = ctx.__sheets.Schedules;
  const grid = sh._grid;
  const colEnd = ctx.SCHEDULE_HEADERS.indexOf('end_date') + 1;
  const colStart = ctx.SCHEDULE_HEADERS.indexOf('start_date') + 1;
  const rowAt = grid.findIndex(r => String(r[0]) === temp.schedule_id);
  grid[rowAt][colEnd - 1] = plusDays(today, -1);
  grid[rowAt][colStart - 1] = plusDays(today, -20);
  const after = ctx.scheduleList(admin).schedules;
  ok('a temporary schedule that has ended leaves the list', !after.some(s => s.schedule_id === temp.schedule_id),
     after.map(s => s.kind).join(','));
  ok('and the base schedule is what is left for that student',
     after.some(s => s.schedule_id === baseId && s.state === 'active'));

  /* the base fills the dates the temporary one used to hold */
  const beforeGen = ctx.lessonList(admin).lessons.length;
  ctx.generateLessons(Object.assign({}, admin, {}));
  ok('the generator never revives a date the temporary one held',
     ctx.lessonList(admin).lessons.filter(l => l.schedule_id === temp.schedule_id).length === tempLessons.length,
     beforeGen + ' -> ' + ctx.lessonList(admin).lessons.length);
}

/* ---- 2. keep it: the new lessons are extra, and the base is untouched ---- */
{
  const ctx = fixture();
  const baseEnd = plusDays(MON, 60);
  const base = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1', time: '19:00', length: 60,
    start_date: MON, end_date: baseEnd
  }));
  const baseId = base.schedule_id;
  const baseRows = ctx.readSchedules().filter(r => r.schedule_id === baseId).length;
  const baseLessons = ctx.lessonList(admin).lessons.filter(l => l.schedule_id === baseId).length;

  const extra = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '2', time: '17:00', length: 45,
    start_date: plusDays(MON, 7), end_date: plusDays(MON, 28), mode: 'extra'
  }));
  ok('extra lessons save without a second schedule row',
     extra.ok === true && extra.bulk === true && extra.schedule_id === baseId, JSON.stringify(extra.error || extra.schedule_id));
  ok('the base schedule row is untouched', ctx.readSchedules().filter(r => r.schedule_id === baseId).length === baseRows);
  const all = ctx.lessonList(admin).lessons;
  ok('the base lessons are still all there',
     all.filter(l => l.schedule_id === baseId).length === baseLessons, baseLessons + ' -> ' + all.filter(l => l.schedule_id === baseId).length);
  ok('and the extra ones were made as lessons, inside the range she typed',
     all.filter(l => l.date >= plusDays(MON, 7) && l.date <= plusDays(MON, 28) && l.time === '17:00').length === extra.created,
     extra.created + ' extra');
  ok('no temporary schedule was written', ctx.readSchedules().every(r => r.kind !== 'temporary'));
}

/* ---- 3. nothing is written when the answer is not a save ---- */
{
  const ctx = fixture();
  const base = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1', time: '19:00', length: 60,
    start_date: MON, end_date: plusDays(MON, 60)
  }));
  /* another student already holds this teacher at the temporary schedule's own time */
  const other = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Salma Adel', teacher: 'Menna Nour', days: '2', time: '17:00', length: 45,
    start_date: plusDays(MON, 7), end_date: plusDays(MON, 28)
  }));
  ok('the other student holds the teacher at that time', other.ok === true, JSON.stringify(other.error || other.created));
  const before = ctx.readSchedules().length;
  const lessonsBefore = ctx.lessonList(admin).lessons.length;
  const baseBefore = ctx.lessonList(admin).lessons.filter(l => l.schedule_id === base.schedule_id).length;
  const clash = ctx.scheduleSave(Object.assign({}, admin, {
    student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '2', time: '17:00', length: 45,
    start_date: plusDays(MON, 7), end_date: plusDays(MON, 21), mode: 'temporary'
  }));
  ok('a temporary schedule that double books the teacher is refused', clash.ok === false && clash.error === 'conflict',
     JSON.stringify(clash.error || clash.schedule_id));
  ok('and it wrote no schedule row', ctx.readSchedules().length === before);
  ok('and it deleted no base lesson', ctx.lessonList(admin).lessons.length === lessonsBefore &&
     ctx.lessonList(admin).lessons.filter(l => l.schedule_id === base.schedule_id).length === baseBefore,
     lessonsBefore + ' -> ' + ctx.lessonList(admin).lessons.length);
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
