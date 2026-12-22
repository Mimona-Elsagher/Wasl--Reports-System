/* The teacher's dashboard: today's lessons, or the plain empty line, or a cause. Never two of
   them at once, and never a failure that could have been cured by asking again.
   node test/hub-today-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8171;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let MODE = 'flaky';       /* flaky | down | empty */
let LANG = 'en';
let calls = 0;

function todayKey() {
  const d = new Date();
  const p = n => ('0' + n).slice(-2);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function lesson(id, time, status, hasReport) {
  return { lesson_id: id, schedule_id: '', date: todayKey(), time: time, length: 30,
    teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: status, marked_by: status ? 'Menna Nour' : '',
    marked_role: status ? 'teacher' : '', trial: false, has_report: !!hasReport,
    start_utc: '', tz: 'Africa/Cairo' };
}

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var box = document.getElementById('hub-today');
    var msg = document.getElementById('hub-msg');
    /* the page says it is on its way before the day is read: that line is not an answer */
    var t = box ? box.innerText.trim() : '';
    var done = (t !== '' && !/Loading|جارٍ التحميل/.test(t)) || !!(msg && msg.innerText.trim() !== '');
    if (done || tries > 120) {
      document.body.setAttribute('data-view', JSON.stringify({
        text: document.body.innerText.replace(/\\s+/g, ' ').trim(),
        box: box ? box.innerText.replace(/\\s+/g, ' ').trim() : '',
        msg: msg ? msg.innerText.replace(/\\s+/g, ' ').trim() : ''
      }));
      return;
    }
    tries++;
    setTimeout(again, 100);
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
      if (body.action === 'lessonList') {
        calls++;
        if (MODE === 'down' || (MODE === 'flaky' && calls === 1)) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end('<!DOCTYPE html><html><body>Service unavailable</body></html>');
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        const lessons = MODE === 'empty' ? [] : [lesson('L1', '03:12', 'done', false), lesson('L2', '19:00', '', false)];
        return res.end(JSON.stringify({ ok: true, version: 62, lessons: lessons }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, version: 62 }));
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
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/hub.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8').replace('</body>', PROBE));
  }
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

function view() {
  calls = 0;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=14000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      out.calls = calls;
      resolve(out);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  /* one dropped answer, then a good one: she sees her lessons and no sentence at all */
  MODE = 'flaky'; LANG = 'en';
  let v = await view();
  ok('a single failed answer is retried and her lessons arrive',
     /3:12/.test(v.box || '') && /Haroun Alqirsh/.test(v.box || ''), (v.box || '').slice(0, 120));
  ok('and she is told nothing about a failure that cured itself', (v.msg || '') === '', v.msg);
  /* the teacher's card keeps the missing-report badge; only the student's loses it */
  ok('the teacher\'s card still carries the missing-report badge', /Report missing/.test(v.box || ''), v.box);
  ok('it took exactly two calls', v.calls === 2, 'calls=' + v.calls);

  /* the server stays down: the cause, and no claim about the day */
  MODE = 'down'; LANG = 'en';
  v = await view();
  ok('a failure that survives the retry names its cause',
     /could not be loaded/.test(v.msg || '') && /error page/.test(v.msg || ''), v.msg);
  ok('and the page says nothing about the day beside it',
     !/No lesson today/i.test(v.text || '') && (v.box || '') === '', 'box=' + JSON.stringify(v.box));
  ok('the retry is tried once, not forever', v.calls === 2, 'calls=' + v.calls);

  /* a teacher with nothing today: the plain line, and no sentence above it */
  MODE = 'empty'; LANG = 'en';
  v = await view();
  ok('a teacher with nothing today sees the empty line', /No lesson today/i.test(v.box || ''), v.box);
  ok('and no failure sentence above it', (v.msg || '') === '', v.msg);

  /* the same in Arabic */
  MODE = 'down'; LANG = 'ar';
  v = await view();
  ok('Arabic names the cause too', /تعذّر تحميل/.test(v.msg || '') && /صفحة خطأ/.test(v.msg || ''), v.msg);
  ok('and Arabic makes no claim about the day',
     !/لا يوجد درس النهاردة/.test(v.text || '') && (v.box || '') === '', 'box=' + JSON.stringify(v.box));

  MODE = 'empty'; LANG = 'ar';
  v = await view();
  ok('Arabic shows the plain empty line with nothing above it',
     /لا يوجد درس النهاردة/.test(v.box || '') && (v.msg || '') === '', JSON.stringify({ box: v.box, msg: v.msg }));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
