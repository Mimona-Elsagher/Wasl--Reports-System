/* The accounting page's date filter: the current month, first day to last day, in the page's
   own numerals, whatever the day it is opened on. A manual change is not overridden afterwards.
   The clock is fixed for each case, so this never depends on today's date.
   node test/money-month-default-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8181;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let FIXED = '2026-12-31T23:59:00';
let LANG = 'en';

const CLOCK = `
<script>
(function () {
  var R = Date;
  var FIXED = new R('__ISO__').getTime();
  function FakeDate(a, b, c, d, e, f, g) {
    if (!(this instanceof FakeDate)) return new R(FIXED).toString();
    if (arguments.length === 0) return new R(FIXED);
    return new R(a, b === undefined ? 0 : b, c || 0, d || 0, e || 0, f || 0, g || 0);
  }
  FakeDate.prototype = R.prototype;
  FakeDate.now = function () { return FIXED; };
  FakeDate.parse = R.parse;
  FakeDate.UTC = R.UTC;
  window.Date = FakeDate;
})();
</script>
`;

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var f = document.getElementById('f-from'), t = document.getElementById('f-to');
    var faces = document.querySelectorAll('.ar-face');
    if (f && t && f.value) {
      /* the written date under a field is painted after the page settles */
      setTimeout(function () {
        var again2 = document.querySelectorAll('.ar-face');
        document.body.setAttribute('data-view', JSON.stringify({
          from: f.value, to: t.value,
          faces: [].map.call(again2, function (x) { return x.textContent.trim(); })
        }));
      }, 900);
      return;
    }
    if (tries++ > 100) { document.body.setAttribute('data-view', '{}'); return; }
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
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, version: 63, from: '2026-12-01', to: '2026-12-31', teachers: [],
        total: { paid: 0, paid_minutes: 0, amount: 0 } }));
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"",token:"t",tokenExp:Date.now()+86400000};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/money.html') {
    let html = fs.readFileSync(path.join(ROOT, 'money.html'), 'utf8');
    html = html.replace('<head>', '<head>' + CLOCK.replace('__ISO__', FIXED));
    html = html.replace('</body>', PROBE);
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

function view() {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=9000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/money.html'];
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

const CASES = [
  ['2026-01-01T00:30:00', '2026-01-01', '2026-01-31', 'the first day of a month, just after midnight'],
  ['2026-12-31T23:59:00', '2026-12-01', '2026-12-31', 'the last minute of the year'],
  ['2026-03-01T00:05:00', '2026-03-01', '2026-03-31', 'the first day of March'],
  ['2026-02-28T12:00:00', '2026-02-01', '2026-02-28', 'the last day of February'],
  ['2026-06-15T10:00:00', '2026-06-01', '2026-06-30', 'a day in the middle of a 30-day month']
];

(async () => {
  await new Promise(r => server.listen(PORT, r));

  LANG = 'en';
  for (const [iso, from, to, label] of CASES) {
    FIXED = iso;
    const v = await view();
    ok('English: ' + label + ' shows that whole month',
       v.from === from && v.to === to, JSON.stringify([v.from, v.to]) + ' wanted ' + from + '..' + to);
  }

  /* the same month, written in the page's own numerals */
  FIXED = '2026-01-01T00:30:00';
  LANG = 'ar';
  const ar = await view();
  ok('Arabic: the month is the same', ar.from === '2026-01-01' && ar.to === '2026-01-31', JSON.stringify([ar.from, ar.to]));
  ok('Arabic: the written date under the field is in Arabic numerals',
     (ar.faces || []).some(f => f.indexOf('٠١/٠١/٢٠٢٦') > -1), JSON.stringify(ar.faces));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
