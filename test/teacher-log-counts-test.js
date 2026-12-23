/* The counters under the teacher's lesson list add up to the total the list shows.
   A trial lesson is a lesson of its own kind: it counts in the total, it has its own tile,
   and it is never counted as a lesson nobody recorded.
   node test/teacher-log-counts-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8151;

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

const dk = d => { const p = n => ('0' + n).slice(-2); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return dk(d); };

/* one recorded lesson with its report, one absence, one apology, and one trial */
const LESSONS = [
  { lesson_id: 'L1', schedule_id: 'S1', date: plus(0), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done', marked_by: 'Menna Nour', has_report: true, on_schedule: true },
  { lesson_id: 'L2', schedule_id: 'S1', date: plus(0), time: '18:30', length: 45, teacher: 'Menna Nour', student: 'Malak Ibrahim', status: 'absent', marked_by: 'Menna Nour', has_report: false, on_schedule: true },
  { lesson_id: 'L3', schedule_id: 'S1', date: plus(1), time: '17:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'apologized', marked_by: 'Menna Nour', has_report: false, on_schedule: true },
  { lesson_id: 'L4', schedule_id: '', date: plus(2), time: '10:00', length: 45, teacher: 'Menna Nour', student: 'Malak Ibrahim', status: '', marked_by: '', has_report: false, trial: true, on_schedule: false }
];

const PROBE = `
<div id="probe"></div>
<script>
(function () {
  var tries = 0;
  (function again() {
    var box = document.getElementById('counts');
    var rows = document.querySelectorAll('#lessons .lesson, .lesson');
    if (box && box.querySelectorAll('.count').length) {
      var tiles = [].map.call(box.querySelectorAll('.count'), function (c) {
        return { n: Number(c.querySelector('b').textContent), label: c.querySelector('span').textContent };
      });
      document.getElementById('probe').textContent = JSON.stringify({ tiles: tiles, rows: rows.length });
      return;
    }
    if (tries++ > 200) { document.getElementById('probe').textContent = JSON.stringify({ error: 'no counters' }); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'lessonList') return send({ ok: true, version: 61, lessons: LESSONS });
      if (body.action === 'teacherPeople') return send({ ok: true, version: 61, people: [{ name: 'Menna Nour' }] });
      if (body.action === 'list') return send({ ok: true, version: 61, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      if (body.action === 'scheduleList') return send({ ok: true, version: 61, schedules: [] });
      return send({ ok: true, version: 61 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"teacher",name:"Menna Nour"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "ar";},toggle:function(){}};'
      + 'document.documentElement.lang="ar";document.documentElement.dir="rtl";');
  }
  if (u.pathname === '/teacher-log.html') {
    const html = fs.readFileSync(path.join(ROOT, 'teacher-log.html'), 'utf8').replace('</body>', PROBE);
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

function dump(url) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom',
      '--virtual-time-budget=12000', url];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      if (!m) return resolve(null);
      try { resolve(JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))); } catch (e) { resolve(null); }
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const out = await dump('http://127.0.0.1:' + PORT + '/teacher-log.html');
  console.log(JSON.stringify(out));
  const tiles = (out && out.tiles) || [];
  const by = {};
  tiles.forEach(t => { by[t.label] = t.n; });
  ok('the list shows four lessons', !!out && out.rows === 4, String(out && out.rows));
  ok('one recorded, one absence, one apology', by['تم'] === 1 && by['غياب'] === 1 && by['اعتذر'] === 1, JSON.stringify(by));
  ok('the trial lesson has its own counter', by['تجريبية'] === 1, JSON.stringify(by));
  ok('a trial lesson is never counted as one nobody recorded', by['لم يتم التسجيل'] === 0, JSON.stringify(by));
  ok('the total is every lesson in the period', by['إجمالي الدروس'] === 4, JSON.stringify(by));
  const sum = ['تم', 'غياب', 'اعتذر', 'غياب من المعلم', 'اعتذار من المعلم', 'لم يتم التسجيل', 'تجريبية']
    .reduce((n, k) => n + (by[k] || 0), 0);
  ok('the counters add up to the total', sum === by['إجمالي الدروس'], JSON.stringify([sum, by['إجمالي الدروس']]));
  server.close();
  console.log(fails ? fails + ' FAILED' : 'all checks passed');
  process.exit(fails ? 1 : 0);
})();
