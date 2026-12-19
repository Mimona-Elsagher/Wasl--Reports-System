/* A money page that cannot load must say why, in the page's language, and must not leave an
   old number or a bare 0 under the message. One failed request is retried once, so a server
   that is briefly busy never reaches her at all.
   node test/money-failure-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8123;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const ROW = { teacher: 'Menna Nour', paid: 1, paid_minutes: 60, amount: 100, done: 1, absent: 0,
  apologized: 0, waiting: 0, unpaid_done: 0, trial: 0, no_rate: 0, arabic: 1, english: 0,
  needs_two_rates: false, teacher_absent: 0, teacher_apology: 0 };

let MODE = 'down';      /* flaky | down | refuse */
let LANG = 'ar';
let calls = 0;          /* how many earnings calls the page made */

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var msg = (document.getElementById('msg') || {}).textContent || '';
    var lines = (document.getElementById('lines') || {}).textContent || '';
    var settled = (msg.trim() && !/جارٍ التحميل|Loading/.test(msg)) || lines.trim();
    if (settled) {
      var mEl = document.getElementById('msg') || {};
      document.body.setAttribute('data-view', JSON.stringify({
        msg: msg.trim(), lines: lines.trim(),
        total: ((document.getElementById('total-amount') || {}).textContent || '').trim(),
        wide: document.documentElement.scrollWidth, msgH: mEl.offsetHeight || 0
      }));
      return;
    }
    if (tries++ > 300) {
      document.body.setAttribute('data-view', JSON.stringify({ msg: '', lines: '', total: '' }));
      return;
    }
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
      if (body.action === 'earnings') {
        calls++;
        if (MODE === 'refuse') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: 'not-admin' }));
        }
        if (MODE === 'down' || (MODE === 'flaky' && calls === 1)) {
          /* what Apps Script sends when the script is busy or over quota: an HTML page */
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end('<!DOCTYPE html><html><body>Service unavailable</body></html>');
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, version: 61, from: body.from, to: body.to,
          teachers: [ROW], total: { paid: 1, paid_minutes: 60, amount: 100 } }));
      }
      if (body.action === 'teacherPeople') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, version: 61, people: [{ name: 'Menna Nour' }] }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, version: 61 }));
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="'
      + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/money.html') {
    const html = fs.readFileSync(path.join(ROOT, 'money.html'), 'utf8').replace('</body>', PROBE);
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
  calls = 0;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/money.html'];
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

  /* one bad answer, then a good one: she never sees a thing */
  MODE = 'flaky'; LANG = 'ar';
  let v = await view();
  ok('a single failed answer is retried, and the money still arrives',
     /100\.00/.test(v.total || '') && /Menna Nour/.test(v.lines || ''), JSON.stringify(v).slice(0, 160));
  console.log('   (success state wide=' + v.wide + ' msgH=' + v.msgH + ')');
  ok('and she is not told about a failure that cured itself',
     !/تعذّر|لم يصل|ردّ الخادم/.test(v.msg || ''), v.msg);
  ok('it took exactly two calls', v.calls === 2, 'calls=' + v.calls);

  /* the server stays down: the message names the cause, in Arabic */
  MODE = 'down'; LANG = 'ar';
  v = await view();
  ok('a server error page is named with its status',
     /صفحة خطأ/.test(v.msg) && /500/.test(v.msg), v.msg);
  ok('and no old number is left under it', !/\d/.test(v.total || ''), 'total=' + JSON.stringify(v.total));
  ok('the retry is tried once, not forever', v.calls === 2, 'calls=' + v.calls);
  /* headless Chrome refuses a window narrower than 500, so the measure is "no wider than the
     page is on its own", not a literal 390 */
  ok('the Arabic message does not push the page sideways',
     (v.wide || 0) <= 501 && (v.msgH || 0) > 0, 'wide=' + v.wide + ' h=' + v.msgH);

  /* the same, in English */
  MODE = 'down'; LANG = 'en';
  v = await view();
  ok('English names the same cause',
     /error page/.test(v.msg) && /500/.test(v.msg) && /Try again/.test(v.msg), v.msg);
  ok('the English message does not push the page sideways either', (v.wide || 0) <= 501, 'wide=' + v.wide);

  /* the bridge refuses: that is not a transient, so it is said at once and not retried */
  MODE = 'refuse'; LANG = 'ar';
  v = await view();
  ok('a refusal is named by what it means', /للإدارة فقط/.test(v.msg), v.msg);
  ok('and a refusal is not retried', v.calls === 1, 'calls=' + v.calls);

  MODE = 'refuse'; LANG = 'en';
  v = await view();
  ok('English names the refusal too', /administration only/.test(v.msg), v.msg);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
