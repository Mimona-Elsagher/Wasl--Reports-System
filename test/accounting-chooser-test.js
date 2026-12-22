/* The Accounting page: administration and support land on a page of their own, Teachers opens the
   page that exists today and Students stays inert. A teacher's pay page is still one tap.
   node test/accounting-chooser-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8259;

let ROLE = 'admin';
let LANG = 'en';

const HUB_PROBE = `<script>setTimeout(function(){
  var btn = document.getElementById('hub-cash');
  if (!btn) {
    btn = [].slice.call(document.querySelectorAll('#hub-menu a')).filter(function (a) {
      return /^money\.html/.test(a.getAttribute('href') || '');
    })[0] || null;
  }
  document.body.setAttribute('data-view', JSON.stringify({
    tag: btn ? btn.tagName : '',
    href: btn ? btn.getAttribute('href') : null,
    text: btn ? btn.textContent.trim() : ''
  }));
}, 1800);</script></body>`;

const ACC_PROBE = `<script>setTimeout(function(){
  var out = {};
  var t = document.getElementById('acc-teachers');
  var s = document.getElementById('acc-students');
  out.title = document.getElementById('title').textContent.trim();
  out.docTitle = document.title;
  out.options = [].slice.call(document.querySelectorAll('.menu-btn')).map(function (b) { return b.textContent.trim(); });
  out.teacherTag = t ? t.tagName : '';
  out.teacherHref = t ? t.getAttribute('href') : null;
  out.studentTag = s ? s.tagName : '';
  out.studentHref = s ? s.getAttribute('href') : null;
  var before = location.href;
  if (s) s.click();
  setTimeout(function () {
    out.navigated = location.href !== before;
    out.stillHere = !!document.getElementById('acc-students');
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
    return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"Mimona Elsagher",pass:"p",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/hub.html' || u.pathname === '/accounting.html' || u.pathname === '/money.html') {
    let h = fs.readFileSync(path.join(ROOT, u.pathname.slice(1)), 'utf8');
    if (u.pathname === '/hub.html') h = h.replace('</body>', HUB_PROBE);
    if (u.pathname === '/accounting.html') h = h.replace('</body>', ACC_PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(page, role, lang) {
  ROLE = role; LANG = lang;
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1200', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/' + page], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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
    const hub = await view('hub.html', role, 'en');
    ok(role + ': Accounting goes to its own page', hub.tag === 'A' && hub.href === 'accounting.html', hub.tag + ' ' + String(hub.href));

    const v = await view('accounting.html', role, 'en');
    ok(role + ': the page carries two options', JSON.stringify(v.options) === JSON.stringify(['Teachers', 'Students']), JSON.stringify(v.options));
    ok(role + ': Teachers opens the accounting page that exists today',
       v.teacherTag === 'A' && /^money\.html/.test(v.teacherHref || ''), v.teacherTag + ' ' + v.teacherHref);
    ok(role + ': Students has no destination', v.studentTag === 'BUTTON' && v.studentHref === null, v.studentTag + ' ' + String(v.studentHref));
    ok(role + ': tapping Students goes nowhere and opens nothing', v.navigated === false && v.stillHere === true,
       JSON.stringify([v.navigated, v.stillHere]));
  }

  let v = await view('accounting.html', 'admin', 'ar');
  ok('Arabic: the page is قسم المحاسبة', v.title === 'قسم المحاسبة', v.title);
  ok('Arabic: the two options are المعلمين and الطلاب', JSON.stringify(v.options) === JSON.stringify(['المعلمين', 'الطلاب']), JSON.stringify(v.options));

  const hubT = await view('hub.html', 'teacher', 'en');
  ok('a teacher still lands straight on the pay page',
     hubT.tag === 'A' && /^money\.html/.test(hubT.href || ''), hubT.tag + ' ' + String(hubT.href));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
