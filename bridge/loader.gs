/**
 * Wasl Academy - the bridge loader.
 *
 * The last paste. Below the loader is a full copy of the bridge as it stood when
 * this was deployed; the live logic is fetched from the app's own site, so later
 * changes there take effect without touching this file again.
 *
 * To deploy once:
 *   1. Open the project, select everything in the editor, delete it.
 *   2. Paste this whole file, save.
 *   3. Deploy > Manage deployments > the existing deployment > pencil >
 *      Version: New version > Deploy. The /exec URL does not change.
 */

var LOADER_VERSION = 26;
var REMOTE_URL = 'https://mimona-elsagher.github.io/Wasl--Reports-System/wasl-bridge.js';
var CACHE_KEY = 'wasl_bridge_code_v13';
var CACHE_SECONDS = 300;

function doGet(e) { return run_(false, e); }
function doPost(e) { return run_(true, e); }

function run_(isPost, e) {
  var handler = null;
  try { handler = remoteHandler_(); } catch (err) { note_('handler: ' + errText_(err)); handler = null; }
  if (handler) {
    try {
      return isPost ? handler.doPost(e) : handler.doGet(e);
    } catch (err2) {
      /* a broken remote handler must not take a save down with it */
      note_('call: ' + errText_(err2));
    }
  }
  var fallback = fallbackHandler_();
  return isPost ? fallback.doPost(e) : fallback.doGet(e);
}

function errText_(err) {
  if (!err) return 'unknown';
  return String(err.message || err);
}

function note_(msg) {
  try { PropertiesService.getScriptProperties().setProperty('wasl_loader_error', msg.slice(0, 400)); } catch (e) {}
}

/* run this once from the editor after pasting: it grants the script permission to
   fetch the live code, and tells you whether the fetch works. It prints the size
   of the code it got, or the reason it could not. */
function authorizeNow() {
  var got = fetchRemote_();
  if (!got.code) return 'fetch failed: ' + got.error;
  var built = buildHandler_(got.code);
  if (!built) return 'fetched ' + got.code.length + ' bytes but could not run it: ' +
    PropertiesService.getScriptProperties().getProperty('wasl_loader_error');
  return 'ok: fetched and loaded ' + got.code.length + ' bytes';
}

/* the live code, cached for a few minutes so a busy page does not refetch it */
function remoteHandler_() {
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) { cache = null; }
  var code = null;
  if (cache) { try { code = cache.get(CACHE_KEY); } catch (e) { code = null; } }
  if (!code) {
    var fetched = fetchRemote_();
    code = fetched.code;
    if (!code) { note_('fetch: ' + fetched.error); return null; }
    if (cache) { try { cache.put(CACHE_KEY, code, CACHE_SECONDS); } catch (e) {} }
  }
  var handler = buildHandler_(code);
  if (!handler) { note_('build: the fetched code did not produce doGet/doPost'); return null; }
  try { PropertiesService.getScriptProperties().deleteProperty('wasl_loader_error'); } catch (e) {}
  return handler;
}

/* two ways of turning the fetched text into handlers: whichever Apps Script allows */
function buildHandler_(code) {
  try {
    var f = new Function(code + '\nreturn { doGet: doGet, doPost: doPost };');
    var h = f();
    if (h && typeof h.doGet === 'function' && typeof h.doPost === 'function') return h;
  } catch (e1) {
    note_('new Function: ' + errText_(e1));
  }
  try {
    var g = eval('(function(){' + code + '\nreturn { doGet: doGet, doPost: doPost };})');
    var h2 = g();
    if (h2 && typeof h2.doGet === 'function' && typeof h2.doPost === 'function') return h2;
  } catch (e2) {
    note_('eval: ' + errText_(e2));
  }
  return null;
}

function fetchRemote_() {
  var urls = [REMOTE_URL + '?t=' + Date.now(), REMOTE_URL];
  var last = 'no attempt';
  for (var i = 0; i < urls.length; i++) {
    var res = null;
    try {
      res = UrlFetchApp.fetch(urls[i], {
        muteHttpExceptions: true,
        followRedirects: true,
        headers: { 'Cache-Control': 'no-cache' }
      });
    } catch (e) {
      last = 'exception: ' + errText_(e);
      continue;
    }
    var code = res && res.getResponseCode() === 200 ? res.getContentText() : '';
    if (!code) { last = 'status ' + (res ? res.getResponseCode() : 'none'); continue; }
    if (code.length < 2000) { last = 'too short (' + code.length + ')'; continue; }
    if (code.indexOf('function doGet') < 0 || code.indexOf('function doPost') < 0) { last = 'not the bridge'; continue; }
    if (code.indexOf('<!DOCTYPE') > -1 || code.indexOf('<html') > -1) { last = 'html page'; continue; }
    return { code: code, error: '' };
  }
  return { code: null, error: last };
}

/* the copy that keeps the app alive if the site is unreachable */
function fallbackHandler_() {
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
  var REPORT_HEADERS = ['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة'];
  var ADDED_HEADER = 'وقت الإضافة';
  var VERSION = 25;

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

  function props() { return PropertiesService.getScriptProperties(); }

  function fileIds() {
    var raw = props().getProperty(SPLIT_PROP);
    if (raw) {
      try {
        var v = JSON.parse(raw);
        if (v && v.names && v.reports && v.settings) return v;
      } catch (e) {}
    }
    return { names: SHEET_ID, reports: SHEET_ID, settings: SHEET_ID, split: false };
  }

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
      requireToken(null, p);
      ensureSplit();
      if (action === 'find') {
        var kind = p.kind === 'monthly' ? 'monthly' : 'daily';
        return json({ ok: true, version: VERSION, kind: kind, reports: findReports(kind, p) });
      }
      if (action === 'list') {
        var k = p.kind === 'student' ? 'student' : 'teacher';
        return json({ ok: true, version: VERSION, kind: k, names: readNames(k) });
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
      if (action === 'checkRole') return json(checkRole(body));
      requireToken(body, null);
      ensureSplit();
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
      if (action === 'checkPass') { checkPass(body.pass); return json({ ok: true, version: VERSION }); }
      if (action === 'findAll') return json(findAllReports(body));
      if (action === 'findMany') return json(findManyReports(body));
      if (action === 'recent') return json(recentAdditions(body));
      if (action === 'staffLogin') return json(staffLogin(body));
      if (action === 'staffSave') return json(staffSave(body));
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
        /* an edit keeps the time the report was first added. A row that has no time
           yet (it was saved before the column existed) gets one now, so it can show
           up in the bell instead of staying blank for ever. */
        sh.getRange(row, 1, 1, 4).setValues([[date, teacher, student, report]]);
        var who = actorName(body);
        if (who) sh.getRange(row, 6).setValue(who);
        var had = String(sh.getRange(row, 5).getDisplayValue() || '').trim();
        if (!had) {
          sh.getRange(row, 5).setNumberFormat('@');
          sh.getRange(row, 5).setValue(nowStamp());
        }
        return { ok: true, kind: kind, row: row, updated: true, addedAt: String(sh.getRange(row, 5).getDisplayValue() || '') };
      }
      sh.appendRow([date, teacher, student, report, nowStamp(), actorName(body)]);
      var addedRow = sh.getLastRow();
      sh.getRange(addedRow, 5).setNumberFormat('yyyy-mm-dd hh:mm:ss');
      return { ok: true, kind: kind, row: addedRow, updated: false, addedAt: nowStamp() };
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
    var made = saveToken(cleanName(body.name), role);
    return { ok: true, version: VERSION, role: role, name: made.name, token: made.token, exp: made.exp };
  }

  /* ---------------- named staff accounts ---------------- */
  /* Staff tab in the settings file: role | name | active | added (no passwords: each role
     keeps its one shared password, a person is only a name) */
  var STAFF_TAB = 'Staff';
  var STAFF_HEADERS = ['الدور', 'الاسم', 'مفعّل', 'أضيف في'];
  var STAFF_ROLES = ['admin', 'support', 'supervision'];

  function staffTab() {
    var ss = openSettings();
    var sh = ss.getSheetByName(STAFF_TAB);
    if (!sh) {
      sh = ss.insertSheet(STAFF_TAB);
      sh.getRange(1, 1, 1, 4).setValues([STAFF_HEADERS]);
      sh.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#f4ecdc');
      sh.setFrozenRows(1);
    }
    return sh;
  }

  function readStaff() {
    var sh = staffTab();
    var last = sh.getLastRow();
    if (last < 2) return [];
    var v = sh.getRange(2, 1, last - 1, 4).getDisplayValues();
    var out = [];
    for (var i = 0; i < v.length; i++) {
      var role = String(v[i][0] || '').trim().toLowerCase();
      var name = cleanName(v[i][1]);
      var act = String(v[i][2] || '').trim().toLowerCase();
      var active = !(act === 'false' || act === '0' || act === 'no' || act === 'لا' || act === 'غير مفعل');
      if (!role || !name) continue;
      out.push({ row: i + 2, role: role, name: name, active: active, added: String(v[i][3] || '').trim() });
    }
    return out;
  }

  function activeStaffForRole(role) {
    return readStaff().filter(function (r) { return r.role === role && r.active; });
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
  var TOKEN_HOURS = 8;
  var TOKEN_PREFIX = 'wasl_tok_';

  function newToken() {
    var raw = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    return raw.slice(0, 32);
  }

  function saveToken(name, role) {
    var token = newToken();
    var exp = new Date().getTime() + TOKEN_HOURS * 3600 * 1000;
    var payload = JSON.stringify({ name: String(name || ''), role: String(role || ''), exp: exp });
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
    if (role === 'teacher' || role === 'student') {
      /* a teacher or a student signs in with their name from the sheet */
      var names = readNames(role);
      var hit = '';
      for (var n = 0; n < names.length; n++) if (normText(names[n]) === normText(name)) { hit = names[n]; break; }
      if (!hit) throw new Error('unknown-name');
      var made0 = saveToken(hit, role);
      return { ok: true, version: VERSION, role: role, name: made0.name, token: made0.token, exp: made0.exp };
    }
    if (STAFF_ROLES.indexOf(role) < 0) throw new Error('unknown role');
    var real = role === 'admin' ? adminPass() : staffPass();
    if (!real) throw new Error('no-password');
    if (pass !== real) throw new Error('wrong-password');
    var rows = activeStaffForRole(role);
    if (rows.length) {
      var found = null;
      for (var i = 0; i < rows.length; i++) {
        if (normText(rows[i].name) === normText(name)) { found = rows[i].name; break; }
      }
      if (!found) throw new Error('unknown-name');
      name = found;
    }
    var made = saveToken(name, role);
    return { ok: true, version: VERSION, role: role, name: made.name, token: made.token, exp: made.exp };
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
      sh.getRange(row, 1, 1, 3).setValues([[role, name, active ? 'نعم' : 'لا']]);
      return { ok: true, version: VERSION, updated: true, staff: publicStaff() };
    } finally {
      lock.releaseLock();
    }
  }

  /* the Team page's list: names and state, never the passwords */
  function publicStaff() {
    return readStaff().map(function (r) {
      return { row: r.row, role: r.role, name: r.name, active: r.active, added: r.added };
    });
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
    requireNameEditor(body);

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

  /* ---------------- what was added lately (the bell) ---------------- */
  /* staff only: the role password is checked before any row comes back */
  function recentAdditions(body) {
    checkStaff(body);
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
      var k = n.toLowerCase();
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

  return { doGet: doGet, doPost: doPost };
}
