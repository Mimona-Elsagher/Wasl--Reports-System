/* The deduction she adds from the teacher's accounting page: the pill, the fields, and the line
   it leaves on the month. Loaded as administration and as the teacher himself.
   node test/deduction-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8289;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let ROLE = 'admin';
let DED = null;          /* what the page sends, as the sheet would keep it */
let SETTLED = [];
let POSTED = null;

function row() {
  return { teacher: 'Menna Nour', paid: 1, paid_minutes: 60, amount: 100 - (DED ? DED.amount : 0),
    done: 1, absent: 2, apologized: 1, waiting: 0, unpaid_done: 1, trial: 0, no_rate: 0,
    arabic: 2, english: 0, needs_two_rates: false, absent_teacher: 2, apologized_teacher: 1,
    teacher_absent: 1, teacher_apology: 0, late_report: 0, late_deduction: 0,
    deductions_manual: DED ? DED.amount : 0, deductions_reason: DED ? DED.reason : '' };
}

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var box = document.getElementById('lines');
    if (!box || !box.textContent.trim().length) {
      if (tries++ > 240) { document.body.setAttribute('data-view', JSON.stringify({ text: '' })); return; }
      return setTimeout(again, 50);
    }
    var out = { text: document.body.innerText.replace(/\\s+/g, ' ') };
    var pill = box.querySelector('[data-ded]');
    out.hasPill = !!pill;
    out.hasPay = !!box.querySelector('[data-pay]');
    if (!pill) { document.body.setAttribute('data-view', JSON.stringify(out)); return; }
    pill.click();
    var amt = box.querySelector('.ded-amt'), why = box.querySelector('.ded-why');
    out.opened = !!(amt && why);
    if (!out.opened) { document.body.setAttribute('data-view', JSON.stringify(out)); return; }
    /* an empty reason must not save */
    amt.value = '20';
    box.querySelector('.ded-save').click();
    out.emptyReason = (document.getElementById('msg') || {}).textContent || '';
    why.value = 'خطأ في الموعد';
    box.querySelector('.ded-save').click();
    setTimeout(function () {
      out.after = document.body.innerText.replace(/\\s+/g, ' ');
      out.msg = (document.getElementById('msg') || {}).textContent || '';
      document.body.setAttribute('data-view', JSON.stringify(out));
    }, 1200);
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
        return send({ ok: true, version: 74, from: body.from, to: body.to, teachers: [row()],
                      total: { paid: 1, paid_minutes: 60, amount: 100 - (DED ? DED.amount : 0),
                               teacher_absent: 1, teacher_apology: 0, deductions_manual: DED ? DED.amount : 0 } });
      }
      if (body.action === 'teacherPeople') return send({ ok: true, version: 74, people: [{ name: 'Menna Nour' }] });
      if (body.action === 'deductionSet') {
        POSTED = body;
        if (!body.reason) return send(res, { ok: false, error: 'missing reason' });
        DED = { amount: Number(body.amount), reason: body.reason, date: body.date };
        return send({ ok: true, version: 74, deductions: [DED] });
      }
      return send({ ok: true, version: 74 });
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
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view() {
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=16000', '--dump-dom', 'http://127.0.0.1:' + PORT + '/money.html'],
      { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
        const m = String(so || '').match(/data-view="([^"]*)"/);
        let out = {};
        try { out = JSON.parse((m ? m[1] : '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) {}
        resolve(out);
      });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  ROLE = 'admin'; DED = null; POSTED = null; SETTLED = [];
  let v = await view();
  ok('administration has a deduction pill on the teacher', v.hasPill === true, String(v.hasPill));
  ok('and no settle pill here any more: it lives on the receipt page', v.hasPay === false, String(v.hasPay));
  ok('it opens an amount and a reason in place', v.opened === true);
  ok('a reason is required before it saves', /السبب/.test(v.emptyReason || ''), v.emptyReason);
  ok('it saves with the amount and the reason she typed',
     !!POSTED && POSTED.amount === '20' && POSTED.reason === 'خطأ في الموعد', JSON.stringify(POSTED));
  ok('the deduction lands inside the month she was reading',
     !!POSTED && /^2026-12-\d\d$/.test(String(POSTED.date || '')), String(POSTED && POSTED.date));
  ok('and the line shows on the month, with its reason',
     /خصم/.test(v.after || '') && /−20\.00/.test((v.after || '').replace(/\s+/g, ' ')) && /خطأ في الموعد/.test(v.after || ''),
     (v.after || '').slice(0, 260));

  ROLE = 'teacher'; DED = { amount: 20, reason: 'خطأ في الموعد', date: '2026-12-10' }; POSTED = null;
  v = await view();
  ok('the teacher has no deduction pill', v.hasPill === false, String(v.hasPill));
  ok('the teacher has no settle pill either', v.hasPay === false, String(v.hasPay));
  ok('he still sees the amount taken off his pay', /خصم/.test(v.text || '') && /−20\.00/.test((v.text || '').replace(/\s+/g, ' ')), (v.text || '').slice(0, 260));
  ok('but not the reason she wrote', !/خطأ في الموعد/.test(v.text || ''), (v.text || '').slice(0, 260));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
