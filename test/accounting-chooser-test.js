/* The Accounting door: administration and support pick Teachers or Students. Teachers opens the
   page that exists today; Students opens nothing at all, by her word. A teacher's own pay page
   stays one tap. node test/accounting-chooser-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8259;

let ROLE = 'admin';
let LANG = 'en';

const PROBE = `<script>setTimeout(function(){
  var out = {};
  var btn = document.getElementById('hub-cash');
  if (!btn) {
    btn = [].slice.call(document.querySelectorAll('#hub-menu a')).filter(function (a) {
      return /^money\.html/.test(a.getAttribute('href') || '');
    })[0] || null;
  }
  out.menuTag = btn ? btn.tagName : '';
  out.menuHref = btn ? btn.getAttribute('href') : null;
  if (btn && btn.tagName === 'BUTTON') btn.click();
  var wrap = document.getElementById('hub-pick');
  out.opened = !!(wrap && !wrap.hidden);
  out.title = wrap && wrap.querySelector('#pick-title') ? wrap.querySelector('#pick-title').textContent.trim() : '';
  var opts = wrap ? [].slice.call(wrap.querySelectorAll('.pick-opt')) : [];
  out.opts = opts.map(function (o) { return o.textContent.trim(); });
  var teach = document.getElementById('pick-teachers');
  out.teachTag = teach ? teach.tagName : '';
  out.teachHref = teach ? teach.getAttribute('href') : '';
  var stud = document.getElementById('pick-students');
  out.studTag = stud ? stud.tagName : '';
  out.studHref = stud ? stud.getAttribute('href') : null;
  var before = location.href;
  if (stud) stud.click();
  setTimeout(function () {
    out.stillOpen = !!(wrap && !wrap.hidden);
    out.navigated = location.href !== before;
    document.body.setAttribute('data-view', JSON.stringify(out));
  }, 500);
}, 1800);</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => send(res, { ok: true, version: 69, lessons: [] }));
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"Mimona Elsagher",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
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

function view(role, lang) {
  ROLE = role; LANG = lang;
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1200', '--virtual-time-budget=12000', '--dump-dom',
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

  for (const role of ['admin', 'support']) {
    const v = await view(role, 'en');
    ok(role + ': Accounting opens a chooser', v.opened === true, JSON.stringify(v.opened));
    ok(role + ': two doors, Teachers then Students',
       JSON.stringify(v.opts) === JSON.stringify(['Teachers', 'Students']), JSON.stringify(v.opts));
    ok(role + ': Teachers opens the accounting page that exists today',
       v.teachTag === 'A' && /^money\.html/.test(v.teachHref || ''), v.teachTag + ' ' + v.teachHref);
    ok(role + ': Students is a button with no destination',
       v.studTag === 'BUTTON' && v.studHref === null, v.studTag + ' ' + String(v.studHref));
    ok(role + ': tapping Students goes nowhere and opens nothing else',
       v.stillOpen === true && v.navigated === false, JSON.stringify([v.stillOpen, v.navigated]));
  }

  let v = await view('admin', 'ar');
  ok('Arabic: the two doors are المعلمين and الطلاب',
     JSON.stringify(v.opts) === JSON.stringify(['المعلمين', 'الطلاب']), JSON.stringify(v.opts));
  ok('Arabic: the chooser is titled قسم المحاسبة', v.title === 'قسم المحاسبة', v.title);

  v = await view('teacher', 'en');
  ok('a teacher still lands straight on the pay page',
     v.menuTag === 'A' && /^money\.html/.test(v.menuHref || '') && v.opened === false,
     v.menuTag + ' ' + String(v.menuHref));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
