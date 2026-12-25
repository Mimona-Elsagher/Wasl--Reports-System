/* Wasl lesson reminders - the sending half.

   Six hours before a lesson, one nudge goes to the student and one to the teacher. The text says
   nothing about the lesson: no name, no time, no subject. A phone lying face up on a table tells a
   passer-by nothing, and the page it opens checks who is asking before it shows anything.

   This file stays inert until three things are true, and all three are checked before a single
   message is sent:
   1. Script Properties carry ONESIGNAL_APP_ID and ONESIGNAL_REST_KEY.
   2. Script Properties carry PUSH_LIVE = 'yes'. Nobody sets it until signing in proves who a
      person is: today Wasl signs people in by typing a name off the roster, so a phone bound to
      that name would deliver one person's lessons to whoever typed it.
   3. The phone has a subscription confirmed by the push service and bound to that person
      (wasl-push.js binds it, and only then does the app say the reminders are on).

   Run it from a time-driven trigger, every 15 minutes. */

var REMINDER_HOURS = 6;
var REMINDER_WINDOW_MIN = 20;          /* the slot a lesson falls into, wider than the trigger */
var SHORT_NOTICE_MIN_LEAD = 15;        /* a lesson added inside the six hours still gets one nudge */
var REMINDER_LESSONS_ID = '1T3Y0fE1FjYt02ZR8z4SBLuf2itBXW5dKIkKq_03L0QU';
var REMINDER_SENT_KEY = 'reminders_sent_v1';

function reminderText_() {
  /* the same words for everyone: a nudge to open the app, nothing more */
  return {
    headings: { en: 'Wasl', ar: '\u0648\u0635\u0644' },
    contents: { en: 'You have a lesson soon. Open Wasl.', ar: '\u0644\u062f\u064a\u0643 \u062f\u0631\u0633 \u0642\u0631\u064a\u0628. \u0627\u0641\u062a\u062d \u0648\u0635\u0644.' },
    url: 'https://mimona-elsagher.github.io/Wasl--Reports-System/hub.html'
  };
}

function reminderReady_() {
  var props = PropertiesService.getScriptProperties();
  var appId = props.getProperty('ONESIGNAL_APP_ID');
  var key = props.getProperty('ONESIGNAL_REST_KEY');
  var live = props.getProperty('PUSH_LIVE');
  return (appId && key && live === 'yes') ? { appId: appId, key: key } : null;
}

function reminderLessons_(nowMs) {
  var sheet = SpreadsheetApp.openById(REMINDER_LESSONS_ID).getSheets()[0];
  var rows = sheet.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var lessonId = String(r[0] || '');
    var startIso = String(r[14] || '');
    var trial = String(r[13] || '').toLowerCase() === 'true' || r[13] === true;
    if (!lessonId || !startIso || trial) continue;
    var start = Date.parse(startIso);
    if (isNaN(start)) continue;
    var at = start - REMINDER_HOURS * 3600 * 1000;
    var lead = start - nowMs;
    var inSlot = nowMs >= at && nowMs < at + REMINDER_WINDOW_MIN * 60 * 1000;
    /* A lesson booked inside the six hours is already past its own slot by the time it exists,
       so the slot alone would never nudge it. It gets one straight away instead, as long as it
       is still far enough off to be worth opening the app for. */
    var shortNotice = !inSlot && nowMs >= at + REMINDER_WINDOW_MIN * 60 * 1000
      && lead >= SHORT_NOTICE_MIN_LEAD * 60 * 1000;
    if (!inSlot && !shortNotice) continue;
    out.push({ id: lessonId, student: String(r[6] || ''), teacher: String(r[5] || ''), short: shortNotice });
  }
  return out;
}

function sendLessonReminders() {
  var live = reminderReady_();
  if (!live) return;                       /* not switched on: nothing happens, nothing is said */

  var props = PropertiesService.getScriptProperties();
  var sent = {};
  try { sent = JSON.parse(props.getProperty(REMINDER_SENT_KEY) || '{}'); } catch (e) { sent = {}; }

  var now = Date.now();
  var due = reminderLessons_(now);
  var text = reminderText_();
  var changed = false;

  due.forEach(function (les) {
    if (sent[les.id]) return;
    var people = [les.student, les.teacher].filter(function (n) { return !!n; });
    if (!people.length) return;
    var payload = {
      app_id: live.appId,
      include_aliases: { external_id: people },
      target_channel: 'push',
      headings: text.headings,
      contents: text.contents,
      url: text.url
    };
    var res = UrlFetchApp.fetch('https://api.onesignal.com/notifications', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Key ' + live.key },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    /* only a lesson the service accepted is marked as sent, so a failure is tried again on the
       next run instead of disappearing */
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      sent[les.id] = now;
      changed = true;
    }
  });

  if (changed) {
    /* a week of ids is plenty: anything older than that can never fall due again */
    var cut = now - 8 * 24 * 3600 * 1000;
    Object.keys(sent).forEach(function (k) { if (Number(sent[k]) < cut) delete sent[k]; });
    props.setProperty(REMINDER_SENT_KEY, JSON.stringify(sent));
  }
}
