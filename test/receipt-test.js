/* The receipt page: one month, one person, and the two different receipts.
   node test/receipt-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8277;
let LANG = 'en';

const PEOPLE = [
  { name: 'Menna Nour', role: 'teacher', teaches: true },
  { name: 'Haroun Alqirsh', role: 'student' },
  { name: 'Mimona Elsagher', role: 'admin' }
];
const RECEIPTS = {
  'teacher|Menna Nour': { ok: true, version: 73, who: 'teacher', name: 'Menna Nour', month: '2026-12',
    from: '2026-12-01', to: '2026-12-31', amount: 320.5, deductions: 12.5, late_report: 2,
    lessons: 9, done: 7, paid: 8, absent: 1, apologies: 1, teacher_apologies: 1, teacher_absent: 0,
    no_rate: 0, needs_two_rates: false },
  'student|Haroun Alqirsh': { ok: true, version: 73, who: 'student', name: 'Haroun Alqirsh', month: '2026-12',
    from: '2026-12-01', to: '2026-12-31', amount: 40, since: '2026-12-31', due_date: '2026-12-31' }
};

const PROBE = `<script>setTimeout(function(){
  var out = {};
  function txt() { return (document.getElementById('paper') || {}).innerText || ''; }
  function msg() { return (document.getElementById('msg') || {}).textContent || ''; }
  document.getElementById('f-month').value = '2026-12';
  document.getElementById('f-who').value = 'teacher';
  document.getElementById('f-who').dispatchEvent(new Event('change', { bubbles: true }));
  out.teacherNames = [].slice.call(document.getElementById('f-name').options).map(function (o) { return o.value; });
  document.getElementById('f-show').click();
  setTimeout(function () {
    out.teacher = txt().replace(/\\s+/g, ' ').trim();
    out.hiddenAfterTeacher = document.getElementById('paper').hidden;
    document.getElementById('f-who').value = 'student';
    document.getElementById('f-who').dispatchEvent(new Event('change', { bubbles: true }));
    out.studentNames = [].slice.call(document.getElementById('f-name').options).map(function (o) { return o.value; });
    out.hiddenOnSwitch = document.getElementById('paper').hidden;
    document.getElementById('f-show').click();
    setTimeout(function () {
      out.student = txt().replace(/\\s+/g, ' ').trim();
      out.msg = msg();
      document.body.setAttribute('data-view', JSON.stringify(out));
    }, 900);
  }, 900);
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
      if (p.action === 'peopleList') return send(res, { ok: true, version: 73, people: PEOPLE });
      if (p.action === 'receipt') {
        const hit = RECEIPTS[p.who + '|' + p.name];
        if (!hit) return send(res, { ok: false, error: 'no such student' });
        if (p.month !== '2026-12') return send(res, { ok: false, error: 'missing month' });
        return send(res, hit);
      }
      return send(res, { ok: true, version: 73 });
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
  if (u.pathname === '/receipt.html') {
    const h = fs.readFileSync(path.join(ROOT, 'receipt.html'), 'utf8').replace('</body>', PROBE);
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
      '--window-size=390,1200', '--virtual-time-budget=16000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/receipt.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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
  ok('the teacher list holds teachers only', JSON.stringify(v.teacherNames) === JSON.stringify(['Menna Nour']), JSON.stringify(v.teacherNames));
  ok('the student list holds students only', JSON.stringify(v.studentNames) === JSON.stringify(['Haroun Alqirsh']), JSON.stringify(v.studentNames));
  ok('the teacher receipt names the person and the month', /Menna Nour/.test(v.teacher || '') && /December 2026/.test(v.teacher || ''), (v.teacher || '').slice(0, 160));
  ok('it carries the pay', /320\.5 \$/.test(v.teacher || ''), (v.teacher || '').slice(0, 200));
  ok('the late-report cut is named on its own line', /Late report cut/.test(v.teacher || '') && /12\.5 \$/.test(v.teacher || ''), (v.teacher || '').slice(0, 260));
  ok('it carries the lesson count, the student absences and the apologies',
     /Lessons/.test(v.teacher || '') && /Missed by the student/.test(v.teacher || '') && /Student apologies/.test(v.teacher || ''), (v.teacher || '').slice(0, 300));
  ok('the student receipt is the payment only', /40 \$/.test(v.student || '') && /The payment/.test(v.student || ''), (v.student || '').slice(0, 200));
  ok('and carries no attendance counts at all',
     !/Lessons/.test(v.student || '') && !/apologies/i.test(v.student || '') && !/Missed/.test(v.student || ''), (v.student || '').slice(0, 200));
  ok('switching who clears the old receipt', v.hiddenOnSwitch === true);

  v = await view('ar');
  ok('Arabic: the receipt is إيصال', /إيصال/.test(v.teacher || ''), (v.teacher || '').slice(0, 120));
  ok('Arabic: the pay reads المبلغ', /المبلغ/.test(v.teacher || '') && /320\.5 \$/.test(v.teacher || ''), (v.teacher || '').slice(0, 200));
  ok('Arabic: the cut reads خصم التقارير المتأخرة', /خصم التقارير المتأخرة/.test(v.teacher || ''), (v.teacher || '').slice(0, 260));
  ok('Arabic: the student receipt reads الدفعة with no counts',
     /الدفعة/.test(v.student || '') && !/الحصص/.test(v.student || ''), (v.student || '').slice(0, 200));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
