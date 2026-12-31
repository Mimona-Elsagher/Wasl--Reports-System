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
var REPORT_HEADERS = ['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id'];
var ADDED_HEADER = 'وقت الإضافة';
var STATE_HEADER = 'الولاية / المحافظة';
var VERSION = 111;

/* ---------------- three files instead of one ---------------- */
/* The names, the reports and the settings can each live in their own spreadsheet.
   Until the split runs they all point at the original file, so nothing changes. */
var SPLIT_PROP = 'wasl_split_v1';
/* the two files the first attempt made before it stopped: a retry reuses them
   rather than leaving more copies in her Drive */
var KNOWN_HALF_FILES = {
  reports: '1KMAniRoth3lb_mk0vh8ulaEVSEMFh9ZyjkqGr129_NI',
  settings: '1WfgvvO_w2eXOxOaueTRnvKV0xhg6faaBcMcfeKblTho'
};
var SPLIT_AUTO_PROP = 'wasl_split_auto';
/* the schedules and the lessons get two files of their own, kept apart from the settings */
var SPLIT2_PROP = 'wasl_split2_v1';

function props() { return PropertiesService.getScriptProperties(); }

/* The four books, named outright. They used to be read from a script property, and when that
   property was not there the code quietly fell back to the names book - which is how the teacher
   password came back empty and how rates were written into the wrong spreadsheet. A constant
   cannot go missing. */
var NAMES_SHEET_ID = '1IzDsDzX43tLz3dqsP8jl1cmuNWedZ6juCsKnWTZcUoU';
var REPORTS_SHEET_ID = '1KMAniRoth3lb_mk0vh8ulaEVSEMFh9ZyjkqGr129_NI';
var SETTINGS_SHEET_ID = '1WfgvvO_w2eXOxOaueTRnvKV0xhg6faaBcMcfeKblTho';
var SCHEDULES_SHEET_ID = '13ai1ku8CUUMZhexZ-FlrTnwPH3T3Tl_W0SvoRkM1gxY';
var LESSONS_SHEET_ID = '1T3Y0fE1FjYt02ZR8z4SBLuf2itBXW5dKIkKq_03L0QU';

function fileIds() {
  return { names: NAMES_SHEET_ID, reports: REPORTS_SHEET_ID, settings: SETTINGS_SHEET_ID, split: true };
}
function fileIds2() {
  return { schedules: SCHEDULES_SHEET_ID, lessons: LESSONS_SHEET_ID, split: true };
}
function openSchedulesBook() { return SpreadsheetApp.openById(fileIds2().schedules); }
function openLessonsBook() { return SpreadsheetApp.openById(fileIds2().lessons); }

function openNames() { return SpreadsheetApp.openById(fileIds().names); }
function openReports() { return SpreadsheetApp.openById(fileIds().reports); }
function openSettings() { return SpreadsheetApp.openById(fileIds().settings); }

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = p.action || 'list';
  if (action === 'status') return json(statusReport());
  if (action === 'ping') return json({ ok: true, version: VERSION, message: 'Wasl bridge is running' });
  if (action === 'staffNames') return json(staffNames(p.role));
  if (action === 'suggest') return json(suggestNames(p));
  try {
    var who = requireToken(null, p);
    ensureSplit();
    if (action === 'find') {
      var kind = p.kind === 'monthly' ? 'monthly' : 'daily';
      return json({ ok: true, version: VERSION, kind: kind, reports: findReports(kind, p, who) });
    }
    if (action === 'list') {
      var k = p.kind === 'student' ? 'student' : 'teacher';
      var listRole = String((who && who.role) || '');
      var listMe = cleanName(who && who.name);
      var names = readNames(k);
      /* Her rule: the pickers carry only the names the signed-in person is entitled to.
         A teacher sees the students he actually teaches; a student sees the teachers he
         actually has. Administration and support keep the whole list. */
      if (listRole === 'teacher') {
        names = (k === 'student') ? namesLinked_('teacher', listMe) : (listMe ? [listMe] : []);
      } else if (listRole === 'student') {
        names = (k === 'teacher') ? namesLinked_('student', listMe) : (listMe ? [listMe] : []);
      }
      return json({ ok: true, version: VERSION, kind: k, names: names });
    }
  } catch (err) {
    var code = errText(err);
    if (code === 'unauthorized') return json({ ok: false, error: 'unauthorized', version: VERSION, health: healthLine() });
    return json({ ok: false, error: code });
  }
  return json({ ok: true, version: VERSION, message: 'Wasl bridge is running' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = body.action || 'add';
    if (action === 'login') return json(staffLogin(body));
    if (action === 'teacherLogin') return json(teacherLogin(body));
    if (action === 'studentLogin') return json(studentLogin(body));
    if (action === 'teacherPassSet') return json(teacherPassSet(body));
    if (action === 'checkRole') return json(checkRole(body));
    requireToken(body, null);
    ensureSplit();
    if (action === 'accountUnlock') return json(accountUnlock(body));
    if (action === 'save') {
      try {
        return json(saveReport(body));
      } catch (errSave) {
        try { props().setProperty('wasl_save_error', String(errSave && errSave.message ? errSave.message : errSave).slice(0, 300)); } catch (e) {}
        throw errSave;
      }
    }
    if (action === 'delete') return json(deleteReport(body));
    if (action === 'deleteName') return json(deleteName(body));
    if (action === 'renameName') return json(renameName(body));
    if (action === 'checkPass') { checkPass(body.pass); return json({ ok: true, version: VERSION }); }
    if (action === 'findAll') return json(findAllReports(body));
    if (action === 'findMany') return json(findManyReports(body));
    if (action === 'recent') return json(recentAdditions(body));
    if (action === 'staffLogin') return json(staffLogin(body));
    if (action === 'teacherEmailSet') return json(teacherEmailSet(body));
    if (action === 'studentEmailSet') return json(studentEmailSet(body));
    if (action === 'studentAccounts') return json({ ok: true, version: VERSION, students: readStudentRows() });
    if (action === 'teacherStartPassSet') return json(teacherStartPassSet(body));
    if (action === 'secretList') return json(secretList(body));
    if (action === 'secretSet') return json(secretSet(body));
    if (action === 'deviceRegister') return json(deviceRegister(body));
    if (action === 'deviceState') return json(deviceState(body));
    if (action === 'deviceList') return json(deviceList(body));
    if (action === 'deviceDecide') return json(deviceDecide(body));
    if (action === 'deviceRemove') return json(deviceRemove(body));
    if (action === 'deviceForget') return json(deviceForget(body));
    if (action === 'pushInfo') return json(pushInfo(body));
    if (action === 'pushTest') return json(pushTest(body));
    if (action === 'teacherStartPass') return json({ ok: true, version: VERSION, has_start: !!startTeacherPass() });
    if (action === 'teacherAccounts') return json({ ok: true, version: VERSION, teachers: readTeacherRows().map(function (r) {
      return { name: r.name, email: r.email, must: r.must, has_pass: !!r.pass, updated: r.updated };
    }) });
    if (action === 'staffSave') return json(staffSave(body));
    if (action === 'staffDelete') return json(staffDelete(body));
    if (action === 'split2') {
      var r = requireStaff(body);
      if (r !== 'admin') throw new Error('not-admin');
      return json(doSplit2());
    }
    if (action === 'lessonList') return json(lessonList(body));
    if (action === 'lessonAdd') return json(lessonAdd(body));
    if (action === 'zoneSet') return json(zoneSet(body));
    if (action === 'zoneList') return json(zoneList(body));
    if (action === 'rateSet') return json(rateSet(body));
    if (action === 'rateList') return json(rateList(body));
    if (action === 'feeSet') return json(feeSet(body));
    if (action === 'feeList') return json(feeList(body));
    if (action === 'feesDue') return json(feesDue(body));
    if (action === 'receipt') return json(receipt(body));
    if (action === 'deductionSet') return json(deductionSet(body));
    if (action === 'deductionUpdate') return json(deductionUpdate(body));
    if (action === 'deductionDelete') return json(deductionDelete(body));
    if (action === 'feePaidList') return json(feePaidList(body));
    if (action === 'feePay') return json(feePay(body));
    if (action === 'deductionList') return json(deductionList(body));
    if (action === 'settleSet') return json(settleSet(body));
    if (action === 'settleList') return json(settleList(body));
    if (action === 'receiptNames') return json(receiptNames(body));
    if (action === 'noticeSend') return json(noticeSend(body));
    if (action === 'noticeList') return json(noticeList(body));
    if (action === 'earnings') return json(earnings(body));
    if (action === 'lessonMark') return json(lessonMark(body));
    if (action === 'lessonEdit') return json(lessonEdit(body));
    if (action === 'lessonDelete') return json(lessonDelete(body));
    if (action === 'lessonSummary') return json(lessonSummary(body));
    if (action === 'generateLessons') return json(generateLessons(body));
    if (action === 'scheduleList') return json(scheduleList(body));
    if (action === 'myStudents') return json(myStudents(body));
    if (action === 'lessonGet') return json(lessonGet(body));
    if (action === 'scheduleSave') return json(scheduleSave(body));
    if (action === 'scheduleStop') return json(scheduleStop(body));
    if (action === 'scheduleDeleteLessons') return json(scheduleDeleteLessons(body));
    if (action === 'peopleList') return json(peopleList(body));
    if (action === 'peopleRefresh') return json(peopleRefresh(body));
    if (action === 'teacherPeople') return json(teacherPeople(body));
    if (action === 'passList') return json(passList(body));
    if (action === 'passSetName') return json(passSetName(body));
    if (action === 'passClearName') return json(passClearName(body));
    if (action === 'passSetRole') return json(passSetRole(body));
    if (action === 'staffList') {
      /* administration sees everybody; support and supervision see everyone but the
         administration list, and can change nothing */
      if (body.__role !== 'admin' && body.__role !== 'support' && body.__role !== 'supervision') checkAdmin(body);
      var all = publicStaff();
      if (body.__role !== 'admin') all = all.filter(function (x) { return x.role !== 'admin'; });
      return json({ ok: true, version: VERSION, staff: all });
    }
    if (action === 'add' || action === 'addName') return json(addName(body));
    return json({ ok: false, error: 'unknown action' });
  } catch (err) {
    var code = errText(err);
    if (code === 'unauthorized') return json({ ok: false, error: 'unauthorized', version: VERSION, health: healthLine() });
    return json({ ok: false, error: code });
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
  requireNameEditor(body);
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
      /* one rule everywhere: trim, collapse repeated spaces, ignore case */
      if (normText(existing[i][0]) === normText(name)) throw new Error('duplicate-name');
    }
  }
  /* the row carries the place beside the name when the page picked one */
  var zone = String(body.zone || '').trim();
  var age = (body.age === undefined || body.age === null || body.age === '') ? '' : Number(body.age);
  var lang = String(body.lang || '').trim().toLowerCase();
  if (lang && LANGS.indexOf(lang) < 0) lang = '';
  var goodZone = zone && /^[A-Za-z]+\/[A-Za-z_]+$|^UTC$/.test(zone) && isKnownZone(zone);
  var since = String(body.since || '').trim();
  var goodSince = (kind === 'student' && /^\d{4}-\d{2}-\d{2}$/.test(since)) ? since : '';
  var zoom = cleanZoom(body.zoom);
  var zoneLabel = String(body.zone_label || '').trim().slice(0, 60);
  if (goodZone || (age !== '' && age >= 0 && age <= 120) || lang || goodSince || zoom || zoneLabel) {
    personTab(kind);
    var row = [name, goodZone ? zone : '', (age !== '' && age >= 0 && age <= 120) ? age : '',
               lang ? (lang === 'en' ? 'إنجليزي' : 'عربي') : ''];
    if (kind === 'student') row.push(goodSince);
    /* the person's own room is the last column of the tab */
    row.push(zoom);
    row.push(zoneLabel);
    sh.appendRow(row);
  } else {
    sh.appendRow([name]);
  }
  var stateWanted = String(body.state || '').trim().slice(0, 80);
  if (stateWanted) {
    var stateCol = kind === 'student' ? 9 : 11;
    sh.getRange(sh.getLastRow(), stateCol).setNumberFormat('@');
    sh.getRange(sh.getLastRow(), stateCol).setValue(stateWanted);
  }
  return { ok: true, kind: kind, name: name, zone: goodZone ? zone : '', age: age, lang: lang || '',
           since: goodSince, zoom: zoom, names: readNames(kind) };
  /* the People tab is generated from these lists, so it is rebuilt with them */
  try { ensurePeople(); } catch (e) {}
}

/* renaming a student or teacher: administration only, the same duplicate rule.
   It changes the list and nothing else: saved reports keep the name they were saved with. */
function renameName(body) {
  var kind = body.kind === 'student' ? 'student' : (body.kind === 'teacher' ? 'teacher' : '');
  if (!kind) throw new Error('missing kind');
  var from = cleanName(body.from);
  var to = cleanName(body.to);
  if (!from || !to) throw new Error('missing name');
  if (to.length > 120) to = to.slice(0, 120);
  /* support edits every field of a student and of a teacher, the name included */
  checkTeacherEdit(body);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = tab(kind);
    var last = sh.getLastRow();
    if (last < 2) throw new Error('name not found');
    var vals = sh.getRange(2, 1, last - 1, 1).getValues();
    var row = 0;
    for (var i = 0; i < vals.length; i++) {
      if (normText(vals[i][0]) === normText(from)) { row = i + 2; break; }
    }
    if (!row) throw new Error('name not found');
    for (var j = 0; j < vals.length; j++) {
      if (j + 2 === row) continue;
      if (normText(vals[j][0]) === normText(to)) throw new Error('duplicate-name');
    }
    sh.getRange(row, 1).setValue(to);
    /* the list only: reports already saved keep the name they were saved with */
    return { ok: true, version: VERSION, kind: kind, name: to, names: readNames(kind) };
  } finally {
    lock.releaseLock();
  }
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
  /* Her rule: a teacher writes and corrects his own reports only. The token decides the teacher
     on a save, and a save that names anyone else is refused here, before anything is written.
     A student never writes a report at all. */
  var saveRole = String((body && body.__role) || '');
  var saveMe = cleanName(body && body.__staff);
  if (saveRole === 'student') throw new Error('not-admin');
  if (saveRole === 'teacher') {
    if (!saveMe) throw new Error('not-admin');
    if (teacher && normText(teacher) !== normText(saveMe)) throw new Error('not-your-report');
    teacher = saveMe;
  }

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
    /* a teacher may only write into a row that is his own */
    if (row && saveRole === 'teacher') {
      var rowTeacher = cleanName(sh.getRange(row, 2).getDisplayValue());
      if (normText(rowTeacher) !== normText(saveMe)) throw new Error('not-your-report');
    }
    if (row) {
      /* an edit keeps the time the report was first added. A row that has no time
         yet (it was saved before the column existed) gets one now, so it can show
         up in the bell instead of staying blank for ever. */
      sh.getRange(row, 1, 1, 4).setValues([[date, teacher, student, report]]);
      var who = actorName(body);
      if (who) sh.getRange(row, 6).setValue(who);
      if (body.lesson_id) { sh.getRange(row, 7).setNumberFormat('@'); sh.getRange(row, 7).setValue(String(body.lesson_id)); }
      var had = String(sh.getRange(row, 5).getDisplayValue() || '').trim();
      if (!had) {
        sh.getRange(row, 5).setNumberFormat('@');
        sh.getRange(row, 5).setValue(nowStamp());
      }
      stampLateReport_(body.lesson_id);
      return { ok: true, kind: kind, row: row, updated: true, addedAt: String(sh.getRange(row, 5).getDisplayValue() || '') };
    }
    sh.appendRow([date, teacher, student, report, nowStamp(), actorName(body), String(body.lesson_id || '')]);
    var addedRow = sh.getLastRow();
    sh.getRange(addedRow, 5).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    stampLateReport_(body.lesson_id);
    return { ok: true, kind: kind, row: addedRow, updated: false, addedAt: nowStamp(), lesson_id: String(body.lesson_id || '') };
  } finally {
    lock.releaseLock();
  }
}

/* who made this change: resolved from the password when it belongs to a named
   staff member, otherwise the name the app sent from its own session */
function actorName(body) {
  if (body && body.__staff) return cleanName(body.__staff);
  var who = staffByPass(body && body.pass);
  if (who) return who.name;
  return cleanName(body && body.actor);
}

/* ---------------- delete password (kept in the sheet, never in the page) ---------------- */
var SETTINGS_TAB = 'Settings';
var PASSWORD_LABEL = 'Delete password';
var PASSWORD_CELL = 'B2';
var ADMIN_LABEL = 'Admin password';
var ADMIN_CELL = 'B3';
var STAFF_LABEL = 'Support & supervision password';
var STAFF_CELL = 'B4';
/* the accounting section's own door: support holds the money screens only while the
   accounting manager's password has been typed on this phone, never by default */
var ACC_LABEL = 'Accounting password';
var ACC_CELL = 'B5';

function settingsTab() {
  var ss = openSettings();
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
    sh.getRange('A5').setValue(ACC_LABEL);
    sh.getRange('B5').setValue('');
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
function accPass() { return cellPass(ACC_CELL); }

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
  var made = saveToken(cleanName(body.name), role);
  return { ok: true, version: VERSION, role: role, name: made.name, token: made.token, exp: made.exp };
}

/* ---------------- named staff accounts ---------------- */
/* Staff tab in the settings file:
   role | name | active | added | own password | password changed at
   A person with their own password signs in with that one; everybody else in the
   role keeps using the role's shared password from the Settings tab. */
var STAFF_TAB = 'Staff';
var STAFF_HEADERS = ['الدور', 'الاسم', 'مفعّل', 'أضيف في', 'كلمة المرور', 'كلمة المرور محدثة في'];
var STAFF_ROLES = ['admin', 'support', 'supervision'];
var STAFF_COLS = 6;

function staffTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(STAFF_TAB);
  if (!sh) {
    sh = ss.insertSheet(STAFF_TAB);
    sh.getRange(1, 1, 1, STAFF_COLS).setValues([STAFF_HEADERS]);
    sh.getRange(1, 1, 1, STAFF_COLS).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
    return sh;
  }
  /* a tab made by the older build has four columns: add the two password headers */
  if (sh.getLastColumn() < STAFF_COLS) {
    sh.getRange(1, 5, 1, 2).setValues([[STAFF_HEADERS[4], STAFF_HEADERS[5]]]);
    sh.getRange(1, 5, 1, 2).setFontWeight('bold').setBackground('#f4ecdc');
  }
  return sh;
}

function readStaff() {
  var sh = staffTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, STAFF_COLS).getDisplayValues();
  var out = [];
  var seen = {};
  for (var i = 0; i < v.length; i++) {
    var role = String(v[i][0] || '').trim().toLowerCase();
    var name = cleanName(v[i][1]);
    var act = String(v[i][2] || '').trim().toLowerCase();
    var active = !(act === 'false' || act === '0' || act === 'no' || act === 'لا' || act === 'غير مفعل');
    if (!role || !name) continue;
    /* the same name twice in one role, typed by hand: the first row keeps the name,
       the later ones are marked and never offered at sign-in */
    var key = role + '|' + normText(name);
    var dup = !!seen[key];
    if (!dup) seen[key] = 1;
    out.push({
      row: i + 2, role: role, name: name, active: active,
      added: String(v[i][3] || '').trim(),
      pass: String(v[i][4] == null ? '' : v[i][4]).trim(),
      passAt: String(v[i][5] || '').trim(),
      duplicate: dup
    });
  }
  return out;
}

function activeStaffForRole(role) {
  return readStaff().filter(function (r) { return r.role === role && r.active && !r.duplicate; });
}

function staffByPass(pass) {
  var typed = String(pass == null ? '' : pass);
  if (!typed) return null;
  var rows = readStaff();
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].active && rows[i].pass && rows[i].pass === typed) return rows[i];
  }
  return null;
}

/* ---------------- name suggestions ----------------
   The pickers on the sign-in screen have to work before anybody is signed in, so
   this one action answers without a token. It only ever returns a short list of
   names that start with what was typed: no reports, no passwords, no roster, and
   nothing at all for an empty prefix. */
var SUGGEST_CAP = 10;
var SUGGEST_MIN = { teacher: 0, student: 1 };

function suggestNames(p) {
  var role = String((p && p.role) || '').toLowerCase();
  var kind = role === 'student' ? 'student' : (role === 'teacher' ? 'teacher' : '');
  var raw = String((p && p.prefix) || '').trim();
  var prefix = normText(raw);
  if (!kind) return { ok: true, version: VERSION, role: role, names: [] };
  if (!prefix) {
    /* tapping the teacher field asks with nothing typed: teacher names are not
       sensitive, so the list opens on the tap. A student never gets a list. */
    if (kind !== 'teacher') return { ok: true, version: VERSION, role: role, names: [] };
    var allT = [];
    try { allT = readNames('teacher'); } catch (e) { allT = []; }
    return { ok: true, version: VERSION, role: role, names: allT.slice(0, SUGGEST_CAP) };
  }
  if (prefix.length < (SUGGEST_MIN[kind] || 1)) {
    return { ok: true, version: VERSION, role: role, names: [] };
  }
  var all = [];
  try { all = readNames(kind); } catch (e) { all = []; }
  var starts = [], inside = [];
  for (var i = 0; i < all.length; i++) {
    var n = normText(all[i]);
    if (!n) continue;
    if (n.indexOf(prefix) === 0) starts.push(all[i]);
    else if (kind === 'teacher' && n.indexOf(prefix) > 0) inside.push(all[i]);
  }
  /* a name that begins with the typed letters comes before one that merely holds them */
  var out = starts.concat(inside).slice(0, SUGGEST_CAP);
  return { ok: true, version: VERSION, role: role, names: out };
}

/* ---------------- tokens ---------------- */
/* A sign-in returns a token that carries the person and their role, kept in the
   script cache for eight hours. Every action except ping, status, staffNames and
   login needs it, so nothing can read the sheet without signing in. */
/* her rule, 25 Dec 2026: whoever signs in stays signed in for a month on that phone, across
   closing the app and opening it again; only signing out ends it. */
var TOKEN_HOURS = 24 * 30;
var TOKEN_PREFIX = 'wasl_tok_';

function newToken() {
  var raw = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  return raw.slice(0, 32);
}

function saveToken(name, role, email) {
  var token = newToken();
  var exp = new Date().getTime() + TOKEN_HOURS * 3600 * 1000;
  var payload = JSON.stringify({ name: String(name || ''), role: String(role || ''), email: String(email || ''), exp: exp });
  try {
    CacheService.getScriptCache().put(TOKEN_PREFIX + token, payload, TOKEN_HOURS * 3600);
  } catch (e) {}
  try { PropertiesService.getScriptProperties().setProperty(TOKEN_PREFIX + token, payload); } catch (e) {}
  return { token: token, exp: exp, name: String(name || ''), role: String(role || '') };
}

function readToken(token) {
  var t = String(token || '');
  if (!t) return null;
  var raw = null;
  try { raw = CacheService.getScriptCache().get(TOKEN_PREFIX + t); } catch (e) {}
  if (!raw) { try { raw = PropertiesService.getScriptProperties().getProperty(TOKEN_PREFIX + t); } catch (e) {} }
  if (!raw) return null;
  var v = null;
  try { v = JSON.parse(raw); } catch (e) { return null; }
  if (!v || !v.exp || v.exp < new Date().getTime()) return null;
  return v;
}

function healthLine() {
  return 'Wasl bridge v' + VERSION + ' is running. Sign in to use it.';
}

/* the caller's identity, or a refusal */
function requireToken(body, p) {
  var t = (body && body.token) || (p && p.token) || '';
  var who = readToken(t);
  if (!who) throw new Error('unauthorized');
  if (body) { body.__staff = who.name; body.__role = who.role; }
  return who;
}

/* adding or removing a student or teacher name is a staff job */
function requireNameEditor(body) {
  var r = String((body && body.__role) || '');
  if (r === 'admin' || r === 'support' || r === 'supervision') return r;
  var who = staffByPass(body && body.pass);
  if (!who) throw new Error('not-admin');
  return who.role;
}

/* the shared password still works for a role that has no named staff yet, so
   nothing locks anybody out during the switch */
function checkStaff(body) {
  if (body && body.__staff !== undefined && body.__role) return true;
  var typed = body && body.pass;
  var who = staffByPass(typed);
  if (who) { body.__staff = who.name; body.__role = who.role; return true; }
  var role = String((body && body.role) || '');
  if (role && activeStaffForRole(role).length) throw new Error('wrong-password');
  if (same(typed, staffPass()) || same(typed, adminPass()) || same(typed, deletePass())) return true;
  if (!deletePass() && !adminPass() && !staffPass()) throw new Error('no-password');
  throw new Error('wrong-password');
}

/* only an administration person, or the old admin password while there are no
   named administrators yet */
function checkAdmin(body) {
  if (body && body.__role) {
    if (body.__role !== 'admin') throw new Error('not-admin');
    return true;
  }
  var who = staffByPass(body && body.pass);
  if (who) {
    if (who.role !== 'admin') throw new Error('not-admin');
    body.__staff = who.name;
    return true;
  }
  if (activeStaffForRole('admin').length) throw new Error('not-admin');
  if (same(body && body.pass, adminPass())) return true;
  throw new Error('wrong-password');
}

/* a teacher's record is administration's and technical support's alike: the two roles
   see the same screen and may do the same things on a teacher. Every other gate keeps
   its own rule: the money screens have their own door, below. */
function checkTeacherEdit(body) {
  if (body && body.__role) {
    if (body.__role !== 'admin' && body.__role !== 'support') throw new Error('not-admin');
    return true;
  }
  var who = staffByPass(body && body.pass);
  if (who) {
    if (who.role !== 'admin' && who.role !== 'support') throw new Error('not-admin');
    body.__staff = who.name;
    return true;
  }
  return checkAdmin(body);
}

/* the whole-reports feed and the recent list belong to administration and support: a
   teacher or a student reads their own reports through their own name, never the pile */
function requireReportsAdmin(body) {
  var r = String((body && body.__role) || '');
  if (r === 'admin' || r === 'support') return r;
  throw new Error('not-admin');
}

/* ---------------- the accounting door ---------------- */
/* Her rule: support does get the money side, but the accounting section never opens on its
   own for support. It opens only after the accounting manager's password is typed on that
   phone. Administration does not need it; the section is already theirs.
   The password lives in the Settings tab, cell B5, apart from the admin one. */

/* the password check itself: a support phone turns it into a short-lived accounting token,
   and every money call below carries that token back */
function accountUnlock(body) {
  var role = String((body && body.__role) || '');
  if (role !== 'admin' && role !== 'support') throw new Error('not-admin');
  var real = accPass();
  if (!real) throw new Error('no-password');
  if (!same(body && body.pass, real)) throw new Error('wrong-password');
  var made = saveToken(cleanName(body && body.__staff) || cleanName(body && body.actor), 'accounting');
  return { ok: true, version: VERSION, token: made.token, exp: made.exp };
}

/* the money screens' own gate. Administration is already through it. A support phone is
   through it only while it holds an accounting token; a bare support token is refused,
   so a support phone that never typed the password cannot read or change the money. */
function requireMoney(body) {
  var role = String((body && body.__role) || '');
  if (role === 'admin') return 'admin';
  if (role !== 'support') throw new Error('not-admin');
  var who = readToken(body && body.acc);
  if (!who || who.role !== 'accounting') throw new Error('accounting-locked');
  return 'support';
}

/* the sign-in screen asks which names exist for a role: names only, no passwords */
function staffNames(role) {
  var r = String(role || '').toLowerCase();
  if (STAFF_ROLES.indexOf(r) < 0) throw new Error('unknown role');
  var rows = activeStaffForRole(r);
  return {
    ok: true,
    version: VERSION,
    role: r,
    named: rows.length > 0,
    names: rows.map(function (x) { return x.name; }).sort(function (a, b) { return a.localeCompare(b, 'ar'); })
  };
}

/* sign in: pick your name, type the role's one password */
function staffLogin(body) {
  var role = String(body.role || '').toLowerCase();
  var name = cleanName(body.name);
  var pass = String(body.pass == null ? '' : body.pass);
  if (role === 'teacher') throw new Error('use-address');
  /* her decision, 25 Dec 2026: a student signs in by address too. The name route is gone, so
     nothing can slip in by typing a name after the door was closed. */
  if (role === 'student') throw new Error('use-address');
  if (STAFF_ROLES.indexOf(role) < 0) throw new Error('unknown role');
  var rows = activeStaffForRole(role);
  var person = null;
  if (rows.length) {
    for (var i = 0; i < rows.length; i++) {
      if (normText(rows[i].name) === normText(name)) { person = rows[i]; break; }
    }
    if (!person) throw new Error('unknown-name');
    name = person.name;
  }
  /* one password per person: a name that has its own password answers to that one
     only, everybody else in the role keeps the role's shared password. The two are
     checked separately, so changing one never changes the other. */
  if (person && person.pass) {
    if (pass !== person.pass) throw new Error('wrong-password');
  } else {
    var real = role === 'admin' ? adminPass() : staffPass();
    if (!real) throw new Error('no-password');
    if (pass !== real) throw new Error('wrong-password');
  }
  var made = saveToken(name, role);
  return { ok: true, version: VERSION, role: role, name: made.name, token: made.token, exp: made.exp, own: !!(person && person.pass) };
}

/* the Team page: add, rename, deactivate or reset a staff member */
function staffSave(body) {
  /* administration may touch any row; support and supervision may add or change
     their own roles only, and never the administration list */
  var caller = String((body && body.__role) || '');
  if (!caller) { var me = staffByPass(body && body.pass); caller = me ? me.role : ''; }
  if (caller !== 'admin' && caller !== 'support' && caller !== 'supervision') throw new Error('not-admin');
  var isAdmin = caller === 'admin';
  var role = String(body.role || '').toLowerCase();
  if (!isAdmin && role === 'admin') throw new Error('not-admin');
  var name = cleanName(body.name);
  if (STAFF_ROLES.indexOf(role) < 0) throw new Error('unknown role');
  if (!name) throw new Error('missing name');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = staffTab();
    var rows = readStaff();
    var row = Number(body.row || 0) || 0;
    var active = body.active === false || String(body.active) === 'false' ? false : true;
    /* switching a name on or off is administration only: support and supervision
       may add and rename, never flip مفعّل */
    if (!isAdmin && !row) active = true;
    if (!row) {
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].role === role && normText(rows[i].name) === normText(name)) throw new Error('duplicate-name');
      }
      sh.appendRow([role, name, active ? 'نعم' : 'لا', nowStamp()]);
      return { ok: true, version: VERSION, added: true, staff: publicStaff() };
    }
    var target = null;
    for (var j = 0; j < rows.length; j++) if (rows[j].row === row) target = rows[j];
    if (!target) throw new Error('staff not found');
    if (!isAdmin && target.role === 'admin') throw new Error('not-admin');
    for (var k = 0; k < rows.length; k++) {
      if (rows[k].row === row) continue;
      if (rows[k].role === role && normText(rows[k].name) === normText(name)) throw new Error('duplicate-name');
    }
    if (!isAdmin && active !== target.active) throw new Error('not-admin');
    sh.getRange(row, 1, 1, 3).setValues([[role, name, active ? 'نعم' : 'لا']]);
    return { ok: true, version: VERSION, updated: true, staff: publicStaff() };
  } finally {
    lock.releaseLock();
  }
}

/* deleting a staff account: administration's alone. It removes the Staff row and nothing
   else, so lessons, reports and rates already recorded under that name stay exactly as they
   are, and the last administration account is never removed. */
function staffDelete(body) {
  requireDelete(body);
  try {
    checkAdmin(body);
  } catch (e) {
    if (String((e && e.message) || '') === 'not-admin') throw new Error('only-admin-deletes');
    throw e;
  }
  var row = Number(body.row || 0) || 0;
  if (!row) throw new Error('missing row');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = staffTab();
    var rows = readStaff();
    var target = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].row === row) target = rows[i];
    if (!target) throw new Error('staff not found');
    /* nobody left to run the app is worse than a stale account */
    if (target.role === 'admin') {
      var admins = rows.filter(function (r) { return r.role === 'admin' && r.active; });
      if (admins.length <= 1) throw new Error('last-admin');
    }
    sh.deleteRow(row);
    try { ensurePeople(); } catch (e2) {}
    return { ok: true, version: VERSION, deleted: true, staff: publicStaff() };
  } finally {
    lock.releaseLock();
  }
}

/* the Team page's list: names and state, never the passwords */
function publicStaff() {
  return readStaff().map(function (r) {
    return { row: r.row, role: r.role, name: r.name, active: r.active, added: r.added, duplicate: !!r.duplicate, hasPass: !!r.pass };
  });
}



/* ---------------- Schedules: who studies with whom, when ----------------
   One row per repeating appointment. Nothing here makes lessons; that comes next.
   Columns: schedule_id | student | teacher | days | time | length | start_date |
            period | state | created_at | created_by | updated_at
   days is the weekday numbers, Sunday = 0, joined by commas. period is weekly or
   every two weeks. state is active or stopped; a stopped schedule keeps its history. */
var SCHEDULE_TAB = 'Schedules';
var SCHEDULE_HEADERS = ['schedule_id', 'student', 'teacher', 'days', 'time', 'length',
                        'start_date', 'period', 'state', 'created_at', 'created_by', 'updated_at', 'end_date', 'tz', 'times',
                        'lengths', 'kind', 'base_id'];
var SCHEDULE_COLS = SCHEDULE_HEADERS.length;

/* a column number as a sheet letter: 1 is A, 27 is AA */
function colLetter_(n) {
  var out = '';
  var v = Math.max(1, Number(n) || 1);
  while (v > 0) {
    var r = (v - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    v = Math.floor((v - 1) / 26);
  }
  return out;
}

/* a column is found by its name, never by counting from the end */
function scheduleCol_(name) {
  var i = SCHEDULE_HEADERS.indexOf(String(name));
  if (i < 0) throw new Error('no schedule column ' + name);
  return i + 1;
}
var SCHEDULE_PERIODS = ['weekly', 'biweekly'];

function scheduleTab() {
  var ss = openSchedulesBook();
  var sh = ss.getSheetByName(SCHEDULE_TAB);
  if (!sh) {
    sh = ss.insertSheet(SCHEDULE_TAB);
    sh.getRange(1, 1, 1, SCHEDULE_COLS).setValues([SCHEDULE_HEADERS]);
    sh.getRange(1, 1, 1, SCHEDULE_COLS).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
  }
  /* the tab is made wide enough for every schedule column before any is written */
  ensureWidth_(sh, SCHEDULE_COLS);
  ensureWidth_(sh, SCHEDULE_COLS);
  /* a day may keep its own start time: an older tab gets the column once */
  var colTimes = scheduleCol_('times');
  if (String(sh.getRange(1, colTimes).getValue() || '').trim() !== 'times') {
    sh.getRange(1, colTimes).setValue('times');
    sh.getRange(1, colTimes).setFontWeight('bold').setBackground('#f4ecdc');
    sh.getRange(colLetter_(colTimes) + ':' + colLetter_(colTimes)).setNumberFormat('@');
    sh.setColumnWidth(colTimes, 200);
  }
  /* a day may keep its own length: an older tab gets the column once */
  var colLengths = scheduleCol_('lengths');
  if (String(sh.getRange(1, colLengths).getValue() || '').trim() !== 'lengths') {
    sh.getRange(1, colLengths).setValue('lengths');
    sh.getRange(1, colLengths).setFontWeight('bold').setBackground('#f4ecdc');
    sh.getRange(colLetter_(colLengths) + ':' + colLetter_(colLengths)).setNumberFormat('@');
    sh.setColumnWidth(colLengths, 160);
  }
  /* a schedule's wall clock belongs to one time zone; an older tab gets the column once */
  var colTz = scheduleCol_('tz');
  if (String(sh.getRange(1, colTz).getValue() || '').trim() !== 'tz') {
    sh.getRange(1, colTz).setValue('tz');
    sh.getRange(1, colTz).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(colTz, 160);
  }
  /* a schedule runs to its own end date; a tab made by an older build gets the column once */
  var colEnd = scheduleCol_('end_date');
  if (String(sh.getRange(1, colEnd).getValue() || '').trim() !== 'end_date') {
    sh.getRange(1, colEnd).setValue('end_date');
    sh.getRange(1, colEnd).setFontWeight('bold').setBackground('#f4ecdc');
    sh.getRange(colLetter_(colEnd) + ':' + colLetter_(colEnd)).setNumberFormat('@');
    sh.setColumnWidth(colEnd, 130);
  }
  /* a schedule is either the student's base one or a temporary one that stands in for it for
     a period she sets; an older tab gets the two columns once */
  var colKind = scheduleCol_('kind');
  if (String(sh.getRange(1, colKind).getValue() || '').trim() !== 'kind') {
    sh.getRange(1, colKind).setValue('kind');
    sh.getRange(1, colKind).setFontWeight('bold').setBackground('#f4ecdc');
    sh.getRange(colLetter_(colKind) + ':' + colLetter_(colKind)).setNumberFormat('@');
    sh.setColumnWidth(colKind, 110);
  }
  var colBase = scheduleCol_('base_id');
  if (String(sh.getRange(1, colBase).getValue() || '').trim() !== 'base_id') {
    sh.getRange(1, colBase).setValue('base_id');
    sh.getRange(1, colBase).setFontWeight('bold').setBackground('#f4ecdc');
    sh.getRange(colLetter_(colBase) + ':' + colLetter_(colBase)).setNumberFormat('@');
    sh.setColumnWidth(colBase, 130);
  }
  return sh;
}

function readSchedules() {
  var sh = scheduleTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, SCHEDULE_COLS).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var id = String(v[i][0] || '').trim();
    if (!id) continue;
    out.push({
      row: i + 2,
      schedule_id: id,
      student: cleanName(v[i][1]),
      teacher: cleanName(v[i][2]),
      days: String(v[i][3] || '').trim(),
      time: String(v[i][4] || '').trim(),
      length: Number(v[i][5] || 0) || 0,
      start_date: String(v[i][6] || '').trim(),
      period: String(v[i][7] || '').trim().toLowerCase() || 'weekly',
      state: String(v[i][8] || '').trim().toLowerCase() || 'active',
      created_at: String(v[i][9] || '').trim(),
      created_by: cleanName(v[i][10]),
      updated_at: String(v[i][11] || '').trim(),
      end_date: String(v[i][12] || '').trim()
        || (String(v[i][6] || '').trim() ? dateKey(addDays(parseDay(v[i][6]), 365)) : ''),
      tz: String(v[i][13] || '').trim() || Session.getScriptTimeZone(),
      times: String(v[i][14] || '').trim(),
      lengths: String(v[i][15] || '').trim(),
      kind: String(v[i][16] || '').trim().toLowerCase() || 'base',
      base_id: String(v[i][17] || '').trim()
    });
  }
  /* a temporary schedule is over on the day after its end: it stops making lessons and it
     leaves the student's information, and the base schedule is what he is on again. Nothing
     is deleted and nothing has to be pressed. */
  var today = todayKey();
  for (var k = 0; k < out.length; k++) {
    if (out[k].kind === 'temporary' && out[k].state === 'active' &&
        out[k].end_date && out[k].end_date < today) {
      out[k].state = 'ended';
      out[k].ended = true;
    }
  }
  /* it is removed from every answer the app reads, not only from the list: a save's reply
     carries the schedules too, and a removed one must not come back through it */
  return out.filter(function (x) { return x.state !== 'ended'; });
}

function scheduleId() {
  return 'sch' + String(new Date().getTime()).slice(-9) + String(Math.floor(Math.random() * 900) + 100);
}

function cleanDays(raw) {
  var parts = String(raw == null ? '' : raw).split(',');
  var seen = {}, out = [];
  for (var i = 0; i < parts.length; i++) {
    var raw = String(parts[i]).trim();
    if (!raw) continue;
    var n = Number(raw);
    if (!(n >= 0 && n <= 6)) continue;
    if (seen[n]) continue;
    seen[n] = 1;
    out.push(n);
  }
  out.sort(function (a, b) { return a - b; });
  return out.join(',');
}

/* A schedule may keep a different start time for each of its days: {"0":"17:00","4":"19:00"},
   keyed by weekday (Sunday = 0). With no map, the schedule's own time is the one time. */
function cleanTimes(raw, days, fallback) {
  var src = raw;
  if (typeof src === 'string') { try { src = JSON.parse(src || '{}'); } catch (e) { src = {}; } }
  if (!src || typeof src !== 'object') src = {};
  var list = String(days == null ? '' : days).split(',');
  var map = {};
  for (var i = 0; i < list.length; i++) {
    var k = String(list[i]).trim();
    if (k === '') continue;
    var t = cleanTime(src[k] || src[Number(k)] || '');
    if (t) map[k] = t;
  }
  for (var j = 0; j < list.length; j++) {
    var kk = String(list[j]).trim();
    if (kk !== '' && !map[kk] && fallback) map[kk] = fallback;
  }
  return map;
}

/* A schedule may keep a different length for each of its days: {"0":30,"4":45}, keyed by
   weekday (Sunday = 0). A day with no length of its own takes the schedule's own length. */
function cleanLengths(raw, days, fallback) {
  var src = raw;
  if (typeof src === 'string') { try { src = JSON.parse(src || '{}'); } catch (e) { src = {}; } }
  if (!src || typeof src !== 'object') src = {};
  var list = String(days == null ? '' : days).split(',');
  var map = {};
  for (var i = 0; i < list.length; i++) {
    var k = String(list[i]).trim();
    if (k === '') continue;
    var v = (src[k] != null ? src[k] : src[Number(k)]);
    var n = Number(v);
    if (n >= 15 && n <= 240) map[k] = Math.round(n);
  }
  for (var j = 0; j < list.length; j++) {
    var kk = String(list[j]).trim();
    if (kk !== '' && !map[kk] && fallback) map[kk] = fallback;
  }
  return map;
}

/* only the days whose length differs from the schedule's own length are written down, so a
   schedule whose days are alike keeps an empty cell and nothing pretends otherwise */
function lengthsJson_(map, base) {
  var out = {};
  var any = false;
  for (var k in map) {
    if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
    if (Number(map[k]) !== Number(base)) { out[k] = Number(map[k]); any = true; }
  }
  return any ? timesJson_(out) : '';
}

function lengthsOf_(sch) {
  var src = sch && sch.lengths;
  if (typeof src === 'string') { try { src = JSON.parse(src || '{}'); } catch (e) { src = {}; } }
  var map = {};
  if (!src || typeof src !== 'object') return map;
  for (var k in src) {
    if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
    var n = Number(src[k]);
    if (n >= 15 && n <= 240) map[String(Number(k))] = Math.round(n);
  }
  return map;
}

/* the length a lesson gets on one date: that weekday's own length, else the schedule's */
function lengthOn_(sch, key) {
  var map = lengthsOf_(sch);
  var d = parseDay(key);
  if (d) { var own = map[String(d.getDay())]; if (own) return own; }
  return Number((sch && sch.length) || 0) || 0;
}

function timesJson_(map) {
  var keys = Object.keys(map || {}).sort(function (a, b) { return Number(a) - Number(b); });
  if (!keys.length) return '';
  var out = {};
  for (var i = 0; i < keys.length; i++) out[keys[i]] = map[keys[i]];
  return JSON.stringify(out);
}

function timesOf_(sch) {
  var src = sch && sch.times;
  if (typeof src === 'string') { try { src = JSON.parse(src || '{}'); } catch (e) { src = {}; } }
  var map = {};
  if (!src || typeof src !== 'object') return map;
  for (var k in src) {
    if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
    var t = cleanTime(src[k]);
    if (t) map[String(Number(k))] = t;
  }
  return map;
}

/* the start time a lesson gets on one date: that weekday's own time, else the schedule's */
function timeOn_(sch, key) {
  var map = timesOf_(sch);
  var d = parseDay(key);
  if (d) { var own = map[String(d.getDay())]; if (own) return own; }
  return String((sch && sch.time) || '').trim();
}

/* how many different times a schedule keeps: 1 when every day is alike */
function timesSpread_(sch) {
  var map = timesOf_(sch);
  var seen = {};
  var n = 0;
  for (var k in map) { if (!seen[map[k]]) { seen[map[k]] = 1; n++; } }
  return n;
}

function cleanTime(raw) {
  var m = String(raw == null ? '' : raw).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  var h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return '';
  return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
}

/* who is allowed to see and change schedules: administration and technical support */
function scheduleList(body) {
  var role = String((body && body.__role) || '');
  /* a temporary schedule that is over is gone from every list: the base one is what shows */
  var all = readSchedules().filter(function (x) { return x.state !== 'ended'; });
  if (role === 'admin' || role === 'support') {
    return { ok: true, version: VERSION, schedules: all };
  }
  if (role === 'supervision') return { ok: true, version: VERSION, schedules: [] };
  /* the token decides who you are: a name in the request can never widen a read */
  var me = cleanName(body && body.__staff);
  if (role === 'teacher') {
    return { ok: true, version: VERSION, schedules: all.filter(function (x) { return normText(x.teacher) === normText(me); }) };
  }
  if (role === 'student') {
    return { ok: true, version: VERSION, schedules: all.filter(function (x) { return normText(x.student) === normText(me); }) };
  }
  throw new Error('not-admin');
}

/* adding, editing and stopping a schedule is administration and technical support */
function requireScheduleEditor(body) {
  var r = requireStaff(body);
  if (r !== 'admin' && r !== 'support') throw new Error('not-admin');
  return r;
}

function scheduleSave(body) {
  requireScheduleEditor(body);
  var student = cleanName(body.student);
  var teacher = cleanName(body.teacher);
  var days = cleanDays(body.days);
  var time = cleanTime(body.time);
  /* each chosen day may keep its own start time. The schedule's own time column holds a
     single time only when every day is alike; when the days differ it stays empty and the
     per-day times carry the truth, so nothing pretends one time speaks for all of them. */
  var dayTimes = cleanTimes(body.times, days, time);
  var firstDay = String(days || '').split(',')[0];
  var spread = {};
  var spreadCount = 0;
  for (var dk in dayTimes) { if (!spread[dayTimes[dk]]) { spread[dayTimes[dk]] = 1; spreadCount++; } }
  var timesCell = timesJson_(dayTimes);
  var oneTime = spreadCount <= 1 ? (dayTimes[firstDay] || time) : '';
  if (!time && dayTimes[firstDay]) time = dayTimes[firstDay];
  var length = Number(body.length || 0) || 0;
  /* each chosen day may keep its own length as well as its own time */
  var dayLengths = cleanLengths(body.lengths, days, length);
  var lengthsCell = lengthsJson_(dayLengths, length);
  var start = normDate(body.start_date);
  /* a schedule is weekly from its start date to its end date; there is no interval to pick */
  var period = 'weekly';
  var end = normDate(body.end_date);
  var id = String(body.schedule_id || '').trim();
  if (!student) throw new Error('missing student');
  if (!teacher) throw new Error('missing teacher');
  if (!days) throw new Error('missing days');
  if (!time) throw new Error('missing time');
  if (length < 15 || length > 240) throw new Error('bad length');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error('missing start date');
  /* a schedule runs to the end date she sets; a year is the default when she leaves it out */
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) end = dateKey(addDays(parseDay(start), 365));
  if (end < start) throw new Error('bad end date');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = scheduleTab();
    var rows = readSchedules();
    var who = cleanName(body.__staff) || cleanName(body.actor);
    if (id) {
      var target = null;
      for (var j = 0; j < rows.length; j++) if (rows[j].schedule_id === id) target = rows[j];
      if (!target) throw new Error('schedule not found');
      var zoneEdit = String(body.tz || '').trim() || target.tz || Session.getScriptTimeZone();
      var editSch = { schedule_id: id, student: student, teacher: teacher, days: days, time: oneTime,
                      length: length, start_date: start, end_date: end, tz: zoneEdit, times: timesCell,
                      lengths: lengthsCell };
      /* an edit touches only the dates that are not made yet: what already exists keeps its
         own row, so a lesson she deleted is not made again by the edit, and a range that now
         reaches further gets its new dates here */
      var nextDate = dayAfter_(target.end_date) || dayAfter_(horizonOf_(id));
      /* nothing at all is written until the dates this edit would make are known to be free */
      if (target.state === 'active') {
        var editClash = scheduleClashes_(editSch, lessonPlan_(editSch, nextDate, end, null), null);
        if (editClash.length) return conflictOut_(editClash);
      }
      sh.getRange(target.row, 2, 1, 7).setValues([[student, teacher, days, oneTime, length, start, period]]);
      sh.getRange(target.row, 12).setValue(nowStamp());
      sh.getRange(target.row, scheduleCol_('end_date')).setValue(end);
      sh.getRange(target.row, scheduleCol_('tz')).setValue(zoneEdit);
      sh.getRange(target.row, scheduleCol_('times')).setValue(timesCell);
      sh.getRange(target.row, scheduleCol_('lengths')).setValue(lengthsCell);
      var made = 0;
      var touched = 0;
      if (target.state === 'active') {
        /* the rows that already exist take the new time, teacher and length where they stand */
        touched = updateFutureLessons_(id, {
          student: student, teacher: teacher, time: oneTime, length: length, tz: zoneEdit, times: timesCell,
          lengths: lengthsCell
        }, todayKey());
        /* and only a range that reaches further makes new rows: a date she deleted has no row,
           so nothing is made for it here or anywhere else */
        made = makeLessonsFor_(editSch, nextDate);
      }
      return { ok: true, version: VERSION, updated: true, schedule_id: id,
               replaced: touched, created: made, schedules: readSchedules() };
    }
    /* One schedule row per student and teacher. A save for a pair that already has a schedule
       adds lessons in bulk and nothing else: the row she set keeps its days, its time, its
       length and its period, untouched. A second schedule exists only when she deletes the
       first and makes a new one, or when the teacher is a different teacher. */
    var pair = null;
    for (var m = 0; m < rows.length; m++) {
      var rr = rows[m];
      if (normText(rr.student) === normText(student) && normText(rr.teacher) === normText(teacher)) { pair = rr; break; }
    }
    if (pair) {
      /* A row with no lessons under it at all is the leftover of a save that failed before it
         could make one. Saving again fills that row in with what she typed now, so she never
         ends up with a schedule that shows values she did not choose, and never with a second
         row for the same pair. */
      var haveUnderPair = 0;
      var lessonsNow = readLessons();
      for (var q = 0; q < lessonsNow.length; q++) if (lessonsNow[q].schedule_id === pair.schedule_id) haveUnderPair++;
      if (!haveUnderPair) {
        var fillSch = { schedule_id: pair.schedule_id, student: student, teacher: teacher, days: days,
                        time: oneTime, length: length, start_date: start, end_date: end, times: timesCell,
                        lengths: lengthsCell,
                        tz: String(body.tz || '').trim() || pair.tz || Session.getScriptTimeZone() };
        var fillClash = scheduleClashes_(fillSch, lessonPlan_(fillSch, start, end, null), null);
        if (fillClash.length) return conflictOut_(fillClash);
        sh.getRange(pair.row, 2, 1, 7).setValues([[student, teacher, days, oneTime, length, start, period]]);
        sh.getRange(pair.row, scheduleCol_('end_date')).setValue(end);
        sh.getRange(pair.row, scheduleCol_('tz')).setValue(fillSch.tz);
        sh.getRange(pair.row, scheduleCol_('times')).setValue(timesCell);
        sh.getRange(pair.row, scheduleCol_('lengths')).setValue(lengthsCell);
        sh.getRange(pair.row, SCHEDULE_HEADERS.indexOf('updated_at') + 1).setValue(nowStamp());
        var filledMade = makeLessonsFor_(fillSch, '');
        return { ok: true, version: VERSION, updated: true, filled: true, schedule_id: pair.schedule_id,
                 created: filledMade, schedules: readSchedules() };
      }
      /* her question, answered: a second schedule for a student who already has one in that
         period either stands in for it for that period, or its lessons are extra ones. */
      if (String(body.mode || '').trim().toLowerCase() === 'temporary') {
        var tempId = scheduleId();
        var zoneTemp = String(body.tz || '').trim() || pair.tz || Session.getScriptTimeZone();
        var tempSch = { schedule_id: tempId, student: student, teacher: teacher, days: days, time: oneTime,
                        length: length, start_date: start, end_date: end, tz: zoneTemp, times: timesCell,
                        lengths: lengthsCell, kind: 'temporary' };
        /* nothing is written until the dates this temporary schedule would make are known to
           be free. The base's own lessons inside the period are the ones it stands in for, so
           they are not a clash; a lesson that is a record stays and still blocks. */
        var doomed = baseLessonsToRemove_(pair.schedule_id, start, end);
        var gone = {};
        for (var g = 0; g < doomed.length; g++) gone[doomed[g].lesson_id] = 1;
        var rest = readLessons().filter(function (l) { return !gone[l.lesson_id]; });
        var tempClash = scheduleClashes_(tempSch, lessonPlan_(tempSch, start, end, rest), rest);
        if (tempClash.length) return conflictOut_(tempClash);
        /* the base's lessons inside this period go, so the period is the temporary one's alone */
        var removedBase = deleteLessonRows_(doomed);
        sh.appendRow([tempId, student, teacher, days, oneTime, length, start, period, 'active', nowStamp(), who,
                      nowStamp(), end, zoneTemp, timesCell, lengthsCell, 'temporary', pair.schedule_id]);
        var tempMade = makeLessonsFor_(tempSch, '');
        return { ok: true, version: VERSION, added: true, temporary: true, schedule_id: tempId,
                 base_id: pair.schedule_id, removed: removedBase, created: tempMade, schedules: readSchedules() };
      }
      /* the lessons this save is asking for: its own dates, days, time and length, for its own
         range. A date that already has a lesson for this student, teacher and time is skipped. */
      /* extra lessons are extra: they are made even inside a temporary schedule's period */
      var bulkSch = { schedule_id: scheduleId(), student: student, teacher: teacher, days: days,
                      time: oneTime, length: length, start_date: start, end_date: end, times: timesCell,
                      lengths: lengthsCell, noTempSkip: true,
                      tz: String(body.tz || '').trim() || pair.tz || Session.getScriptTimeZone() };
      var bulkPlan = lessonPlan_(bulkSch, start, end, null);
      var bulkClash = scheduleClashes_(bulkSch, bulkPlan, null);
      if (bulkClash.length) return conflictOut_(bulkClash);
      var bulkMade = makeLessonsBetween_(bulkSch, start, end);
      return { ok: true, version: VERSION, added: true, bulk: true, schedule_id: pair.schedule_id,
               created: bulkMade, schedules: readSchedules() };
    }
    var newId = scheduleId();
    var zoneNew = String(body.tz || '').trim() || Session.getScriptTimeZone();
    var newSch = { schedule_id: newId, student: student, teacher: teacher, days: days, time: oneTime,
                   length: length, start_date: start, end_date: end, tz: zoneNew, times: timesCell,
                   lengths: lengthsCell };
    var newClash = scheduleClashes_(newSch, lessonPlan_(newSch, '', null, null), null);
    if (newClash.length) return conflictOut_(newClash);
    sh.appendRow([newId, student, teacher, days, oneTime, length, start, period, 'active', nowStamp(), who, nowStamp(), end, zoneNew, timesCell, lengthsCell, 'base', '']);
    /* the whole range is made now, once, so she sees the lessons the moment she saves */
    var first = makeLessonsFor_(newSch, '');
    return { ok: true, version: VERSION, added: true, schedule_id: newId, created: first, schedules: readSchedules() };
  } finally {
    lock.releaseLock();
  }
}

/* stopping keeps the row and its history; it only stops making new lessons */
function scheduleStop(body) {
  requireScheduleEditor(body);
  var id = String(body.schedule_id || '').trim();
  if (!id) throw new Error('missing schedule');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = scheduleTab();
    var rows = readSchedules();
    var target = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].schedule_id === id) target = rows[i];
    if (!target) throw new Error('schedule not found');
    var want = String(body.state || 'stopped').trim().toLowerCase() === 'active' ? 'active' : 'stopped';
    sh.getRange(target.row, 9).setValue(want);
    sh.getRange(target.row, 12).setValue(nowStamp());
    return { ok: true, version: VERSION, state: want, schedules: readSchedules() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- deleting the lessons of one schedule inside a date range ----------------
   The schedule itself is never touched: only its own lessons, only the dates inside the two
   dates she picked. Technical support may take a range that starts today or later; a range
   that reaches back before today is refused here, not only in the page. Administration may
   take a past or a future range. A teacher deletes nothing.

   Nothing records the dates that were removed: a deleted lesson is gone, and the only way a
   date comes back is a session she adds herself. The generator below never fills a hole. */

/* today as a schedule's own wall clock reads it, which is the calendar its lessons live on */
function todayInZone(tz) {
  var zone = String(tz || '').trim() || Session.getScriptTimeZone();
  try {
    return Utilities.formatDate(new Date(), zone, 'yyyy-MM-dd');
  } catch (e) {
    return todayKey();
  }
}

function scheduleDeleteLessons(body) {
  requireDeleteStaff(body);
  var role = String((body && body.__role) || '');
  var who = cleanName(body && body.__staff);
  var id = String((body && body.schedule_id) || '').trim();
  if (!id) throw new Error('missing schedule');
  var from = normDate(body && body.from);
  var to = normDate(body && body.to);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new Error('missing from date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('missing to date');
  if (to < from) throw new Error('bad range');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var schedules = readSchedules();
    var target = null;
    for (var i = 0; i < schedules.length; i++) if (schedules[i].schedule_id === id) target = schedules[i];
    if (!target) throw new Error('schedule not found');
    var today = todayInZone(target.tz);
    /* support deletes the future only; administration deletes a past or a future range */
    if (role === 'support' && from < today) throw new Error('past-range');
    var lessons = readLessons();
    var hit = [];
    for (var j = 0; j < lessons.length; j++) {
      var l = lessons[j];
      if (l.schedule_id !== id) continue;
      if (l.date < from || l.date > to) continue;
      hit.push(l);
    }
    var marked = 0;
    for (var m = 0; m < hit.length; m++) if (hit[m].status) marked++;
    var out = { ok: true, version: VERSION, schedule_id: id, from: from, to: to, today: today,
                count: hit.length, marked: marked, dry_run: !body.confirm };
    /* the count she is shown comes from this same read, so what she confirms is what goes */
    if (!body.confirm) return out;
    var sh = lessonTab();
    var rows = hit.map(function (x) { return x.row; }).sort(function (a, b) { return b - a; });
    for (var d = 0; d < rows.length; d++) sh.deleteRow(rows[d]);
    out.dry_run = false;
    out.deleted = hit.length;
    return out;
  } finally {
    lock.releaseLock();
  }
}


/* ---------------- Lessons: the dated copies of a schedule ----------------
   One row per lesson. Nothing here edits a schedule; a lesson is what the teacher
   marks and what a report attaches to.
   Columns: lesson_id | schedule_id | date | time | length | teacher | student |
            status | marked_at | marked_by | edited_at | edited_by | created_at
   status is empty until the teacher marks it: done, apologized or absent. The
   teacher's mark is final; only administration may change a recorded lesson. */
var LESSON_TAB = 'Lessons';
var LESSON_HEADERS = ['lesson_id', 'schedule_id', 'date', 'time', 'length', 'teacher', 'student',
                      'status', 'marked_at', 'marked_by', 'edited_at', 'edited_by', 'created_at', 'trial',
                      'start_utc', 'tz', 'marked_role', 'late_report'];
var LESSON_COLS = LESSON_HEADERS.length;
/* a column by its name: adding a column must never shift the ones already written */
function lessonCol_(name) {
  var i = LESSON_HEADERS.indexOf(String(name || ''));
  return i < 0 ? 0 : i + 1;
}
var LESSON_STATUSES = ['done', 'apologized', 'absent', 'teacher-apology', 'teacher-absent'];

/* the names one person is actually linked to: the students of a teacher, or the teachers of a
   student, taken from their schedules and their lessons and nothing else */
function namesLinked_(role, me) {
  var out = [], seen = {};
  function add(n) {
    var nm = cleanName(n);
    if (!nm) return;
    var key = normText(nm);
    if (seen[key]) return;
    seen[key] = 1;
    out.push(nm);
  }
  try {
    var sch = readSchedules();
    for (var i = 0; i < sch.length; i++) {
      if (role === 'teacher' && normText(sch[i].teacher) === normText(me)) add(sch[i].student);
      if (role === 'student' && normText(sch[i].student) === normText(me)) add(sch[i].teacher);
    }
  } catch (e) {}
  try {
    var les = readLessons();
    for (var j = 0; j < les.length; j++) {
      if (role === 'teacher' && normText(les[j].teacher) === normText(me)) add(les[j].student);
      if (role === 'student' && normText(les[j].student) === normText(me)) add(les[j].teacher);
    }
  } catch (e2) {}
  /* a report he wrote about a student links them too, so a picker is never empty for a
     teacher whose lessons were added by hand */
  try {
    ['daily', 'monthly'].forEach(function (kind) {
      var rows = allReports(kind);
      for (var i = 0; i < rows.length; i++) {
        if (role === 'teacher' && normText(rows[i].teacher) === normText(me)) add(rows[i].student);
        if (role === 'student' && normText(rows[i].student) === normText(me)) add(rows[i].teacher);
      }
    });
  } catch (e3) {}
  out.sort(function (a, b) { return String(a).localeCompare(String(b), 'ar'); });
  return out;
}

/* the students a teacher is linked to: from their schedules and their lessons.
   A teacher's student field is a list to pick from, never typing. */
function myStudents(body) {
  var role = String((body && body.__role) || '');
  var me = cleanName(body && body.__staff);   /* the token, never a name in the request */
  if (role !== 'teacher' && role !== 'admin' && role !== 'support' && role !== 'supervision') throw new Error('not-admin');
  if (!me) throw new Error('missing name');
  var seen = {};
  var out = [];
  function add(n) {
    var nm = cleanName(n);
    if (!nm) return;
    var k = normText(nm);
    if (seen[k]) return;
    seen[k] = 1;
    out.push(nm);
  }
  try {
    var sch = readSchedules();
    for (var i = 0; i < sch.length; i++) if (normText(sch[i].teacher) === normText(me)) add(sch[i].student);
  } catch (e) {}
  try {
    var les = readLessons();
    for (var j = 0; j < les.length; j++) if (normText(les[j].teacher) === normText(me)) add(les[j].student);
  } catch (e2) {}
  out.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
  return { ok: true, version: VERSION, students: out };
}

/* A tab must be wide enough for every label the code writes. A tab trimmed to fewer
   columns used to fail the whole write ("the range has 17 columns but the data has 18"),
   so the width is taken from the tab itself and widened to fit, never assumed. */
function ensureWidth_(sh, n) {
  var have = 0;
  try { have = Number(sh.getMaxColumns ? sh.getMaxColumns() : 0) || 0; } catch (e) { have = 0; }
  if (!have) have = Number(sh.getLastColumn ? sh.getLastColumn() : 0) || 0;
  if (have && have < n) {
    try { sh.insertColumnsAfter(have, n - have); } catch (e) {}
  }
  return sh;
}

/* A lesson row is built by column name, never by counting commas: adding a column then
   leaves its cell empty instead of making the row one value short, which is what made
   Sheets refuse every lesson write with "the range has 18 columns but the data has 17". */
function lessonRow_(vals) {
  var out = [];
  for (var i = 0; i < LESSON_HEADERS.length; i++) {
    var v = vals ? vals[LESSON_HEADERS[i]] : '';
    out.push(v === undefined || v === null ? '' : v);
  }
  return out;
}

function lessonTab() {
  var ss = openLessonsBook();
  var sh = ss.getSheetByName(LESSON_TAB);
  if (!sh) {
    sh = ss.insertSheet(LESSON_TAB);
    sh.getRange(1, 1, 1, LESSON_COLS).setValues([LESSON_HEADERS]);
    sh.getRange(1, 1, 1, LESSON_COLS).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
    sh.getRange('C:C').setNumberFormat('@');
  }
  /* a lesson's own instant in UTC, and the zone its wall clock belongs to */
  /* the tab is made wide enough for every label before any label is placed */
  ensureWidth_(sh, LESSON_COLS);
  /* every label is placed by its own name, never by an offset */
  for (var c = 1; c <= LESSON_COLS; c++) {
    var want = LESSON_HEADERS[c - 1];
    if (String(sh.getRange(1, c).getValue() || '').trim() !== want) {
      sh.getRange(1, c).setValue(want);
      sh.getRange(1, c).setFontWeight('bold').setBackground('#f4ecdc');
    }
  }
  return sh;
}

function readLessons() {
  var sh = lessonTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, LESSON_COLS).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var id = String(v[i][0] || '').trim();
    if (!id) continue;
    out.push({
      row: i + 2,
      lesson_id: id,
      schedule_id: String(v[i][1] || '').trim(),
      date: String(v[i][2] || '').trim(),
      time: String(v[i][3] || '').trim(),
      length: Number(v[i][4] || 0) || 0,
      teacher: cleanName(v[i][5]),
      student: cleanName(v[i][6]),
      status: String(v[i][7] || '').trim().toLowerCase(),
      marked_at: String(v[i][8] || '').trim(),
      marked_by: cleanName(v[i][9]),
      edited_at: String(v[i][10] || '').trim(),
      edited_by: cleanName(v[i][11]),
      created_at: String(v[i][12] || '').trim(),
      trial: String(v[i][13] || '').trim().toLowerCase() === 'yes',
      start_utc: String(v[i][14] || '').trim(),
      tz: String(v[i][15] || '').trim(),
      marked_role: String(v[i][16] || '').trim().toLowerCase(),
      late_report: String(v[i][17] || '').trim().toLowerCase()
    });
  }
  return out;
}

function lessonId() {
  return 'les' + String(new Date().getTime()).slice(-9) + String(Math.floor(Math.random() * 900) + 100);
}

function dateKey(d) {
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function addDays(d, n) {
  var x = new Date(d.getTime());
  x.setDate(x.getDate() + n);
  return x;
}

/* every lesson a schedule should have between today and the horizon */
/* The absolute instant of a wall clock in a named zone. The sheet keeps the wall clock
   (so she can read it), and this keeps the instant, so the same lesson lands on the right
   minute for a viewer in Cairo, in New York or anywhere else, DST or not. */
function startUtcOf(dateKey, time, tz) {
  var zone = String(tz || '').trim() || Session.getScriptTimeZone();
  try {
    var d = Utilities.parseDate(String(dateKey) + ' ' + String(time), zone, 'yyyy-MM-dd HH:mm');
    if (!d || isNaN(d.getTime())) return '';
    return Utilities.formatDate(d, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'");
  } catch (e) {
    return '';
  }
}

function parseDay(key) {
  var p = String(key || '').split('-');
  if (p.length !== 3) return null;
  var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return isNaN(d.getTime()) ? null : d;
}

function lessonsWanted(schedule, fromDate, toDate) {
  var days = String(schedule.days || '').split(',').map(function (x) { return Number(x); });
  var startParts = String(schedule.start_date || '').split('-');
  if (startParts.length !== 3) return [];
  var start = new Date(Number(startParts[0]), Number(startParts[1]) - 1, Number(startParts[2]));
  if (isNaN(start.getTime())) return [];
  var out = [];
  /* walk the calendar day by day from a fresh local midnight each time: a clock change
     in the middle of a long schedule must not skip or repeat a day */
  var end = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  for (var d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate()); d <= end;
       d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d < start) continue;
    if (days.indexOf(d.getDay()) < 0) continue;
    out.push(dateKey(d));
  }
  return out;
}

/* makes the lessons that should exist but do not. Safe to run any number of times:
   a lesson is unique by its schedule, date and time. */
function todayKey() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/* ---------------- making a schedule's lessons ----------------
   A schedule's lessons are made once, when she saves it, for the whole range it covers.
   Nothing fills in a missing date afterwards and no timer runs, so a lesson that was
   deleted stays deleted. When a schedule's range is extended, the dates it now reaches are
   made at the moment it is saved. */

/* the last date this schedule already has a lesson on */
function horizonOf_(sid) {
  var have = readLessons();
  var last = '';
  for (var i = 0; i < have.length; i++) {
    if (have[i].schedule_id !== sid) continue;
    if (have[i].date > last) last = have[i].date;
  }
  return last;
}

function dayAfter_(key) {
  var d = parseDay(key);
  return d ? dateKey(addDays(d, 1)) : '';
}

/* A temporary schedule governs its own period for that student: while it runs, the base
   schedule makes no lesson, and the day after it ends the base is what runs again. */
function tempCovers_(sch, date, rows) {
  var list = rows || readSchedules();
  for (var i = 0; i < list.length; i++) {
    var t = list[i];
    if (t.kind !== 'temporary') continue;
    if (t.state !== 'active') continue;
    if (t.schedule_id === sch.schedule_id) continue;
    if (normText(t.student) !== normText(sch.student)) continue;
    if (!t.start_date || !t.end_date) continue;
    if (date >= t.start_date && date <= t.end_date) return t;
  }
  return null;
}

/* the base schedule's lessons inside a temporary one's period are taken away, so that period
   belongs to the temporary schedule alone. A lesson that already happened, was marked, or has
   a saved report is a record and stays, and it still blocks a clash. */
function baseLessonsToRemove_(sid, from, to) {
  var lessons = readLessons();
  var today = todayKey();
  var reported = {};
  try {
    var d = findReports('daily', {});
    for (var i = 0; i < d.length; i++) if (d[i].lesson_id) reported[d[i].lesson_id] = 1;
  } catch (e) {}
  var out = [];
  for (var j = 0; j < lessons.length; j++) {
    var l = lessons[j];
    if (l.schedule_id !== sid) continue;
    if (l.date < from || l.date > to) continue;
    if (l.date < today) continue;
    if (l.status) continue;
    if (reported[l.lesson_id]) continue;
    out.push(l);
  }
  return out;
}

function deleteLessonRows_(rows) {
  if (!rows || !rows.length) return 0;
  var sh = lessonTab();
  var at = rows.map(function (x) { return x.row; }).sort(function (a, b) { return b - a; });
  for (var i = 0; i < at.length; i++) sh.deleteRow(at[i]);
  return at.length;
}

/* every date this schedule covers from a date on that has no lesson row yet */
function makeLessonsFor_(sch, fromKey) {
  var endDay = parseDay(sch.end_date);
  if (!endDay) return 0;
  return makeLessonsBetween_(sch, fromKey, sch.end_date);
}

/* The dates a save would make a lesson on, and nothing else: the one rule both the generator
   and the clash check read, so what is checked is exactly what would be written. */
function lessonPlan_(sch, fromKey, toKey, lessons) {
  var today = todayKey();
  var from = String(fromKey || '').trim() || today;
  if (from < today) from = today;
  if (sch.start_date && from < sch.start_date) from = sch.start_date;
  var to = String(toKey || '').trim() || String(sch.end_date || '').trim();
  if (sch.end_date && to > sch.end_date) to = sch.end_date;
  var fromDay = parseDay(from);
  var toDay = parseDay(to);
  if (!fromDay || !toDay || toDay < fromDay) return [];
  var dates = lessonsWanted(sch, fromDay, toDay);
  if (!dates.length) return [];
  var have = lessons || readLessons();
  var existing = {};
  var who = {};
  for (var i = 0; i < have.length; i++) {
    existing[have[i].schedule_id + '|' + have[i].date + '|' + have[i].time] = 1;
    /* a lesson is the same lesson whoever wrote it: a session she added herself on a date
       the schedule also covers must not be made a second time under the schedule */
    who[normText(have[i].student) + '|' + normText(have[i].teacher) + '|' + have[i].date + '|' + have[i].time] = 1;
  }
  var out = [];
  var schedRows = null;
  var isTemp = String(sch.kind || 'base') === 'temporary';
  for (var d = 0; d < dates.length; d++) {
    /* the base schedule stands aside for a temporary one's own period */
    if (!isTemp && !sch.noTempSkip) {
      if (!schedRows) schedRows = readSchedules();
      if (tempCovers_(sch, dates[d], schedRows)) continue;
    }
    var t = timeOn_(sch, dates[d]);
    if (existing[sch.schedule_id + '|' + dates[d] + '|' + t]) continue;
    if (who[normText(sch.student) + '|' + normText(sch.teacher) + '|' + dates[d] + '|' + t]) continue;
    out.push(dates[d]);
  }
  return out;
}

/* every date this schedule covers between two dates that has no lesson row yet */
function makeLessonsBetween_(sch, fromKey, toKey) {
  var dates = lessonPlan_(sch, fromKey, toKey, null);
  if (!dates.length) return 0;
  var rows = [];
  for (var d = 0; d < dates.length; d++) {
    var when = timeOn_(sch, dates[d]);
    rows.push(lessonRow_({
      lesson_id: lessonId(), schedule_id: sch.schedule_id, date: dates[d], time: when,
      length: lengthOn_(sch, dates[d]), teacher: sch.teacher, student: sch.student, created_at: nowStamp(),
      start_utc: startUtcOf(dates[d], when, sch.tz), tz: sch.tz || ''
    }));
  }
  if (!rows.length) return 0;
  var sh = lessonTab();
  var last = sh.getLastRow();
  if (last < 2) sh.getRange(2, 1, rows.length, LESSON_COLS).setValues(rows);
  else sh.getRange(last + 1, 1, rows.length, LESSON_COLS).setValues(rows);
  return rows.length;
}

/* ---------------- a save never double books a teacher or a student ----------------
   Two lessons clash when their real intervals overlap on one date. A lesson occupies from its
   start to its start plus its length, so 19:00-19:30 and 19:30-20:00 touch and do not clash.
   Only the dates a save would actually make are checked: a date the schedule already has a row
   for is not made again, so it is not checked, and a schedule's own rows are never a clash. */

function minutesOf_(time) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(time || '').trim());
  if (!m) return -1;
  var h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return -1;
  return h * 60 + mi;
}

function spanOf_(time, length) {
  var s = minutesOf_(time);
  var len = Number(length || 0) || 0;
  if (s < 0 || len <= 0) return null;
  return [s, s + len];
}

function hhmmOf_(mins) {
  var m = Math.max(0, Number(mins) || 0);
  return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
}

/* touching ends are not an overlap: 19:00-19:30 and 19:30-20:00 sit next to each other */
function overlap_(a, b) { return a[0] < b[1] && b[0] < a[1]; }

/* every lesson already on one of these dates that overlaps the one about to be made, for the
   same teacher or for the same student whoever the teacher is. A schedule's own rows are never
   a clash, and an edit's own row is not a clash with itself. A trial that has no student yet is
   checked on the teacher alone rather than refused for the missing name. */
function scheduleClashes_(sch, dates, lessons, skip) {
  if (!dates || !dates.length) return [];
  var day = {};
  for (var i = 0; i < dates.length; i++) day[dates[i]] = 1;
  var have = lessons || readLessons();
  var periods = {};
  var rows = readSchedules();
  for (var r = 0; r < rows.length; r++) periods[rows[r].schedule_id] = rows[r];
  var seen = {};
  var out = [];
  for (var j = 0; j < have.length; j++) {
    var l = have[j];
    if (!day[l.date]) continue;
    if (sch.schedule_id && l.schedule_id === sch.schedule_id) continue;
    if (skip && skip.lesson_id && l.lesson_id === skip.lesson_id) continue;
    var want = spanOf_(timeOn_(sch, l.date), sch.length);
    var span = spanOf_(l.time, l.length);
    if (!want || !span || !overlap_(want, span)) continue;
    var sameTeacher = !!normText(sch.teacher) && normText(l.teacher) === normText(sch.teacher);
    var sameStudent = !!normText(sch.student) && normText(l.student) === normText(sch.student);
    if (!sameTeacher && !sameStudent) continue;
    var key = l.schedule_id + '|' + l.date + '|' + l.time;
    if (seen[key]) continue;
    seen[key] = 1;
    var p = periods[l.schedule_id] || null;
    out.push({
      kind: sameTeacher ? 'teacher' : 'student',
      date: l.date,
      from: l.time,
      to: hhmmOf_(span[1]),
      teacher: l.teacher,
      student: l.student,
      schedule_id: l.schedule_id,
      period_start: p ? p.start_date : '',
      period_end: p ? p.end_date : ''
    });
  }
  out.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return minutesOf_(a.from) - minutesOf_(b.from);
  });
  return out;
}

/* what a save answers instead of writing a schedule row or a lesson */
function conflictOut_(clashes) {
  var shown = clashes.slice(0, 3);
  return { ok: false, error: 'conflict', version: VERSION, conflicts: shown,
           more: clashes.length - shown.length, total: clashes.length };
}

/* The lessons that already exist follow the new values of a schedule: each row is written
   in place, never deleted and never recreated, so a date she removed stays removed. A lesson
   the teacher already marked, or that has a saved report, is a record and is left as it is. */
function updateFutureLessons_(sid, sch, today) {
  var sh = lessonTab();
  var lessons = readLessons();
  var reported = {};
  try {
    var d = findReports('daily', {});
    for (var i = 0; i < d.length; i++) if (d[i].lesson_id) reported[d[i].lesson_id] = 1;
  } catch (e) {}
  var zone = String(sch.tz || '').trim() || Session.getScriptTimeZone();
  var touched = 0;
  for (var j = 0; j < lessons.length; j++) {
    var l = lessons[j];
    if (l.schedule_id !== sid) continue;
    if (l.date < today) continue;
    if (l.status) continue;
    if (reported[l.lesson_id]) continue;
    var wantTime = timeOn_(sch, l.date);
    var wantLength = lengthOn_(sch, l.date);
    if (l.time === wantTime && l.length === wantLength
        && normText(l.teacher) === normText(sch.teacher) && normText(l.student) === normText(sch.student)) continue;
    sh.getRange(l.row, 4, 1, 4).setValues([[wantTime, wantLength, sch.teacher, sch.student]]);
    sh.getRange(l.row, lessonCol_('start_utc')).setValue(startUtcOf(l.date, wantTime, zone));
    sh.getRange(l.row, lessonCol_('tz')).setValue(zone);
    touched++;
  }
  return touched;
}

/* the nightly refill of an older build is gone: any trigger it made is taken away here */
function dropNightly_() {
  try {
    var all = ScriptApp.getProjectTriggers();
    for (var i = 0; i < all.length; i++) {
      var fn = all[i].getHandlerFunction ? all[i].getHandlerFunction() : '';
      if (fn === 'nightlyLessons') ScriptApp.deleteTrigger(all[i]);
    }
  } catch (e) {}
}

/* kept only so a trigger that outlives its deletion has nothing to do */
function nightlyLessons() {}

/* "make the lessons" now only makes the dates a schedule reaches beyond what it already has */
function generateLessons(body) {
  requireScheduleEditor(body);
  dropNightly_();
  var all = readSchedules().filter(function (s) { return s.state === 'active'; });
  var made = 0;
  for (var i = 0; i < all.length; i++) {
    made += makeLessonsFor_(all[i], dayAfter_(horizonOf_(all[i].schedule_id)));
  }
  return { ok: true, version: VERSION, created: made, schedules: all.length, horizon: '' };
}

/* the lessons a person should see: their own if they are a teacher or a student */
/* one lesson, for the report form opened from a lesson card */
function lessonGet(body) {
  var id = String((body && body.lesson_id) || '').trim();
  if (!id) throw new Error('missing lesson');
  var role = String((body && body.__role) || '');
  var me = cleanName(body && body.__staff);   /* the token, never a name in the request */
  var lessons = readLessons();
  var found = null;
  for (var i = 0; i < lessons.length; i++) if (lessons[i].lesson_id === id) found = lessons[i];
  if (!found) throw new Error('lesson not found');
  if (role === 'teacher' && normText(found.teacher) !== normText(me)) throw new Error('not-admin');
  if (role === 'student' && normText(found.student) !== normText(me)) throw new Error('not-admin');
  return { ok: true, version: VERSION, lesson: found };
}

function lessonList(body) {
  var role = String((body && body.__role) || '');
  var all = readLessons();
  var from = String((body && body.from) || '').trim();
  var to = String((body && body.to) || '').trim();
  var me = cleanName(body && body.__staff);   /* the token, never a name in the request */
  var out = all;
  if (role === 'teacher') out = all.filter(function (x) { return normText(x.teacher) === normText(me); });
  else if (role === 'student') out = all.filter(function (x) { return normText(x.student) === normText(me); });
  else if (role === 'admin' || role === 'support' || role === 'supervision') out = all;
  else throw new Error('not-admin');
  if (from) out = out.filter(function (x) { return x.date >= from; });
  if (to) out = out.filter(function (x) { return x.date <= to; });
  /* date and time are one key, earliest first: the days run in order, and inside a day the
     earliest lesson is the first row. A lesson with no time sorts with the day's start, so it
     never lands in the middle of the day. */
  out.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return minutesOf_(a.time) - minutesOf_(b.time);
  });
  /* which of them already have a saved report: a lesson without one is not paid.
     The same pass keeps the moment each report was added, which is what a student's bell
     counts its twelve hours from. */
  var withReport = {};
  var addedBy = {};
  try {
    var d = findReports('daily', {});
    for (var i = 0; i < d.length; i++) if (d[i].lesson_id) {
      withReport[d[i].lesson_id] = 1;
      if (d[i].added) addedBy[d[i].lesson_id] = d[i].added;
    }
  } catch (e) {}
  /* a lesson carried over from a pattern that changed no longer matches its schedule:
     it keeps its mark and its report, and the list says so rather than hiding it */
  var bySchedule = {};
  try {
    var schs = readSchedules();
    for (var s = 0; s < schs.length; s++) bySchedule[schs[s].schedule_id] = schs[s];
  } catch (e2) {}
  var zones = {};
  var zoomBy = {};
  var labelBy = {};
  try {
    var placesAll = readPlaces();
    zones = zoneMap(placesAll);
    for (var pz = 0; pz < placesAll.length; pz++) {
      if (placesAll[pz].zoom) zoomBy[normText(placesAll[pz].name) + '|' + placesAll[pz].role] = placesAll[pz].zoom;
      if (placesAll[pz].zone_label) labelBy[normText(placesAll[pz].name) + '|' + placesAll[pz].role] = placesAll[pz].zone_label;
    }
  } catch (e4) { zones = {}; }
  out = out.slice(0, 3000).map(function (x) {
    x.has_report = !!withReport[x.lesson_id];
    /* where the student is, so a teacher or an admin can see that student's own clock */
    x.student_zone = zoneOf(zones, x.student, 'student');
    /* each person's own Zoom room, if they have one */
    x.teacher_zoom = zoomBy[normText(x.teacher) + '|teacher'] || '';
    x.student_zoom = zoomBy[normText(x.student) + '|student'] || '';
    x.student_zone_label = labelBy[normText(x.student) + '|student'] || '';
    /* supervision and a student see the lesson, never how it went:
       the status and the report are not sent to them at all */
    if (role === 'supervision' || role === 'student') {
      delete x.marked_at;
      delete x.marked_by;
      delete x.edited_at;
      delete x.edited_by;
      delete x.has_report;
    }
    /* a student reads how their own past lesson went — attended, absent, an apology from either
       side — and nothing more: who recorded it and when stays with the staff side */
    if (role === 'supervision') delete x.status;
    /* a student is told a report arrived, and nothing about how the lesson went:
       the moment it was added, in the device's own clock */
    if (role === 'student') x.report_ms = stampMs_(addedBy[x.lesson_id] || '');
    var sch = bySchedule[x.schedule_id];
    if (sch) {
      var fits = false;
      try {
        var one = parseDay(x.date);
        fits = sch.time === x.time && one && lessonsWanted(sch, one, one).length > 0;
      } catch (e3) { fits = false; }
      x.on_schedule = !!fits;
    } else {
      x.on_schedule = false;
    }
    return x;
  });
  return { ok: true, version: VERSION, lessons: out };
}

/* ---------------- who may change a recorded status ----------------
   Every status row keeps the role that set it. Whoever recorded it may change it, and
   administration stands above everyone: a teacher may correct their own mark and nobody
   else's, support may change what support recorded, and a status support or a teacher
   recorded is administration's alone. A lesson with no status yet is open to all three. */

function canSetStatus_(role, me, l) {
  if (!l.status) return true;
  if (role === 'admin') return true;
  /* support may set a status, and may correct one the teacher recorded. A mark administration
     recorded is administration's alone. */
  if (role === 'support') {
    var by = String(l.marked_role || '');
    return by === 'teacher' || by === 'support';
  }
  /* a teacher's mark is final: once chosen it stands, and only administration changes it */
  return false;
}

/* When a lesson may be marked at all: on its own date, from its own start time, and not after
   that day has ended. Both bounds are read in the lesson's own timezone. */
function markWindow_(l) {
  var zone = String(l.tz || '').trim() || Session.getScriptTimeZone();
  var now = new Date();
  var today = Utilities.formatDate(now, zone, 'yyyy-MM-dd');
  /* the teacher records a lesson on its own day only. After midnight its day has gone, and
     recording it is administration's and support's: the notification he sees for it is read-only. */
  if (String(l.date) < today) return 'day-passed';
  if (String(l.date) > today) return 'too-early';
  var start = null;
  var iso = String(l.start_utc || '');
  if (iso) { var d = new Date(iso); if (!isNaN(d.getTime())) start = d; }
  if (!start) {
    var built = startUtcOf(l.date, l.time, zone);
    if (built) { var b = new Date(built); if (!isNaN(b.getTime())) start = b; }
  }
  if (start && now.getTime() < start.getTime()) return 'too-early';
  return 'open';
}

/* the refusal the page turns into a sentence: who recorded it, and that admin alone can change it */
function lockedOut_(l) {
  return { ok: false, error: 'locked', version: VERSION, lesson_id: l.lesson_id,
           recorded_by: l.marked_by || '', recorded_role: String(l.marked_role || '') };
}

/* the teacher's tap is final. Administration may correct a recorded lesson. */
/* A lesson on its own, outside any schedule: a single session, or a trial.
   A trial never counts for money, whatever its status or its report. */
function lessonAdd(body) {
  requireScheduleEditor(body);
  var date = normDate(body.date);
  var time = cleanTime(body.time);
  var length = Number(body.length || 0) || 0;
  var teacher = cleanName(body.teacher);
  var student = cleanName(body.student);
  var trial = !!body.trial;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('missing date');
  if (!time) throw new Error('missing time');
  if (length < 15 || length > 240) throw new Error('bad length');
  if (!teacher) throw new Error('missing teacher');
  if (!student) throw new Error('missing student');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = lessonTab();
    var lessons = readLessons();
    /* the same student, teacher, date and time twice is one lesson, not two */
    for (var i = 0; i < lessons.length; i++) {
      var l = lessons[i];
      if (normText(l.student) === normText(student) && normText(l.teacher) === normText(teacher)
          && l.date === date && l.time === time) throw new Error('duplicate-lesson');
    }
    /* and it may not land on top of a lesson the teacher or the student already has */
    var clash = scheduleClashes_({
      schedule_id: '', student: student, teacher: teacher, time: time, length: length
    }, [date], lessons, null);
    if (clash.length) return conflictOut_(clash);
    var id = lessonId();
    var zone = String(body.tz || '').trim() || Session.getScriptTimeZone();
    var row = lessonRow_({
      lesson_id: id, date: date, time: time, length: length, teacher: teacher, student: student,
      created_at: nowStamp(), trial: trial ? 'yes' : '', start_utc: startUtcOf(date, time, zone), tz: zone
    });
    var last = sh.getLastRow();
    if (last < 2) sh.getRange(2, 1, 1, LESSON_COLS).setValues([row]);
    else sh.getRange(last + 1, 1, 1, LESSON_COLS).setValues([row]);
    return { ok: true, version: VERSION, lesson_id: id, trial: trial };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- where each person is and how old they are: two columns beside the name ---------- */
var ZONE_HEADER = 'المنطقة';
var AGE_HEADER = 'العمر';
var LANG_HEADER = 'اللغة';
var SINCE_HEADER = 'بدأ من';   /* a student's start date, the last column of the Student tab */
var ZOOM_HEADER = 'رابط الزوم';   /* that person's own room: a teacher's, or a student's */
/* the place as she typed it: EST stays EST on the screen, while the zone beside it does the work */
var ZONE_LABEL_HEADER = 'المنطقة كما كُتبت';
var LANGS = ['ar', 'en'];
var DEFAULT_ZONE = 'Africa/Cairo';

/* the Student and Teacher tabs carry the place and the age beside the name */
function personTab(kind) {
  var sh = tab(kind);
  if (!String(sh.getRange(1, 2).getValue() || '').trim()) {
    sh.getRange(1, 2).setValue(ZONE_HEADER);
    sh.getRange(1, 2).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(2, 150);
  }
  if (!String(sh.getRange(1, 3).getValue() || '').trim()) {
    sh.getRange(1, 3).setValue(AGE_HEADER);
    sh.getRange(1, 3).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(3, 80);
  }
  if (!String(sh.getRange(1, 4).getValue() || '').trim()) {
    sh.getRange(1, 4).setValue(LANG_HEADER);
    sh.getRange(1, 4).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(4, 100);
  }
  /* the date a student started with her: the last column of the Student tab only, so
     nothing already in the sheet moves */
  if (kind === 'student' && !String(sh.getRange(1, 5).getValue() || '').trim()) {
    sh.getRange(1, 5).setValue(SINCE_HEADER);
    sh.getRange(1, 5).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(5, 110);
  }
  /* the state or province she picked: the last column of the tab, added like the others */
  var stateCol = kind === 'student' ? 9 : 11;
  if (!String(sh.getRange(1, stateCol).getValue() || '').trim()) {
    sh.getRange(1, stateCol).setValue(STATE_HEADER);
    sh.getRange(1, stateCol).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(stateCol, 130);
  }
  /* the person's own Zoom room: the last column of the tab, so nothing already there moves */
  var zoomCol = kind === 'student' ? 6 : 5;
  if (!String(sh.getRange(1, zoomCol).getValue() || '').trim()) {
    sh.getRange(1, zoomCol).setValue(ZOOM_HEADER);
    sh.getRange(1, zoomCol).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(zoomCol, 220);
  }
  var labelCol = kind === 'student' ? 7 : 6;
  if (!String(sh.getRange(1, labelCol).getValue() || '').trim()) {
    sh.getRange(1, labelCol).setValue(ZONE_LABEL_HEADER);
    sh.getRange(1, labelCol).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(labelCol, 130);
  }
  return sh;
}

function readPlaces() {
  var out = [];
  ['student', 'teacher'].forEach(function (kind) {
    var sh = personTab(kind);
    var last = sh.getLastRow();
    if (last < 2) return;
    var cols = kind === 'student' ? 9 : 11;
    var v = sh.getRange(2, 1, last - 1, cols).getDisplayValues();
    for (var i = 0; i < v.length; i++) {
      var name = cleanName(v[i][0]);
      if (!name) continue;
      out.push({ name: name, role: kind, zone: String(v[i][1] || '').trim(), age: String(v[i][2] || '').trim(),
                 lang: cleanLang(v[i][3]),
                 since: kind === 'student' ? String(v[i][4] || '').trim() : '',
                 zoom: String(v[i][kind === 'student' ? 5 : 4] || '').trim(),
                 zone_label: String(v[i][kind === 'student' ? 6 : 5] || '').trim(),
                 state: String(v[i][kind === 'student' ? 8 : 10] || '').trim() });
    }
  });
  return out;
}

function cleanLang(v) {
  var t = String(v || '').trim().toLowerCase();
  if (t === 'en' || t === 'english' || t === 'إنجليزي' || t === 'انجليزي' || t === 'foreign' || t === 'أجنبي' || t === 'اجنبي') return 'en';
  return 'ar';
}

/* a student's language: Arabic unless the sheet says English */
function langOf(places, name) {
  for (var i = 0; i < places.length; i++) {
    if (normText(places[i].name) === normText(name) && places[i].role === 'student') return places[i].lang || 'ar';
  }
  return 'ar';
}

function zoneMap(places) {
  var m = {};
  for (var i = 0; i < places.length; i++) if (places[i].zone) m[normText(places[i].name) + '|' + places[i].role] = places[i].zone;
  return m;
}

/* the zone of one person, Egypt when nothing is set */
function zoneOf(map, name, role) {
  return map[normText(name) + '|' + (role || 'student')] || map[normText(name) + '|student'] || DEFAULT_ZONE;
}

/* a zone the system actually knows; a made-up name is refused rather than stored */
function isKnownZone(zone) {
  try {
    Utilities.formatDate(new Date(), String(zone), 'yyyy-MM-dd');
    return true;
  } catch (e) {
    return false;
  }
}

/* writes one person's place and age in the row that carries their name */
/* a link a phone can open, or nothing: a half-typed address is refused rather than stored */
function cleanZoom(v) {
  var t = String(v === undefined || v === null ? '' : v).trim();
  if (!t) return '';
  if (t.length > 500) throw new Error('bad zoom');
  if (!/^https?:\/\//i.test(t)) throw new Error('bad zoom');
  return t;
}

function personWrite_(name, kind, zone, age, lang, since, who, zoom, label, state) {
  var sh = personTab(kind);
  var last = sh.getLastRow();
  if (last < 2) return false;
  var v = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (var i = 0; i < v.length; i++) {
    if (normText(v[i][0]) === normText(name)) {
      if (zone !== null && zone !== undefined && zone !== '') sh.getRange(i + 2, 2).setValue(zone);
      if (age !== null && age !== undefined && age !== '') sh.getRange(i + 2, 3).setValue(Number(age));
      if (lang === 'ar' || lang === 'en') sh.getRange(i + 2, 4).setValue(lang === 'en' ? 'إنجليزي' : 'عربي');
      /* a date she picked, or an empty cell when she cleared it: never an invented date */
      if (kind === 'student' && since !== undefined && since !== null) sh.getRange(i + 2, 5).setValue(String(since));
      /* the Zoom column: written when one was sent, left alone when the field was not offered */
      if (zoom !== undefined) {
        var zc = kind === 'student' ? 6 : 5;
        sh.getRange(i + 2, zc).setNumberFormat('@');
        sh.getRange(i + 2, zc).setValue(String(zoom || ''));
      }
      if (label !== undefined) {
        var lc = kind === 'student' ? 7 : 6;
        sh.getRange(i + 2, lc).setNumberFormat('@');
        sh.getRange(i + 2, lc).setValue(String(label || ''));
      }
      if (state !== undefined) {
        var sc = kind === 'student' ? 9 : 11;
        sh.getRange(i + 2, sc).setNumberFormat('@');
        sh.getRange(i + 2, sc).setValue(String(state || '').slice(0, 80));
      }
      return true;
    }
  }
  return false;
}

/* administration sets where a person is, and how old they are */
function zoneSet(body) {
  requireScheduleEditor(body);   /* administration and support, like adding a student */
  var name = cleanName(body.name);
  var role = String(body.role || 'student').trim().toLowerCase();
  var zone = String(body.zone || '').trim();
  var age = (body.age === undefined || body.age === null || body.age === '') ? '' : Number(body.age);
  var lang = String(body.lang || '').trim().toLowerCase();
  if (!name) throw new Error('missing name');
  if (role !== 'student' && role !== 'teacher') throw new Error('bad role');
  if (lang && LANGS.indexOf(lang) < 0) throw new Error('bad language');
  if (zone && (!/^[A-Za-z]+\/[A-Za-z_]+$|^UTC$/.test(zone) || !isKnownZone(zone))) throw new Error('bad zone');
  if (age !== '' && (!(age >= 0) || age > 120)) throw new Error('bad age');
  var since = String(body.since === undefined || body.since === null ? '' : body.since).trim();
  if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error('bad since date');
  var zoom = body.zoom === undefined ? undefined : cleanZoom(body.zoom);
  var label = body.zone_label === undefined ? undefined : String(body.zone_label || '').trim().slice(0, 60);
  var state = body.state === undefined ? undefined : String(body.state || '').trim().slice(0, 80);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (!personWrite_(name, role, zone, age, lang, role === 'student' ? since : undefined,
                      cleanName(body.__staff) || cleanName(body.actor), zoom, label, state)) throw new Error('missing name');
    return { ok: true, version: VERSION, places: readPlaces() };
  } finally {
    lock.releaseLock();
  }
}

function zoneList(body) {
  var role = String((body && body.__role) || '');
  var me = cleanName(body && body.__staff);   /* the token, never a name in the request */
  var all = readPlaces();
  if (role === 'admin' || role === 'support' || role === 'supervision') {
    return { ok: true, version: VERSION, zones: all, places: all };
  }
  if (role === 'teacher' || role === 'student') {
    var mine = all.filter(function (z) { return normText(z.name) === normText(me); });
    var own = mine.length ? String(mine[0].zoom || '') : '';
    var ownLabel = mine.length ? String(mine[0].zone_label || '') : '';
    return { ok: true, version: VERSION, zones: mine, places: mine, me: zoneOf(zoneMap(all), me, role),
             zoom: own, me_label: ownLabel };
  }
  throw new Error('not-admin');
}

/* ---------- money: each teacher's hourly rate, and when it took effect ---------- */
var RATE_TAB = 'Rates';
/* the rates live in one place, named outright: the Settings spreadsheet. They are never read
   from, or written to, any other copy of a Rates tab. */
var RATES_SHEET_ID = '1WfgvvO_w2eXOxOaueTRnvKV0xhg6faaBcMcfeKblTho';
var RATE_HEADERS = ['teacher', 'lang', 'rate', 'from_date', 'created_at', 'created_by'];

function rateTab() {
  var ss = RATES_SHEET_ID ? SpreadsheetApp.openById(RATES_SHEET_ID) : openSettings();
  var sh = ss.getSheetByName(RATE_TAB);
  if (!sh) {
    sh = ss.insertSheet(RATE_TAB);
    sh.getRange(1, 1, 1, RATE_HEADERS.length).setValues([RATE_HEADERS]);
    sh.getRange(1, 1, 1, RATE_HEADERS.length).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
    sh.getRange('C:C').setNumberFormat('@');
  }
  return sh;
}

function readRates() {
  var sh = rateTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, RATE_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var teacher = cleanName(v[i][0]);
    var rawLang = String(v[i][1] || '').trim().toLowerCase();
    var lang = (rawLang === 'ar' || rawLang === 'en') ? rawLang : 'both';
    var rate = Number(String(v[i][2] || '').replace(',', '.')) || 0;
    var from = String(v[i][3] || '').trim();
    if (!teacher || !/^\d{4}-\d{2}-\d{2}$/.test(from)) continue;
    out.push({ row: i + 2, teacher: teacher, lang: lang, rate: rate, from_date: from,
               created_at: String(v[i][4] || '').trim(), created_by: cleanName(v[i][5]) });
  }
  return out;
}

/* the rate that was in force on a lesson's date: the latest one that started on or before it */
function rateOn(rates, teacher, date, lang) {
  var mine = [];
  for (var i = 0; i < rates.length; i++) {
    var r = rates[i];
    if (normText(r.teacher) !== normText(teacher)) continue;
    if (r.from_date > date) continue;
    mine.push(r);
  }
  if (!mine.length) return null;
  function latest(list) {
    var best = null;
    for (var j = 0; j < list.length; j++) if (!best || list[j].from_date > best.from_date) best = list[j];
    return best;
  }
  /* the rate for that language, if she set one */
  var exact = latest(mine.filter(function (x) { return x.lang === (lang || 'ar'); }));
  if (exact) return exact;
  /* a rate set for both languages covers either */
  var both = latest(mine.filter(function (x) { return x.lang === 'both'; }));
  if (both) return both;
  /* only one language is priced: it is the rate she has, and the money page says so */
  var langs = {};
  mine.forEach(function (x) { langs[x.lang] = 1; });
  if (Object.keys(langs).length === 1) return latest(mine);
  return null;
}

/* true when the teacher is priced for one language only */
function singleRate(rates, teacher) {
  var langs = {};
  for (var i = 0; i < rates.length; i++) {
    if (normText(rates[i].teacher) !== normText(teacher)) continue;
    langs[rates[i].lang] = 1;
  }
  return Object.keys(langs).length === 1;
}

/* administration sets a rate, and the date it takes effect, so an old month keeps its own rate */
function rateSet(body) {
  checkTeacherEdit(body);   /* administration and support, the same teacher record */
  var teacher = cleanName(body.teacher);
  var rate = Number(String(body.rate === undefined || body.rate === null ? '' : body.rate).replace(',', '.'));
  var from = normDate(body.from_date);
  var lang = String(body.lang || '').trim().toLowerCase();
  if (lang !== 'ar' && lang !== 'en') lang = 'both';
  if (!teacher) throw new Error('missing teacher');
  if (!(rate >= 0)) throw new Error('bad rate');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new Error('missing from date');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = rateTab();
    var rows = readRates();
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (normText(rows[i].teacher) === normText(teacher) && rows[i].from_date === from
          && rows[i].lang === lang) target = rows[i];
    }
    if (target) {
      sh.getRange(target.row, 3, 1, 1).setValues([[rate]]);
    } else {
      var last = sh.getLastRow();
      var row = [teacher, lang, rate, from, nowStamp(), cleanName(body.__staff) || cleanName(body.actor)];
      if (last < 2) sh.getRange(2, 1, 1, RATE_HEADERS.length).setValues([row]);
      else sh.getRange(last + 1, 1, 1, RATE_HEADERS.length).setValues([row]);
    }
    return { ok: true, version: VERSION, rates: readRates() };
  } finally {
    lock.releaseLock();
  }
}

function rateList(body) {
  var role = String((body && body.__role) || '');
  var me = cleanName(body && body.__staff);
  var all = readRates();
  /* the teacher's own record shows his rates to administration and support alike;
     the money totals page stays administration's */
  if (role === 'admin' || role === 'support') return { ok: true, version: VERSION, rates: all };
  if (role === 'teacher') {
    return { ok: true, version: VERSION,
             rates: all.filter(function (r) { return normText(r.teacher) === normText(me); }) };
  }
  throw new Error('not-admin');
}

/* ---------- money: each student's monthly amount, and the day the cycle runs from ---------- */
/* A student's amount lives in its own tab of the settings file, the way teacher rates do:
   the Student tab is read by fixed column position, so no money column goes there. */
var FEE_TAB = 'StudentFees';
var FEE_HEADERS = ['student', 'monthly_usd', 'from_date', 'created_at', 'created_by'];

function feeTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(FEE_TAB);
  if (!sh) {
    sh = ss.insertSheet(FEE_TAB);
    sh.getRange(1, 1, 1, FEE_HEADERS.length).setValues([FEE_HEADERS]);
    sh.getRange(1, 1, 1, FEE_HEADERS.length).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
    sh.getRange('B:B').setNumberFormat('@');
  }
  return sh;
}

function readFees() {
  var sh = feeTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, FEE_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var student = cleanName(v[i][0]);
    if (!student) continue;
    var amount = Number(String(v[i][1] || '').replace(',', '.'));
    var from = String(v[i][2] || '').trim();
    out.push({ row: i + 2, student: student,
               monthly_usd: (isNaN(amount) ? '' : amount),
               from_date: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : '',
               created_at: String(v[i][3] || '').trim(), created_by: cleanName(v[i][4]) });
  }
  return out;
}

/* the amount in force for a student: the latest one that started on or before that date,
   so a raised amount does not rewrite the months before it */
function feeOn(fees, student, date) {
  var best = null;
  for (var i = 0; i < fees.length; i++) {
    var f = fees[i];
    if (normText(f.student) !== normText(student)) continue;
    if (date && f.from_date && f.from_date > date) continue;
    if (!best || String(f.from_date) >= String(best.from_date)) best = f;
  }
  return best;
}

/* administration and support set a student's monthly amount, with the date it takes effect */
function feeSet(body) {
  requireMoney(body);
  var student = cleanName(body.student);
  var raw = (body.monthly_usd === undefined || body.monthly_usd === null) ? '' : body.monthly_usd;
  var amount = Number(String(raw).replace(',', '.'));
  var from = normDate(body.from_date);
  if (!student) throw new Error('missing student');
  if (String(raw).trim() === '' || !(amount >= 0)) throw new Error('bad amount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new Error('missing from date');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = feeTab();
    var rows = readFees();
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (normText(rows[i].student) === normText(student) && rows[i].from_date === from) target = rows[i];
    }
    if (target) {
      sh.getRange(target.row, 2, 1, 1).setValues([[amount]]);
    } else {
      var last = sh.getLastRow();
      var row = [student, amount, from, nowStamp(), cleanName(body.__staff) || cleanName(body.actor)];
      if (last < 2) sh.getRange(2, 1, 1, FEE_HEADERS.length).setValues([row]);
      else sh.getRange(last + 1, 1, 1, FEE_HEADERS.length).setValues([row]);
    }
    return { ok: true, version: VERSION, fees: readFees() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- the payment cycle: the day a student pays, month by month ---------- */
/* The day is the one she started on. A month too short takes that month's last day, and the
   month after returns to her own day: starting on the 31st pays 28 February, then 31 March. */
function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }   /* m is 1-12 */

function payDayIn(since, y, m) {
  var s = String(since || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  var day = Number(s.slice(8, 10));
  if (!(day >= 1)) return '';
  var last = daysInMonth(y, m);
  return y + '-' + pad2(m) + '-' + pad2(Math.min(day, last));
}

function cairoToday() { return Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'); }

/* who pays today: each student whose payment day falls on this date, with the amount in force */
function feesDue(body) {
  checkTeacherEdit(body);   /* administration and support, the same people who set the amounts */
  var role = String((body && body.__role) || '');
  if (!role) { var who = staffByPass(body && body.pass); role = who ? who.role : ''; }
  var day = normDate(body && body.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) day = cairoToday();
  var y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7));
  var places = readPlaces();
  var fees = readFees();
  var due = [];
  for (var i = 0; i < places.length; i++) {
    var p = places[i];
    if (p.role !== 'student' || !p.since) continue;
    if (payDayIn(p.since, y, m) !== day) continue;
    var f = feeOn(fees, p.name, day);
    /* support is told the day came and nothing about the money: the amount never leaves here */
    var amount = (role === 'support') ? '' : ((f && f.monthly_usd !== '') ? f.monthly_usd : '');
    due.push({ student: p.name, amount: amount, since: p.since });
  }
  due.sort(function (a, b) { return String(a.student).localeCompare(String(b.student), 'ar'); });
  return { ok: true, version: VERSION, date: day, due: due };
}

/* ---------- money: a deduction she adds herself, with the reason it is there ---------- */
/* A mistake, a fine, anything the counts cannot see: one row per deduction, dated, so it lands
   in the month she was looking at and shows on that month's receipt. */
var DED_TAB = 'Deductions';
var DED_HEADERS = ['teacher', 'amount', 'reason', 'date', 'created_at', 'created_by'];

function dedTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(DED_TAB);
  if (!sh) {
    sh = ss.insertSheet(DED_TAB);
    sh.getRange(1, 1, 1, DED_HEADERS.length).setValues([DED_HEADERS]);
    sh.getRange(1, 1, 1, DED_HEADERS.length).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
    sh.getRange('B:B').setNumberFormat('@');
  }
  return sh;
}

function readDeductions() {
  var sh = dedTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, DED_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var teacher = cleanName(v[i][0]);
    var amount = Number(String(v[i][1] || '').replace(',', '.'));
    var date = String(v[i][3] || '').trim();
    if (!teacher || isNaN(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    out.push({ row: i + 2, teacher: teacher, amount: amount,
               reason: String(v[i][2] || '').trim(), date: date,
               created_at: String(v[i][4] || '').trim(), created_by: cleanName(v[i][5]) });
  }
  return out;
}

/* only the rows inside the period being read, and only this teacher's */
function deductionsFor(list, teacher, from, to) {
  return (list || []).filter(function (d) {
    return normText(d.teacher) === normText(teacher) && d.date >= from && d.date <= to;
  });
}

function deductionSet(body) {
  requireMoney(body);
  checkTeacherEdit(body);
  var teacher = cleanName(body && body.teacher);
  var raw = (body && body.amount === undefined) ? '' : body.amount;
  var amount = Number(String(raw).replace(',', '.'));
  var reason = String((body && body.reason) || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  var date = normDate(body && body.date);
  if (!teacher) throw new Error('missing teacher');
  if (String(raw).trim() === '' || !(amount > 0)) throw new Error('bad amount');
  if (!reason) throw new Error('missing reason');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = cairoToday();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = dedTab();
    var last = sh.getLastRow();
    var row = [teacher, amount, reason, date, nowStamp(), cleanName(body.__staff) || cleanName(body.actor)];
    if (last < 2) sh.getRange(2, 1, 1, DED_HEADERS.length).setValues([row]);
    else sh.getRange(last + 1, 1, 1, DED_HEADERS.length).setValues([row]);
    return { ok: true, version: VERSION, deductions: readDeductions() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- a student's payment for a month: she marks it paid from his own receipt ---------- */
/* One row per student per month. Pressing «تم الدفع» again on a month already paid keeps the first
   stamp: the day the money came in is not rewritten by a second tap. */
var PAID_TAB = 'StudentPaid';
var PAID_HEADERS = ['student', 'month', 'amount', 'paid_at', 'paid_by'];

function paidTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(PAID_TAB);
  if (!sh) {
    sh = ss.insertSheet(PAID_TAB);
    sh.getRange(1, 1, 1, PAID_HEADERS.length).setValues([PAID_HEADERS]);
    sh.getRange(1, 1, 1, PAID_HEADERS.length).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
    sh.getRange('C:C').setNumberFormat('@');
  }
  return sh;
}

function readPaid() {
  var sh = paidTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, PAID_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var student = cleanName(v[i][0]);
    var month = String(v[i][1] || '').trim();
    if (!student || !/^\d{4}-\d{2}$/.test(month)) continue;
    out.push({ row: i + 2, student: student, month: month,
               amount: String(v[i][2] || '').trim(),
               paid_at: String(v[i][3] || '').trim(), paid_by: cleanName(v[i][4]) });
  }
  return out;
}

function paidFor(list, name, month) {
  var found = null;
  (list || []).forEach(function (x) {
    if (normText(x.student) === normText(name) && x.month === month) found = x;
  });
  return found;
}

/* every student of the month with his state: paid or not, and the day he is due */
function feePaidList(body) {
  requireMoney(body);
  checkTeacherEdit(body);
  var month = String((body && body.month) || '').trim();
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('missing month');
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  var to = month + '-' + pad2(daysInMonth(y, m));
  var places = readPlaces(), fees = readFees(), paid = readPaid();
  var out = [];
  for (var i = 0; i < places.length; i++) {
    if (places[i].role !== 'student') continue;
    var p = places[i];
    var f = feeOn(fees, p.name, to) || feeOn(fees, p.name, '');
    var rec = paidFor(paid, p.name, month);
    out.push({ student: p.name, month: month,
               amount: (f && f.monthly_usd !== '') ? f.monthly_usd : '',
               due_date: p.since ? payDayIn(p.since, y, m) : '',
               paid: !!rec, paid_at: rec ? rec.paid_at : '' });
  }
  out.sort(function (a, b) { return String(a.student).localeCompare(String(b.student), 'ar'); });
  return { ok: true, version: VERSION, month: month, students: out };
}

/* she presses it on the student's own receipt */
function feePay(body) {
  requireMoney(body);
  checkTeacherEdit(body);
  var student = cleanName(body && body.student);
  var month = String((body && body.month) || '').trim();
  if (!student) throw new Error('missing student');
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('missing month');
  var places = readPlaces(), mine = null;
  for (var i = 0; i < places.length; i++) {
    if (places[i].role === 'student' && normText(places[i].name) === normText(student)) mine = places[i];
  }
  if (!mine) throw new Error('no such student');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = paidTab();
    var already = paidFor(readPaid(), mine.name, month);
    if (!already) {
      var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
      var f = feeOn(readFees(), mine.name, month + '-' + pad2(daysInMonth(y, m))) || feeOn(readFees(), mine.name, '');
      var last = sh.getLastRow();
      var row = [mine.name, month, (f && f.monthly_usd !== '') ? String(f.monthly_usd) : '',
                 nowStamp(), cleanName(body.__staff) || cleanName(body.actor)];
      if (last < 2) sh.getRange(2, 1, 1, PAID_HEADERS.length).setValues([row]);
      else sh.getRange(last + 1, 1, 1, PAID_HEADERS.length).setValues([row]);
    }
    var rec = paidFor(readPaid(), mine.name, month);
    return { ok: true, version: VERSION, paid: true, paid_at: rec ? rec.paid_at : '' };
  } finally {
    lock.releaseLock();
  }
}

function deductionList(body) {
  requireMoney(body);
  checkTeacherEdit(body);
  return { ok: true, version: VERSION, deductions: readDeductions() };
}

/* one deduction, found by its own row: she changes the amount or the reason of a cut she already
   made, not only the newest one */
function deductionUpdate(body) {
  requireMoney(body);
  checkTeacherEdit(body);
  var row = Number(body && body.row);
  var raw = (body && body.amount === undefined) ? '' : body.amount;
  var amount = Number(String(raw).replace(',', '.'));
  var reason = String((body && body.reason) || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!(row >= 2)) throw new Error('missing row');
  if (String(raw).trim() === '' || !(amount > 0)) throw new Error('bad amount');
  if (!reason) throw new Error('missing reason');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = dedTab();
    if (row > sh.getLastRow()) throw new Error('no such deduction');
    var teacher = cleanName(sh.getRange(row, 1).getDisplayValue());
    if (!teacher) throw new Error('no such deduction');
    sh.getRange(row, 2).setNumberFormat('@').setValue(String(amount));
    sh.getRange(row, 3).setValue(reason);
    var date = normDate(body && body.date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) sh.getRange(row, 4).setValue(date);
    return { ok: true, version: VERSION, deductions: readDeductions() };
  } finally {
    lock.releaseLock();
  }
}

/* cancelled outright: the row goes, so the pay goes back up by what it took */
function deductionDelete(body) {
  requireDeleteStaff(body);
  requireMoney(body);
  checkTeacherEdit(body);
  var row = Number(body && body.row);
  if (!(row >= 2)) throw new Error('missing row');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = dedTab();
    if (row > sh.getLastRow()) throw new Error('no such deduction');
    var teacher = cleanName(sh.getRange(row, 1).getDisplayValue());
    if (!teacher) throw new Error('no such deduction');
    sh.deleteRow(row);
    return { ok: true, version: VERSION, deductions: readDeductions() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- money: settling a teacher's month ---------- */
/* The month closes for him: what was paid is written down with the day, so the receipt can say
   مدفوع, and he is told once inside the app. */
var SETTLE_TAB = 'Settled';
var SETTLE_HEADERS = ['teacher', 'month', 'amount', 'paid_at', 'created_at', 'created_by'];

function settleTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(SETTLE_TAB);
  if (!sh) {
    sh = ss.insertSheet(SETTLE_TAB);
    sh.getRange(1, 1, 1, SETTLE_HEADERS.length).setValues([SETTLE_HEADERS]);
    sh.getRange(1, 1, 1, SETTLE_HEADERS.length).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
    sh.getRange('C:C').setNumberFormat('@');
  }
  return sh;
}

function readSettled() {
  var sh = settleTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, SETTLE_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var teacher = cleanName(v[i][0]);
    var month = String(v[i][1] || '').trim();
    if (!teacher || !/^\d{4}-\d{2}$/.test(month)) continue;
    out.push({ row: i + 2, teacher: teacher, month: month,
               amount: Number(String(v[i][2] || '').replace(',', '.')) || 0,
               paid_at: String(v[i][3] || '').trim(),
               created_at: String(v[i][4] || '').trim(), created_by: cleanName(v[i][5]) });
  }
  return out;
}

function settledFor(list, teacher, month) {
  var hit = null;
  (list || []).forEach(function (x) {
    if (normText(x.teacher) === normText(teacher) && x.month === month) hit = x;
  });
  return hit;
}

/* administration settles it, and support once the accounting door is open: the amount is
   worked out here, at that moment, and kept */
function settleSet(body) {
  requireMoney(body);
  var teacher = cleanName(body && body.teacher);
  var month = String((body && body.month) || '').trim();
  if (!teacher) throw new Error('missing teacher');
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('missing month');
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  var from = month + '-01';
  var to = month + '-' + pad2(daysInMonth(y, m));
  var lessons = readLessons().filter(function (x) {
    return x.date >= from && x.date <= to && normText(x.teacher) === normText(teacher);
  });
  var deds = readDeductions().filter(function (d) { return d.date >= from && d.date <= to; });
  var e = earningsOf(lessons, readRates(), teacher, readPlaces(), deductionsFor(deds, teacher, from, to));
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = settleTab();
    var rows = readSettled();
    var hit = settledFor(rows, teacher, month);
    var stamp = nowStamp();
    if (hit) {
      /* settling the same month again keeps one record and moves the day */
      sh.getRange(hit.row, 3, 1, 2).setValues([[e.amount, stamp]]);
    } else {
      var last = sh.getLastRow();
      var row = [teacher, month, e.amount, stamp, stamp, cleanName(body.__staff) || cleanName(body.actor)];
      if (last < 2) sh.getRange(2, 1, 1, SETTLE_HEADERS.length).setValues([row]);
      else sh.getRange(last + 1, 1, 1, SETTLE_HEADERS.length).setValues([row]);
    }
    return { ok: true, version: VERSION, settled: readSettled(), amount: e.amount };
  } finally {
    lock.releaseLock();
  }
}

function settleList(body) {
  var role = String((body && body.__role) || '');
  var me = cleanName(body && body.__staff);
  if (role === 'admin' || role === 'support') return { ok: true, version: VERSION, settled: readSettled() };
  if (role === 'teacher') {
    /* a teacher reads only his own settled months, and only that they were sent */
    return { ok: true, version: VERSION,
             settled: readSettled().filter(function (x) { return normText(x.teacher) === normText(me); }) };
  }
  throw new Error('not-admin');
}

/* ---------- a renewal reminder she sends into the student's own notifications ---------- */
/* One row per press, with the student's own language written down at that moment, so the note he
   reads is the language his record says, whatever language the office is using. */
var NOTICE_TAB = 'StudentNotices';
var NOTICE_HEADERS = ['student', 'kind', 'lang', 'month', 'created_at', 'created_by'];

function noticeTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(NOTICE_TAB);
  if (!sh) {
    sh = ss.insertSheet(NOTICE_TAB);
    sh.getRange(1, 1, 1, NOTICE_HEADERS.length).setValues([NOTICE_HEADERS]);
    sh.getRange(1, 1, 1, NOTICE_HEADERS.length).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readNotices() {
  var sh = noticeTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, NOTICE_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var student = cleanName(v[i][0]);
    if (!student) continue;
    out.push({ row: i + 2, student: student, kind: String(v[i][1] || '').trim(),
               lang: String(v[i][2] || '').trim() === 'en' ? 'en' : 'ar',
               month: String(v[i][3] || '').trim(),
               created_at: String(v[i][4] || '').trim(), created_by: cleanName(v[i][5]) });
  }
  return out;
}

/* administration and support press it for one student */
function noticeSend(body) {
  checkTeacherEdit(body);
  var student = cleanName(body && body.student);
  if (!student) throw new Error('missing student');
  var places = readPlaces();
  var mine = null;
  for (var i = 0; i < places.length; i++) {
    if (places[i].role === 'student' && normText(places[i].name) === normText(student)) mine = places[i];
  }
  if (!mine) throw new Error('no such student');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = noticeTab();
    var last = sh.getLastRow();
    var row = [mine.name, 'renewal', mine.lang || 'ar', cairoToday().slice(0, 7), nowStamp(),
               cleanName(body.__staff) || cleanName(body.actor)];
    if (last < 2) sh.getRange(2, 1, 1, NOTICE_HEADERS.length).setValues([row]);
    else sh.getRange(last + 1, 1, 1, NOTICE_HEADERS.length).setValues([row]);
    return { ok: true, version: VERSION, notices: readNotices() };
  } finally {
    lock.releaseLock();
  }
}

/* a student reads only his own, newest first; staff read them all */
function noticeList(body) {
  var role = String((body && body.__role) || '');
  var me = cleanName(body && body.__staff);
  var all = readNotices().reverse();
  if (role === 'admin' || role === 'support') return { ok: true, version: VERSION, notices: all };
  if (role === 'student') {
    /* a reminder to renew stops being true the moment the month is paid: it is gone from his bell
       then, and stays there until the office marks that month paid */
    var paid = readPaid();
    return { ok: true, version: VERSION,
             notices: all.filter(function (x) {
               if (normText(x.student) !== normText(me)) return false;
               if (x.kind === 'renewal' && x.month && paidFor(paid, me, x.month)) return false;
               return true;
             }).slice(0, 5) };
  }
  throw new Error('not-admin');
}

/* the two name lists the receipt page offers: from the names file, where the students are */
function receiptNames(body) {
  requireMoney(body);
  checkTeacherEdit(body);
  var places = readPlaces();
  var out = { teachers: [], students: [] };
  for (var i = 0; i < places.length; i++) {
    if (places[i].role === 'student') out.students.push(places[i].name);
    else out.teachers.push(places[i].name);
  }
  function byName(a, b) { return String(a).localeCompare(String(b), 'ar'); }
  out.teachers.sort(byName);
  out.students.sort(byName);
  return { ok: true, version: VERSION, teachers: out.teachers, students: out.students };
}

/* ---------- the end-of-month receipt: one teacher, or one student, for one month ---------- */
/* The teacher's receipt is the pay with its deduction named; the student's is the payment only,
   with no attendance counts. Administration and support only. */
function receipt(body) {
  requireMoney(body);
  checkTeacherEdit(body);
  var who = String((body && body.who) || '') === 'student' ? 'student' : 'teacher';
  var name = cleanName(body && body.name);
  var month = String((body && body.month) || '').trim();
  if (!name) throw new Error('missing name');
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('missing month');
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  var from = month + '-01';
  var to = month + '-' + pad2(daysInMonth(y, m));
  var places = readPlaces();
  if (who === 'student') {
    var fees = readFees();
    var f = feeOn(fees, name, to);
    /* an amount she set after that month still stands for that student: the receipt names the
       amount she has for him, rather than pretending there is none */
    if (!f) f = feeOn(fees, name, '');
    var mine = null;
    for (var i = 0; i < places.length; i++) {
      if (places[i].role === 'student' && normText(places[i].name) === normText(name)) mine = places[i];
    }
    if (!mine) throw new Error('no such student');
    var paidRec = paidFor(readPaid(), mine.name, month);
    return { ok: true, version: VERSION, who: 'student', name: mine.name, month: month,
             from: from, to: to,
             amount: (f && f.monthly_usd !== '') ? f.monthly_usd : '',
             since: mine.since || '',
             due_date: mine.since ? payDayIn(mine.since, y, m) : '',
             settled: !!paidRec, paid_at: paidRec ? paidRec.paid_at : '',
             /* the amount written down when the money came in, so a later fee change can never
                rewrite a receipt she already sent */
             paid_amount: paidRec ? paidRec.amount : '' };
  }
  var rates = readRates();
  var lessons = readLessons().filter(function (x) {
    return x.date >= from && x.date <= to && normText(x.teacher) === normText(name);
  });
  var deds = readDeductions().filter(function (d) { return d.date >= from && d.date <= to; });
  var e = earningsOf(lessons, rates, name, places, deductionsFor(deds, name, from, to));
  /* every count the accounting page shows, sent even when it is zero, so the receipt can carry
     the same lines as the page instead of hiding the empty ones */
  var settled = settledFor(readSettled(), name, month);
  return { ok: true, version: VERSION, who: 'teacher', name: name, month: month, from: from, to: to,
           amount: e.amount,
           settled: !!settled,
           paid_at: settled ? settled.paid_at : '',
           paid_amount: settled ? settled.amount : '',
           done: e.done, absent: e.absent, apologies: e.apologized,
           teacher_absent: e.teacher_absent, teacher_apologies: e.teacher_apology,
           waiting: e.waiting, unpaid_done: e.unpaid_done, trial: e.trial,
           late_report: e.late_report,
           deductions: Math.round(Number(e.late_deduction || 0) * 100) / 100,
           deductions_manual: e.deductions_manual,
           deductions_reason: e.deductions_reason,
           paid: e.paid, paid_minutes: e.paid_minutes,
           no_rate: e.no_rate, needs_two_rates: e.needs_two_rates };
}

/* the money of the students is administration's and support's, like the teacher rates */
function feeList(body) {
  requireMoney(body);
  return { ok: true, version: VERSION, fees: readFees() };
}

/* what a set of lessons is worth: a done lesson pays only with its report, an absence pays,
   an apology does not, and a trial never pays. Each lesson uses the rate of its own date. */
/* How long a lesson's report may be missing before 10% of its pay is deducted. The window runs
   from the lesson's own start time, so a 10:00pm lesson's window ends at 4:00am and crosses
   midnight; it is not tied to the day boundary the dashboard resets on. */
var LATE_REPORT_HOURS = 6;
var LATE_REPORT_DEDUCTION = 0.10;


function lessonStartMs_(l) {
  var iso = String(l.start_utc || '');
  if (iso) { var d = new Date(iso); if (!isNaN(d.getTime())) return d.getTime(); }
  var zone = String(l.tz || '').trim() || Session.getScriptTimeZone();
  var built = startUtcOf(l.date, l.time, zone);
  if (built) { var b = new Date(built); if (!isNaN(b.getTime())) return b.getTime(); }
  return 0;
}

/* A report that arrives after the six hours writes the lateness onto the lesson, so the 10%
   deduction is a recorded fact and writing the report late never restores it. */
function stampLateReport_(lessonId) {
  var id = String(lessonId || '').trim();
  if (!id) return false;
  try {
    var lessons = readLessons();
    for (var i = 0; i < lessons.length; i++) {
      var l = lessons[i];
      if (l.lesson_id !== id) continue;
      if (String(l.late_report || '') === 'yes') return true;
      if (!reportIsLate_(l)) return false;
      var sh = lessonTab();
      sh.getRange(l.row, LESSON_COLS).setValue('yes');
      return true;
    }
  } catch (e) {}
  return false;
}

/* true when the report is still missing and the six hours from the lesson's start have passed */
function reportIsLate_(l, nowMs) {
  if (l.status !== 'done') return false;
  var start = lessonStartMs_(l);
  if (!start) return false;
  return (nowMs || Date.now()) > start + LATE_REPORT_HOURS * 3600 * 1000;
}

/* a lesson that has not happened yet is not "not recorded": only the past can be unrecorded */
function lessonPassed(l) {
  var iso = String((l && l.start_utc) || '').trim();
  if (iso) {
    var t = Date.parse(iso);
    if (!isNaN(t)) return t < Date.now();
  }
  var d = String((l && l.date) || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d < cairoToday();
  return true;
}

function earningsOf(lessons, rates, teacher, places, deductions) {
  var withReport = {};
  try {
    var d = findReports('daily', {});
    for (var i = 0; i < d.length; i++) if (d[i].lesson_id) withReport[d[i].lesson_id] = 1;
  } catch (e) {}
  var out = { teacher: teacher, paid: 0, paid_minutes: 0, amount: 0, absent: 0, done: 0, apologized: 0,
              waiting: 0, trial: 0, unpaid_done: 0, no_rate: 0, arabic: 0, english: 0, needs_two_rates: false,
              /* how many of those the teacher recorded himself: read from marked_role, never
                 guessed from the name */
              absent_teacher: 0, apologized_teacher: 0,
              /* the two the teacher recorded about himself. They sit outside the pay until she
                 says how they count: counted, shown, and never added or subtracted. */
              teacher_absent: 0, teacher_apology: 0,
              /* a done lesson whose report arrived late enough to cost 10%: it still pays, and the
                 deduction is named on its own line so a cut is never invisible */
              late_report: 0, late_deduction: 0 };
  for (var j = 0; j < lessons.length; j++) {
    var l = lessons[j];
    if (l.trial) { out.trial++; continue; }
    if (!l.status) { if (lessonPassed(l)) out.waiting++; continue; }
    var pays = false;
    var late = false;
    var nowMs = Date.now();
    if (l.status === 'done') {
      out.done++;
      /* a report that arrived after the six hours is recorded on the lesson, so the 10% is a
         fact that stays, whether or not the report is written later */
      if (String(l.late_report || '') === 'yes') { pays = true; late = true; out.late_report++; }
      else if (withReport[l.lesson_id]) pays = true;
      else if (reportIsLate_(l, nowMs)) { pays = true; late = true; out.late_report++; }
      else { out.unpaid_done++; continue; }
    } else if (l.status === 'absent') {
      out.absent++;
      if (String(l.marked_role || '') === 'teacher') out.absent_teacher++;
      pays = true;
    } else if (l.status === 'teacher-absent') {
      out.teacher_absent++;
      continue;
    } else if (l.status === 'teacher-apology') {
      out.teacher_apology++;
      continue;
    } else {
      out.apologized++;
      if (String(l.marked_role || '') === 'teacher') out.apologized_teacher++;
      continue;
    }
    if (!pays) continue;
    /* the student's language decides which of the teacher's rates applies */
    var lang = langOf(places || [], l.student);
    if (lang === 'en') out.english++; else out.arabic++;
    var r = rateOn(rates, l.teacher || teacher, l.date, lang);
    if (!r) { out.no_rate++; continue; }
    out.paid++;
    out.paid_minutes += l.length;
    var worth = (l.length / 60) * r.rate;
    if (late) { out.late_deduction += worth * LATE_REPORT_DEDUCTION; worth = worth * (1 - LATE_REPORT_DEDUCTION); }
    out.amount += worth;
  }
  out.amount = Math.round(out.amount * 100) / 100;
  /* what she added herself, with its reason, comes off the pay and is named on its own line */
  var mine = deductions || [];
  out.deductions_manual = Math.round(mine.reduce(function (sum, d) { return sum + Number(d.amount || 0); }, 0) * 100) / 100;
  out.deductions_reason = mine.map(function (d) { return String(d.reason || ''); }).filter(function (x) { return !!x; }).join(' · ');
  out.deductions_list = mine.map(function (d) {
    return { row: d.row, amount: d.amount, reason: d.reason, date: d.date };
  });
  out.amount = Math.round((out.amount - out.deductions_manual) * 100) / 100;
  /* flagged, not silently paid at one rate: she teaches both languages with a single price */
  out.needs_two_rates = !!(out.arabic && out.english) && singleRate(rates, teacher);
  return out;
}

/* a teacher sees his own earnings for a range; administration sees every teacher and the total */
function earnings(body) {
  var role = String((body && body.__role) || '');
  var me = cleanName(body && body.__staff);
  var from = normDate(body.from);
  var to = normDate(body.to);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('missing range');
  if (to < from) { var t = from; from = to; to = t; }
  var want = cleanName(body.teacher);
  var rates = readRates();
  var places = readPlaces();
  var lessons = readLessons().filter(function (x) { return x.date >= from && x.date <= to; });
  var deds = readDeductions().filter(function (d) { return d.date >= from && d.date <= to; });
  if (role === 'teacher') {
    lessons = lessons.filter(function (x) { return normText(x.teacher) === normText(me); });
    var mine = earningsOf(lessons, rates, me, readPlaces(), deductionsFor(deds, me, from, to));
    return { ok: true, version: VERSION, from: from, to: to, teachers: [mine],
             total: { paid: mine.paid, paid_minutes: mine.paid_minutes, amount: mine.amount } };
  }
  /* the pay belongs to administration and to support; a teacher was answered above with his
     own row and his own total, and can never reach anyone else's through this call */
  requireMoney(body);
  if (want) lessons = lessons.filter(function (x) { return normText(x.teacher) === normText(want); });
  var names = [];
  var seen = {};
  for (var i = 0; i < lessons.length; i++) {
    var k = normText(lessons[i].teacher);
    if (!seen[k]) { seen[k] = 1; names.push(lessons[i].teacher); }
  }
  names.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
  var rows = [];
  /* the grand total carries the two teacher-side counts too, so the page can show them for the
     whole period as well as per teacher. They are never part of the amount. */
  var total = { paid: 0, paid_minutes: 0, amount: 0, teacher_absent: 0, teacher_apology: 0, deductions_manual: 0 };
  for (var n = 0; n < names.length; n++) {
    var mineLessons = lessons.filter(function (x) { return normText(x.teacher) === normText(names[n]); });
    var e = earningsOf(mineLessons, rates, names[n], places, deductionsFor(deds, names[n], from, to));
    rows.push(e);
    total.paid += e.paid;
    total.paid_minutes += e.paid_minutes;
    total.amount += e.amount;
    total.teacher_absent += Number(e.teacher_absent || 0);
    total.teacher_apology += Number(e.teacher_apology || 0);
    total.deductions_manual += Number(e.deductions_manual || 0);
  }
  total.deductions_manual = Math.round(total.deductions_manual * 100) / 100;
  total.amount = Math.round(total.amount * 100) / 100;
  return { ok: true, version: VERSION, from: from, to: to, teachers: rows, total: total, rates: rates,
           students: places.filter(function (p) { return p.role === 'student'; }) };
}

function lessonMark(body) {
  var id = String((body && body.lesson_id) || '').trim();
  var status = String((body && body.status) || '').trim().toLowerCase();
  var clearing = (status === '' || status === 'clear');
  if (!id) throw new Error('missing lesson');
  if (!clearing && LESSON_STATUSES.indexOf(status) < 0) throw new Error('bad status');
  var role = String((body && body.__role) || '');
  var who = cleanName(body && body.__staff) || cleanName(body && body.name);
  if (role !== 'admin' && role !== 'support' && role !== 'teacher') throw new Error('not-admin');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = lessonTab();
    var lessons = readLessons();
    var target = null;
    for (var i = 0; i < lessons.length; i++) if (lessons[i].lesson_id === id) target = lessons[i];
    if (!target) throw new Error('lesson not found');
    /* a teacher marks only their own lesson, and only once */
    if (role === 'teacher' && normText(target.teacher) !== normText(who)) throw new Error('not-your-lesson');
    if (role === 'teacher' && target.status) {
      return { ok: false, error: 'mark-final', version: VERSION, lesson_id: id,
               recorded_by: target.marked_by || '', recorded_role: String(target.marked_role || '') };
    }
    /* support may correct a teacher's mark, never one administration recorded */
    if (!clearing && role === 'support' && target.status && String(target.marked_role || '') === 'admin') {
      return { ok: false, error: 'locked', version: VERSION, lesson_id: id,
               recorded_by: target.marked_by || '', recorded_role: 'admin' };
    }
    /* back to "still scheduled" is administration's: tapping the set status a second time */
    if (clearing && role !== 'admin') {
      return { ok: false, error: 'only-admin-clears', version: VERSION, lesson_id: id };
    }
    if (!clearing && !canSetStatus_(role, who, target)) return lockedOut_(target);
    /* the teacher records a lesson on its own day only, from its own start time until that day
       ends. Support and administration record any date, past or future. A lesson already
       recorded answers first, above, so the teacher hears that rather than the date. */
    if (!clearing && role === 'teacher') {
      var w = markWindow_(target);
      if (w !== 'open') {
        return { ok: false, error: w, version: VERSION, lesson_id: id,
                 date: target.date, time: target.time, tz: target.tz || '' };
      }
    }
    if (clearing) {
      sh.getRange(target.row, 8).setValue('');
      sh.getRange(target.row, 9).setValue('');
      sh.getRange(target.row, 10).setValue('');
      sh.getRange(target.row, lessonCol_('marked_role')).setValue('');
      return { ok: true, version: VERSION, lesson_id: id, status: '' };
    }
    sh.getRange(target.row, 8).setValue(status);
    sh.getRange(target.row, 9).setValue(nowStamp());
    sh.getRange(target.row, 10).setValue(who);
    sh.getRange(target.row, lessonCol_('marked_role')).setValue(role);
    return { ok: true, version: VERSION, lesson_id: id, status: status, recorded_role: role };
  } finally {
    lock.releaseLock();
  }
}

/* administration only: correcting a lesson that is already recorded */
function lessonEdit(body) {
  /* administration and support correct a lesson; a teacher does not */
  var editRole = String((body && body.__role) || '');
  var editWho = cleanName(body && body.__staff);
  if (editRole !== 'admin' && editRole !== 'support') throw new Error('not-admin');
  var id = String((body && body.lesson_id) || '').trim();
  if (!id) throw new Error('missing lesson');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = lessonTab();
    var lessons = readLessons();
    var target = null;
    for (var i = 0; i < lessons.length; i++) if (lessons[i].lesson_id === id) target = lessons[i];
    if (!target) throw new Error('lesson not found');
    /* what someone else recorded is administration's to change, not support's */
    if (!canSetStatus_(editRole, editWho, target)) return lockedOut_(target);
    var date = body.date ? normDate(body.date) : target.date;
    var time = body.time ? cleanTime(body.time) : target.time;
    var length = body.length ? Number(body.length) : target.length;
    var teacher = body.teacher ? cleanName(body.teacher) : target.teacher;
    var student = body.student ? cleanName(body.student) : target.student;
    var clearWanted = body.clear === true || (body.status !== undefined && body.status !== null && String(body.status) === '');
    if (clearWanted && editRole !== 'admin') {
      return { ok: false, error: 'only-admin-clears', version: VERSION, lesson_id: id };
    }
    var status = clearWanted ? ''
      : (body.status === undefined || body.status === null ? target.status : String(body.status).trim().toLowerCase());
    if (status !== target.status && !canSetStatus_(editRole, editWho, target)) return lockedOut_(target);
    var trial = body.trial === undefined || body.trial === null || body.trial === ''
      ? target.trial : !!body.trial;
    if (status && LESSON_STATUSES.indexOf(status) < 0) throw new Error('bad status');
    if (!date) throw new Error('missing date');
    if (!time) throw new Error('missing time');
    if (!(length >= 15 && length <= 240)) throw new Error('bad length');
    /* the row being edited is not a clash with itself, but the new time may land on someone else */
    var clash = scheduleClashes_({
      schedule_id: '', student: student, teacher: teacher, time: time, length: length
    }, [date], lessons, { lesson_id: id });
    if (clash.length) return conflictOut_(clash);
    sh.getRange(target.row, 3, 1, 5).setValues([[date, time, length, teacher, student]]);
    var zone = target.tz || String(body.tz || '').trim() || Session.getScriptTimeZone();
    sh.getRange(target.row, lessonCol_('start_utc')).setValue(startUtcOf(date, time, zone));
    sh.getRange(target.row, 8).setValue(status);
    sh.getRange(target.row, lessonCol_('trial')).setValue(trial ? 'yes' : '');
    if (status && status !== target.status) {
      sh.getRange(target.row, 9).setValue(nowStamp());
      sh.getRange(target.row, 10).setValue(cleanName(body.__staff) || cleanName(body.actor));
      sh.getRange(target.row, lessonCol_('marked_role')).setValue(editRole);
    } else if (!status && target.status) {
      sh.getRange(target.row, 9).setValue('');
      sh.getRange(target.row, 10).setValue('');
      sh.getRange(target.row, lessonCol_('marked_role')).setValue('');
    }
    sh.getRange(target.row, 11).setValue(nowStamp());
    sh.getRange(target.row, 12).setValue(cleanName(body.__staff) || cleanName(body.actor));
    return { ok: true, version: VERSION, lesson_id: id };
  } finally {
    lock.releaseLock();
  }
}

/* the lessons a teacher still has to mark, and the money they add up to */
/* administration removes a lesson that should not be there at all */
function lessonDelete(body) {
  requireDeleteStaff(body);
  var delRole = String((body && body.__role) || '');
  var delWho = cleanName(body && body.__staff);
  var id = String((body && body.lesson_id) || '').trim();
  if (!id) throw new Error('missing lesson');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = lessonTab();
    var lessons = readLessons();
    var target = null;
    for (var i = 0; i < lessons.length; i++) if (lessons[i].lesson_id === id) target = lessons[i];
    if (!target) throw new Error('lesson not found');
    /* a lesson someone else recorded is administration's to remove */
    if (!canSetStatus_(delRole, delWho, target)) return lockedOut_(target);
    sh.deleteRow(target.row);
    return { ok: true, version: VERSION, lesson_id: id };
  } finally {
    lock.releaseLock();
  }
}

function lessonSummary(body) {
  var role = String((body && body.__role) || '');
  if (role === 'supervision') throw new Error('not-admin');
  var me = cleanName(body && body.__staff);   /* the token, never a name in the request */
  var all = readLessons();
  if (role === 'teacher') all = all.filter(function (x) { return normText(x.teacher) === normText(me); });
  else if (role === 'admin' || role === 'support' || role === 'supervision') all = all;
  else throw new Error('not-admin');
  var withReport = {};
  try {
    var d = findReports('daily', {});
    for (var i = 0; i < d.length; i++) if (d[i].lesson_id) withReport[d[i].lesson_id] = 1;
  } catch (e) {}
  var out = { marked: 0, done: 0, apologized: 0, absent: 0, waiting: 0, paid: 0, paid_minutes: 0, unpaid_done: 0, trial: 0,
              teacher_absent: 0, teacher_apology: 0, late_report: 0 };
  for (var j = 0; j < all.length; j++) {
    var l = all[j];
    /* a trial lesson is never paid: not for done, not for a report, not for absent */
    if (l.trial) { out.trial++; continue; }
    if (!l.status) { if (lessonPassed(l)) out.waiting++; continue; }
    out.marked++;
    if (l.status === 'done') {
      out.done++;
      /* a done lesson counts once its report is saved, and after six hours without one it
         counts too, at 90% of its pay, which the money screen names on its own line */
      if (withReport[l.lesson_id]) { out.paid++; out.paid_minutes += l.length; }
      else if (reportIsLate_(l)) { out.paid++; out.paid_minutes += l.length; out.late_report++; }
      else out.unpaid_done++;
    } else if (l.status === 'absent') {
      out.absent++;
      out.paid++;
      out.paid_minutes += l.length;
    } else if (l.status === 'apologized') {
      out.apologized++;
    } else if (l.status === 'teacher-absent') {
      out.teacher_absent++;
    } else if (l.status === 'teacher-apology') {
      out.teacher_apology++;
    }
  }
  return { ok: true, version: VERSION, summary: out };
}

/* ---------------- People: one row per person, generated, never typed ----------------
   The tab is built from what she already keeps: the Staff tab (administration, support,
   supervision) and the Teacher list. Nobody types in it. person_id is stable: the same
   role and name keeps the id it had, so a lesson or a schedule can point at a person
   and a rename in Staff only changes the name, never the identity. */
var PEOPLE_TAB = 'People';
var PEOPLE_HEADERS = ['person_id', 'name', 'role', 'teaches', 'updated_at'];

function peopleTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(PEOPLE_TAB);
  if (!sh) {
    sh = ss.insertSheet(PEOPLE_TAB);
    sh.getRange(1, 1, 1, PEOPLE_HEADERS.length).setValues([PEOPLE_HEADERS]);
    sh.getRange(1, 1, 1, PEOPLE_HEADERS.length).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
  }
  return sh;
}

/* a short stable id for a person, from their role and name */
function personId(role, name) {
  var key = String(role || '') + '|' + normText(name);
  var h = 5381;
  for (var i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) & 0xffffffff;
  var h2 = 52711;
  for (var j = key.length - 1; j >= 0; j--) h2 = ((h2 * 31) ^ key.charCodeAt(j)) & 0xffffffff;
  var hex = function (n) { var t = (n >>> 0).toString(16); while (t.length < 8) t = '0' + t; return t; };
  return 'p' + hex(h).slice(0, 4) + hex(h2).slice(0, 4);
}

/* who exists right now: the staff roles, then every teacher in the Teacher list */
function peopleSource() {
  var out = [];
  var staff = readStaff();
  for (var i = 0; i < staff.length; i++) {
    var r = staff[i];
    if (!r.active || r.duplicate) continue;
    if (r.role !== 'admin' && r.role !== 'support' && r.role !== 'supervision') continue;
    out.push({ name: r.name, role: r.role, teaches: 'no' });
  }
  var teachers = readNames('teacher');
  for (var t = 0; t < teachers.length; t++) {
    var nm = cleanName(teachers[t]);
    if (!nm) continue;
    out.push({ name: nm, role: 'teacher', teaches: 'yes' });
  }
  return out;
}

function readPeople() {
  var sh = peopleTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, PEOPLE_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var id = String(v[i][0] || '').trim();
    var name = cleanName(v[i][1]);
    var role = String(v[i][2] || '').trim().toLowerCase();
    if (!id || !name || !role) continue;
    out.push({ person_id: id, name: name, role: role, teaches: String(v[i][3] || '').trim().toLowerCase() === 'yes' });
  }
  return out;
}

/* rebuild the tab from Staff and the Teacher list, keeping every id that still matches */
function ensurePeople() {
  var want = peopleSource();
  var have = {};
  var existing = readPeople();
  for (var i = 0; i < existing.length; i++) {
    var k = existing[i].role + '|' + normText(existing[i].name);
    if (!have[k]) have[k] = existing[i].person_id;
  }
  var rows = [];
  var seen = {};
  for (var j = 0; j < want.length; j++) {
    var w = want[j];
    var key = w.role + '|' + normText(w.name);
    if (seen[key]) continue;
    seen[key] = 1;
    var id = have[key] || personId(w.role, w.name);
    rows.push([id, w.name, w.role, w.teaches, nowStamp()]);
  }
  var sh = peopleTab();
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, PEOPLE_HEADERS.length).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, PEOPLE_HEADERS.length).setValues(rows);
  return readPeople();
}


/* staff only: a teacher or student token is refused, even though it is a real session */
function requireStaff(body) {
  var r = String((body && body.__role) || '');
  if (r === 'admin' || r === 'support' || r === 'supervision') return r;
  var who = staffByPass(body && body.pass);
  if (!who) throw new Error('not-admin');
  return who.role;
}

/* the list the schedules screen reads: no passwords, no report text */
function peopleList(body) {
  requireStaff(body);
  var people = readPeople();
  if (!people.length) people = ensurePeople();
  return { ok: true, version: VERSION, people: people };
}

function peopleRefresh(body) {
  checkAdmin(body);
  return { ok: true, version: VERSION, people: ensurePeople() };
}

/* teachers only, for the pickers */
function teacherPeople(body) {
  requireStaff(body);
  var all = readPeople();
  if (!all.length) all = ensurePeople();
  var people = all.filter(function (p) { return p.teaches; });
  return { ok: true, version: VERSION, people: people };
}

/* ---------------- the Settings page: one password per person ----------------
   Administration only, and only over the bridge: a support or supervision token is
   refused here, so the passwords cannot be read or written from their sessions.
   Nothing here ever returns a password; only whether one is set. */

var PASS_MIN = 4;

function passProblem(pass) {
  var p = String(pass == null ? '' : pass).trim();
  if (!p) return 'missing password';
  if (p.length < PASS_MIN) return 'short password';
  return '';
}

/* the same password on two names would make "who did this" a guess, and a personal
   password equal to a role password would be ambiguous too */
function passTaken(pass, exceptRow) {
  var p = String(pass == null ? '' : pass).trim();
  if (p === adminPass() || p === staffPass() || p === deletePass()) return true;
  var rows = readStaff();
  for (var i = 0; i < rows.length; i++) {
    if (exceptRow && rows[i].row === exceptRow) continue;
    if (rows[i].pass && rows[i].pass === p) return true;
  }
  return false;
}

function staffTarget(body) {
  var rows = readStaff();
  var row = Number((body && body.row) || 0) || 0;
  if (row) {
    for (var i = 0; i < rows.length; i++) if (rows[i].row === row) return rows[i];
    return null;
  }
  var role = String((body && body.role) || '').toLowerCase();
  var name = cleanName(body && body.name);
  if (!role || !name) return null;
  for (var j = 0; j < rows.length; j++) {
    if (rows[j].role === role && normText(rows[j].name) === normText(name)) return rows[j];
  }
  return null;
}

function passState() {
  return readStaff().map(function (r) {
    return { row: r.row, role: r.role, name: r.name, active: r.active, duplicate: !!r.duplicate, hasPass: !!r.pass, passAt: r.passAt || '' };
  });
}

function passList(body) {
  checkAdmin(body);
  return {
    ok: true, version: VERSION, staff: passState(),
    teacherStart: !!startTeacherPass(),
    rolePass: { admin: !!adminPass(), staff: !!staffPass() }
  };
}

function passSetName(body) {
  checkAdmin(body);
  /* the new password travels as newPass: body.pass is the session's own password */
  var pass = String((body && body.newPass) == null ? '' : body.newPass).trim();
  var bad = passProblem(pass);
  if (bad) throw new Error(bad);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var target = staffTarget(body);
    if (!target) throw new Error('staff not found');
    if (passTaken(pass, target.row)) throw new Error('duplicate-password');
    var sh = staffTab();
    sh.getRange(target.row, 5).setNumberFormat('@');
    sh.getRange(target.row, 5).setValue(pass);
    sh.getRange(target.row, 6).setValue(nowStamp());
    return { ok: true, version: VERSION, staff: passState(), rolePass: { admin: !!adminPass(), staff: !!staffPass() } };
  } finally {
    lock.releaseLock();
  }
}

function passClearName(body) {
  checkAdmin(body);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var target = staffTarget(body);
    if (!target) throw new Error('staff not found');
    /* taking the last way into administration away would lock everybody out */
    if (target.role === 'admin' && !adminPass()) {
      var rows = readStaff();
      var others = 0;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].row !== target.row && rows[i].role === 'admin' && rows[i].pass) others++;
      }
      if (!others) throw new Error('last-admin-password');
    }
    var sh = staffTab();
    sh.getRange(target.row, 5, 1, 2).setValues([['', '']]);
    return { ok: true, version: VERSION, staff: passState(), rolePass: { admin: !!adminPass(), staff: !!staffPass() } };
  } finally {
    lock.releaseLock();
  }
}

/* the role password everybody without their own password uses */
function passSetRole(body) {
  checkAdmin(body);
  var which = String((body && body.which) || '').toLowerCase();
  if (which !== 'admin' && which !== 'staff') throw new Error('unknown role');
  var pass = String((body && body.newPass) == null ? '' : body.newPass).trim();
  var bad = passProblem(pass);
  if (bad) throw new Error(bad);
  if (passTaken(pass, 0)) throw new Error('duplicate-password');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = settingsTab();
    var cell = which === 'admin' ? ADMIN_CELL : STAFF_CELL;
    sh.getRange(cell).setNumberFormat('@');
    sh.getRange(cell).setValue(pass);
    return { ok: true, version: VERSION, which: which, staff: passState(), rolePass: { admin: !!adminPass(), staff: !!staffPass() } };
  } finally {
    lock.releaseLock();
  }
}

/* every password the system reads, in one place: the four cells in Settings and the one
   starting password a teacher or a student signs in with. Administration reads which are set
   and writes any of them from the Settings page, so nothing has to be changed in the sheet. */
var SECRET_CELLS = { del: PASSWORD_CELL, admin: ADMIN_CELL, staff: STAFF_CELL, acc: ACC_CELL };
function secretState() {
  return { del: !!deletePass(), admin: !!adminPass(), staff: !!staffPass(), acc: !!accPass(), start: !!startTeacherPass() };
}
function secretList(body) {
  checkAdmin(body);
  return { ok: true, version: VERSION, secrets: secretState() };
}
function secretSet(body) {
  checkAdmin(body);
  var which = String((body && body.which) || '').toLowerCase();
  /* the starting password keeps its own writer: it also marks who has not chosen one yet */
  if (which === 'start') return teacherStartPassSet(body);
  var cell = SECRET_CELLS[which];
  if (!cell) throw new Error('unknown secret');
  var pass = String((body && body.newPass) == null ? '' : body.newPass).trim();
  var bad = passProblem(pass);
  if (bad) throw new Error(bad);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = settingsTab();
    sh.getRange(cell).setNumberFormat('@');
    sh.getRange(cell).setValue(pass);
    return { ok: true, version: VERSION, secrets: secretState() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- the phones, and which of them may receive a reminder ----------------
   One row per phone. A phone registers itself with the subscription id the push service gave it,
   and it can never approve itself: administration approves or refuses it here. Only an approved
   row is ever targeted, so a name typed into a borrowed phone reaches nobody. */
var DEVICE_TAB = 'Devices';
var DEVICE_HEADERS = ['subscription_id', 'person', 'role', 'device', 'added_at', 'approved_at', 'approved_by', 'state', 'last_seen'];

function deviceTab() {
  var ss = openSettings();
  var sh = ss.getSheetByName(DEVICE_TAB);
  if (!sh) {
    sh = ss.insertSheet(DEVICE_TAB);
    sh.getRange(1, 1, 1, DEVICE_HEADERS.length).setValues([DEVICE_HEADERS]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function readDevices() {
  var sh = deviceTab();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, DEVICE_HEADERS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    if (!String(v[i][0]).trim()) continue;
    out.push({ row: i + 2, sub: String(v[i][0]).trim(), person: String(v[i][1]).trim(), role: String(v[i][2]).trim(),
               device: String(v[i][3]).trim(), added: String(v[i][4]).trim(), approvedAt: String(v[i][5]).trim(),
               approvedBy: String(v[i][6]).trim(), state: String(v[i][7]).trim() || 'pending', seen: String(v[i][8]).trim() });
  }
  return out;
}
function deviceBySub(sh, sub) {
  var list = readDevices();
  for (var i = 0; i < list.length; i++) if (list[i].sub === sub) return list[i];
  return null;
}
/* the phone says who it is; the bridge decides whether that is even a phone role */
function deviceRegister(body) {
  var role = String((body && body.__role) || '');
  if (role !== 'teacher' && role !== 'student') throw new Error('not-a-phone-role');
  /* a student's phone belongs to his academy address; a teacher's to his own name */
  var person = cleanName(body && body.__staff);
  if (role === 'student') {
    var mine = null, rows = readStudentRows();
    for (var i = 0; i < rows.length; i++) if (normText(rows[i].name) === normText(person)) mine = rows[i];
    if (!mine || !mine.email) return { ok: true, version: VERSION, state: 'no-email' };
    person = mine.email;
  }
  var sub = String((body && body.sub) || '').trim();
  if (!sub || sub.length < 8) throw new Error('bad-device');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = deviceTab();
    var found = deviceBySub(sh, sub);
    if (found) {
      sh.getRange(found.row, 9).setValue(nowStamp());
      if (normText(found.person) === normText(person) && found.role === role) {
        /* The same phone registering again is the phone turning its notifications back on:
           an 'off' row comes back to approved with no administration step. A refusal stands. */
        if (String(found.state || '').trim().toLowerCase() === 'refused') {
          return { ok: true, version: VERSION, state: 'refused' };
        }
        if (String(found.state || '').trim().toLowerCase() !== 'approved') {
          sh.getRange(found.row, 6, 1, 2).setValues([[nowStamp(), 'sign-in']]);
          sh.getRange(found.row, 8).setValue('approved');
          return { ok: true, version: VERSION, state: 'approved' };
        }
        return { ok: true, version: VERSION, state: found.state };
      }
      /* Administration refused this phone: that stands, whatever name signs in next. */
      if (String(found.state || '').trim().toLowerCase() === 'refused') {
        return { ok: true, version: VERSION, state: 'refused' };
      }
      /* The same phone, signed in as somebody else. The phone has just proved who it is - it
         registered only after signing in and subscribing - so the row follows that person
         instead of keeping a name that no longer holds this phone. Leaving the old name there
         sent one person's lesson reminders to another person's handset. */
      sh.getRange(found.row, 2, 1, 3).setValues([[person, role, String((body && body.device) || '').slice(0, 60)]]);
      sh.getRange(found.row, 6, 1, 2).setValues([[nowStamp(), 'sign-in']]);
      sh.getRange(found.row, 8).setValue('approved');
      return { ok: true, version: VERSION, state: 'approved' };
    }
    /* her decision, 25 Dec 2026: signing in with the academy address and the password is the
       whole gate. The phone is registered to whoever signed in, with no approval queue. */
    sh.appendRow([sub, person, role, String((body && body.device) || '').slice(0, 60), nowStamp(), nowStamp(), 'sign-in', 'approved', nowStamp()]);
    return { ok: true, version: VERSION, state: 'approved' };
  } finally {
    lock.releaseLock();
  }
}
/* The value a phone's row holds for the person signed in. A student's row is kept under his
   academy address (that is what deviceRegister stores), so the token's name is turned into that
   address here too. Comparing the name against a stored address made every student phone look
   taken on the next open, which flipped the switch to refused. */
function devicePerson_(body) {
  var role = String((body && body.__role) || '');
  var person = cleanName(body && body.__staff);
  if (role !== 'student') return person;
  var rows = readStudentRows();
  for (var i = 0; i < rows.length; i++) {
    if (normText(rows[i].name) === normText(person)) return String(rows[i].email || '').trim();
  }
  return '';
}

function deviceState(body) {
  var sub = String((body && body.sub) || '').trim();
  if (!sub) return { ok: true, version: VERSION, state: 'none' };
  var found = deviceBySub(deviceTab(), sub);
  if (!found) return { ok: true, version: VERSION, state: 'none' };
  var role = String((body && body.__role) || '');
  var mine = devicePerson_(body);
  if (!mine || normText(found.person) !== normText(mine) || (role && found.role !== role)) {
    return { ok: true, version: VERSION, state: 'taken' };
  }
  return { ok: true, version: VERSION, state: found.state };
}
function deviceList(body) {
  checkAdmin(body);
  return { ok: true, version: VERSION, devices: readDevices() };
}
/* A phone turning its own notifications off: the row goes, so the sender has nothing to reach.
   Only the phone's own subscription id, and only for the person signed in on it. */
function deviceForget(body) {
  var sub = String((body && body.sub) || '').trim();
  if (!sub || sub.length < 8) return { ok: true, version: VERSION, removed: false };
  var me = cleanName(body && body.__staff);
  var mine = devicePerson_(body);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = deviceTab();
    var d = deviceBySub(sh, sub);
    if (!d) return { ok: true, version: VERSION, removed: false };
    /* the row may hold his name or his address, depending on the role: either one is his */
    var his = normText(d.person);
    if (me && his !== normText(me) && !(mine && his === normText(mine))) {
      return { ok: true, version: VERSION, removed: false };
    }
    /* Her rule: notifications are access, not a queue. A phone that turns them off keeps its
       row - it is only marked off, so nothing is sent to it - and turning them back on puts the
       same row back to approved with no administration step. Deleting the row threw away that
       history and made the phone look new on the next tap. */
    sh.getRange(d.row, 8).setValue('off');
    sh.getRange(d.row, 9).setValue(nowStamp());
    return { ok: true, version: VERSION, removed: false, state: 'off' };
  } finally {
    lock.releaseLock();
  }
}

/* What the project holds for push, without ever saying the key itself. */
function pushInfo(body) {
  checkAdmin(body);
  var p = props();
  return { ok: true, version: VERSION,
    has_app_id: !!p.getProperty('ONESIGNAL_APP_ID'),
    has_key: !!p.getProperty('ONESIGNAL_REST_KEY'),
    live: p.getProperty('PUSH_LIVE') === 'yes',
    devices: readDevices().length,
    /* the project has never been granted permission to reach outside Google. This is the one
       honest way to know: the status the push service gives, or the error it was refused with. */
    can_fetch: (function () {
      try {
        var r = UrlFetchApp.fetch('https://api.onesignal.com/', { muteHttpExceptions: true });
        return r.getResponseCode();
      } catch (e) { return String((e && e.message) || e).slice(0, 140); }
    })() };
}

/* One notification, sent on purpose, so the chain can be seen working on a real phone before
   reminders are switched on for anyone. Administration only. It does not wait for PUSH_LIVE:
   this is the test that earns it. */
function pushTest(body) {
  checkAdmin(body);
  var p = props();
  var appId = p.getProperty('ONESIGNAL_APP_ID');
  var key = p.getProperty('ONESIGNAL_REST_KEY');
  if (!appId || !key) return { ok: false, version: VERSION, error: 'push-not-set' };
  var who = String((body && body.to) || '').trim();
  var payload = {
    app_id: appId,
    headings: { en: 'Wasl', ar: '\u0648\u0635\u0644' },
    contents: { en: 'Test notification from Wasl.', ar: '\u0625\u0634\u0639\u0627\u0631 \u062a\u062c\u0631\u064a\u0628\u064a \u0645\u0646 \u0648\u0635\u0644.' },
    url: 'https://mimona-elsagher.github.io/Wasl--Reports-System/hub.html'
  };
  if (who) {
    payload.include_aliases = { external_id: [who] };
    payload.target_channel = 'push';
  } else {
    payload.included_segments = ['Subscribed Users'];
  }
  var res = UrlFetchApp.fetch('https://api.onesignal.com/notifications', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Key ' + key },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var out = {};
  try { out = JSON.parse(res.getContentText()); } catch (e) { out = {}; }
  return { ok: code >= 200 && code < 300, version: VERSION, code: code,
    id: out.id || '', recipients: out.recipients === undefined ? null : out.recipients,
    errors: out.errors || null };
}

/* Run this once from the editor so the project is allowed to reach the push service at all;
   without the grant every send fails with a scope error. */
function authorizePush() {
  try {
    UrlFetchApp.fetch('https://api.onesignal.com/', { muteHttpExceptions: true });
  } catch (e) {}
  return 'ok';
}

function deviceDecide(body) {
  checkAdmin(body);
  var sub = String((body && body.sub) || '').trim();
  var yes = !!(body && body.approve === true);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = deviceTab();
    var d = deviceBySub(sh, sub);
    if (!d) throw new Error('device not found');
    if (yes) {
      sh.getRange(d.row, 6).setValue(nowStamp());
      sh.getRange(d.row, 7).setValue(cleanName(body && body.__staff) || 'admin');
      sh.getRange(d.row, 8).setValue('approved');
    } else {
      sh.getRange(d.row, 6).setValue('');
      sh.getRange(d.row, 7).setValue('');
      sh.getRange(d.row, 8).setValue('refused');
    }
    return { ok: true, version: VERSION, devices: readDevices() };
  } finally {
    lock.releaseLock();
  }
}
function deviceRemove(body) {
  checkAdmin(body);
  var sub = String((body && body.sub) || '').trim();
  var sh = deviceTab();
  var d = deviceBySub(sh, sub);
  if (!d) throw new Error('device not found');
  sh.getRange(d.row, 8).setValue('removed');
  return { ok: true, version: VERSION, devices: readDevices() };
}

/* deleting a report: the delete password, or an admin session */
/* Her rule, in her order: a teacher deletes nothing at all; support deletes and stops lessons,
   ranges, schedules, reports and a wrong deduction exactly as it always did; and a USER ACCOUNT
   - a student, a teacher, a supervisor, a support person - is administration's alone. */
function requireDelete(body) {
  var r = String((body && body.__role) || '');
  if (r !== 'admin') throw new Error('only-admin-deletes');
}

/* a report, a lesson, a range of lessons, a schedule, a deduction: administration and support */
function requireDeleteStaff(body) {
  var r = String((body && body.__role) || '');
  if (r !== 'admin' && r !== 'support') throw new Error('only-admin-deletes');
  return r;
}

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
  /* deleting a user is administration's alone: support may edit every field, never delete */
  requireDelete(body);
  try {
    checkAdmin(body);
  } catch (e) {
    if (String((e && e.message) || '') === 'not-admin') throw new Error('only-admin-deletes');
    throw e;
  }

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
  requireDeleteStaff(body);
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
  requireReportsAdmin(body);
  var rows = allReports(kind);
  return { ok: true, kind: kind, total: rows.length, reports: rows };
}

function findManyReports(body) {
  var kind = body.kind === 'monthly' ? 'monthly' : 'daily';
  requireReportsAdmin(body);
  var students = (body.students || []).map(normText).filter(function (v) { return !!v; });
  var teachers = (body.teachers || []).map(normText).filter(function (v) { return !!v; });
  if (!students.length && !teachers.length) throw new Error('no names');
  var rows = allReports(kind).filter(function (r) {
    return students.indexOf(normText(r.student)) > -1 || teachers.indexOf(normText(r.teacher)) > -1;
  });
  return { ok: true, kind: kind, total: rows.length, reports: rows };
}

/* ---------------- what was added lately (the bell) ---------------- */
/* staff only: the role password is checked before any row comes back */
function recentAdditions(body) {
  requireReportsAdmin(body);
  var limit = Math.min(Math.max(Number(body.limit || 30) || 30, 1), 100);
  var items = [];
  ['daily', 'monthly'].forEach(function (kind) {
    var sh = reportTab(kind);
    var last = sh.getLastRow();
    if (last < 2) return;
    var vals = sh.getRange(2, 1, last - 1, 6).getValues();
    for (var i = 0; i < vals.length; i++) {
      var r = vals[i];
      var date = normDate(r[0]);
      var teacher = cleanName(r[1]);
      var student = cleanName(r[2]);
      var report = String(r[3] === null || r[3] === undefined ? '' : r[3]);
      if (!date && !teacher && !student && !report) continue;
      items.push({
        kind: kind,
        row: i + 2,
        date: date,
        teacher: teacher,
        student: student,
        addedAt: stampOf(r[4]),
        by: String(vals[i][5] == null ? '' : vals[i][5]).trim()
      });
    }
  });
  /* newest addition first; rows from before the column existed have no time and
     come last, newest row first, so nothing is guessed */
  items.sort(function (a, b) {
    if (a.addedAt && b.addedAt) {
      if (a.addedAt !== b.addedAt) return a.addedAt < b.addedAt ? 1 : -1;
      return b.row - a.row;
    }
    if (a.addedAt) return -1;
    if (b.addedAt) return 1;
    return b.row - a.row;
  });
  return { ok: true, version: VERSION, total: items.length, items: items.slice(0, limit) };
}

/* a stamp written in the sheet's own clock, as a moment every device can compare */
function stampMs_(stamp) {
  var s = String(stamp || '').trim();
  if (!s) return 0;
  try {
    var d = Utilities.parseDate(s, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    var ms = d ? d.getTime() : 0;
    return isNaN(ms) ? 0 : ms;
  } catch (e) { return 0; }
}

function nowStamp() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
}

function stampOf(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  }
  return String(v).trim();
}

function findReports(kind, p, who) {
  /* Her rule: a teacher reads his own reports and a student reads his own, whatever the
     request asks for. The token decides it here, not the page and not the parameters. */
  var role = String((who && who.role) || '');
  var me = cleanName(who && who.name);
  if (role === 'teacher') {
    p.teacher = me;
    p.exactTeacher = 'true';
  } else if (role === 'student') {
    p.student = me;
    p.exactStudent = 'true';
    p.teacher = '';
  }
  var sh = reportTab(kind);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, 7).getValues();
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
    out.push({ row: i + 2, date: d, teacher: t, student: s, report: rep, lesson_id: String(r[6] || ''), added: stampOf(r[4]) });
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
  var ss = openReports();
  var name = TABS[kind] || TABS.daily;
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    setupReportTab(sh);
  } else if (sh.getLastRow() === 0) {
    setupReportTab(sh);
  }
  ensureAddedColumn(sh);
  return sh;
}

/* the report tabs used to have four columns. The fifth, وقت الإضافة, is written by
   saveReport from now on; rows that were there before keep it empty (unknown time). */
function ensureAddedColumn(sh) {
  var header = String(sh.getRange(1, 5).getValue() || '').trim();
  if (header !== ADDED_HEADER) {
    sh.getRange(1, 5).setValue(ADDED_HEADER);
    sh.getRange(1, 5).setFontWeight('bold').setBackground('#f4ecdc');
    sh.getRange('E:E').setNumberFormat('@');
    sh.setColumnWidth(5, 150);
  }
  if (!String(sh.getRange(1, 6).getValue() || '').trim()) {
    sh.getRange(1, 6).setValue('بواسطة');
    sh.getRange(1, 6).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setColumnWidth(6, 130);
  }
  /* the lesson a report belongs to: the one column this build adds to a report tab */
  if (String(sh.getRange(1, 7).getValue() || '').trim() !== 'lesson_id') {
    sh.getRange(1, 7).setValue('lesson_id');
    sh.getRange(1, 7).setFontWeight('bold').setBackground('#f4ecdc');
    sh.getRange('G:G').setNumberFormat('@');
    sh.setColumnWidth(7, 150);
  }
}

function setupReportTab(sh) {
  sh.getRange(1, 1, 1, 6).setValues([REPORT_HEADERS]);
  sh.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#f4ecdc');
  sh.setFrozenRows(1);
  sh.getRange('A:A').setNumberFormat('@');
  sh.setColumnWidth(1, 110);
  sh.setColumnWidth(2, 150);
  sh.setColumnWidth(3, 150);
  sh.setColumnWidth(4, 560);
  sh.getRange('D:D').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
}

/* ---------- a teacher's own account ---------- */
/* The teacher's row is still the roster the lessons point at. Three more columns turn it into an
   account: the address she made for him, a salted hash of his password, when it last changed,
   and whether he still has to change it. */
var TEACHER_ACCOUNT_COLS = ['البريد', 'كلمة المرور', 'كلمة المرور محدثة في', 'التغيير مطلوب'];
/* off by her decision: teachers sign in and go straight to their pages */
var FORCE_TEACHER_CHANGE = false;

/* The teacher's row already carries his place, age, language and Zoom link. The account columns
   are added after whatever the row already has, found by their own header, so nothing that is
   already written is moved or overwritten. */
/* her decision, 25 Dec 2026: a student signs in with an academy email she makes for him, not
   with his name. The name stays the display name on cards and reports. */
var STUDENT_ACCOUNT_COLS = ['البريد'];

function studentCols() {
  var sh = tab('student');
  var last = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, last).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  var added = false;
  for (var i = 0; i < STUDENT_ACCOUNT_COLS.length; i++) {
    if (head.indexOf(STUDENT_ACCOUNT_COLS[i]) < 0) {
      last += 1;
      sh.getRange(1, last).setValue(STUDENT_ACCOUNT_COLS[i]).setFontWeight('bold');
      head.push(STUDENT_ACCOUNT_COLS[i]);
      added = true;
    }
  }
  if (added) { try { sh.setFrozenRows(1); } catch (e) {} }
  var at = {};
  for (var k = 0; k < head.length; k++) at[head[k]] = k + 1;
  return { sh: sh, at: at, cols: head.length };
}
function readStudentRows() {
  var c = studentCols();
  var sh = c.sh;
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, c.cols).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var name = cleanName(v[i][0]);
    if (!name) continue;
    out.push({ row: i + 2, name: name, email: String(v[i][c.at['البريد'] - 1] || '').trim().toLowerCase() });
  }
  return out;
}
function studentByEmail(email) {
  var want = String(email || '').trim().toLowerCase();
  if (!want) return null;
  var rows = readStudentRows();
  for (var i = 0; i < rows.length; i++) if (rows[i].email && rows[i].email === want) return rows[i];
  return null;
}
/* a student signs in with the academy address she made for him and the one password in B6 */
function studentLogin(body) {
  var email = String((body && body.email) || '').trim().toLowerCase();
  var pass = String((body && body.pass) == null ? '' : body.pass);
  if (!email) throw new Error('missing-email');
  var t = studentByEmail(email);
  if (!t) throw new Error('unknown-email');
  var start = startTeacherPass();
  if (!start) throw new Error('no-start-password');
  if (pass !== start) throw new Error('wrong-password');
  var made = saveToken(t.name, 'student', email);
  return { ok: true, version: VERSION, role: 'student', name: t.name, email: email, token: made.token, exp: made.exp };
}
/* she fills the address on the student's card, the same way as a teacher's */
function studentEmailSet(body) {
  requireScheduleEditor(body);
  var name = cleanName(body && body.name);
  var email = String((body && body.email) || '').trim().toLowerCase();
  if (!name) throw new Error('missing name');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('bad-email');
  var rows = readStudentRows();
  var mine = null;
  for (var i = 0; i < rows.length; i++) if (normText(rows[i].name) === normText(name)) mine = rows[i];
  if (!mine) throw new Error('unknown-name');
  for (var k = 0; k < rows.length; k++) {
    if (rows[k].row !== mine.row && email && rows[k].email === email) throw new Error('duplicate-email');
  }
  var c = studentCols();
  c.sh.getRange(mine.row, c.at['البريد']).setValue(email);
  return { ok: true, version: VERSION, students: readStudentRows() };
}

function teacherCols() {
  var sh = tab('teacher');
  var last = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, last).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  var added = false;
  for (var i = 0; i < TEACHER_ACCOUNT_COLS.length; i++) {
    if (head.indexOf(TEACHER_ACCOUNT_COLS[i]) < 0) {
      last += 1;
      sh.getRange(1, last).setValue(TEACHER_ACCOUNT_COLS[i]).setFontWeight('bold');
      head.push(TEACHER_ACCOUNT_COLS[i]);
      added = true;
    }
  }
  if (added) { try { sh.setFrozenRows(1); } catch (e) {} }
  var at = {};
  for (var k = 0; k < head.length; k++) at[head[k]] = k + 1;
  return { sh: sh, at: at, cols: head.length };
}

function readTeacherRows() {
  var c = teacherCols();
  var sh = c.sh;
  var last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, c.cols).getDisplayValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var name = cleanName(v[i][0]);
    if (!name) continue;
    out.push({ row: i + 2, name: name,
               email: String(v[i][c.at['البريد'] - 1] || '').trim().toLowerCase(),
               pass: String(v[i][c.at['كلمة المرور'] - 1] || '').trim(),
               updated: String(v[i][c.at['كلمة المرور محدثة في'] - 1] || '').trim(),
               must: String(v[i][c.at['التغيير مطلوب'] - 1] || '').trim() === 'نعم' });
  }
  return out;
}

/* one salt for the file, made once and kept in the script's own properties */
function passSalt() {
  var p = props();
  var salt = p.getProperty('WASL_PASS_SALT');
  if (!salt) { salt = Utilities.getUuid(); p.setProperty('WASL_PASS_SALT', salt); }
  return salt;
}
function hashPass(pass) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, passSalt() + '|' + String(pass == null ? '' : pass));
  var hex = '';
  for (var i = 0; i < raw.length; i++) {
    var b = (raw[i] + 256) % 256;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

/* the one starting password she sets: every teacher signs in with it once, then replaces it */
/* her words, 24 Dec 2026: the one password teachers and students start with */
var TEACHER_START_LABEL = 'Teacher and student';
var TEACHER_START_OLD_LABELS = ['Teacher starting password', 'Teacher and student', 'باسورد المعلمين والطلاب'];

/* The row has a fixed home so it can be pointed at: label in A6, the password in B6, the same
   shape as B2 to B5 above it. If the label is already somewhere else, that row is used. */
var TEACHER_START_ROW = 6;

/* The cell is found by where it lives, not by the words beside it: she renames the label and
   nothing moves. A6/B6 is its home; only a label found further down wins over the home row, and
   the label is never rewritten once it is there. */
function startTeacherRow(sh) {
  var a6 = String(sh.getRange(TEACHER_START_ROW, 1).getDisplayValue() || '').trim();
  var b6 = String(sh.getRange(TEACHER_START_ROW, 2).getDisplayValue() || '').trim();
  var known = TEACHER_START_OLD_LABELS.indexOf(a6) > -1;
  if (b6 || known || !a6) {
    if (!a6) sh.getRange(TEACHER_START_ROW, 1).setValue(TEACHER_START_LABEL);
    sh.getRange(TEACHER_START_ROW, 2).setNumberFormat('@');
    return TEACHER_START_ROW;
  }
  var last = sh.getLastRow();
  var v = last < 2 ? [] : sh.getRange(2, 1, last - 1, 2).getDisplayValues();
  for (var i = 0; i < v.length; i++) {
    var label = String(v[i][0]).trim();
    if (TEACHER_START_OLD_LABELS.indexOf(label) > -1) return i + 2;
  }
  return TEACHER_START_ROW;
}

function startTeacherPass() {
  var sh = settingsTab();
  var row = startTeacherRow(sh);
  return String(sh.getRange(row, 2).getDisplayValue() || '').trim();
}

/* she sets the one password every teacher starts with */
function teacherStartPassSet(body) {
  checkAdmin(body);
  var pass = String((body && body.newPass) == null ? '' : body.newPass).trim();
  if (pass.length < 6) throw new Error('short-password');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = settingsTab();
    var row = startTeacherRow(sh);
    sh.getRange(row, 2).setNumberFormat('@');
    sh.getRange(row, 2).setValue(pass);
    /* everybody who has not chosen his own yet starts again from the new one */
    var cc = teacherCols();
    var rows = readTeacherRows();
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].pass) cc.sh.getRange(rows[i].row, cc.at['التغيير مطلوب']).setValue('نعم');
    }
    return { ok: true, version: VERSION, has_start: !!pass };
  } finally {
    lock.releaseLock();
  }
}

function teacherByEmail(email) {
  var want = String(email || '').trim().toLowerCase();
  if (!want) return null;
  var rows = readTeacherRows();
  for (var i = 0; i < rows.length; i++) if (rows[i].email && rows[i].email === want) return rows[i];
  return null;
}

/* sign-in: the address she made for him and his own password */
function teacherLogin(body) {
  var email = String(body.email || '').trim().toLowerCase();
  var pass = String(body.pass == null ? '' : body.pass);
  if (!email) throw new Error('missing-email');
  var t = teacherByEmail(email);
  if (!t) throw new Error('unknown-email');
  var ok = false;
  if (t.pass) {
    ok = (t.pass === hashPass(pass));
  } else {
    var start = startTeacherPass();
    if (!start) throw new Error('no-start-password');
    ok = (pass === start);
  }
  if (!ok) throw new Error('wrong-password');
  var made = saveToken(t.name, 'teacher');
  /* her decision, on the record: no forced change and no first-sign-in gate. A teacher with no
     password of his own goes in on the one starting password. The change action below stays in
     the code, unused, for the day she wants it: FORCE_TEACHER_CHANGE is the one switch. */
  return { ok: true, version: VERSION, role: 'teacher', name: t.name, token: made.token, exp: made.exp,
           must_change: FORCE_TEACHER_CHANGE && !t.pass };
}

/* he replaces the starting password (or his own) the first time he is in */
function teacherPassSet(body) {
  var email = String(body.email || '').trim().toLowerCase();
  var oldPass = String(body.old == null ? '' : body.old);
  var newPass = String(body.new == null ? '' : body.new);
  if (String(newPass).length < 6) throw new Error('short-password');
  if (newPass === oldPass) throw new Error('same-password');
  var t = teacherByEmail(email);
  if (!t) throw new Error('unknown-email');
  var ok;
  if (t.pass) ok = (t.pass === hashPass(oldPass));
  else { var start = startTeacherPass(); ok = !!start && oldPass === start; }
  if (!ok) throw new Error('wrong-password');
  var c = teacherCols();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    c.sh.getRange(t.row, c.at['كلمة المرور'], 1, 1).setValue(hashPass(newPass));
    c.sh.getRange(t.row, c.at['كلمة المرور محدثة في']).setValue(nowStamp());
    c.sh.getRange(t.row, c.at['التغيير مطلوب']).setValue('لا');
    return { ok: true, version: VERSION, name: t.name };
  } finally {
    lock.releaseLock();
  }
}

/* the address on his row is his sign-in name: administration and support set it */
function teacherEmailSet(body) {
  requireScheduleEditor(body);
  var name = cleanName(body.name);
  var email = String(body.email || '').trim().toLowerCase();
  if (!name) throw new Error('missing name');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('bad-email');
  var rows = readTeacherRows();
  var mine = null;
  for (var i = 0; i < rows.length; i++) if (normText(rows[i].name) === normText(name)) mine = rows[i];
  if (!mine) throw new Error('unknown-name');
  for (var k = 0; k < rows.length; k++) {
    if (rows[k].row !== mine.row && email && rows[k].email === email) throw new Error('duplicate-email');
  }
  var c = teacherCols();
  c.sh.getRange(mine.row, c.at['البريد']).setValue(email);
  /* a fresh address starts from the one starting password again */
  if (email !== mine.email) c.sh.getRange(mine.row, c.at['التغيير مطلوب']).setValue(email ? 'نعم' : '');
  return { ok: true, version: VERSION, teachers: readTeacherRows().map(function (r) {
    return { name: r.name, email: r.email, must: r.must, has_pass: !!r.pass };
  }) };
}

function tab(kind) {
  var ss = openNames();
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
    var k = normText(n);
    if (seen[k]) continue;
    seen[k] = 1;
    out.push(n);
  }
  out.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
  return out;
}

/* ---------------- the one-time split ---------------- */
/* Runs once, on the first request after this version is deployed: makes the three
   files, copies every row across, checks the copies match, and only then points the
   bridge at them. The original spreadsheet is never changed or cleared. */
function ensureSplit() {
  if (fileIds().split) return;
  var p = props();
  var attempts = Number(p.getProperty('wasl_split_attempts') || 0) || 0;
  if (attempts >= 3) return;   /* stop retrying; the error stays on record */
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return; }
  try {
    if (fileIds().split) return;
    p.setProperty('wasl_split_attempts', String(attempts + 1));
    doSplit();
    p.setProperty('wasl_split_attempts', '0');
  } catch (err) {
    p.setProperty('wasl_split_error', String(err && err.message ? err.message : err));
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* the two files a half-finished run already made, so a retry reuses them
   instead of leaving more copies behind */
function pendingFiles() {
  var raw = props().getProperty('wasl_split_pending');
  if (!raw) {
    if (KNOWN_HALF_FILES.reports && KNOWN_HALF_FILES.settings) {
      try { SpreadsheetApp.openById(KNOWN_HALF_FILES.reports); SpreadsheetApp.openById(KNOWN_HALF_FILES.settings); return KNOWN_HALF_FILES; } catch (e) { return null; }
    }
    return null;
  }
  try {
    var v = JSON.parse(raw);
    if (v && v.reports && v.settings) return v;
  } catch (e) {}
  return null;
}

function doSplit() {
  var src = SpreadsheetApp.openById(SHEET_ID);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

  /* the names file is the spreadsheet she already has: it keeps its ID and its link */
  var pending = pendingFiles();
  var reportsSs, settingsSs;
  if (pending) {
    reportsSs = SpreadsheetApp.openById(pending.reports);
    settingsSs = SpreadsheetApp.openById(pending.settings);
  } else {
    reportsSs = SpreadsheetApp.create('Wasl - Reports (Daily & Monthly) - ' + stamp);
    settingsSs = SpreadsheetApp.create('Wasl - Settings - ' + stamp);
    props().setProperty('wasl_split_pending', JSON.stringify({
      reports: reportsSs.getId(),
      settings: settingsSs.getId()
    }));
  }

  var report = { names: {}, reports: {}, settings: {} };

  /* the report tabs move to the second file, five columns including وقت الإضافة */
  ['Daily', 'Monthly'].forEach(function (name) {
    copyTab(src, name, reportsSs, name, 5, function (sh) {
      if (sh.getLastRow() === 0) setupReportTab(sh);
      else ensureAddedColumn(sh);
    });
  });
  report.reports.daily = countRows(reportsSs.getSheetByName('Daily'));
  report.reports.monthly = countRows(reportsSs.getSheetByName('Monthly'));

  /* the three passwords move to the third file, values only, same cells */
  var srcSet = src.getSheetByName(SETTINGS_TAB);
  var setSh = settingsSs.getSheetByName(SETTINGS_TAB) || settingsSs.getSheetByName('Sheet1') || settingsSs.insertSheet('Sheet1');
  if (setSh.getName() !== SETTINGS_TAB) setSh.setName(SETTINGS_TAB);
  setSh.clear();
  if (srcSet) {
    var sv = srcSet.getRange(1, 1, Math.max(srcSet.getLastRow(), 4), 2).getValues();
    setSh.getRange(1, 1, sv.length, 2).setValues(sv);
  } else {
    setSh.getRange('A1').setValue('Setting');
    setSh.getRange('B1').setValue('Value');
    setSh.getRange('A2').setValue(PASSWORD_LABEL);
    setSh.getRange('A3').setValue(ADMIN_LABEL);
    setSh.getRange('A4').setValue(STAFF_LABEL);
  }
  report.settings.rows = countRows(setSh);

  /* nothing is switched or removed until every copied cell matches the original */
  var checks = [
    verifyTab(src, 'Daily', reportsSs, 'Daily'),
    verifyTab(src, 'Monthly', reportsSs, 'Monthly'),
    verifyTab(src, SETTINGS_TAB, settingsSs, SETTINGS_TAB)
  ];
  var bad = checks.filter(function (c) { return !c.ok; });
  report.checks = checks;
  if (bad.length) {
    report.ok = false;
    report.bad = bad;
    props().setProperty('wasl_split_report', JSON.stringify(report));
    throw new Error('copy check failed: ' + bad.map(function (b) { return b.tab; }).join(', '));
  }

  report.names.teacher = countRows(src.getSheetByName('Teacher'));
  report.names.student = countRows(src.getSheetByName('Student'));
  report.names.id = SHEET_ID;

  /* the app now reads the two new files; the names stay where they are */
  props().setProperty(SPLIT_PROP, JSON.stringify({
    names: SHEET_ID,
    reports: reportsSs.getId(),
    settings: settingsSs.getId(),
    split: true,
    at: nowStamp()
  }));

  /* only now, with the copies verified and in use, the moved tabs leave the names file */
  report.removed = [];
  ['Daily', 'Monthly', SETTINGS_TAB].forEach(function (name) {
    var sh = src.getSheetByName(name);
    if (!sh) return;
    try {
      src.deleteSheet(sh);
      report.removed.push(name);
    } catch (e) {
      report.removed.push(name + ': ' + String(e && e.message ? e.message : e));
    }
  });

  [reportsSs, settingsSs].forEach(function (ss) {
    var blank = ss.getSheetByName('Sheet1');
    if (blank && ss.getSheets().length > 1) ss.deleteSheet(blank);
  });

  report.ok = true;
  props().setProperty('wasl_split_report', JSON.stringify(report));
  props().deleteProperty('wasl_split_pending');
  props().deleteProperty('wasl_split_error');
  props().setProperty('wasl_split_attempts', '0');
  return report;
}

/* Schedules and Lessons leave the settings file for two files of their own.
   Nothing is switched until every copied cell matches, and the old tabs only go after that. */
function doSplit2() {
  var ids = fileIds2();
  if (ids.split) return { ok: true, already: true, schedules: ids.schedules, lessons: ids.lessons };
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var srcSs = SpreadsheetApp.openById(ids.schedules);   /* both tabs still live in the settings file */
  var schedSs = null, lessonSs = null;
  var pend = props().getProperty('wasl_split2_pending');
  if (pend) {
    try {
      var pv = JSON.parse(pend);
      schedSs = SpreadsheetApp.openById(pv.schedules);
      lessonSs = SpreadsheetApp.openById(pv.lessons);
    } catch (e) { schedSs = null; lessonSs = null; }
  }
  if (!schedSs || !lessonSs) {
    schedSs = SpreadsheetApp.create('Wasl - Schedules - ' + stamp);
    lessonSs = SpreadsheetApp.create('Wasl - Lessons - ' + stamp);
    props().setProperty('wasl_split2_pending', JSON.stringify({ schedules: schedSs.getId(), lessons: lessonSs.getId() }));
  }
  copyTab(srcSs, SCHEDULE_TAB, schedSs, SCHEDULE_TAB, SCHEDULE_COLS, function (sh) {
    sh.getRange(1, 1, 1, SCHEDULE_COLS).setValues([SCHEDULE_HEADERS]);
    sh.getRange(1, 1, 1, SCHEDULE_COLS).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
  });
  copyTab(srcSs, LESSON_TAB, lessonSs, LESSON_TAB, LESSON_COLS, function (sh) {
    sh.getRange(1, 1, 1, LESSON_COLS).setValues([LESSON_HEADERS]);
    sh.getRange(1, 1, 1, LESSON_COLS).setFontWeight('bold').setBackground('#f4ecdc');
    sh.setFrozenRows(1);
  });
  dropSheet1(schedSs, SCHEDULE_TAB);
  dropSheet1(lessonSs, LESSON_TAB);

  var checks = [
    verifyTab(srcSs, SCHEDULE_TAB, schedSs, SCHEDULE_TAB),
    verifyTab(srcSs, LESSON_TAB, lessonSs, LESSON_TAB)
  ];
  var bad = checks.filter(function (c) { return !c.ok; });
  if (bad.length) {
    var rep = { ok: false, checks: checks, at: nowStamp() };
    props().setProperty('wasl_split2_report', JSON.stringify(rep));
    return rep;
  }

  props().setProperty(SPLIT2_PROP, JSON.stringify({
    schedules: schedSs.getId(),
    lessons: lessonSs.getId(),
    split: true,
    at: nowStamp()
  }));

  /* the app reads the new files now, so the old tabs can go */
  var removed = [];
  [SCHEDULE_TAB, LESSON_TAB].forEach(function (name) {
    var sh = srcSs.getSheetByName(name);
    if (!sh) return;
    try { srcSs.deleteSheet(sh); removed.push(name); }
    catch (e) { removed.push(name + ': ' + String(e && e.message ? e.message : e)); }
  });
  var out = {
    ok: true, version: VERSION, at: nowStamp(),
    schedules: schedSs.getId(), lessons: lessonSs.getId(),
    url_schedules: schedSs.getUrl(), url_lessons: lessonSs.getUrl(),
    rows: { schedules: countRows(schedSs.getSheetByName(SCHEDULE_TAB)), lessons: countRows(lessonSs.getSheetByName(LESSON_TAB)) },
    checks: checks, removed: removed
  };
  props().setProperty('wasl_split2_report', JSON.stringify(out));
  props().deleteProperty('wasl_split2_pending');
  return out;
}

/* the new file opens on an empty Sheet1; the real tab is the one she should see */
function dropSheet1(ss, keep) {
  try {
    var d = ss.getSheetByName('Sheet1');
    if (d && ss.getSheets().length > 1) ss.deleteSheet(d);
    var keepSh = ss.getSheetByName(keep);
    if (keepSh) ss.setActiveSheet(keepSh);
  } catch (e) {}
}

function copyTab(src, srcName, destSs, destName, cols, prepare) {
  var sh = src.getSheetByName(srcName);
  var out = destSs.getSheetByName(destName);
  if (!out) out = destSs.insertSheet(destName);
  else if (out.getLastRow() > 0) out.clear();
  if (!sh || sh.getLastRow() === 0) { prepare(out); return; }
  var last = sh.getLastRow();
  var width = Math.max(cols, sh.getLastColumn());
  /* getDisplayValues: every cell comes back exactly as it reads on screen, so a
     date stored as text stays that text instead of becoming a Date object.
     The plain-text format goes on the target cells BEFORE the write. */
  var vals = sh.getRange(1, 1, last, width).getDisplayValues();
  var target = out.getRange(1, 1, vals.length, width);
  target.setNumberFormat('@');
  target.setValues(vals);
  out.getRange('A:A').setNumberFormat('@');
  if (destName === 'Daily' || destName === 'Monthly') {
    out.getRange('E:E').setNumberFormat('yyyy-mm-dd hh:mm:ss');
    out.getRange('D:D').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
    out.setFrozenRows(1);
  }
}

/* compares every cell the original had with the copy; the copy may hold one extra
   column (the new وقت الإضافة header), which is not part of the comparison */
function verifyTab(src, srcName, destSs, destName) {
  var a = src.getSheetByName(srcName), b = destSs.getSheetByName(destName);
  if (!a) return { tab: srcName, ok: !b || countRows(b) === 0, rows: 0, copied: b ? countRows(b) : 0 };
  if (!b) return { tab: srcName, ok: false, rows: countRows(a), copied: 0 };
  var rowsA = countRows(a), rowsB = countRows(b);
  var ok = rowsA === rowsB;
  var mismatch = '';
  if (ok && a.getLastRow() > 0) {
    var width = Math.max(a.getLastColumn(), 1);
    var va = a.getRange(1, 1, a.getLastRow(), width).getDisplayValues();
    var vb = b.getRange(1, 1, a.getLastRow(), width).getDisplayValues();
    for (var i = 0; i < va.length && ok; i++) {
      for (var j = 0; j < width; j++) {
        if (cellText(va[i][j]) !== cellText(vb[i][j])) {
          ok = false;
          mismatch = 'row ' + (i + 1) + ' col ' + (j + 1);
          break;
        }
      }
    }
  }
  return { tab: srcName, ok: ok, rows: rowsA, copied: rowsB, mismatch: mismatch };
}

/* compares what a cell says, not how it is formatted: 2026-12-17 and a date cell
   showing 2026-12-17 are the same value here, so a format difference can never
   block the switch again */
function cellText(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    var d = v;
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  return String(v).replace(/\s+/g, ' ').trim();
}

/* how many report rows already carry a وقت الإضافة */
function countTimed(sh) {
  if (!sh) return 0;
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var vals = sh.getRange(2, 5, last - 1, 1).getDisplayValues();
  var n = 0;
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0] || '').trim()) n++;
  return n;
}

function countRows(sh) {
  if (!sh) return 0;
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var vals = sh.getRange(2, 1, last - 1, Math.max(sh.getLastColumn(), 1)).getValues();
  var n = 0;
  for (var i = 0; i < vals.length; i++) {
    var any = false;
    for (var j = 0; j < vals[i].length; j++) {
      if (String(vals[i][j] === null || vals[i][j] === undefined ? '' : vals[i][j]).trim() !== '') { any = true; break; }
    }
    if (any) n++;
  }
  return n;
}

/* what the split did, with counts only: no names, no report text, no passwords */
function statusReport() {
  var out = { ok: true, version: VERSION, split: fileIds().split };
  var raw = props().getProperty('wasl_split_report');
  if (raw) { try { out.splitReport = JSON.parse(raw); } catch (e) {} }
  var err = props().getProperty('wasl_split_error');
  if (err) out.splitError = err;
  var loaderErr = props().getProperty('wasl_loader_error');
  if (loaderErr) out.loaderError = loaderErr;
  var saveErr = props().getProperty('wasl_save_error');
  if (saveErr) out.saveError = saveErr;
  try {
    var rd = reportTab('daily');
    out.daily = {
      rows: countRows(rd),
      timed: countTimed(rd),
      lastRowDate: String(rd.getLastRow() > 1 ? rd.getRange(rd.getLastRow(), 1).getDisplayValue() : '')
    };
    var rm = reportTab('monthly');
    out.monthly = { rows: countRows(rm), timed: countTimed(rm) };
  } catch (e3) {
    out.reportStatsError = String(e3 && e3.message ? e3.message : e3);
  }
  var pending = props().getProperty('wasl_split_pending');
  if (pending) { try { out.pendingFiles = JSON.parse(pending); } catch (e) {} }
  try {
    var ids = fileIds();
    out.files = {
      names: ids.names === SHEET_ID ? 'original' : ids.names,
      reports: ids.reports === SHEET_ID ? 'original' : ids.reports,
      settings: ids.settings === SHEET_ID ? 'original' : ids.settings
    };
    out.counts = {
      teacher: countRows(tab('teacher')),
      student: countRows(tab('student')),
      daily: countRows(reportTab('daily')),
      monthly: countRows(reportTab('monthly'))
    };
  } catch (e2) {
    out.countsError = String(e2 && e2.message ? e2.message : e2);
  }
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
