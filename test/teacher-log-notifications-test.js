/* The notifications block on the Sessions & Schedules page: the same content the bell on the
   dashboard carries, in the same two words and the lesson, under the same name. And the bell sits
   at the left of the header with the language at the far edge, as it does outside.
   node test/teacher-log-notifications-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8210;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = new R('2026-12-19T22:00:00').getTime();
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

const LESSONS = [
  /* a day that has gone by, never recorded */
  { lesson_id: 'A', date: '2026-12-18', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Past Unmarked',
    status: '', trial: false, has_report: false, start_utc: '2026-12-18T17:00:00Z' },
  /* a day that has gone by, done with no report */
  { lesson_id: 'B', date: '2026-12-18', time: '21:00', length: 30, teacher: 'Menna Nour', student: 'Past NoReport',
    status: 'done', trial: false, has_report: false, start_utc: '2026-12-18T19:00:00Z' },
  /* today, its time gone by, never recorded */
  { lesson_id: 'C', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Today Unmarked',
    status: '', trial: false, has_report: false, start_utc: '2026-12-19T17:00:00Z' },
  /* today, done with no report: this one still opens the report */
  { lesson_id: 'D', date: '2026-12-19', time: '21:00', length: 30, teacher: 'Menna Nour', student: 'Today NoReport',
    status: 'done', trial: false, has_report: false, start_utc: '2026-12-19T19:00:00Z' },
  /* done and reported: nothing waiting */
  { lesson_id: 'E', date: '2026-12-18', time: '10:00', length: 30, teacher: 'Menna Nour', student: 'All Fine',
    status: 'done', trial: false, has_report: true, start_utc: '2026-12-18T08:00:00Z' },
  /* later today: its time has not come */
  { lesson_id: 'F', date: '2026-12-19', time: '23:30', length: 30, teacher: 'Menna Nour', student: 'Later Today',
    status: '', trial: false, has_report: false, start_utc: '2026-12-19T21:30:00Z' },
  /* ten days ago: past its week */
  { lesson_id: 'G', date: '2026-12-09', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Too Old',
    status: '', trial: false, has_report: false, start_utc: '2026-12-09T17:00:00Z' }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var list = document.getElementById('bell-list');
    if (!list || !list.children.length || !document.getElementById('bell-count')) {
      if (tries++ > 400) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    var bell = document.getElementById('bell');
    var lang = document.getElementById('lang-btn');
    var back = document.getElementById('back');
    var lines = [].map.call(list.querySelectorAll('.who'), function (w) { return w.textContent.trim(); });
    var links = [].map.call(list.querySelectorAll('a.lesson'), function (a) { return a.getAttribute('href'); });
    var br = bell.getBoundingClientRect(), lr = lang.getBoundingClientRect(), kr = back.getBoundingClientRect();
    document.body.setAttribute('data-view', JSON.stringify({
      title: (document.getElementById('bell-title') || {}).textContent || '',
      count: (document.getElementById('bell-count') || {}).textContent || '',
      lines: lines,
      links: links,
      bellAfterBack: Math.round(br.left) > Math.round(kr.left),
      bellLeftOfLang: Math.round(br.left) < Math.round(lr.left)
    }));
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
      if (body.action === 'lessonList') return res.end(JSON.stringify({ ok: true, version: 65, lessons: LESSONS }));
      return res.end(JSON.stringify({ ok: true, version: 65 }));
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"teacher",name:"Menna Nour"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/teacher-log.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(ROOT, 'teacher-log.html'), 'utf8')
      .replace('<head>', '<head>' + CLOCK).replace('</body>', PROBE));
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

function view(lang) {
  LANG = lang;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=9000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/teacher-log.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = [];
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out);
    });
  });
}

const pick = (v, who) => (v || []).filter(r => r.who.indexOf(who) > -1)[0] || {};

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('en');
  ok('the block is called the notifications', v.title === 'Notifications', v.title);
  ok('it counts what waits', v.count === '4', 'count=' + v.count);
  ok('a past day never recorded is a short line',
     (v.lines || []).indexOf('Not recorded: Past Unmarked · 18/12/2026') > -1, JSON.stringify(v.lines));
  ok('a past day done with no report is a short line',
     (v.lines || []).indexOf('Report missing: Past NoReport · 18/12/2026') > -1, JSON.stringify(v.lines));
  ok('today, still unrecorded, is there too',
     (v.lines || []).indexOf('Not recorded: Today Unmarked · 19/12/2026') > -1, JSON.stringify(v.lines));
  ok('a day that has gone is a note, with nothing to open',
     (v.links || []).length === 1 && /lesson=D$/.test((v.links || [])[0] || ''), JSON.stringify(v.links));
  ok('what is fine, what has not come, and what is past its week are all absent',
     !v.lines.join(' ').match(/All Fine|Later Today|Too Old/), JSON.stringify(v.lines));
  ok('the bell sits after Back on the left, and the language at the far edge',
     v.bellAfterBack === true && v.bellLeftOfLang === true, JSON.stringify([v.bellAfterBack, v.bellLeftOfLang]));

  v = await view('ar');
  ok('Arabic: the block is called التنبيهات', v.title === 'التنبيهات', v.title);
  ok('Arabic: the short lines, in Arabic',
     (v.lines || []).indexOf('لم يتم التسجيل: Past Unmarked · 18/12/2026') > -1
     && (v.lines || []).indexOf('ناقص تقرير: Past NoReport · 18/12/2026') > -1, JSON.stringify(v.lines));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
