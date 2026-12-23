/* The payments card at the top of her menu: today's payers, the amount she set, and nothing at
   all on a day with no payment. node test/hub-due-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8179;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let MODE = 'due';         /* due | quiet | none */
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
setTimeout(function () {
  var menu = document.getElementById('hub-menu');
  document.body.setAttribute('data-view', JSON.stringify({
    text: document.body.innerText.replace(/\\s+/g, ' ').trim(),
    box: menu ? menu.innerText.replace(/\\s+/g, ' ').trim() : ''
  }));
}, 3500);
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
      if (body.action === 'feesDue') {
        const list = MODE === 'due'
          ? [{ student: 'Haroun Alqirsh', amount: 40, since: '2026-12-31' },
             { student: 'Salem KSA', amount: '', since: '2026-12-31' }]
          : [];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, version: 73, date: todayKey(), due: list }));
      }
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
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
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

  MODE = 'due'; LANG = 'en';
  let v = await view();
  ok('the card is at the top of her menu', /Payments today/.test((v.box || '').split('Recent reports')[0] || ''), (v.box || '').slice(0, 160));
  ok('it names the student and the amount she set', /Haroun Alqirsh/.test(v.box || '') && /40 \$/.test(v.box || ''), (v.box || '').slice(0, 200));
  ok('a student with no amount is named with none', /Salem KSA/.test(v.box || '') && /not set/.test(v.box || ''), (v.box || '').slice(0, 200));
  ok('the menu itself is still there below it', /Recent reports/.test(v.box || ''), (v.box || '').slice(0, 200));

  MODE = 'quiet'; LANG = 'en';
  v = await view();
  ok('a day with no payment shows no card at all', !/Payments today/.test(v.box || ''), (v.box || '').slice(0, 120));

  MODE = 'due'; LANG = 'ar';
  v = await view();
  ok('Arabic: the card reads دفعات اليوم', /دفعات اليوم/.test(v.box || ''), (v.box || '').slice(0, 160));
  ok('Arabic: a missing amount reads غير محدد', /غير محدد/.test(v.box || ''), (v.box || '').slice(0, 200));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
