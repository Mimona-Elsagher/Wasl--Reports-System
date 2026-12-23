/* The teacher's dashboard, a day after: an unmarked lesson, and a done lesson with no report,
   leave today's list at midnight and wait in his notifications until he deals with them. Each
   line is tappable there, and only there: the marks open in place for an unmarked lesson, the
   report opens for a missing one. Administration's notification stays read-only.
   node test/hub-notifications-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8191;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';
let marks = [];        /* the lessonMark calls the page made */
let seenWindow = null; /* the dates the page asked the bridge for */

const CLOCK = `
<script>
(function () {
  var R = Date;
  var FIXED = new R('2026-12-19T21:00:00').getTime();
  function FakeDate(a, b, c, d, e, f, g) {
    if (!(this instanceof FakeDate)) return new R(FIXED).toString();
    if (arguments.length === 0) return new R(FIXED);
    if (arguments.length === 1) return new R(a);
    return new R(a, b === undefined ? 0 : b, c || 0, d || 0, e || 0, f || 0, g || 0);
  }
  FakeDate.prototype = R.prototype;
  FakeDate.now = function () { return FIXED; };
  FakeDate.parse = R.parse; FakeDate.UTC = R.UTC;
  window.Date = FakeDate;
})();
</script>
`;

const LESSONS = [
  /* today, not marked: it stays in today's list and is not a notification */
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo' },
  /* yesterday, not marked: a notification */
  { lesson_id: 'L2', date: '2026-12-18', time: '18:00', length: 30, teacher: 'Menna Nour', student: 'Salem KSA',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo' },
  /* yesterday, done with no report: a notification that opens the report */
  { lesson_id: 'L3', date: '2026-12-18', time: '20:00', length: 30, teacher: 'Menna Nour', student: 'Mona Ali',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false, tz: 'Africa/Cairo' },
  /* yesterday, done and reported: nothing to do, so nothing shown */
  { lesson_id: 'L4', date: '2026-12-18', time: '21:00', length: 30, teacher: 'Menna Nour', student: 'Yara Samir',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: true, tz: 'Africa/Cairo' },
  /* two days ago, not marked: a notification */
  { lesson_id: 'L5', date: '2026-12-17', time: '10:00', length: 30, teacher: 'Menna Nour', student: 'Omar Adel',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo' },
  /* later today, not marked: its time has not come, so it waits in today's list only */
  { lesson_id: 'L9', date: '2026-12-19', time: '22:30', length: 30, teacher: 'Menna Nour', student: 'Nour Tarek',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo' },
  /* six days ago, not marked: still inside the week */
  { lesson_id: 'L6', date: '2026-12-13', time: '10:00', length: 30, teacher: 'Menna Nour', student: 'Dina Hisham',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo' },
  /* seven days ago, not marked: the last day it is still shown */
  { lesson_id: 'L7', date: '2026-12-12', time: '10:00', length: 30, teacher: 'Menna Nour', student: 'Fady Nabil',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo' },
  /* eight days ago, not marked: its week is up, so its line is gone even though it was never dealt with */
  { lesson_id: 'L8', date: '2026-12-11', time: '10:00', length: 30, teacher: 'Menna Nour', student: 'Gamal Rashad',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo' }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var card = document.getElementById('hub-missing');
    var box = document.getElementById('hub-today');
    if (box && box.innerText.trim() && tries > 3) {
      var opens = card ? card.querySelectorAll('.notif-open') : [];
      var links = card ? card.querySelectorAll('a.lesson-link') : [];
      var reads = card ? card.querySelectorAll('.notif-read') : [];
      var out = {
        heading: card ? (card.querySelector('h2') || {}).textContent : '',
        hasCard: !!card,
        today: box.textContent.replace(/\\s+/g, ' ').trim(),
        cardText: card ? card.textContent.replace(/\\s+/g, ' ').trim() : '',
        unmarked: opens.length,
        reports: links.length,
        readOnly: reads.length,
        readText: [].map.call(reads, function (r) { return r.textContent; }).join(' | '),
        reportHrefs: [].map.call(links, function (a) { return a.getAttribute('href'); }),
        bellCount: (document.getElementById('teacher-bell-count') || {}).textContent || ''
      };
      /* what the page opened on, before anything is tapped */
      var onTab = document.querySelector('.hub-tab.on');
      out.startTab = onTab ? onTab.getAttribute('data-tab') : '';
      out.todayShown = box ? getComputedStyle(box).display !== 'none' : null;
      /* the card starts closed: the bell opens it, then the first line is tapped */
      out.closedAtStart = card ? getComputedStyle(card).display === 'none' : null;
      var bellBtn = document.getElementById('teacher-bell');
      if (bellBtn) bellBtn.click();
      out.openAfterBell = card ? getComputedStyle(card).display !== 'none' : null;
      /* open the first unmarked line: the marks must appear under it */
      if (opens.length && !window.__tapped) {
        window.__tapped = 1;
        opens[0].click();
        var row = opens[0].parentNode;
        out.actsShown = row.querySelector('.lesson-acts') ? row.querySelector('.lesson-acts').style.display !== 'none' : false;
        out.actButtons = row.querySelectorAll('.lesson-acts button').length;
        /* and mark it done from there */
        /* the marks are there to be tapped; «تم» moves to the report page (done-opens-report-test),
           so this one taps absent and stays here */
        out.doneButton = !!row.querySelector('.lesson-acts button.done');
        var absent = row.querySelector('.lesson-acts button.absent');
        if (absent) absent.click();
      }
      document.body.setAttribute('data-view', JSON.stringify(out));
      return;
    }
    if (tries++ > 200) { document.body.setAttribute('data-view', '{}'); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (body.action === 'lessonList') {
        seenWindow = { from: body.from, to: body.to };
        return res.end(JSON.stringify({ ok: true, version: 63, lessons: LESSONS }));
      }
      if (body.action === 'lessonMark') {
        marks.push({ lesson_id: body.lesson_id, status: body.status });
        const l = LESSONS.filter(x => x.lesson_id === body.lesson_id)[0];
        if (l) l.status = body.status;
        return res.end(JSON.stringify({ ok: true, version: 63 }));
      }
      return res.end(JSON.stringify({ ok: true, version: 63 }));
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"teacher",name:"Menna Nour",pass:"",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/hub.html') {
    let html = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    /* the last visit left the menu open: the page must still open on the dashboard */
    const PRE = `<script>try{localStorage.setItem('wasl_hub_tab_teacher','menu');}catch(e){}</script>`;
    html = html.replace('<head>', '<head>' + CLOCK + PRE).replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

const BASE = JSON.parse(JSON.stringify(LESSONS));
function view() {
  marks = [];
  /* every view starts from the same lessons, so one run cannot colour the next */
  LESSONS.length = 0;
  JSON.parse(JSON.stringify(BASE)).forEach(l => LESSONS.push(l));
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=14000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      out.marks = marks.slice();
      resolve(out);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  LANG = 'en';
  let v = await view();
  ok('today\'s unmarked lesson is in today\'s list', /Salem|Haroun/.test(v.today || '') && /19:00|7:00/.test(v.today || ''), (v.today || '').slice(0, 120));
  ok('the page opens on the dashboard even when the menu was left open last time',
     v.startTab === 'dash' && v.todayShown === true, JSON.stringify([v.startTab, v.todayShown]));
  ok('the notifications card is there', v.hasCard === true, JSON.stringify(v).slice(0, 120));
  ok('but it is closed until the bell is tapped', v.closedAtStart === true && v.openAfterBell === true,
     JSON.stringify([v.closedAtStart, v.openAfterBell]));
  ok('a lesson of today whose time has passed waits, with its marks to tap', v.unmarked === 1, 'tappable=' + v.unmarked);
  ok('a lesson of a day that has gone waits as a line, with nothing to tap', v.readOnly === 5, 'readOnly=' + v.readOnly);
  /* two words and the lesson: no explanation of the day, no claim about who may act */
  ok('the read-only lines are just the label and the lesson',
     /^Not recorded: [^|]+ · \d\d\/\d\d\/\d{4}/.test(v.readText || '')
     && /Report missing: [^|]+ · \d\d\/\d\d\/\d{4}/.test(v.readText || '')
     && !/day has ended|administration|support/i.test(v.readText || ''), (v.readText || '').slice(0, 200));
  ok('a lesson whose week is up is gone from the notifications', !/Gamal/.test(v.cardText || ''), (v.cardText || '').slice(0, 200));
  ok('a lesson exactly a week old is still there', /Fady/.test(v.cardText || ''));
  ok('no report line is a link any more: its day has gone', v.reports === 0, 'links=' + v.reports);
  ok('a lesson of today whose time has passed is a notification as well as being in today\'s list',
     /Haroun/.test(v.cardText || '') && /Haroun/.test(v.today || ''), (v.cardText || '').slice(0, 140));
  ok('a lesson later today is not waiting yet', !/Nour Tarek/.test(v.cardText || '') && /Nour Tarek/.test(v.today || ''));
  ok('the done and reported lesson is not there at all', !/Yara/.test(v.cardText || ''));
  ok('the bell counts what waits', v.bellCount === '6', 'bell=' + v.bellCount);
  /* a week of notifications needs a week of lessons: the page must ask for them */
  ok('the page asks for a week back, so the week is there to show',
     !!seenWindow && seenWindow.from <= '2026-12-11', JSON.stringify(seenWindow));
  ok('tapping an unmarked line opens the marks', v.actsShown === true && v.actButtons === 5,
     JSON.stringify([v.actsShown, v.actButtons]));
  ok('and marking it from there reaches the bridge',
     v.marks.length === 1 && v.marks[0].lesson_id === 'L1' && v.marks[0].status === 'absent',
     JSON.stringify(v.marks));

  LANG = 'ar';
  v = await view();
  ok('Arabic: the card is called the notifications', /التنبيهات/.test(v.heading || ''), v.heading);
  ok('Arabic: the read-only lines are the label and the lesson, nothing more',
     /^لم يتم التسجيل: /.test(v.readText || '') && /ناقص تقرير: /.test(v.readText || '')
     && !/انتهى يومها|الإدارة/.test(v.readText || ''), (v.readText || '').slice(0, 200));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
