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
const DAILY = [['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id']];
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
    ['support', 'Rabab', 'نعم', '2026-12-01'],
    ['supervision', 'Sara', 'نعم', '2026-12-01']
  ]);
  const teacher = makeSheet('Teacher', [['الاسم'], ['Menna Nour'], ['Aziza Elnelly']]);
  const student = makeSheet('Student', [['الاسم'], ['Haroun Alqirsh'], ['Salma Adel']]);
  const daily = makeSheet('Daily', [
    DAILY[0],
    ['2026-12-10', 'Menna Nour', 'Haroun Alqirsh', 'done well', '2026-12-10 10:00:00', 'Menna'],
    ['2026-12-11', 'Aziza Elnelly', 'Salma Adel', 'needs work', '2026-12-11 10:00:00', 'Aziza'],
    ['2026-12-12', 'Menna Nour', 'Salma Adel', 'good', '2026-12-12 10:00:00', 'Menna'],
    ['2026-12-13', 'Aziza Elnelly', 'Haroun Alqirsh', 'absent', '2026-12-13 10:00:00', 'Aziza']
  ]);
  return boot({ Settings: settings, Staff: staff, Teacher: teacher, Student: student, Daily: daily, Monthly: makeSheet('Monthly', [DAILY[0]]) });
}

function find(ctx, tok, extra) {
  const p = Object.assign({ action: 'find', kind: 'daily', token: tok }, extra || {});
  return JSON.parse(ctx.doGet({ parameter: p }).getContent());
}
function post(ctx, tok, body) {
  return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: tok }, body)) } }).getContent());
}

/* ---- a teacher: his own reports, whatever he asks for ---- */
{
  const ctx = fixture();
  const tok = ctx.saveToken('Menna Nour', 'teacher').token;
  let j = find(ctx, tok);
  ok('a teacher with no filter gets his own reports only', j.ok && j.reports.length === 2 && j.reports.every(r => r.teacher === 'Menna Nour'),
     (j.reports || []).map(r => r.teacher + '/' + r.student).join(' '));
  j = find(ctx, tok, { teacher: 'Aziza Elnelly', exactTeacher: 'true' });
  ok('asking for another teacher returns his own, not hers', j.ok && j.reports.every(r => r.teacher === 'Menna Nour'),
     (j.reports || []).map(r => r.teacher).join(' '));
  j = find(ctx, tok, { student: 'Salma Adel', exactStudent: 'true' });
  ok('he may still narrow his own reports by a student', j.ok && j.reports.length === 1 && j.reports[0].teacher === 'Menna Nour',
     (j.reports || []).map(r => r.teacher + '/' + r.student).join(' '));
  j = post(ctx, tok, { action: 'findAll', kind: 'daily' });
  ok('the all-reports feed is refused to a teacher', j.ok === false && j.error === 'not-admin', JSON.stringify(j.error));
  j = post(ctx, tok, { action: 'findMany', kind: 'daily', teachers: ['Aziza Elnelly'] });
  ok('reports by another name are refused to a teacher', j.ok === false && j.error === 'not-admin', JSON.stringify(j.error));
  j = post(ctx, tok, { action: 'recent' });
  ok('the recent list is refused to a teacher', j.ok === false && j.error === 'not-admin', JSON.stringify(j.error));
}

/* ---- a student: his own reports only ---- */
{
  const ctx = fixture();
  const tok = ctx.saveToken('Haroun Alqirsh', 'student').token;
  let j = find(ctx, tok);
  ok('a student with no filter gets his own reports only', j.ok && j.reports.length === 2 && j.reports.every(r => r.student === 'Haroun Alqirsh'),
     (j.reports || []).map(r => r.student).join(' '));
  j = find(ctx, tok, { student: 'Salma Adel', exactStudent: 'true' });
  ok('asking for another student returns his own', j.ok && j.reports.every(r => r.student === 'Haroun Alqirsh'),
     (j.reports || []).map(r => r.student).join(' '));
  j = find(ctx, tok, { teacher: 'Aziza Elnelly' });
  ok('and a teacher filter cannot widen it', j.ok && j.reports.every(r => r.student === 'Haroun Alqirsh'));
  j = post(ctx, tok, { action: 'findAll', kind: 'daily' });
  ok('the all-reports feed is refused to a student', j.ok === false && j.error === 'not-admin');
  j = post(ctx, tok, { action: 'recent' });
  ok('the recent list is refused to a student', j.ok === false && j.error === 'not-admin');
}

/* ---- the office keeps everything it had ---- */
{
  const ctx = fixture();
  const admin = ctx.saveToken('Mimona Elsagher', 'admin').token;
  const support = ctx.saveToken('Rabab', 'support').token;
  const sup = ctx.saveToken('Sara', 'supervision').token;
  ok('administration reads every report', find(ctx, admin).reports.length === 4);
  ok('support reads every report', find(ctx, support).reports.length === 4);
  ok('administration reads the whole feed', post(ctx, admin, { action: 'findAll', kind: 'daily' }).reports.length === 4);
  ok('support reads the whole feed', post(ctx, support, { action: 'findAll', kind: 'daily' }).reports.length === 4);
  ok('administration reads the recent list', post(ctx, admin, { action: 'recent' }).ok === true);
  ok('support reads the recent list', post(ctx, support, { action: 'recent' }).ok === true);
  ok('supervision keeps the reports it reads today', find(ctx, sup).ok === true);
  ok('supervision is not given the whole feed', post(ctx, sup, { action: 'findAll', kind: 'daily' }).error === 'not-admin');
}

/* ---- the pickers: only the names each person is actually linked to ---- */
{
  const ctx = fixture();
  const teacher = ctx.saveToken('Menna Nour', 'teacher').token;
  const student = ctx.saveToken('Haroun Alqirsh', 'student').token;
  const admin = ctx.saveToken('Mimona Elsagher', 'admin').token;
  const support = ctx.saveToken('Rabab', 'support').token;
  const list = (tok, kind) => JSON.parse(ctx.doGet({ parameter: { action: 'list', kind: kind, token: tok } }).getContent()).names || [];
  ok('a teacher\'s student picker is his own students', JSON.stringify(list(teacher, 'student')) === JSON.stringify(['Haroun Alqirsh', 'Salma Adel']), JSON.stringify(list(teacher, 'student')));
  ok('a teacher\'s teacher picker is only himself', JSON.stringify(list(teacher, 'teacher')) === JSON.stringify(['Menna Nour']), JSON.stringify(list(teacher, 'teacher')));
  ok('a student\'s teacher picker is his own teachers', JSON.stringify(list(student, 'teacher')) === JSON.stringify(['Aziza Elnelly', 'Menna Nour']), JSON.stringify(list(student, 'teacher')));
  ok('a student\'s student picker is only himself', JSON.stringify(list(student, 'student')) === JSON.stringify(['Haroun Alqirsh']), JSON.stringify(list(student, 'student')));
  ok('administration keeps the whole student list', list(admin, 'student').length === 2, JSON.stringify(list(admin, 'student')));
  ok('administration keeps the whole teacher list', list(admin, 'teacher').length === 2, JSON.stringify(list(admin, 'teacher')));
  ok('support keeps the whole student list', list(support, 'student').length === 2, JSON.stringify(list(support, 'student')));
  ok('support keeps the whole teacher list', list(support, 'teacher').length === 2, JSON.stringify(list(support, 'teacher')));
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
