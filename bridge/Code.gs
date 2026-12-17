/**
 * Wasl Academy - the bridge between the app and the Google Sheet.
 *
 * How to set it up (once):
 *   1. Open the sheet.
 *   2. Extensions > Apps Script.
 *   3. Delete whatever is in the editor, paste this whole file, save.
 *   4. Deploy > New deployment > Web app.
 *        Description : Wasl lists
 *        Execute as  : Me
 *        Who has access : Anyone
 *   5. Copy the Web app URL (it ends with /exec) and send it to me.
 *
 * SHEET_ID is already filled in below. Nothing else needs changing.
 */

var SHEET_ID = '1z8-xsYr6e5_yztm6eIxkedafTPWm5sEeQuAkOk_-JM4';
var TABS = { teacher: 'Teacher', student: 'Student' };
var HEADER = 'الاسم';

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = p.action || 'list';
  if (action === 'list') {
    var kind = p.kind === 'student' ? 'student' : 'teacher';
    return json({ ok: true, kind: kind, names: readNames(kind) });
  }
  return json({ ok: true, message: 'Wasl lists bridge is running' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var kind = body.kind === 'student' ? 'student' : (body.kind === 'teacher' ? 'teacher' : '');
    if (!kind) throw new Error('missing kind');
    var name = String(body.name || '').trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('missing name');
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
          return json({ ok: true, kind: kind, name: name, duplicate: true, names: readNames(kind) });
        }
      }
    }
    sh.appendRow([name]);
    return json({ ok: true, kind: kind, name: name, names: readNames(kind) });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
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
  var seen = {};
  var out = [];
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

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
