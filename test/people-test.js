/* People tab: generated from Staff and the Teacher list. node test/people-test.js */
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
    Utilities: { getUuid: () => 'uuid-' + Math.random().toString(16).slice(2), formatDate: () => '2026-12-17 18:00:00' },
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
    ['support', 'Rabab', 'نعم', '2026-12-01'],
    ['support', 'Old Person', 'لا', '2026-12-01'],
    ['supervision', 'Vis1', 'نعم', '2026-12-01']
  ]);
  const teacher = makeSheet('Teacher', [['الاسم'], ['Aziza Elnelly'], ['Menna Nour'], ['Hagar AbdulMoneam']]);
  const student = makeSheet('Student', [['الاسم'], ['Haroun Alqirsh']]);
  return { ctx: boot({ Settings: settings, Staff: staff, Teacher: teacher, Student: student }), staff, teacher };
}

{
  const { ctx } = fixture();
  const admin = { __role: 'admin' };
  const list = ctx.peopleList(admin);
  const names = list.people.map(p => p.role + ':' + p.name).sort();
  ok('every active staff member is in People', names.indexOf('admin:Mimona Elsagher') > -1 && names.indexOf('support:Rabab') > -1 && names.indexOf('supervision:Vis1') > -1, names.join(', '));
  ok('a switched-off staff member is not', names.join(',').indexOf('Old Person') < 0);
  ok('teachers come from the Teacher list', list.people.filter(p => p.role === 'teacher').length === 3);
  ok('teachers are marked as teaching', list.people.filter(p => p.role === 'teacher').every(p => p.teaches === true));
  ok('staff are not marked as teaching', list.people.filter(p => p.role !== 'teacher').every(p => p.teaches === false));
  ok('every person has an id', list.people.every(p => /^p[0-9a-f]{8}$/.test(p.person_id)));

  /* ids do not move when the tab is rebuilt */
  const before = {};
  list.people.forEach(p => { before[p.role + '|' + p.name] = p.person_id; });
  const again = ctx.peopleRefresh(admin).people;
  const after = {};
  again.forEach(p => { after[p.role + '|' + p.name] = p.person_id; });
  ok('rebuilding keeps every id', JSON.stringify(before) === JSON.stringify(after));

  /* a new teacher appears on the next build, with a new id */
  ctx.addName({ __role: 'admin', kind: 'teacher', name: 'New Teacher' });
  const grown = ctx.peopleRefresh(admin).people;
  const nt = grown.filter(p => p.name === 'New Teacher')[0];
  ok('a new teacher is picked up', !!nt && nt.role === 'teacher' && nt.teaches === true);
  ok('the old ids still hold', grown.filter(p => p.name === 'Menna Nour')[0].person_id === before['teacher|Menna Nour']);

  /* a teacher who leaves the list leaves People */
  ctx.deleteName({ __role: 'admin', kind: 'teacher', name: 'New Teacher' });
  ok('a removed teacher is gone', ctx.peopleRefresh(admin).people.filter(p => p.name === 'New Teacher').length === 0);

  /* only staff may read it */
  ok('a teacher token cannot read People', err(() => ctx.peopleList({ __role: 'teacher' })) === 'not-admin');
  ok('a student token cannot read People', err(() => ctx.peopleList({ __role: 'student' })) === 'not-admin');
  ok('support may read People', ctx.peopleList({ __role: 'support' }).people.length > 0);
  ok('only administration may force a rebuild', err(() => ctx.peopleRefresh({ __role: 'support' })) === 'not-admin');

  /* the picker list is teachers only */
  const tp = ctx.teacherPeople({ __role: 'support' }).people;
  ok('the teacher picker holds teachers only', tp.length === 3 && tp.every(p => p.role === 'teacher' && p.teaches === true));

  /* nothing in the payload leaks a password */
  const dump = JSON.stringify(list) + JSON.stringify(tp);
  ok('no password in the People payload', dump.indexOf('adminpass1') < 0 && dump.indexOf('supportpass1') < 0);
}

/* the date a student started, and who may edit and delete a user */
{
  const { ctx } = fixture();
  const A = { __role: 'admin' };
  const S = { __role: 'support' };

  const made = ctx.addName({ __role: 'support', kind: 'student', name: 'Salem', zone: 'Africa/Cairo', age: 11, since: '2026-07-01' });
  ok('a student saves with the date he started', made.ok === true && made.since === '2026-07-01', JSON.stringify(made && made.since));
  const header = ctx.personTab('student').getRange(1, 1, 1, 5).getDisplayValues()[0];
  ok('the date is the last column of the Student tab', header.join('|') === 'الاسم|المنطقة|العمر|اللغة|بدأ من', header.join('|'));
  const salem = ctx.zoneList(A).places.filter(x => x.name === 'Salem')[0];
  ok('it comes back with the rest of his facts', !!salem && salem.since === '2026-07-01', salem && salem.since);

  /* a student whose date she does not know still saves and still edits */
  const noDate = ctx.addName({ __role: 'support', kind: 'student', name: 'Bilal' });
  ok('a student saves with no date at all', noDate.ok === true && noDate.since === '');
  ok('and the cell stays empty, never an invented date',
     (ctx.zoneList(A).places.filter(x => x.name === 'Bilal')[0] || {}).since === '');
  ok('support edits that student with the date left empty',
     ctx.zoneSet({ __role: 'support', name: 'Bilal', role: 'student', zone: 'Africa/Cairo', age: 9, lang: 'ar', since: '' }).ok === true);
  ok('support sets the date later',
     ctx.zoneSet({ __role: 'support', name: 'Bilal', role: 'student', since: '2026-07-01' }).ok === true &&
     (ctx.zoneList(A).places.filter(x => x.name === 'Bilal')[0] || {}).since === '2026-07-01');
  ok('support clears it again',
     ctx.zoneSet({ __role: 'support', name: 'Bilal', role: 'student', since: '' }).ok === true &&
     (ctx.zoneList(A).places.filter(x => x.name === 'Bilal')[0] || {}).since === '');
  ok('a date that is not a date is refused',
     err(() => ctx.zoneSet({ __role: 'admin', name: 'Bilal', role: 'student', since: '01/07/2026' })) === 'bad since date');

  const tsh = ctx.personTab('teacher');
  const teacherHead = tsh.getRange(1, 1, 1, tsh.getLastColumn()).getDisplayValues()[0];
  ok('the Teacher tab gets no start-date column', teacherHead.indexOf('بدأ من') === -1, teacherHead.join('|'));
  ok('its own fields keep their places', teacherHead.slice(0, 5).join('|') === 'الاسم|المنطقة|العمر|اللغة|رابط الزوم', teacherHead.slice(0, 5).join('|'));

  /* support edits every field of a student, the name included */
  ok('support renames a student', ctx.renameName({ __role: 'support', kind: 'student', from: 'Salem', to: 'Salem Ali' }).ok === true);
  ok('the renamed student is the one in the list', ctx.zoneList(A).places.some(x => x.name === 'Salem Ali'));

  /* deleting a user of any kind is administration's alone */
  ok('support cannot delete a student', err(() => ctx.deleteName({ __role: 'support', kind: 'student', name: 'Salem Ali' })) === 'only-admin-deletes');
  ok('support cannot delete a teacher', err(() => ctx.deleteName({ __role: 'support', kind: 'teacher', name: 'Menna Nour' })) === 'only-admin-deletes');
  ok('supervision cannot delete either', err(() => ctx.deleteName({ __role: 'supervision', kind: 'teacher', name: 'Menna Nour' })) === 'only-admin-deletes');
  ok('nothing was removed by the refusals',
     ctx.zoneList(A).places.some(x => x.name === 'Salem Ali') &&
     ctx.zoneList(A).places.some(x => x.name === 'Menna Nour' && x.role === 'teacher'));
  ok('administration deletes a student', ctx.deleteName({ __role: 'admin', kind: 'student', name: 'Salem Ali' }).ok === true);
  ok('administration deletes a teacher', ctx.deleteName({ __role: 'admin', kind: 'teacher', name: 'Menna Nour' }).ok === true);
  ok('and both are gone',
     !ctx.zoneList(A).places.some(x => x.name === 'Salem Ali') &&
     !ctx.zoneList(A).places.some(x => x.name === 'Menna Nour' && x.role === 'teacher'));
}

/* deleting a staff account: administration only, never the last administration */
{
  const { ctx } = fixture();
  const A = { __role: 'admin' };
  const S = { __role: 'support' };
  const rows = () => ctx.publicStaff();
  const rowOf = (name) => (rows().filter(x => x.name === name)[0] || {}).row;

  const supRow = rowOf('Rabab');
  ok('the support account is there to begin with', !!supRow, String(supRow));
  ok('support cannot delete a staff account',
     err(() => ctx.staffDelete(Object.assign({}, S, { row: supRow }))) === 'only-admin-deletes');
  ok('supervision cannot delete a staff account',
     err(() => ctx.staffDelete({ __role: 'supervision', row: supRow })) === 'only-admin-deletes');
  ok('the refusal left the account in place', !!rowOf('Rabab'));

  /* the last administration account is never removed */
  const adminRow = rowOf('Mimona Elsagher');
  ok('the last administration account cannot be deleted',
     err(() => ctx.staffDelete({ __role: 'admin', row: adminRow })) === 'last-admin');
  ok('and it is still there', !!rowOf('Mimona Elsagher'));

  /* with a second administration account, one of them can go */
  ctx.staffSave({ __role: 'admin', role: 'admin', name: 'Second Admin', active: true });
  const secondRow = rowOf('Second Admin');
  ok('a second administration account was added', !!secondRow);
  ok('administration deletes that second account',
     ctx.staffDelete({ __role: 'admin', row: secondRow }).ok === true && !rowOf('Second Admin'));

  /* deleting an account leaves the work recorded under that name alone */
  const staffBefore = rows().length;
  const teachersBefore = ctx.readNames('teacher').join('|');
  const studentsBefore = ctx.readNames('student').join('|');
  ok('administration deletes the support account',
     ctx.staffDelete({ __role: 'admin', row: supRow }).ok === true && !rowOf('Rabab'));
  ok('exactly one account went', rows().length === staffBefore - 1, rows().length + ' vs ' + staffBefore);
  ok('the teacher and student lists are untouched by a staff delete',
     ctx.readNames('teacher').join('|') === teachersBefore && ctx.readNames('student').join('|') === studentsBefore);
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
