/* Cold cache, throttled, phone-sized deep-link timing for one build directory.
   node test/perf-test.js <dir> <label>
   Emulates a slow 4G: fixed latency per request, then the body in small chunks. */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const LABEL = process.argv[3] || 'build';
const PORT = 8097;
const LATENCY_MS = Number(process.env.LATENCY_MS || 150);   /* per request */
const KBPS = Number(process.env.KBPS || 200);               /* 200 KB/s ~ 1.6 Mbps */
const BRIDGE_MS = Number(process.env.BRIDGE_MS || 2000);    /* the sheet call */

const REPORT = {
  row: 3, date: '2026-12-17', teacher: 'Menna Nour', student: 'Haroun Alqirsh',
  report: "Student: Haroun Alqirsh\nTeacher: Menna Nour\nDate: 2026-12-17\nSurah: Al-Mulk\nTeacher's Note: good revision.",
  addedAt: '2026-12-17 18:00:00'
};

function throttle(res, body, type) {
  const buf = Buffer.from(body);
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': buf.length });
  let i = 0;
  const chunk = Math.max(1, Math.round(KBPS * 1024 / 20));   /* 50ms of bytes */
  const timer = setInterval(() => {
    if (i >= buf.length) { clearInterval(timer); res.end(); return; }
    res.write(buf.slice(i, i + chunk));
    i += chunk;
  }, 50);
}

let last = null;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  setTimeout(() => {
    if (u.pathname === '/exec') {
      const action = u.searchParams.get('action') || '';
      if (action === 'find') {
        return setTimeout(() => {
          const b = JSON.stringify({ ok: true, version: 30, reports: [REPORT] });
          res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) });
          res.end(b);
        }, BRIDGE_MS);
      }
      const b = JSON.stringify({ ok: true, version: 30, names: ['Menna Nour', 'Aziza Elnelly'] });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) });
      return res.end(b);
    }
    if (u.pathname === '/report') {
      let b = ''; req.on('data', c => { b += c; }); req.on('end', () => { last = JSON.parse(b); res.end('ok'); });
      return;
    }
    if (u.pathname === '/wasl-config.js') {
      return throttle(res, 'window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};', 'application/javascript');
    }
    const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end('no'); }
    let body = fs.readFileSync(file, 'utf8');
    if (u.pathname === '/daily-report.html') {
      const sess = JSON.stringify({ role: 'teacher', name: 'Menna Nour', pass: '', token: 'tok-1', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
      body = body.replace('</head>', `<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','ar');}catch(e){}
(function(){
  var t0 = performance.timeOrigin, seen = null;
  var poll = setInterval(function(){
    var rep = document.querySelector('#wr-body .wr-text');
    if (rep && seen === null) {
      seen = Math.round(performance.now());
      clearInterval(poll);
      fetch('/report', { method: 'POST', body: JSON.stringify({
        label: ${JSON.stringify(LABEL)},
        reportVisibleAt: seen,
        nav: (function(){ var n = performance.getEntriesByType('navigation')[0] || {}; return { dcl: Math.round(n.domContentLoadedEventEnd || 0), load: Math.round(n.loadEventEnd || 0) }; })(),
        execs: (performance.getEntriesByType('resource') || []).filter(function(e){ return e.name.indexOf('/exec') > -1; }).map(function(e){ return Math.round(e.responseEnd); }),
        docs: performance.getEntriesByType('navigation').length
      }) });
    }
  }, 40);
})();
</script>
</head>`);
    }
    throttle(res, body, 'text/html; charset=utf-8');
  }, LATENCY_MS);
});

function runOnce() {
  return new Promise((resolve) => {
    last = null;
    const prof = '/tmp/perf-prof-' + Math.random().toString(36).slice(2);
    execFile('/usr/bin/google-chrome', [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--user-data-dir=' + prof,
      '--window-size=390,844',
      '--user-agent=Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      '--virtual-time-budget=90000',
      'http://127.0.0.1:' + PORT + '/daily-report.html?open=1&row=3&date=2026-12-17&teacher=Menna%20Nour&student=Haroun%20Alqirsh'
    ], { timeout: 120000 }, () => {
      try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
      setTimeout(() => resolve(last), 300);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const r = await runOnce();
    if (r) runs.push(r);
    else console.log(LABEL + ' run ' + (i + 1) + ': no report seen');
  }
  console.log('=== ' + LABEL + ' (' + ROOT + ') ===');
  runs.forEach(r => console.log('  report at ' + r.reportVisibleAt + 'ms, dcl ' + r.nav.dcl + 'ms, bridge calls ' + r.execs.length + ' (' + r.execs.join(',') + ')'));
  if (runs.length) {
    const mid = runs.map(r => r.reportVisibleAt).sort((a, b) => a - b)[Math.floor(runs.length / 2)];
    console.log('  median: ' + mid + 'ms, bridge calls: ' + runs[0].execs.length);
  }
  server.close();
  process.exit(0);
})();
