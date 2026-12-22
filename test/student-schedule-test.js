/* «جدولي» is a page of its own: the schedule first, one fact to a line — the teacher, the days,
   the time, the length — and the two dates under it with the lessons in that stretch.
   node test/student-schedule-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8216;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = new R('2026-12-19T10:00:00').getTime();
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

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '6,1,3', time: '19:00', length: 30,
    start_date: '2026-12-01', end_date: '2027-03-01', period: 'weekly', state: 'active' }
];

const LESSONS = [
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh' },
  { lesson_id: 'L2', date: '2026-12-21', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh' },
  { lesson_id: 'L3', date: '2026-12-24', time: '19:00', length: 45, teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh' }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var lines = document.querySelectorAll('.sched-line');
    var list = document.getElementById('list');
    var txt = list ? list.innerText.trim() : '';
    if (!lines.length || !txt || /Loading|جارٍ التحميل/.test(txt)) {
      if (tries++ > 300) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    var out = {};
    out.title = document.getElementById('title').textContent.trim();
    out.lines = [].map.call(lines, function (l) {
      return (l.querySelector('.k') ? l.querySelector('.k').textContent.trim() : '') + '|'
        + (l.querySelector('.v') ? l.querySelector('.v').textContent.trim() : '');
    });
    out.lineCount = lines.length;
    var from = document.getElementById('f-from'), to = document.getElementById('f-to');
    out.defaultFrom = from.value;
    out.defaultTo = to.value;
    out.written = [].map.call(document.querySelectorAll('.ar-face'), function (s) { return s.textContent.trim(); });
    out.rows = list.querySelectorAll('.lesson').length;
    out.list = txt.replace(/\\s+/g, ' ');
    from.value = '2026-12-23'; to.value = '2026-12-25';
    document.getElementById('f-show').click();
    setTimeout(function () {
      out.narrowedRows = list.querySelectorAll('.lesson').length;
      out.narrowed = list.innerText.replace(/\\s+/g, ' ').trim();
      document.body.setAttribute('data-view', JSON.stringify(out));
    }, 200);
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
      if (body.action === 'scheduleList') return res.end(JSON.stringify({ ok: true, version: 66, schedules: SCHEDULES }));
      /* the student's own place: Egypt here, so the schedule's clock reads as written */
      if (body.action === 'zoneList') return res.end(JSON.stringify({ ok: true, version: 66, zones: [], me: 'Africa/Cairo' }));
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
  if (u.pathname === '/student-schedule.html') {
    let html = fs.readFileSync(path.join(ROOT, 'student-schedule.html'), 'utf8');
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
      'http://127.0.0.1:' + PORT + '/student-schedule.html'];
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
  ok('the page is the schedule, and says so', v.title === 'My schedule', v.title);
  ok('every fact is on a line of its own', v.lineCount === 4, JSON.stringify(v.lines));
  ok('the teacher leads', /Teacher\|Menna Nour/.test((v.lines || [])[0] || ''), (v.lines || [])[0]);
  ok('then the days', /Days\|Sat · Mon · Wed/.test((v.lines || [])[1] || ''), (v.lines || [])[1]);
  ok('then the time, read on the student\'s own clock and named',
     /Time\|7:00 pm/.test((v.lines || [])[2] || '') && /Egypt/.test((v.lines || [])[2] || ''), (v.lines || [])[2]);
  ok('then the length', /Length\|30 min/.test((v.lines || [])[3] || ''), (v.lines || [])[3]);
  ok('the two dates sit under it, today and the month after', v.defaultFrom === '2026-12-19' && v.defaultTo === '2027-01-18',
     JSON.stringify([v.defaultFrom, v.defaultTo]));
  ok('the stretch lists the lessons in it', v.rows === 3, 'rows=' + v.rows);
  ok('narrowing the dates narrows the list', v.narrowedRows === 1 && /24\/12\/2026/.test(v.narrowed || ''),
     JSON.stringify([v.narrowedRows, v.narrowed]));

  v = await view('ar');
  ok('Arabic: the page is جدولي', v.title === 'جدولي', v.title);
  ok('Arabic: the four lines, in Arabic',
     /المعلم\|منة|المعلم\|Menna/.test((v.lines || [])[0] || '') && /الأيام\|السبت/.test((v.lines || [])[1] || '')
     && /الوقت\|7:00 م/.test((v.lines || [])[2] || '') && /مصر/.test((v.lines || [])[2] || '') && /المدة\|30 دقيقة/.test((v.lines || [])[3] || ''),
     JSON.stringify(v.lines));
  ok('Arabic: the dates are written out under the fields', (v.written || []).join(' ').indexOf('٢٠٢٦') > -1,
     JSON.stringify(v.written));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
