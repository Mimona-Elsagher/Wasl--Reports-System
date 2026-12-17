/**
 * Wasl Academy - the bridge between the app and the Google Sheet.
 *
 * Tabs it uses: Teacher, Student (the name lists) and Daily, Monthly
 * (the saved reports: التاريخ | المعلم | الطالب | التقرير).
 *
 * How to update it (once, whenever this file changes):
 *   1. Open the sheet > Extensions > Apps Script.
 *   2. Select everything in the editor, delete it, paste this whole file, save.
 *   3. Deploy > Manage deployments > the existing "Wasl lists" deployment >
 *      pencil (Edit) > Version: New version > Deploy.
 *      That keeps the same /exec URL, so the app needs no change.
 */

var SHEET_ID = '1IzDsDzX43tLz3dqsP8jl1cmuNWedZ6juCsKnWTZcUoU';
var TABS = { teacher: 'Teacher', student: 'Student', daily: 'Daily', monthly: 'Monthly' };
var HEADER = 'الاسم';
var REPORT_HEADERS = ['التاريخ', 'المعلم', 'الطالب', 'التقرير'];
var VERSION = 9;

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = p.action || 'list';
  try {
    if (action === 'find') {
      var kind = p.kind === 'monthly' ? 'monthly' : 'daily';
      return json({ ok: true, version: VERSION, kind: kind, reports: findReports(kind, p) });
    }
    if (action === 'list') {
      var k = p.kind === 'student' ? 'student' : 'teacher';
      return json({ ok: true, version: VERSION, kind: k, names: readNames(k) });
    }
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
  return json({ ok: true, version: VERSION, message: 'Wasl bridge is running' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = body.action || 'add';
    if (action === 'save') return json(saveReport(body));
    if (action === 'delete') return json(deleteReport(body));
    if (action === 'deleteName') return json(deleteName(body));
    if (action === 'checkPass') { checkPass(body.pass); return json({ ok: true, version: VERSION }); }
    if (action === 'checkRole') return json(checkRole(body));
    if (action === 'findAll') return json(findAllReports(body));
    if (action === 'findMany') return json(findManyReports(body));
    if (action === 'add' || action === 'addName') return json(addName(body));
    return json({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json({ ok: false, error: errText(err) });
  }
}

/* keeps the error code the page checks ("no-password", "wrong-password", ...) */
function errText(err) {
  if (err && err.message) return String(err.message);
  return String(err);
}

/* ---------------- names ---------------- */
function addName(body) {
  var kind = body.kind === 'student' ? 'student' : (body.kind === 'teacher' ? 'teacher' : '');
  if (!kind) throw new Error('missing kind');
  var name = cleanName(body.name);
  if (!name) throw new Error('missing name');
  checkStaff(body);
  if (name.length > 120) name = name.slice(0, 120);

  var sh = tab(kind);
  var last = sh.getLastRow();
  if (last === 0) {
    sh.getRange(1, 1).setValue(HEADER);
    last = 1;
  }
  if (last > 1) {
    var existing = sh.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i][0]).trim().toLowerCase() === name.toLowerCase()) {
        return { ok: true, kind: kind, name: name, duplicate: true, names: readNames(kind) };
      }
    }
  }
  sh.appendRow([name]);
  return { ok: true, kind: kind, name: name, names: readNames(kind) };
}

/* ---------------- saved reports ---------------- */
function saveReport(body) {
  var kind = body.kind === 'monthly' ? 'monthly' : 'daily';
  var date = normDate(body.date);
  var teacher = cleanName(body.teacher);
  var student = cleanName(body.student);
  var report = String(body.report || '');
  if (!date) throw new Error('missing date');
  if (!teacher) throw new Error('missing teacher');
  if (!student) throw new Error('missing student');
  if (!report) throw new Error('missing report');
  if (report.length > 45000) report = report.slice(0, 45000);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = reportTab(kind);
    var last = sh.getLastRow();
    var row = Number(body.row || 0) || 0;
    if (row && row > last) row = 0;
    if (!row && body.original) {
      row = findRow(sh, normDate(body.original.date), cleanName(body.original.teacher), cleanName(body.original.student));
    }
    if (!row) row = findRow(sh, date, teacher, student);
    if (row) {
      sh.getRange(row, 1, 1, 4).setValues([[date, teacher, student, report]]);
      return { ok: true, kind: kind, row: row, updated: true };
    }
    sh.appendRow([date, teacher, student, report]);
    return { ok: true, kind: kind, row: sh.getLastRow(), updated: false };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- delete password (kept in the sheet, never in the page) ---------------- */
var SETTINGS_TAB = 'Settings';
var PASSWORD_LABEL = 'Delete password';
var PASSWORD_CELL = 'B2';
var ADMIN_LABEL = 'Admin password';
var ADMIN_CELL = 'B3';
var STAFF_LABEL = 'Support & supervision password';
var STAFF_CELL = 'B4';

function settingsTab() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(SETTINGS_TAB);
  if (!sh) {
    sh = ss.insertSheet(SETTINGS_TAB);
    sh.getRange('A1').setValue('Setting');
    sh.getRange('B1').setValue('Value');
    sh.getRange('A2').setValue(PASSWORD_LABEL);
    sh.getRange('B2').setValue('');
    sh.getRange('A3').setValue(ADMIN_LABEL);
    sh.getRange('B3').setValue('');
    sh.getRange('A4').setValue(STAFF_LABEL);
    sh.getRange('B4').setValue('');
    sh.getRange('A1:B1').setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(1, 180);
    sh.setColumnWidth(2, 220);
  }
  return sh;
}

function cellPass(cell) {
  var sh = settingsTab();
  var v = sh.getRange(cell).getValue();
  return String(v === null || v === undefined ? '' : v).trim();
}

function deletePass() { return cellPass(PASSWORD_CELL); }
function adminPass() { return cellPass(ADMIN_CELL); }
function staffPass() { return cellPass(STAFF_CELL); }

function same(typed, real) {
  return !!real && String(typed === null || typed === undefined ? '' : typed) === real;
}

/* the three doors: delete password, admin password, support & supervision password */
function checkRole(body) {
  var role = String(body.role || '');
  var real = role === 'admin' ? adminPass() : (role === 'support' || role === 'supervision' ? staffPass() : '');
  if (role !== 'admin' && role !== 'support' && role !== 'supervision') throw new Error('unknown role');
  if (!real) throw new Error('no-password');
  if (!same(body.pass, real)) throw new Error('wrong-password');
  return { ok: true, version: VERSION, role: role };
}

/* admin signed in, or the staff password: may read admin views and manage names */
function checkStaff(body) {
  var typed = body.pass;
  if (same(typed, staffPass()) || same(typed, adminPass()) || same(typed, deletePass())) return true;
  if (!deletePass() && !adminPass() && !staffPass()) throw new Error('no-password');
  throw new Error('wrong-password');
}

/* deleting a report: the delete password, or an admin session */
function checkDelete(body) {
  if (same(body.pass, deletePass())) return true;
  if (String(body.role || '') === 'admin' && same(body.pass, adminPass())) return true;
  if (!deletePass() && !adminPass()) throw new Error('no-password');
  throw new Error('needs-delete-password');
}

function checkPass(pass) {
  var real = deletePass();
  if (!real) throw new Error('no-password');
  if (String(pass === null || pass === undefined ? '' : pass) !== real) throw new Error('wrong-password');
}

function deleteName(body) {
  var kind = body.kind === 'student' ? 'student' : (body.kind === 'teacher' ? 'teacher' : '');
  if (!kind) throw new Error('missing kind');
  var name = cleanName(body.name);
  if (!name) throw new Error('missing name');
  checkDelete(body);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = tab(kind);
    var last = sh.getLastRow();
    if (last < 2) throw new Error('name not found');
    var vals = sh.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (normText(vals[i][0]) === normText(name)) {
        sh.deleteRow(i + 2);
        return { ok: true, kind: kind, name: name, deleted: true, names: readNames(kind) };
      }
    }
    throw new Error('name not found');
  } finally {
    lock.releaseLock();
  }
}

function deleteReport(body) {
  var kind = body.kind === 'monthly' ? 'monthly' : 'daily';
  var row = Number(body.row || 0) || 0;
  var date = normDate(body.date);
  var teacher = cleanName(body.teacher);
  var student = cleanName(body.student);
  if (!row) throw new Error('missing row');
  if (!date || !teacher || !student) throw new Error('missing identity');
  checkDelete(body);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = reportTab(kind);
    var last = sh.getLastRow();
    if (row < 2 || row > last) throw new Error('row out of range');
    var vals = sh.getRange(row, 1, 1, 4).getValues()[0];
    var same = normDate(vals[0]) === date &&
               normText(vals[1]) === normText(teacher) &&
               normText(vals[2]) === normText(student);
    if (!same) throw new Error('row changed');
    sh.deleteRow(row);
    return { ok: true, kind: kind, row: row, deleted: true };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- admin views: password checked before any row comes back ---------------- */
function allReports(kind) {
  var sh = reportTab(kind);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, 4).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var date = normDate(vals[i][0]);
    var teacher = cleanName(vals[i][1]);
    var student = cleanName(vals[i][2]);
    var report = String(vals[i][3] === null || vals[i][3] === undefined ? '' : vals[i][3]);
    if (!date && !teacher && !student && !report) continue;
    out.push({ row: i + 2, date: date, teacher: teacher, student: student, report: report });
  }
  out.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.row - b.row;
  });
  return out;
}

function findAllReports(body) {
  var kind = body.kind === 'monthly' ? 'monthly' : 'daily';
  checkStaff(body);
  var rows = allReports(kind);
  return { ok: true, kind: kind, total: rows.length, reports: rows };
}

function findManyReports(body) {
  var kind = body.kind === 'monthly' ? 'monthly' : 'daily';
  checkStaff(body);
  var students = (body.students || []).map(normText).filter(function (v) { return !!v; });
  var teachers = (body.teachers || []).map(normText).filter(function (v) { return !!v; });
  if (!students.length && !teachers.length) throw new Error('no names');
  var rows = allReports(kind).filter(function (r) {
    return students.indexOf(normText(r.student)) > -1 || teachers.indexOf(normText(r.teacher)) > -1;
  });
  return { ok: true, kind: kind, total: rows.length, reports: rows };
}

function findReports(kind, p) {
  var sh = reportTab(kind);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, 4).getValues();
  var qs = normText(p.student), qt = normText(p.teacher), qd = normDate(p.date);
  var exS = String(p.exactStudent || '') === 'true' || p.exactStudent === true;
  var exT = String(p.exactTeacher || '') === 'true' || p.exactTeacher === true;
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    var d = normDate(r[0]), t = String(r[1] || '').trim(), s = String(r[2] || '').trim();
    var rep = String(r[3] || '');
    if (!s && !rep) continue;
    if (qs) {
      if (exS ? normText(s) !== qs : normText(s).indexOf(qs) < 0) continue;
    }
    if (qt) {
      if (exT ? normText(t) !== qt : normText(t).indexOf(qt) < 0) continue;
    }
    if (qd && d.indexOf(qd) !== 0 && qd.indexOf(d) !== 0) continue;
    out.push({ row: i + 2, date: d, teacher: t, student: s, report: rep });
  }
  out.sort(function (a, b) {
    if (a.date === b.date) return b.row - a.row;
    return a.date < b.date ? 1 : -1;
  });
  return out.slice(0, 200);
}

function findRow(sh, date, teacher, student) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var values = sh.getRange(2, 1, last - 1, 3).getValues();
  for (var i = 0; i < values.length; i++) {
    if (normDate(values[i][0]) === date &&
        normText(values[i][1]) === normText(teacher) &&
        normText(values[i][2]) === normText(student)) return i + 2;
  }
  return 0;
}

/* ---------------- tabs ---------------- */
function reportTab(kind) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var name = TABS[kind] || TABS.daily;
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    setupReportTab(sh);
  } else if (sh.getLastRow() === 0) {
    setupReportTab(sh);
  }
  return sh;
}

function setupReportTab(sh) {
  sh.getRange(1, 1, 1, 4).setValues([REPORT_HEADERS]);
  sh.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#f4ecdc');
  sh.setFrozenRows(1);
  sh.getRange('A:A').setNumberFormat('@');
  sh.setColumnWidth(1, 110);
  sh.setColumnWidth(2, 150);
  sh.setColumnWidth(3, 150);
  sh.setColumnWidth(4, 560);
  sh.getRange('D:D').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
}

function tab(kind) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var name = TABS[kind] || TABS.teacher;
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1).setValue(HEADER);
  }
  return sh;
}

function readNames(kind) {
  var sh = tab(kind);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, 1).getValues();
  var seen = {}, out = [];
  for (var i = 0; i < values.length; i++) {
    var n = String(values[i][0]).trim();
    if (!n) continue;
    var k = n.toLowerCase();
    if (seen[k]) continue;
    seen[k] = 1;
    out.push(n);
  }
  out.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
  return out;
}

/* ---------------- helpers ---------------- */
function cleanName(v) {
  return String(v === null || v === undefined ? '' : v).trim().replace(/\s+/g, ' ');
}

function normText(v) {
  return cleanName(v).toLowerCase();
}

function pad2(n) { return ('0' + n).slice(-2); }

function normDate(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]);
  var m2 = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m2) return m2[1] + '-' + pad2(m2[2]);
  return s;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
