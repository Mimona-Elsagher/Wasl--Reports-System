/* Who may see the "recorded by the teacher" split: administration only.
   The same money page, loaded once as a teacher and once as administration, in real Chrome.
   node test/money-view-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8112;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const ROW = { teacher: 'Menna Nour', paid: 1, paid_minutes: 60, amount: 100, done: 1, absent: 2, apologized: 1,
  waiting: 0, unpaid_done: 1, trial: 0, no_rate: 0, arabic: 2, english: 0, needs_two_rates: false,
  absent_teacher: 2, apologized_teacher: 1, teacher_absent: 1, teacher_apology: 0 };

let ROLE = 'teacher';

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var box = document.getElementById('lines');
    if (box && box.textContent.trim().length) {
      document.body.setAttribute('data-view', JSON.stringify({
        text: document.body.innerText.replace(/\\s+/g, ' ')
      }));
      return;
    }
    if (tries++ > 200) { document.body.setAttribute('data-view', JSON.stringify({ text: '' })); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'earnings') {
        return send({ ok: true, version: 55, from: body.from, to: body.to, teachers: [ROW],
                      total: { paid: 1, paid_minutes: 60, amount: 100, teacher_absent: 1, teacher_apology: 0 } });
      }
      if (body.action === 'teacherPeople') return send({ ok: true, version: 55, people: [{ name: 'Menna Nour' }] });
      return send({ ok: true, version: 55 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"'
      + (ROLE === 'admin' ? 'Mimona Elsagher' : 'Menna Nour') + '"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "ar";},toggle:function(){}};'
      + 'document.documentElement.lang="ar";document.documentElement.dir="rtl";');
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
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=9000', '--dump-dom', 'http://127.0.0.1:' + PORT + '/money.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out.text || '');
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  ROLE = 'teacher';
  const teacherText = await view();
  ok('the teacher sees his money', /Menna Nour/.test(teacherText) && /100/.test(teacherText), teacherText.slice(0, 90));
  ok('and no line saying who recorded a status',
     !/سجّلها المعلم/.test(teacherText) && !/recorded by the teacher/.test(teacherText),
     teacherText.slice(0, 160));
  ok('the counts themselves are still there',
     /غياب/.test(teacherText) && /اعتذار/.test(teacherText) && /غياب من المعلم/.test(teacherText), '');

  ROLE = 'admin';
  const adminText = await view();
  ok('administration sees the same money', /Menna Nour/.test(adminText) && /100/.test(adminText), adminText.slice(0, 90));
  ok('and the recorded-by split with it', /سجّلها المعلم/.test(adminText), adminText.slice(0, 200));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
