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
    /* a real tab has a grid width of its own; the code must read it, never assume it */
    getMaxColumns: () => Math.max(sheet.__width || 0, grid.reduce((m, r) => Math.max(m, r.length), 0)),
    insertColumnsAfter: (after, n) => { sheet.__width = Math.max(sheet.getMaxColumns(), after) + n; },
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
               DigestAlgorithm: { SHA_256: 'SHA_256' },
               computeDigest: (algo, txt) => Array.from(require('crypto').createHash('sha256').update(String(txt)).digest())
                 .map(b => (b > 127 ? b - 256 : b)),
               formatDate: (d, tz, fmt) => {
                 const p = n => ('0' + n).slice(-2);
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


module.exports={fixture,ok:()=>{}};
