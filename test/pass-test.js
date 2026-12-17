/* Settings page / one-password-per-person tests, run against an in-memory sheet.
   node test/pass-test.js */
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
        setBackground: () => range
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

/* ================= main flow ================= */
{
  const { ctx, staff } = setup('adminpass1', 'supportpass1');
  ctx.staffTab();
  ok('headers grow to six columns', staff.getRange(1, 1, 1, 6).getDisplayValues()[0].join('|').indexOf('كلمة المرور') > -1);

  /* sign-in before anybody has their own password */
  const a = ctx.staffLogin({ action: 'login', role: 'admin', name: 'Head', pass: 'adminpass1' });
  ok('admin signs in with the role password', !!a.token && a.own === false);
  const s = ctx.staffLogin({ action: 'login', role: 'support', name: 'رباب', pass: 'supportpass1' });
  ok('support signs in with the shared password', !!s.token && s.own === false);
  const adminTok = ctx.saveToken('Head', 'admin');
  const supTok = ctx.saveToken('رباب', 'support');
  const teacherTok = ctx.saveToken('A teacher', 'teacher');

  /* who may open the Settings page */
  const list = ctx.passList({ __role: 'admin' });
  ok('admin passList returns three people and no passwords',
    list.staff.length === 3 && list.staff.every(x => x.hasPass === false) && list.staff.every(x => !('pass' in x)));
  ok('passList shows only whether a role password is set',
    JSON.stringify(list.rolePass) === JSON.stringify({ admin: true, staff: true }));
  ok('support cannot list passwords', err(() => ctx.passList({ __role: 'support' })) === 'not-admin');
  ok('supervision cannot list passwords', err(() => ctx.passList({ __role: 'supervision' })) === 'not-admin');
  ok('a teacher cannot list passwords', err(() => ctx.passList({ __role: 'teacher' })) === 'not-admin');
  ok('support cannot set a personal password',
    err(() => ctx.passSetName({ __role: 'support', role: 'support', name: 'رباب', newPass: 'rabab123' })) === 'not-admin');
  ok('support cannot change a role password',
    err(() => ctx.passSetRole({ __role: 'support', which: 'staff', newPass: 'hacked123' })) === 'not-admin');
  ok('a teacher cannot set a personal password',
    err(() => ctx.passSetName({ __role: 'teacher', role: 'support', name: 'رباب', newPass: 'rabab123' })) === 'not-admin');

  /* give رباب her own password */
  const set = ctx.passSetName({ __role: 'admin', role: 'support', name: 'رباب', newPass: 'rabab123' });
  ok('admin sets رباب her own password', set.ok && set.staff.filter(x => x.name === 'رباب')[0].hasPass === true);
  ok('the new password is in the sheet, fifth column',
    staff.getRange(3, 5).getDisplayValue() === 'rabab123' && staff.getRange(3, 6).getDisplayValue() !== '');

  /* her own password replaces the shared one for her only */
  ok('رباب with the shared password is refused now',
    err(() => ctx.staffLogin({ role: 'support', name: 'رباب', pass: 'supportpass1' })) === 'wrong-password');
  const own = ctx.staffLogin({ role: 'support', name: 'رباب', pass: 'rabab123' });
  ok('رباب with her own password signs in', !!own.token && own.own === true);
  const vis = ctx.staffLogin({ role: 'supervision', name: 'Vis1', pass: 'supportpass1' });
  ok('Vis1 still uses the shared password', !!vis.token && vis.own === false);

  /* the shared password changing must not touch a person who has their own */
  ctx.passSetRole({ __role: 'admin', which: 'staff', newPass: 'newshared1' });
  ok('Vis1 with the old shared password is refused', err(() => ctx.staffLogin({ role: 'supervision', name: 'Vis1', pass: 'supportpass1' })) === 'wrong-password');
  ok('Vis1 with the new shared password signs in', !!ctx.staffLogin({ role: 'supervision', name: 'Vis1', pass: 'newshared1' }).token);
  ok('رباب is untouched by the shared password change', !!ctx.staffLogin({ role: 'support', name: 'رباب', pass: 'rabab123' }).token);

  /* the two must not collide */
  ok('the same personal password on a second name is refused',
    err(() => ctx.passSetName({ __role: 'admin', role: 'supervision', name: 'Vis1', newPass: 'rabab123' })) === 'duplicate-password');
  ok('a personal password equal to a role password is refused',
    err(() => ctx.passSetName({ __role: 'admin', role: 'supervision', name: 'Vis1', newPass: 'newshared1' })) === 'duplicate-password');
  ok('a role password equal to somebody personal password is refused',
    err(() => ctx.passSetRole({ __role: 'admin', which: 'admin', newPass: 'rabab123' })) === 'duplicate-password');
  ok('an empty password is refused', err(() => ctx.passSetName({ __role: 'admin', role: 'supervision', name: 'Vis1', newPass: '  ' })) === 'missing password');
  ok('a three letter password is refused', err(() => ctx.passSetName({ __role: 'admin', role: 'supervision', name: 'Vis1', newPass: 'abc' })) === 'short password');
  ok('an unknown name is refused', err(() => ctx.passSetName({ __role: 'admin', role: 'supervision', name: 'Nobody', newPass: 'abcd1234' })) === 'staff not found');

  /* clearing puts her back on the shared password */
  const cleared = ctx.passClearName({ __role: 'admin', role: 'support', name: 'رباب' });
  ok('clearing the personal password works', cleared.ok && cleared.staff.filter(x => x.name === 'رباب')[0].hasPass === false);
  ok('her old personal password stops working', err(() => ctx.staffLogin({ role: 'support', name: 'رباب', pass: 'rabab123' })) === 'wrong-password');
  ok('she is back on the shared password', !!ctx.staffLogin({ role: 'support', name: 'رباب', pass: 'newshared1' }).token);

  /* a renamed person keeps their password */
  ctx.passSetName({ __role: 'admin', role: 'supervision', name: 'Vis1', newPass: 'visitor123' });
  ctx.staffSave({ __role: 'admin', row: 4, role: 'supervision', name: 'Vis2', active: true });
  ok('a rename keeps the personal password', !!ctx.staffLogin({ role: 'supervision', name: 'Vis2', pass: 'visitor123' }).token);

  /* the sheet never leaks a password through the lists the pages read */
  const pub = JSON.stringify(ctx.publicStaff());
  ok('publicStaff carries no password', pub.indexOf('rabab123') < 0 && pub.indexOf('visitor123') < 0);
  const listed = JSON.stringify(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'staffList', token: adminTok.token }) } }).getContent());
  ok('staffList carries no password', listed.indexOf('visitor123') < 0 && listed.indexOf('newshared1') < 0);
  ok('passList carries no password', JSON.stringify(ctx.passList({ __role: 'admin' })).indexOf('visitor123') < 0);
  ok('a token from a support session is refused at passList',
    JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'passList', token: supTok.token }) } }).getContent()).error === 'not-admin');
  ok('a teacher token is refused at passSetName',
    JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'passSetName', token: teacherTok.token, role: 'support', name: 'رباب', newPass: 'abc12345' }) } }).getContent()).error === 'not-admin');
}

/* ================= lockout guard ================= */
{
  const { ctx } = setup('', 'supportpass1');
  ctx.passSetName({ __role: 'admin', role: 'admin', name: 'Head', newPass: 'head1234' });
  ok('the only admin personal password cannot be cleared while no admin role password is set',
    err(() => ctx.passClearName({ __role: 'admin', row: 2 })) === 'last-admin-password');
  ctx.passSetRole({ __role: 'admin', which: 'admin', newPass: 'adminpass1' });
  ok('once an admin role password exists the personal one can be cleared',
    ctx.passClearName({ __role: 'admin', row: 2 }).ok === true);
  ok('the admin role password still opens the app', !!ctx.staffLogin({ role: 'admin', name: 'Head', pass: 'adminpass1' }).token);
}

/* ================= a role with no password at all ================= */
{
  const { ctx } = setup('', '');
  ok('no role password and no personal password gives no-password',
    err(() => ctx.staffLogin({ role: 'support', name: 'رباب', pass: 'anything' })) === 'no-password');
  ok('a role that has named people but no password refuses everybody',
    err(() => ctx.checkStaff({ role: 'supervision', pass: 'delpass1' })) === 'wrong-password');
  ok('the same role opens once an admin gives one of them a password', (function () {
    const admin = ctx.saveToken('Head', 'admin');
    ctx.passSetName({ __role: 'admin', role: 'supervision', name: 'Vis1', newPass: 'vis1234' });
    return !!ctx.staffLogin({ role: 'supervision', name: 'Vis1', pass: 'vis1234' }).token;
  })());
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
