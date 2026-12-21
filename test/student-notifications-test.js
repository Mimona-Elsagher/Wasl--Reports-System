/* The student's bell: a report a teacher has just saved for their lesson, in the same place and
   behaving the same way as the teacher's. It lasts twelve hours and no longer, and a tap goes
   straight to the report.
   node test/student-notifications-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8218;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';
const FIXED = new Date('2026-12-19T10:00:00').getTime();
const HOUR = 3600 * 1000;

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = ${FIXED};
  function F(a, b, c, d, e, f, g) {
    if (!(this instanceof F)) return new R(FIXED).toString();
    if (arguments.length === 0) return new R(FIXED);
    if (arguments.length === 1) return new R(a);
    return new R(a, b === undefined ? 0 : b, c || 0, d || 0, e || 0, f || 0, g || 0);
  }
  F.prototype = R.prototype; F.now = function () { return FIXED; };
  F.parse = R.parse; F.UTC = R.UTC; window.Date = F;
})();
</script>`;

/* one report two hours old (still on the bell), one thirteen hours old (gone), one lesson
   with no report at all */
const LESSONS = [
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    trial: false, report_ms: FIXED - 2 * HOUR },
  { lesson_id: 'L2', date: '2026-12-18', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    trial: false, report_ms: FIXED - 13 * HOUR },
  { lesson_id: 'L3', date: '2026-12-21', time: '19:00', length: 30, teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh',
    trial: false, report_ms: 0 }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var bell = document.getElementById('teacher-bell');
    var today = document.getElementById('hub-today');
    var t = today ? today.innerText.trim() : '';
    if (!bell || !t || /Loading|جارٍ التحميل/.test(t)) {
      if (tries++ > 300) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    var out = {};
    var card = function () { return document.getElementById('hub-missing'); };
    out.bellShown = getComputedStyle(bell).display !== 'none';
    out.count = (document.getElementById('teacher-bell-count') || {}).textContent || '';
    out.closedFirst = !card() || getComputedStyle(card()).display === 'none';
    bell.click();
    setTimeout(function () {
      var c = card();
      out.opened = !!c && getComputedStyle(c).display !== 'none';
      out.lines = c ? [].map.call(c.querySelectorAll('.lesson-link'), function (a) { return a.textContent.trim(); }) : [];
      out.hrefs = c ? [].map.call(c.querySelectorAll('a.lesson-link'), function (a) { return a.getAttribute('href'); }) : [];
      out.heading = c && c.querySelector('h2') ? c.querySelector('h2').textContent.trim() : '';
      document.body.setAttribute('data-view', JSON.stringify(out));
    }, 400);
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
      if (body.action === 'lessonList') return res.end(JSON.stringify({ ok: true, version: 66, lessons: LESSONS }));
      return res.end(JSON.stringify({ ok: true, version: 66 }));
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"student",name:"Haroun Alqirsh",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/hub.html') {
    let html = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    html = html.replace('<head>', '<head>' + CLOCK).replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(lang) {
  LANG = lang;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=20000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('en');
  ok('the student has a bell, in the same place as the teacher\'s', v.bellShown === true);
  ok('it counts the reports that just arrived', v.count === '1', v.count);
  ok('and says nothing until it is asked', v.closedFirst === true);
  ok('the bell opens the notifications', v.opened === true);
  ok('one line: the report that came two hours ago, and not the one from thirteen',
     (v.lines || []).length === 1 && /New report/.test(v.lines[0]), JSON.stringify(v.lines));
  ok('the line opens that lesson\'s report',
     (v.hrefs || [])[0] === 'daily-report.html?lesson=L1', JSON.stringify(v.hrefs));
  ok('the card is headed Notifications', v.heading === 'Notifications', v.heading);

  v = await view('ar');
  ok('Arabic: the same bell and the same count', v.bellShown === true && v.count === '1', v.count);
  ok('Arabic: the card is headed التنبيهات', v.heading === 'التنبيهات', v.heading);
  ok('Arabic: the line says a report arrived', (v.lines || []).length === 1 && /تقرير جديد/.test(v.lines[0]),
     JSON.stringify(v.lines));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
