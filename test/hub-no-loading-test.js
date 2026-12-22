/* No page keeps the word "Loading" on it once the page has loaded. Administration, support and
   supervision never ask for a day of lessons, so nothing on their screen may wait for one.
   node test/hub-no-loading-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8265;
let ROLE = 'admin';

const PROBE = `<script>setTimeout(function(){
  var t = document.body.innerText.replace(/\\s+/g, ' ').trim();
  document.body.setAttribute('data-view', JSON.stringify({
    loading: /Loading|جارٍ التحميل/.test(t),
    pushButton: !!document.getElementById('hub-push'),
    pushReady: !!(window.WASL_PUSH && window.WASL_PUSH.ready),
    pushScript: !!document.querySelector('script[src*="onesignal"]'),
    today: (document.getElementById('hub-today') || {}).innerText || '',
    text: t.slice(0, 140)
  }));
}, 3000);</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => send(res, { ok: true, version: 69, lessons: [], people: [], names: [], zones: [], schedules: [] }));
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"Mimona Elsagher",pass:"p",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "ar";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/hub.html') {
    const h = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8').replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(role) {
  ROLE = role;
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1000', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try { out = JSON.parse((m ? m[1] : '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) {}
      resolve(out);
    });
  });
}

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  for (const role of ['admin', 'support', 'supervision', 'teacher', 'student']) {
    const v = await view(role);
    ok(role + ': nothing says Loading once the page is up', v.loading === false, JSON.stringify(v.text));
  }
  const stu = await view('student');
  ok('with no push account there is no reminders button', stu.pushButton === false && stu.pushReady === false, JSON.stringify([stu.pushButton, stu.pushReady]));
  ok('and nothing loads from the push service', stu.pushScript === false, String(stu.pushScript));
  const staff = await view('supervision');
  ok('supervision has no day box waiting for lessons', String(staff.today || '').trim() === '', JSON.stringify(staff.today));
  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
