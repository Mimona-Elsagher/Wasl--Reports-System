/* The students' accounting page: how many lessons each student had in a range, and the total.
   Counts only - no money on the page. node test/money-students-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8271;
let LANG = 'en';

const LESSONS = [
  { lesson_id: '1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', status: 'done', date: '2026-12-21', start_utc: '2026-12-21T17:00:00Z' },
  { lesson_id: '2', student: 'Haroun Alqirsh', teacher: 'Menna Nour', status: 'absent', date: '2026-12-22', start_utc: '2026-12-21T22:00:00Z' },
  { lesson_id: '3', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly', status: 'done', date: '2026-12-23', start_utc: '2026-12-23T17:00:00Z' },
  { lesson_id: '4', student: 'Salem KSA', teacher: 'Hagar AbdulMoneam', status: 'done', date: '2026-12-22', start_utc: '2026-12-22T14:00:00Z' }
];

const PROBE = `<script>setTimeout(function(){
  var out = {};
  var sel = document.getElementById('f-student');
  out.options = sel ? [].slice.call(sel.options).map(function (o) { return o.textContent.trim(); }) : [];
  out.blocks = [].slice.call(document.querySelectorAll('#lines .scard')).map(function (b) {
    return b.innerText.replace(/\\s+/g, ' ').trim();
  });
  out.total = (document.getElementById('total-count') || {}).textContent;
  out.sub = (document.getElementById('sub') || {}).textContent;
  out.hasDates = !!(document.getElementById('f-from') && document.getElementById('f-to'));
  out.text = document.body.innerText.replace(/\\s+/g, ' ').trim();
  /* choosing one student narrows the list and the total with it */
  if (sel) {
    sel.value = 'Salem KSA';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    out.one = [].slice.call(document.querySelectorAll('#lines .scard')).map(function (b) { return b.innerText.replace(/\\s+/g, ' ').trim(); });
    out.oneTotal = (document.getElementById('total-count') || {}).textContent;
    sel.value = '';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  document.body.setAttribute('data-view', JSON.stringify(out));
}, 2600);</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let p = {};
      try { p = JSON.parse(b || '{}'); } catch (e) {}
      if (p.action === 'lessonList') return send(res, { ok: true, version: 69, lessons: LESSONS });
      return send(res, { ok: true, version: 69 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"p",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/money-students.html') {
    const h = fs.readFileSync(path.join(ROOT, 'money-students.html'), 'utf8').replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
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
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1200', '--virtual-time-budget=14000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/money-students.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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

  let v = await view('en');
  ok('the filter is the same two dates plus one list',
     v.hasDates === true && JSON.stringify(v.options) === JSON.stringify(['All students', 'Haroun Alqirsh', 'Salem KSA']),
     JSON.stringify(v.options));
  ok('every student is a block of his own', (v.blocks || []).length === 2, JSON.stringify(v.blocks));
  ok('the counts are the lessons in the range',
     /Haroun Alqirsh 3/.test((v.blocks || [])[0] || '') && /Salem KSA 1/.test((v.blocks || [])[1] || ''), JSON.stringify(v.blocks));
  ok('the block also says how many were done', /Done 2/.test((v.blocks || [])[0] || '') && !/Other/.test((v.blocks || [])[0] || ''), (v.blocks || [])[0]);
  ok('the total across all students is right', v.total === '4', String(v.total));
  ok('no money anywhere on the page', !/[£$€]|\bEGP\b|\bUSD\b/.test(v.text || ''), (v.text || '').slice(0, 120));
  ok('choosing one student narrows the list', (v.one || []).length === 1 && /Salem KSA/.test((v.one || [])[0] || ''), JSON.stringify(v.one));
  ok('and the total follows what is shown', v.oneTotal === '1', String(v.oneTotal));

  v = await view('ar');
  ok('Arabic: the list reads كل الطلاب first', /كل الطلاب/.test((v.options || [])[0] || ''), JSON.stringify(v.options));
  ok('Arabic: the total is حصة', /حصة/.test(v.sub || ''), v.sub);
  ok('Arabic: no money either', !/[£$€]|\bج\.م\b/.test(v.text || ''), (v.text || '').slice(0, 120));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
