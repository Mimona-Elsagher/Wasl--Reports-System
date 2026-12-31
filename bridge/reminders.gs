/* Wasl lesson notifications - the sending half.

   What goes out, and to whom (her decision, 25 Dec 2026):
   - Teacher: one digest at the start of his day, listing that day's lessons with the student and
     the time. Nothing on a day with no lessons. A lesson added after the digest has gone out
     reaches him once, as a small second digest, and never twice.
   - Student: one nudge six hours before each lesson. It says nothing about the lesson - no name,
     no time, no subject - so a phone lying face up on a table tells a passer-by nothing, and the
     page it opens checks who is asking before it shows anything. A lesson booked inside those six
     hours still gets one nudge, as long as it is at least fifteen minutes away.

   This file stays inert until three things are true, and all three are checked before a single
   message is sent:
   1. Script Properties carry ONESIGNAL_APP_ID and ONESIGNAL_REST_KEY.
   2. Script Properties carry PUSH_LIVE = 'yes'. Nobody sets it until a test notification has been
      seen on a real phone.
   3. The phone has a subscription confirmed by the push service and bound to that person
      (wasl-push.js binds it, and only then does the app say the notifications are on).

   Two time-driven triggers, both set once from the project itself:
   - sendTeacherDigests, daily at hour 0;
   - sendLessonReminders, every 15 minutes (students, and the late digest for teachers). */

var REMINDER_HOURS = 6;
var REMINDER_WINDOW_MIN = 20;          /* the slot a lesson falls into, wider than the trigger */
var SHORT_NOTICE_MIN_LEAD = 15;        /* a lesson added inside the six hours still gets one nudge */
var REMINDER_LESSONS_ID = '1T3Y0fE1FjYt02ZR8z4SBLuf2itBXW5dKIkKq_03L0QU';
var REMINDER_NAMES_ID = '1IzDsDzX43tLz3dqsP8jl1cmuNWedZ6juCsKnWTZcUoU';
var REMINDER_SENT_KEY = 'reminders_sent_v1';
var DIGEST_SENT_KEY = 'reminders_digest_v1';
var LATE_SENT_KEY = 'reminders_late_v1';
var REMINDER_TZ = 'Africa/Cairo';
var PUSH_URL = 'https://api.onesignal.com/notifications';
var HUB_URL = 'https://mimona-elsagher.github.io/Wasl--Reports-System/hub.html';

/* the student's nudge, in the student's own language. It says a lesson is coming and nothing
   about which lesson: no name, no time, no subject. */
function reminderText_(lang, soon) {
  var ar = soon
    ? '\u062a\u0630\u0643\u064a\u0631: \u0644\u062f\u064a\u0643 \u062d\u0635\u0629 \u0627\u0644\u064a\u0648\u0645 \u0642\u0631\u064a\u0628\u0627\u064b. \u0646\u0646\u062a\u0638\u0631\u0643 \ud83c\udf39'
    : '\u062a\u0630\u0643\u064a\u0631: \u0644\u062f\u064a\u0643 \u062d\u0635\u0629 \u0627\u0644\u064a\u0648\u0645 \u0628\u0639\u062f \u0666 \u0633\u0627\u0639\u0627\u062a. \u0646\u0646\u062a\u0638\u0631\u0643 \ud83c\udf39';
  var en = soon
    ? 'Reminder: your lesson today is coming up soon. We\'re waiting for you \ud83c\udf39'
    : 'Reminder: your lesson today is in 6 hours. We\'re waiting for you \ud83c\udf39';
  return {
    headings: { en: 'Wasl', ar: '\u0648\u0635\u0644' },
    contents: { en: en, ar: ar },
    text: lang === 'en' ? en : ar
  };
}

/* each person reads in the language on their own record: a student's is on the Student tab,
   a teacher has none recorded, so a teacher is written to in Arabic */
function personLang_(kind, name) {
  try {
    var sheet = SpreadsheetApp.openById(REMINDER_NAMES_ID).getSheetByName(kind === 'student' ? 'Student' : 'Teacher');
    if (!sheet) return 'ar';
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() !== name) continue;
      var raw = String(rows[i][3] || '').trim().toLowerCase();
      return raw === 'en' || raw.indexOf('\u0625\u0646\u062c') === 0 || raw.indexOf('eng') === 0 ? 'en' : 'ar';
    }
  } catch (e) {}
  return 'ar';
}
/* the teacher's morning digest, and the smaller one for lessons added later */
function digestHeadings_(late, lang) {
  var en = late ? 'New lessons today' : 'Today\'s lessons';
  var ar = late ? '\u062d\u0635\u0635 \u062c\u062f\u064a\u062f\u0629 \u0627\u0644\u064a\u0648\u0645' : '\u062d\u0635\u0635 \u0627\u0644\u064a\u0648\u0645';
  var one = lang === 'en' ? en : ar;
  return { en: one, ar: one };
}

function reminderReady_() {
  var props = PropertiesService.getScriptProperties();
  var appId = props.getProperty('ONESIGNAL_APP_ID');
  var key = props.getProperty('ONESIGNAL_REST_KEY');
  var live = props.getProperty('PUSH_LIVE');
  return (appId && key && live === 'yes') ? { appId: appId, key: key } : null;
}

function props_() { return PropertiesService.getScriptProperties(); }

function readJson_(key, fallback) {
  try { return JSON.parse(props_().getProperty(key) || '') || fallback; } catch (e) { return fallback; }
}

/* every lesson worth telling anyone about: not a trial, with a real start time */
function lessonRows_() {
  var sheet = SpreadsheetApp.openById(REMINDER_LESSONS_ID).getSheets()[0];
  var rows = sheet.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '');
    var iso = String(r[14] || '');
    var trial = String(r[13] || '').toLowerCase() === 'true' || r[13] === true;
    if (!id || !iso || trial) continue;
    var start = Date.parse(iso);
    if (isNaN(start)) continue;
    out.push({ id: id, teacher: String(r[5] || ''), student: String(r[6] || ''), start: start });
  }
  return out;
}

/* the lessons a student should be nudged about right now */
function reminderLessons_(nowMs) {
  var out = [];
  lessonRows_().forEach(function (l) {
    var at = l.start - REMINDER_HOURS * 3600 * 1000;
    var lead = l.start - nowMs;
    var inSlot = nowMs >= at && nowMs < at + REMINDER_WINDOW_MIN * 60 * 1000;
    /* A lesson booked inside the six hours is already past its own slot by the time it exists,
       so the slot alone would never nudge it. It gets one straight away instead, as long as it
       is still far enough off to be worth opening the app for. */
    var shortNotice = !inSlot && nowMs >= at + REMINDER_WINDOW_MIN * 60 * 1000
      && lead >= SHORT_NOTICE_MIN_LEAD * 60 * 1000;
    if (!inSlot && !shortNotice) return;
    out.push(l);
  });
  return out;
}

function dayInCairo_(ms) {
  return Utilities.formatDate(new Date(ms), REMINDER_TZ, 'yyyy-MM-dd');
}
function timeInCairo_(ms) {
  return Utilities.formatDate(new Date(ms), REMINDER_TZ, 'HH:mm');
}

/* one line per lesson: the student and the time, which is what she asked the teacher to see */
function digestBody_(lessons, lang) {
  var parts = [];
  for (var i = 0; i < lessons.length && i < 4; i++) {
    var t = timeInCairo_(lessons[i].start);
    /* the time first, then the student: a name first ran into the Arabic around it and read
       as one word ("مع Haroun Alqirsh 10:00") - her decision, 31 Dec */
    parts.push(t + ' ' + lessons[i].student);
  }
  var extra = lessons.length - 4;
  if (extra > 0) parts.push(lang === 'ar' ? '\u0648' + extra + ' \u063a\u064a\u0631\u0647\u0627' : '+' + extra + ' more');
  /* one lesson per line, a real newline between them: her decision, 31 Dec - a dot between two
     lessons read as one long sentence on the phone */
  return parts.join('\n');
}

function pushSend_(live, payload) {
  var res = UrlFetchApp.fetch(PUSH_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Key ' + live.key },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var out = { ok: false, code: code, recipients: 0, id: '', errors: '' };
  var body = '';
  try { body = res.getContentText() || ''; } catch (e) { body = ''; }
  if (code >= 200 && code < 300) {
    var j = null;
    try { j = JSON.parse(body); } catch (e) { j = null; }
    if (j) {
      out.id = String(j.id || '');
      out.recipients = Number(j.recipients || 0);
      if (j.errors && j.errors.length) out.errors = JSON.stringify(j.errors);
    }
    /* A send that reached nobody is not a send. The service answers 200 with zero recipients
       when no phone matches the name - a phone that is opted out, or one whose push service
       identity is not the person's. Treating that as success hid exactly that fault on
       26 Dec, so it is a failure here and it says so in the execution log. */
    /* OneSignal answers a real, delivered send to an alias with recipients 0 - measured on
       31 Dec: the create call said 0 recipients while the dashboard said 1 sent, 1 delivered.
       So the send counts when the service accepted it and named a message, and it fails when the
       service itself says it reached nobody ("All included players are not subscribed"). */
    out.ok = !!out.id && !out.errors;
  }
  if (!out.ok) {
    console.error('Wasl push reached nobody: HTTP ' + code + ', recipients ' + out.recipients
      + (out.errors ? ', errors ' + out.errors : '') + ' - "' + String(payload.headings && payload.headings.en || '') + '"');
  }
  return out;
}


/* ---- who a reminder may reach: the devices sheet is the gate ---- */
/* A phone row that says approved is the only way to be reached. A refused, taken or removed
   phone has no row, or a row that does not say approved, so nothing is sent to it - whatever the
   lesson row happens to carry. A student's row is kept under his academy address, so his name is
   turned into that address before the row is looked for. */
function approvedDevices_() {
  var ok = {};
  readDevices().forEach(function (d) {
    if (String(d.state || '').trim().toLowerCase() !== 'approved') return;
    var p = String(d.person || '').trim();
    if (p) ok[normText(p)] = true;
  });
  return ok;
}
function aliasFor_(kind, name) {
  if (String(kind) !== 'student') return String(name || '').trim();
  var rows = readStudentRows();
  for (var i = 0; i < rows.length; i++) {
    if (normText(rows[i].name) === normText(name)) return String(rows[i].email || '').trim();
  }
  return '';
}
function reachable_(ok, kind, name) {
  var a = aliasFor_(kind, name);
  return !!a && !!ok[normText(a)];
}

function byStart_(a, b) { return a.start - b.start; }

/* ---- students: six hours before each lesson, plus the inside-six-hours case ---- */
function sendLessonReminders() {
  var live = reminderReady_();
  if (!live) return;                       /* not switched on: nothing happens, nothing is said */

  var now = Date.now();
  var sent = readJson_(REMINDER_SENT_KEY, {});
  var changed = false;
  var reach = approvedDevices_();

  reminderLessons_(now).forEach(function (les) {
    if (sent[les.id]) return;
    if (!les.student) return;
    if (!reachable_(reach, 'student', les.student)) return;
    /* a lesson inside the six hours says "soon"; one at the six-hour mark says "in 6 hours" */
    var soon = les.start - now < REMINDER_HOURS * 3600 * 1000 - REMINDER_WINDOW_MIN * 60 * 1000;
    var text = reminderText_(personLang_('student', les.student), soon);
    var res = pushSend_(live, {
      app_id: live.appId,
      include_aliases: { external_id: [les.student] },
      target_channel: 'push',
      headings: text.headings,
      contents: { en: text.text, ar: text.text },
      url: HUB_URL
    });
    /* only a lesson the service accepted is marked as sent, so a failure is tried again on the
       next run instead of disappearing */
    if (res.ok) { sent[les.id] = now; changed = true; }
  });

  if (changed) {
    /* a week of ids is plenty: anything older than that can never fall due again */
    var cut = now - 8 * 24 * 3600 * 1000;
    Object.keys(sent).forEach(function (k) { if (Number(sent[k]) < cut) delete sent[k]; });
    props_().setProperty(REMINDER_SENT_KEY, JSON.stringify(sent));
  }

  /* the same run also carries lessons added after the teacher's morning digest */
  sendLateDigests_(live, now);
}

/* ---- teachers: one digest at the start of the day ---- */
function sendTeacherDigests() {
  var live = reminderReady_();
  if (!live) return;

  var now = Date.now();
  var day = dayInCairo_(now);
  var done = readJson_(DIGEST_SENT_KEY, {});
  if (done.day !== day) done = { day: day, byTeacher: {} };
  if (!done.byTeacher) done.byTeacher = {};

  var byTeacher = {};
  lessonRows_().forEach(function (l) {
    if (!l.teacher || dayInCairo_(l.start) !== day) return;
    (byTeacher[l.teacher] = byTeacher[l.teacher] || []).push(l);
  });

  var reach = approvedDevices_();
  Object.keys(byTeacher).forEach(function (name) {
    /* a second run of the trigger on the same day never repeats the digest */
    if (done.byTeacher[name]) return;
    if (!reachable_(reach, 'teacher', name)) return;
    var list = byTeacher[name].sort(byStart_);
    var res = pushSend_(live, {
      app_id: live.appId,
      include_aliases: { external_id: [name] },
      target_channel: 'push',
      headings: digestHeadings_(false, personLang_('teacher', name)),
      contents: (function () {
        var lang = personLang_('teacher', name);
        var body = digestBody_(list, lang);
        return { en: body, ar: body };
      })(),
      url: HUB_URL
    });
    if (res.ok) done.byTeacher[name] = list.map(function (l) { return l.id; });
  });

  props_().setProperty(DIGEST_SENT_KEY, JSON.stringify(done));
}

/* ---- teachers: a lesson added after the morning digest reaches him once ---- */
function sendLateDigests_(live, now) {
  var day = dayInCairo_(now);
  var morning = readJson_(DIGEST_SENT_KEY, {});
  var morningIds = (morning.day === day && morning.byTeacher) ? morning.byTeacher : {};

  var late = readJson_(LATE_SENT_KEY, {});
  if (late.day !== day) late = { day: day, byTeacher: {} };
  if (!late.byTeacher) late.byTeacher = {};

  var byTeacher = {};
  lessonRows_().forEach(function (l) {
    if (!l.teacher || dayInCairo_(l.start) !== day) return;
    if (l.start <= now) return;                       /* already under way: nothing to warn about */
    /* only a teacher whose morning digest already went out: a day the digest never covered is
       not a "new lesson", and nobody should be woken about lessons they have always known about */
    if (!morningIds[l.teacher]) return;
    var inMorning = (morningIds[l.teacher] || []).indexOf(l.id) > -1;
    var alreadyLate = (late.byTeacher[l.teacher] || []).indexOf(l.id) > -1;
    if (inMorning || alreadyLate) return;
    (byTeacher[l.teacher] = byTeacher[l.teacher] || []).push(l);
  });

  var changed = false;
  var reachLate = approvedDevices_();
  Object.keys(byTeacher).forEach(function (name) {
    if (!reachable_(reachLate, 'teacher', name)) return;
    var list = byTeacher[name].sort(byStart_);
    var res = pushSend_(live, {
      app_id: live.appId,
      include_aliases: { external_id: [name] },
      target_channel: 'push',
      headings: digestHeadings_(true, personLang_('teacher', name)),
      contents: (function () {
        var lang = personLang_('teacher', name);
        var body = digestBody_(list, lang);
        return { en: body, ar: body };
      })(),
      url: HUB_URL
    });
    if (res.ok) {
      late.byTeacher[name] = (late.byTeacher[name] || []).concat(list.map(function (l) { return l.id; }));
      changed = true;
    }
  });

  if (changed) props_().setProperty(LATE_SENT_KEY, JSON.stringify(late));
}

/* ---- the two triggers, created once from the editor ---- */
function installReminderTriggers() {
  var wanted = [
    { fn: 'sendTeacherDigests', at: true },
    { fn: 'sendLessonReminders', at: false }
  ];
  var have = ScriptApp.getProjectTriggers();
  wanted.forEach(function (w) {
    var exists = have.some(function (t) { return t.getHandlerFunction() === w.fn; });
    if (exists) return;
    if (w.at) ScriptApp.newTrigger(w.fn).timeBased().atHour(0).everyDays(1).create();
    else ScriptApp.newTrigger(w.fn).timeBased().everyMinutes(15).create();
  });
  return ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
}
