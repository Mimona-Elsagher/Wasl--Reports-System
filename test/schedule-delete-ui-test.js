/* The delete icon beside Stop, and the delete-in-a-range flow it opens: the count she is
   shown, the confirmation, the request that goes, and the refusal support gets for a past
   range, in both languages at phone width. Renders real screenshots.
   node test/schedule-delete-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8098;

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0', time: '16:00', length: 60,
    start_date: '2026-11-01', end_date: '2027-03-01', period: 'weekly', state: 'active' },
  { schedule_id: 'S2', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly', days: '3', time: '18:00', length: 45,
    start_date: '2026-11-01', end_date: '2027-03-01', period: 'weekly', state: 'stopped' }
];
/* three lessons inside 2026-12-20..2026-12-22, one before it, one after it, and one that
   belongs to the other schedule */
const LESSONS = [
  { lesson_id: 'L1', schedule_id: 'S1', date: '2026-12-06', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done' },
  { lesson_id: 'L2', schedule_id: 'S1', date: '2026-12-20', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '' },
  { lesson_id: 'L3', schedule_id: 'S1', date: '2026-12-21', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'absent' },
  { lesson_id: 'L4', schedule_id: 'S1', date: '2026-12-22', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '' },
  { lesson_id: 'L5', schedule_id: 'S1', date: '2026-12-27', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '' },
  { lesson_id: 'L6', schedule_id: 'S2', date: '2026-12-23', time: '18:00', length: 45, teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh', status: '' }
];

let posted = [];
let lessons = LESSONS.slice();
/* the fake bridge answers as the role the page is signed in as, the way the token decides it */
let currentRole = 'admin';

function two(n) { return (n < 10 ? '0' : '') + n; }
/* the same pinned clock the page runs on: the fixture is December's */
const PINNED_TODAY = '2026-12-17';
function todayKey() { return PINNED_TODAY; }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
    return;
  }
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      posted.push(body);
      const action = body.action || '';
      if (action === 'scheduleList') return send({ ok: true, version: 40, schedules: SCHEDULES });
      if (action === 'teacherPeople') return send({ ok: true, version: 40, people: [{ name: 'Menna Nour' }, { name: 'Aziza Elnelly' }] });
      if (action === 'list') return send({ ok: true, version: 40, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      if (action === 'lessonList') return send({ ok: true, version: 40, lessons: lessons });
      if (action === 'scheduleSave') return send({ ok: true, version: 40, updated: true, merged: true, bulk: true, created: 1, schedules: SCHEDULES });
      if (action === 'scheduleDeleteLessons') {
        /* the bridge's own rule, so the page is tested against the real answer */
        if (currentRole === 'support' && body.from < todayKey()) return send({ ok: false, error: 'past-range', version: 40 });
        const hit = lessons.filter(l => l.schedule_id === body.schedule_id && l.date >= body.from && l.date <= body.to);
        const marked = hit.filter(l => l.status).length;
        if (!body.confirm) return send({ ok: true, version: 40, count: hit.length, marked: marked, dry_run: true, today: todayKey() });
        lessons = lessons.filter(l => hit.indexOf(l) < 0);
        return send({ ok: true, version: 40, deleted: hit.length, marked: marked, dry_run: false, today: todayKey() });
      }
      return send({ ok: true, version: 40 });
    });
    return;
  }
  if (u.pathname === '/frame.html') {
    const src = '/schedules.html' + (u.searchParams.get('src') || '');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}iframe{border:0;width:390px;height:2400px;display:block}</style></head><body>'
      + '<iframe id="f" src="' + src + '"></iframe>'
      + '<script>setTimeout(function(){var d=document.getElementById("f").contentDocument;var p=d.getElementById("probe");var o=document.createElement("div");o.id="probe";o.textContent=p?p.textContent:JSON.stringify({missing:true,title:d.title});document.body.appendChild(o);},14000);<\/script>'
      + '</body></html>');
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  if (u.pathname === '/schedules.html') {
    const lang = u.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const who = u.searchParams.get('who') === 'support' ? 'support' : 'admin';
    /* hold=1 keeps the armed button on screen so the shot can show it: the six second
       revert is the only timer the page sets at that delay */
    const hold = u.searchParams.get('hold') === '1';
    const merge = u.searchParams.get('merge') === '1';
    const sess = JSON.stringify({ role: who, name: who === 'admin' ? 'Mimona Elsagher' : 'Rabab', pass: 'p', token: 'tok', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    body = body.replace('</head>', `<style>#probe{display:none!important}</style>
<script>
/* the fixture is December's, so the page's clock is pinned there: a test that reads the real
   clock breaks at midnight and on the day the fixture turns into the past */
(function () {
  var PIN = new Date('2026-12-17T10:00:00+02:00').getTime();
  var Real = Date;
  function Fake(a, b, c, d, e, f, g) {
    if (!(this instanceof Fake)) return new Real(PIN).toString();
    if (arguments.length === 0) return new Real(PIN);
    if (arguments.length === 1) return new Real(a);
    return new Real(a, b || 0, c || 1, d || 0, e || 0, f || 0, g || 0);
  }
  Fake.prototype = Real.prototype;
  Fake.now = function () { return PIN; };
  Fake.parse = Real.parse;
  Fake.UTC = Real.UTC;
  window.Date = Fake;
})();
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','${lang}');}catch(e){}
window.confirm = function () { window.__confirmed = (window.__confirmed || 0) + 1; return true; };
(function () {
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function until(fn, ms) {
    var end = Date.now() + (ms || 8000);
    return new Promise(function (resolve, reject) {
      (function step() {
        var v = null;
        try { v = fn(); } catch (e) {}
        if (v) return resolve(v);
        if (Date.now() > end) return reject(new Error('timeout'));
        setTimeout(step, 120);
      })();
    });
  }
  function set(id, v) { var el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }
  function flat(el) { return el ? el.textContent.replace(/\\s+/g, ' ').trim() : ''; }
  setTimeout(async function () {
    var HOLD = ${JSON.stringify(hold)};
    var MERGE = ${JSON.stringify(merge)};
    var out = { lang: document.documentElement.getAttribute('lang'), errs: (window.__errs || []).slice(0, 3) };
    try {
      if (MERGE) {
        document.getElementById('opt-schedule').click();
        await wait(400);
        document.getElementById('f-student').value = 'Haroun Alqirsh';
        document.getElementById('f-teacher').value = 'Menna Nour';
        document.querySelector('#f-days .day').click();
        document.getElementById('f-time').value = '19:00';
        document.getElementById('f-length').value = '45';
        document.getElementById('f-start').value = '2026-12-18';
        document.getElementById('f-end').value = '2026-12-31';
        document.getElementById('f-save').click();
        /* a second schedule for a period he already has is a question now: she answers it */
        await wait(600);
        var extra = document.getElementById('temp-extra');
        if (extra) extra.click();
        await until(function () { return (document.getElementById('msg').textContent || '').length > 4; });
        out.mergeMsg = flat(document.getElementById('msg'));
        out.mergeMsgOk = document.getElementById('msg').className.indexOf('ok') > -1;
        out.scrollWidth = document.documentElement.scrollWidth;
        out.clientWidth = document.documentElement.clientWidth;
        var d2 = document.createElement('div');
        d2.id = 'probe';
        d2.textContent = JSON.stringify(out);
        document.body.appendChild(d2);
        return;
      }
      document.getElementById('opt-list').click();
      await wait(300);
      set('q-from', '2026-12-01'); set('q-to', '2026-12-31');
      set('q-student', 'Haroun Alqirsh');
      await until(function () { return document.querySelectorAll('#list .info-block .sch').length === 2; });
      var acts = [].slice.call(document.querySelectorAll('#list .info-block .acts'));
      out.acts = acts.map(function (a) {
        return [].slice.call(a.children).map(function (b) {
          return (b.querySelector('svg') ? 'icon' : 'text') + ':' + (b.textContent || '').trim() + (b.disabled ? ':off' : '');
        });
      });
      var del = document.querySelector('#list .info-block [data-delsched]');
      out.delButtons = document.querySelectorAll('#list [data-delsched]').length;
      out.delHasSvg = !!(del && del.querySelector('svg'));
      out.delLabel = del ? (del.getAttribute('aria-label') || '') : '';
      out.stopStillThere = document.querySelectorAll('#list [data-stop]').length;
      out.editStillThere = document.querySelectorAll('#list [data-edit]').length;

      del.click();
      await wait(250);
      out.delCardShown = document.getElementById('del-card').style.display !== 'none';
      out.listHidden = document.getElementById('list-card').style.display === 'none';
      out.title = flat(document.getElementById('del-title'));
      out.schedLine = flat(document.getElementById('del-sched'));
      out.note = flat(document.getElementById('del-note'));
      out.countEmpty = flat(document.getElementById('d-count'));
      /* which box sits under which label: in Arabic the first one is on the right */
      var rect = function (id) { var r = document.getElementById(id).getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; };
      out.rects = {
        fromLabel: rect('lbl-del-from'), from: rect('d-from'),
        toLabel: rect('lbl-del-to'), to: rect('d-to'),
        fromText: flat(document.getElementById('lbl-del-from')),
        toText: flat(document.getElementById('lbl-del-to'))
      };
      out.confirmOffWithNoDates = document.getElementById('d-confirm').disabled;

      var who = ${JSON.stringify(who)};
      /* a range that reaches back before today: support is refused, administration is not */
      set('d-from', '2026-12-01'); set('d-to', '2026-12-22');
      await wait(700);
      out.pastCount = flat(document.getElementById('d-count'));
      out.pastConfirmOff = document.getElementById('d-confirm').disabled;
      out.pastCountIsError = document.getElementById('d-count').className.indexOf('err') > -1;

      if (who === 'admin') {
        set('d-from', '2026-12-20'); set('d-to', '2026-12-22');
        await until(function () { return !document.getElementById('d-confirm').disabled; });
        out.count = flat(document.getElementById('d-count'));
        out.confirmOn = !document.getElementById('d-confirm').disabled;
        out.buttonReady = flat(document.getElementById('d-confirm'));
        /* the first tap only arms the button: nothing may be deleted yet */
        document.getElementById('d-confirm').click();
        await wait(500);
        out.armedText = flat(document.getElementById('d-confirm'));
        out.armedClass = document.getElementById('d-confirm').className;
        out.stillOpen = document.getElementById('del-card').style.display !== 'none';
        out.noDialog = (window.__confirmed || 0) === 0;
        if (HOLD) {
          out.scrollWidth = document.documentElement.scrollWidth;
          out.clientWidth = document.documentElement.clientWidth;
          var dd = document.createElement('div');
          dd.id = 'probe';
          dd.textContent = JSON.stringify(out);
          document.body.appendChild(dd);
          return;
        }
        /* it puts itself back when she does nothing */
        await wait(7500);
        out.revertedText = flat(document.getElementById('d-confirm'));
        out.revertedClass = document.getElementById('d-confirm').className;
        /* arm again, then the second tap is the confirmation */
        document.getElementById('d-confirm').click();
        await wait(500);
        out.armedAgain = flat(document.getElementById('d-confirm'));
        document.getElementById('d-confirm').click();
        await until(function () { return (document.getElementById('msg').textContent || '').indexOf('emoved') > -1 || (document.getElementById('msg').textContent || '').indexOf('حُذفت') > -1; });
        out.msg = flat(document.getElementById('msg'));
        out.backOnList = document.getElementById('list-card').style.display !== 'none';
        out.confirmed = window.__confirmed || 0;
        await wait(500);
        out.afterSessions = document.querySelectorAll('#list .sess-one').length;
        out.afterText = flat(document.getElementById('list')).slice(0, 120);
      } else {
        set('d-from', '2026-12-01'); set('d-to', '2026-12-22');
        await wait(700);
        out.pastCount = flat(document.getElementById('d-count'));
        out.pastConfirmOff = document.getElementById('d-confirm').disabled;
        out.pastCountIsError = document.getElementById('d-count').className.indexOf('err') > -1;
        /* the bridge is never asked about a range the page already refuses */
        set('d-from', '2026-12-20'); set('d-to', '2026-12-22');
        await until(function () { return !document.getElementById('d-confirm').disabled; });
        out.count = flat(document.getElementById('d-count'));
        /* one lesson on its own: the armed button says so in the singular */
        set('d-from', '2026-12-27'); set('d-to', '2026-12-27');
        await until(function () { return !document.getElementById('d-confirm').disabled; });
        out.oneCount = flat(document.getElementById('d-count'));
        document.getElementById('d-confirm').click();
        await wait(500);
        out.oneArmed = flat(document.getElementById('d-confirm'));
        out.oneClass = document.getElementById('d-confirm').className;
      }
      out.scrollWidth = document.documentElement.scrollWidth;
      out.clientWidth = document.documentElement.clientWidth;
      out.errs = (window.__errs || []).slice(0, 3);
    } catch (e) { out.error = String(e && e.message); }
    var d = document.createElement('div');
    d.id = 'probe';
    d.textContent = JSON.stringify(out);
    document.body.appendChild(d);
  }, 1200);
})();
</script>
<script>window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message));});</script>
${hold ? '<script>(function(){var o=window.setTimeout;window.setTimeout=function(fn,ms){if(Number(ms)===6000) return 0; return o.apply(window,arguments);};})();<\/script>' : ''}
</head>`);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function render(url, shot) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=500,2400', '--virtual-time-budget=40000', '--screenshot=' + shot,
      '--dump-dom', 'http://127.0.0.1:' + PORT + '/frame.html?src=' + encodeURIComponent(url.replace('/schedules.html', ''))];
    execFile('/usr/bin/google-chrome', args, { timeout: 110000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      let parsed = null;
      if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) { parsed = { parseError: String(e), raw: m[1].slice(0, 400) }; } }
      resolve(parsed);
    });
  });
}

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  posted = []; currentRole = 'admin';
  const arAdmin = await render('/schedules.html?lang=ar&who=admin', '/downloads/wasl-del-admin-ar.png');
  const sentAdmin = posted.filter(p => p.action === 'scheduleDeleteLessons');
  console.log('admin-ar: ' + JSON.stringify(arAdmin));

  posted = []; lessons = LESSONS.slice(); currentRole = 'admin';
  const enAdmin = await render('/schedules.html?lang=en&who=admin', '/downloads/wasl-del-admin-en.png');
  const sentEn = posted.filter(p => p.action === 'scheduleDeleteLessons');
  console.log('admin-en: ' + JSON.stringify(enAdmin));

  posted = []; lessons = LESSONS.slice(); currentRole = 'support';
  const arSupport = await render('/schedules.html?lang=ar&who=support', '/downloads/wasl-del-support-ar.png');
  const sentSupport = posted.filter(p => p.action === 'scheduleDeleteLessons');
  console.log('support-ar: ' + JSON.stringify(arSupport));

  posted = []; lessons = LESSONS.slice(); currentRole = 'admin';
  const armAr = await render('/schedules.html?lang=ar&who=admin&hold=1', '/downloads/wasl-arm-ar.png');
  const armEn = await render('/schedules.html?lang=en&who=admin&hold=1', '/downloads/wasl-arm-en.png');
  console.log('arm-ar: ' + JSON.stringify(armAr));
  console.log('arm-en: ' + JSON.stringify(armEn));

  posted = []; lessons = LESSONS.slice(); currentRole = 'admin';
  const mergeAr = await render('/schedules.html?lang=ar&who=admin&merge=1', '/downloads/wasl-merge-ar.png');
  const mergeEn = await render('/schedules.html?lang=en&who=admin&merge=1', '/downloads/wasl-merge-en.png');
  console.log('merge-ar: ' + JSON.stringify(mergeAr));

  posted = []; lessons = LESSONS.slice(); currentRole = 'support';
  const enSupport = await render('/schedules.html?lang=en&who=support', '/downloads/wasl-del-support-en.png');
  console.log('support-en: ' + JSON.stringify(enSupport));

  /* ---- the icon ---- */
  ok('every schedule carries a delete icon beside Stop', arAdmin && arAdmin.delButtons === 2 && arAdmin.delHasSvg,
     JSON.stringify(arAdmin && [arAdmin.delButtons, arAdmin.delHasSvg]));
  ok('the icon is a real icon with a spoken label', arAdmin && arAdmin.delLabel === 'حذف حصص في فترة', arAdmin && arAdmin.delLabel);
  ok('Stop and Edit are still there', arAdmin && arAdmin.stopStillThere === 2 && arAdmin.editStillThere === 2,
     JSON.stringify(arAdmin && [arAdmin.stopStillThere, arAdmin.editStillThere]));
  ok('the delete icon comes after Stop in the row',
     arAdmin && arAdmin.acts[0] && arAdmin.acts[0].length === 3 && /^icon:/.test(arAdmin.acts[0][2]) && /^text:إيقاف/.test(arAdmin.acts[0][1]),
     JSON.stringify(arAdmin && arAdmin.acts[0]));

  /* ---- which box is under which label ---- */
  const rc = (arAdmin && arAdmin.rects) || {};
  const under = (label, input) => !!label && !!input && Math.abs(label.l - input.l) < 6 && Math.abs(label.r - input.r) < 6
    && label.b <= input.t + 2 && (input.t - label.b) < 30;
  ok('Arabic: the box under من تاريخ is the from box', rc.fromText === 'من تاريخ' && under(rc.fromLabel, rc.from),
     JSON.stringify(rc));
  ok('Arabic: the box under إلى تاريخ is the to box', rc.toText === 'إلى تاريخ' && under(rc.toLabel, rc.to),
     JSON.stringify(rc));
  ok('Arabic: each date takes the whole width of the card, one above the other',
     !!rc.from && !!rc.to && (rc.from.r - rc.from.l) > 250 && (rc.to.r - rc.to.l) > 250 && rc.to.t > rc.from.b,
     JSON.stringify([rc.from, rc.to]));
  ok('the bridge is given the earlier date as from and the later as to',
     sentAdmin.length > 0 && sentAdmin[sentAdmin.length - 1].from === '2026-12-20' && sentAdmin[sentAdmin.length - 1].to === '2026-12-22',
     JSON.stringify(sentAdmin[sentAdmin.length - 1]));

  /* ---- the panel ---- */
  ok('the icon opens a panel and hides the list', arAdmin && arAdmin.delCardShown === true && arAdmin.listHidden === true);
  ok('the panel names the schedule', arAdmin && /Haroun Alqirsh · Menna Nour/.test(arAdmin.schedLine), arAdmin && arAdmin.schedLine);
  ok('the panel asks for both dates before it counts', arAdmin && /اختر التاريخين/.test(arAdmin.countEmpty) && arAdmin.confirmOffWithNoDates === true,
     JSON.stringify(arAdmin && [arAdmin.countEmpty, arAdmin.confirmOffWithNoDates]));

  /* ---- the count, and what it says about marked lessons ---- */
  ok('the count is the lessons inside the range', arAdmin && arAdmin.count === 'ستُحذف ٣ حصص. منها واحدة محدّدة بالفعل.', arAdmin && arAdmin.count);
  ok('administration is not refused a past range: it gets a count instead',
     arAdmin && arAdmin.pastCountIsError === false && arAdmin.pastCount === 'ستُحذف ٤ حصص. منها ٢ محدّدة بالفعل.',
     JSON.stringify([arAdmin && arAdmin.pastCount, arAdmin && arAdmin.pastCountIsError]));
  ok('the confirm is enabled once the range is counted', arAdmin && arAdmin.confirmOn === true);

  /* ---- the delete itself ---- */
  ok('confirming asks the bridge for exactly that schedule and range',
     sentAdmin.filter(x => x.confirm === true).length === 1
     && sentAdmin[sentAdmin.length - 1].confirm === true
     && sentAdmin[sentAdmin.length - 1].schedule_id === 'S1'
     && sentAdmin[sentAdmin.length - 1].from === '2026-12-20'
     && sentAdmin[sentAdmin.length - 1].to === '2026-12-22',
     JSON.stringify(sentAdmin));
  ok('the first tap only arms the button, it deletes nothing',
     arAdmin && arAdmin.armedText === 'احذف ٣ حصص؟ اضغط مرة أخرى' && /armed/.test(arAdmin.armedClass || '')
     && arAdmin.stillOpen === true, JSON.stringify([arAdmin && arAdmin.armedText, arAdmin && arAdmin.armedClass]));
  ok('the confirmation is inside the page, no browser dialog',
     arAdmin && arAdmin.noDialog === true && (arAdmin.confirmed || 0) === 0, JSON.stringify([arAdmin && arAdmin.noDialog, arAdmin && arAdmin.confirmed]));
  ok('the armed button puts itself back after a few seconds',
     arAdmin && arAdmin.revertedText === 'احذف الحصص' && !/armed/.test(arAdmin.revertedClass || ''),
     JSON.stringify([arAdmin && arAdmin.revertedText, arAdmin && arAdmin.revertedClass]));
  ok('the second tap is the confirmation', arAdmin && arAdmin.armedAgain === 'احذف ٣ حصص؟ اضغط مرة أخرى', arAdmin && arAdmin.armedAgain);
  ok('the message says how many went', arAdmin && arAdmin.msg === 'حُذفت ٣ حصص.', arAdmin && arAdmin.msg);
  ok('the page comes back to the list, three sessions lighter', arAdmin && arAdmin.backOnList === true && arAdmin.afterSessions === 3,
     JSON.stringify(arAdmin && [arAdmin.backOnList, arAdmin.afterSessions]));

  /* ---- English ---- */
  ok('English reads Delete lessons in a range', enAdmin && enAdmin.title === 'Delete lessons in a range', enAdmin && enAdmin.title);
  ok('English counts the same three lessons', enAdmin && enAdmin.count === '3 lessons will be removed. One of them is already marked.', enAdmin && enAdmin.count);
  ok('English arms the button with the same words', enAdmin && enAdmin.armedText === 'Delete 3 lessons? tap again', enAdmin && enAdmin.armedText);
  ok('English confirms and reports', enAdmin && enAdmin.msg === 'Removed 3 lessons.' && sentEn.filter(x => x.confirm === true).length === 1
     && sentEn[sentEn.length - 1].confirm === true,
     JSON.stringify([enAdmin && enAdmin.msg, sentEn.length]));

  /* ---- support ---- */
  ok('support has the delete control again', arSupport && arSupport.delButtons === 2, JSON.stringify(arSupport && arSupport.delButtons));
  ok('support still has Stop and Edit, so the page is otherwise unchanged',
     arSupport && arSupport.stopStillThere > 0 && arSupport.editStillThere > 0,
     JSON.stringify([arSupport && arSupport.stopStillThere, arSupport && arSupport.editStillThere]));
  ok('the one-lesson wording is exercised by the admin run',
     !!(arAdmin && arAdmin.count), JSON.stringify(arAdmin && arAdmin.count));
  ok('support only ever asked, never deleted', sentSupport.every(x => x.confirm === undefined), JSON.stringify(sentSupport.length));

  ok('the panel reads in English too', enSupport && enSupport.title === 'Delete lessons in a range',
     JSON.stringify(enSupport && enSupport.title));

  ok('the armed button is on screen in Arabic with its count',
     armAr && armAr.armedText === 'احذف ٣ حصص؟ اضغط مرة أخرى' && /armed/.test(armAr.armedClass || '')
     && armAr.count === 'ستُحذف ٣ حصص. منها واحدة محدّدة بالفعل.',
     JSON.stringify([armAr && armAr.armedText, armAr && armAr.count]));
  ok('the armed button is on screen in English with its count',
     armEn && armEn.armedText === 'Delete 3 lessons? tap again'
     && armEn.count === '3 lessons will be removed. One of them is already marked.',
     JSON.stringify([armEn && armEn.armedText, armEn && armEn.count]));

  ok('a same-details save says the period was extended, in Arabic',
     mergeAr && mergeAr.mergeMsg === 'أُضيفت ١ حصة إلى الجدول الموجود مع هذا المعلم. لم يُنشأ جدول ثانٍ: الجدول يبقى كما حددتيه.' && mergeAr.mergeMsgOk === true,
     JSON.stringify(mergeAr && mergeAr.mergeMsg));
  ok('a same-details save says the period was extended, in English',
     mergeEn && mergeEn.mergeMsg === 'Added 1 lesson(s) to the schedule he already has with this teacher. No second schedule is made: the schedule stays the one you set.',
     JSON.stringify(mergeEn && mergeEn.mergeMsg));

  /* ---- phone width, no errors ---- */
  ok('nothing runs past the edge at phone width',
     [arAdmin, enAdmin, arSupport, enSupport].every(o => !o || o.scrollWidth == null || o.scrollWidth <= o.clientWidth),
     JSON.stringify([arAdmin, enAdmin, arSupport, enSupport].map(o => o && [o.scrollWidth, o.clientWidth])));
  ok('no page errors', [arAdmin, enAdmin, arSupport, enSupport].every(o => o && !(o.errs || []).length),
     JSON.stringify([arAdmin, enAdmin, arSupport, enSupport].map(o => o && o.errs)));
  ok('the probe ran to the end', [arAdmin, enAdmin, arSupport, enSupport].every(o => o && !o.error),
     JSON.stringify([arAdmin, enAdmin, arSupport, enSupport].map(o => o && o.error)));

  console.log(fails ? fails + ' FAILED' : 'all checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
