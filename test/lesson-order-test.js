/* The order of a lessons list: date and time are one key.
   Inside a day the earliest lesson is the first row and the latest the last, the days run in
   order, and a lesson with no time sits at the day's start rather than in the middle.
   Her example: on 19 December the 03:12 lesson comes above the 19:00 one.
   node test/lesson-order-test.js */
const path = require('path'), fs = require('fs'), http = require('http');
process.chdir(__dirname + '/..');
const { fixture } = require('./_head.js');
const { execFile } = require('child_process');

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}
function call(ctx, body) {
  const tok = ctx.saveToken('Mimona Elsagher', 'admin').token;
  const res = ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ token: tok }, body)) } });
  const txt = res && res.getContent ? res.getContent() : String(res);
  try { return JSON.parse(txt); } catch (e) { return { raw: txt }; }
}

/* ---------- the bridge: the order every page receives ---------- */
const { ctx } = fixture();

/* two lessons on one day, the late one added first, so insertion order cannot pass for order */
call(ctx, { action: 'lessonAdd', student: 'Haroun Alqirsh', teacher: 'Menna Nour', date: '2026-12-19', time: '19:00', length: 30 });
call(ctx, { action: 'lessonAdd', student: 'Salem KSA', teacher: 'Menna Nour', date: '2026-12-19', time: '03:12', length: 15 });
call(ctx, { action: 'lessonAdd', student: 'Haroun Alqirsh', teacher: 'Menna Nour', date: '2026-12-20', time: '09:00', length: 30 });

function order(list) {
  return (list.lessons || []).map(x => x.date + ' ' + x.time);
}

let got = order(call(ctx, { action: 'lessonList', from: '2000-01-01', to: '2100-01-01' }));
ok('the day\'s earliest lesson comes first, then the later one',
   JSON.stringify(got) === JSON.stringify(['2026-12-19 03:12', '2026-12-19 19:00', '2026-12-20 09:00']), JSON.stringify(got));

/* a lesson with no time at all: it belongs at its day's start, not in the middle */
const sh = ctx.lessonTab();
const rows = ctx.readLessons();
const late = rows.filter(x => x.time === '19:00')[0];
sh.getRange(late.row, 4).setValue('');
got = order(call(ctx, { action: 'lessonList', from: '2000-01-01', to: '2100-01-01' }));
ok('a lesson with no time sits at the start of its day, never in the middle',
   JSON.stringify(got) === JSON.stringify(['2026-12-19 ', '2026-12-19 03:12', '2026-12-20 09:00']), JSON.stringify(got));

/* the same order for the teacher who owns them: this is the list she was looking at */
const teacherTok = ctx.saveToken('Menna Nour', 'teacher').token;
const asTeacher = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ token: teacherTok, action: 'lessonList', from: '2000-01-01', to: '2100-01-01' }) } }).getContent());
ok('the teacher receives the same order', JSON.stringify(order(asTeacher)) === JSON.stringify(got), JSON.stringify(order(asTeacher)));

/* ---------- her page: what is actually drawn, in a real browser ---------- */
const ROOT = process.cwd();
const PORT = 8141;
const LESSONS = [
  { lesson_id: 'L19', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
  { lesson_id: 'L03', date: '2026-12-19', time: '03:12', length: 15, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'L20', date: '2026-12-20', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var box = document.getElementById('list');
    var when = box ? box.querySelectorAll('.when') : [];
    if (when.length >= 3) {
      document.body.setAttribute('data-view', JSON.stringify({
        order: [].map.call(when, function (w) { return w.textContent.replace(/\\s+/g, ' ').trim(); })
      }));
      return;
    }
    if (tries++ > 200) { document.body.setAttribute('data-view', JSON.stringify({ order: [] })); return; }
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
        return res.end(JSON.stringify({ ok: true, version: 61, lessons: LESSONS }));
      }
      return res.end(JSON.stringify({ ok: true, version: 61 }));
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
    return res.end('window.WASL_LANG={get:function(){return "en";},toggle:function(){}};'
      + 'document.documentElement.lang="en";document.documentElement.dir="ltr";');
  }
  if (u.pathname === '/teacher-log.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(ROOT, 'teacher-log.html'), 'utf8').replace('</body>', PROBE));
  }
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

function view() {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=9000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/teacher-log.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out.order || []);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const drawn = await view();
  server.close();
  ok('her page draws the 03:12 lesson above the 19:00 one',
     /03:12/.test(drawn[0] || '') && /19:00/.test(drawn[1] || ''), JSON.stringify(drawn));
  ok('and the next day follows after them', /20\/12|12\/20/.test(drawn[2] || ''), JSON.stringify(drawn));

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
