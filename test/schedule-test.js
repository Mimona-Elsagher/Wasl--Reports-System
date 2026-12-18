/* Schedules: add, edit, stop, who may touch them. node test/schedule-test.js */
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
      /* the real thing formats in the script's zone: keep the fake honest so a date the bridge computes is a date */
      const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d)
        .reduce((o, x) => (o[x.type] = x.value, o), {});
      const day = p.year + '-' + p.month + '-' + p.day;
      if (String(fmt).indexOf("'T'") >= 0) return day + 'T' + p.hour + ':' + p.minute + ':' + p.second + 'Z';
      if (String(fmt).indexOf('HH') >= 0) return day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
      return day;
    },
    parseDate: (str, tz, fmt) => {
      const m = String(str).match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
      if (!m) return new Date(NaN);
      const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      let guess = want;
      for (let i = 0; i < 3; i++) {
        const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
          .formatToParts(new Date(guess)).reduce((o, x) => (o[x.type] = x.value, o), {});
        const seen = Date.UTC(+p.year, +p.month - 1, +p.day, Number(p.hour) % 24, +p.minute);
        guess += want - seen;
      }
      return new Date(guess);
    } },
    /* the wall clock in a zone is what the bridge hands parseDate; give it back as the instant */
    Session: { getScriptTimeZone: () => 'Africa/Cairo' },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
    SpreadsheetApp: { openById: () => book },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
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
  const teacher = makeSheet('Teacher', [['الاسم'], ['Aziza Elnelly'], ['Menna Nour']]);
  const student = makeSheet('Student', [['الاسم'], ['Haroun Alqirsh'], ['Muhammad Abdullah']]);
  return { ctx: boot({ Settings: settings, Staff: staff, Teacher: teacher, Student: student }) };
}

const base = { student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,2', time: '17:30', length: 45, start_date: '2026-12-20', period: 'weekly' };

{
  const { ctx } = fixture();
  const admin = { __role: 'admin' };
  ok('there are no schedules to begin with', ctx.scheduleList(admin).schedules.length === 0);

  const made = ctx.scheduleSave(Object.assign({ __role: 'support' }, base));
  ok('support can add a schedule', made.ok === true && !!made.schedule_id, made.schedule_id);
  const one = ctx.scheduleList(admin).schedules[0];
  ok('it is stored with every field', one.student === base.student && one.teacher === base.teacher && one.days === '0,2' && one.time === '17:30' && one.length === 45 && one.start_date === '2026-12-20' && one.period === 'weekly' && one.state === 'active', JSON.stringify(one));

  /* one row per student and teacher: a second save adds lessons in bulk, never a row */
  ok('the same schedule twice adds no second row and no second lesson',
    (function () {
      const before = ctx.readLessons().length;
      const again = ctx.scheduleSave(Object.assign({ __role: 'admin' }, base));
      return again.ok === true && again.bulk === true && again.created === 0
        && ctx.scheduleList(admin).schedules.length === 1 && ctx.readLessons().length === before;
    })());
  ok('a different time for the same pair makes lessons, not a second schedule',
    (function () {
      const before = ctx.scheduleList(admin).schedules.length;
      const lessonsBefore = ctx.readLessons().length;
      const again = ctx.scheduleSave(Object.assign({ __role: 'admin' }, base, { time: '18:30' }));
      return again.ok === true && again.bulk === true && ctx.scheduleList(admin).schedules.length === before
        && ctx.readLessons().length > lessonsBefore;
    })());
  ok('the existing row keeps the days, time, length and period she set',
    (function () {
      const only = ctx.scheduleList(admin).schedules[0];
      return only.days === '0,2' && only.time === '17:30' && only.length === 45
        && only.start_date === '2026-12-20' && only.end_date === '2027-12-20';
    })(), JSON.stringify(ctx.scheduleList(admin).schedules[0]));
  /* a different teacher really is another schedule */
  ok('a different teacher does make a second schedule',
    (function () {
      const again = ctx.scheduleSave(Object.assign({ __role: 'admin' }, base, { teacher: 'Aziza Elnelly', time: '20:00' }));
      return again.ok === true && again.added === true && ctx.scheduleList(admin).schedules.length === 2;
    })());

  ok('no days is refused', err(() => ctx.scheduleSave(Object.assign({ __role: 'admin' }, base, { days: '', time: '19:00' }))) === 'missing days');
  ok('a bad time is refused', err(() => ctx.scheduleSave(Object.assign({ __role: 'admin' }, base, { time: '25:99', days: '1' }))) === 'missing time');
  ok('a silly length is refused', err(() => ctx.scheduleSave(Object.assign({ __role: 'admin' }, base, { length: 5, days: '1' }))) === 'bad length');
  ok('a bad start date is refused', err(() => ctx.scheduleSave(Object.assign({ __role: 'admin' }, base, { start_date: '20-12-2026', days: '1' }))) === 'missing start date');
  /* a schedule is weekly, full stop: there is no interval field to send, and it cannot make a row */
  ok('a repeat interval changes nothing', (function () {
    const before = ctx.scheduleList(admin).schedules.length;
    const again = ctx.scheduleSave(Object.assign({ __role: 'admin' }, base, { period: 'daily' }));
    const mine = ctx.scheduleList(admin).schedules.filter(x => x.time === '17:30' && x.days === '0,2');
    return again.ok === true && ctx.scheduleList(admin).schedules.length === before && mine.length === 1;
  })());

  /* editing */
  const edit = ctx.scheduleSave(Object.assign({ __role: 'support' }, base, { schedule_id: made.schedule_id, time: '16:00', length: 60 }));
  ok('support can edit a schedule', edit.ok === true && edit.updated === true);
  const edited = ctx.scheduleList(admin).schedules.filter(s => s.schedule_id === made.schedule_id)[0];
  ok('the edit landed', edited.time === '16:00' && edited.length === 60, edited.time + '/' + edited.length);

  /* stopping and restarting */
  const stopped = ctx.scheduleStop({ __role: 'support', schedule_id: made.schedule_id });
  ok('support can stop a schedule', stopped.ok === true && stopped.state === 'stopped');
  ok('a stopped schedule keeps its row', ctx.scheduleList(admin).schedules.filter(s => s.schedule_id === made.schedule_id).length === 1);
  const back = ctx.scheduleStop({ __role: 'admin', schedule_id: made.schedule_id, state: 'active' });
  ok('it can be restarted', back.state === 'active');

  /* who may touch them */
  ok('a teacher cannot add a schedule', err(() => ctx.scheduleSave(Object.assign({ __role: 'teacher' }, base, { days: '3' }))) === 'not-admin');
  ok('a student cannot add a schedule', err(() => ctx.scheduleSave(Object.assign({ __role: 'student' }, base, { days: '3' }))) === 'not-admin');
  ok('a teacher cannot stop a schedule', err(() => ctx.scheduleStop({ __role: 'teacher', schedule_id: made.schedule_id })) === 'not-admin');
  ok('supervision cannot add a schedule', err(() => ctx.scheduleSave(Object.assign({ __role: 'supervision' }, base, { days: '3' }))) === 'not-admin');

  /* a teacher reads only their own, a student only theirs */
  const t = ctx.scheduleList({ __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' });
  ok('a teacher sees their own schedules', t.schedules.length === 1 && t.schedules.every(s => s.teacher === 'Menna Nour'), JSON.stringify(t.schedules.length));
  const t2 = ctx.scheduleList({ __role: 'teacher', __staff: 'Aziza Elnelly', name: 'Aziza Elnelly' });
  ok('another teacher sees only their own', t2.schedules.length === 1 && t2.schedules.every(s => s.teacher === 'Aziza Elnelly'),
     JSON.stringify(t2.schedules.length));
  const st = ctx.scheduleList({ __role: 'student', __staff: 'Haroun Alqirsh', name: 'Haroun Alqirsh' });
  ok('a student sees his own schedules', st.schedules.length === 2 && st.schedules.every(s => s.student === 'Haroun Alqirsh'),
     JSON.stringify(st.schedules.length));
  ok('the two rows he has are two different teachers', st.schedules.map(s => s.teacher).sort().join('|') === 'Aziza Elnelly|Menna Nour',
     JSON.stringify(st.schedules.map(s => s.teacher)));

  /* the sheet really holds the columns, in order */
  const sh = ctx.scheduleTab();
  const header = sh.getRange(1, 1, 1, 12).getDisplayValues()[0].join('|');
  ok('the tab has the twelve columns', header === 'schedule_id|student|teacher|days|time|length|start_date|period|state|created_at|created_by|updated_at', header);

  /* nothing leaks a password */
  ok('no password in the schedule payload', JSON.stringify(ctx.scheduleList(admin)).indexOf('adminpass1') < 0);
}


/* an edit of a schedule's time must land the new instant in start_utc, leave the zone where it
   belongs, and never write anything into marked_role (a mark is a person's, never a zone) */
{
  const { ctx } = fixture();
  const admin = { __role: 'admin' };
  const plan = Object.assign({}, base, { days: '0', time: '09:00', length: 30, start_date: '2026-12-20', end_date: '2026-12-27' });
  const made = ctx.scheduleSave(Object.assign({ __role: 'admin' }, plan));
  const sid = made.schedule_id;
  const ls = ctx.lessonTab();
  function rowsFor(sid) {
    const last = ls.getLastRow();
    const vals = ls.getRange(1, 1, last, 17).getDisplayValues();
    return { header: vals[0], rows: vals.slice(1).filter(r => r[1] === sid) };
  }
  const before = rowsFor(sid);
  ok('the lessons tab header ends trial, start_utc, tz, marked_role',
     before.header.slice(13).join('|') === 'trial|start_utc|tz|marked_role' && before.header.length === 17,
     before.header.slice(13).join('|'));
  ok('a new lesson row is made for the schedule', before.rows.length > 0, String(before.rows.length));
  const b = before.rows[0];
  const edit = ctx.scheduleSave(Object.assign({ __role: 'admin' }, plan, { schedule_id: sid, time: '11:00' }));
  ok('the edit of the time went through', edit.ok === true && edit.updated === true, JSON.stringify(edit && edit.replaced));
  const a = rowsFor(sid).rows[0];
  ok('the lesson row took the new time', a[3] === '11:00', a[3]);
  ok('start_utc holds the new instant', a[14] !== b[14] && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(a[14]), b[14] + ' -> ' + a[14]);
  ok('start_utc reads back as the new local time', (function () {
    const d = new Date(a[14]);
    const t = new Intl.DateTimeFormat('en-GB', { timeZone: a[15] || 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    return t === '11:00';
  })(), a[14] + ' in ' + a[15]);
  ok('tz still holds the zone, not the instant', /Africa\//.test(a[15]) && a[15] === b[15], a[15]);
  ok('marked_role stayed empty', a[16] === '', JSON.stringify(a[16]));
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
