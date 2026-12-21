/* The teacher's log shows at once: the near months are asked for first, so the page has rows
   while the whole record is still coming, and the whole record replaces them when it lands.
   node test/teacher-log-fast-load-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8222;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const FIXED = new Date('2026-12-19T10:00:00').getTime();
const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = ${FIXED};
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

function lesson(id, date, time) {
  return { lesson_id: id, date: date, time: time, length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'done', has_report: true, trial: false };
}
/* the near window holds today's lesson; the whole record holds one more, further out */
const NEAR = [lesson('N1', '2026-12-19', '19:00')];
const WHOLE = [lesson('N1', '2026-12-19', '19:00'), lesson('W1', '2026-12-25', '17:00')];

const PROBE = `
<script>
(function () {
  var shots = window.__waslShots = window.__waslShots || {};
  setTimeout(function () {
    var box = document.getElementById('list');
    shots.late = box ? box.innerText.replace(/\\s+/g, ' ').trim() : '';
    document.body.setAttribute('data-view', JSON.stringify(shots));
  }, 2500);
})();
</script>
</body>`;

/* the first list the page puts on the screen, whatever comes after it */
const EARLY = `
<script>
(function () {
  window.__waslShots = { early: '' };
  var box = document.getElementById('list');
  var seen = function () {
    var t = box ? box.innerText.replace(/\\s+/g, ' ').trim() : '';
    if (!t || /Loading|جارٍ التحميل/.test(t)) return false;
    window.__waslShots.early = t;
    return true;
  };
  if (window.MutationObserver) {
    var mo = new MutationObserver(function () { if (seen()) mo.disconnect(); });
    mo.observe(box, { childList: true, subtree: true, characterData: true });
  }
  setTimeout(seen, 0);
})();
</script>`;

let asked = [];


const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'lessonList') {
        asked.push([body.from, body.to]);
        const whole = String(body.from) === '2000-01-01';
        const send = () => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, version: 66, lessons: whole ? WHOLE : NEAR }));
        };
        return send();
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, version: 66 }));
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"teacher",name:"Menna Nour",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "en";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/teacher-log.html') {
    let html = fs.readFileSync(path.join(ROOT, 'teacher-log.html'), 'utf8');
    html = html.replace('<head>', '<head>' + CLOCK)
               .replace('</body>', EARLY + PROBE).replace('</body>', '')
               .replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view() {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=25000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/teacher-log.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const v = await view();
  const near = (asked[0] || [])[0] || '';
  ok('the near months are asked for first', /^20(2[5-9]|3)/.test(near) && near !== '2000-01-01', JSON.stringify(asked[0]));
  ok('and the whole record is asked for after it', (asked[1] || [])[0] === '2000-01-01', JSON.stringify(asked[1]));
  ok('the page is not blank while the record comes', /Loading|جارٍ التحميل/.test(v.early || '') || /Haroun/.test(v.early || ''),
     v.early);
  ok('the near window is on the page before the whole record lands',
     /19\/12\/2026/.test(v.early || '') && !/25\/12\/2026/.test(v.early || ''), v.early);
  ok('the whole record is on the page in the end', /25\/12\/2026/.test(v.late || ''), (v.late || '').slice(0, 200));
  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
