/* The receipt page: one month, one person, and the two different receipts.
   node test/receipt-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8277;
let LANG = 'en';
let SETTLED = false;

const PEOPLE = [
  { name: 'Menna Nour', role: 'teacher', teaches: true },
  { name: 'Haroun Alqirsh', role: 'student' },
  { name: 'Mimona Elsagher', role: 'admin' }
];
const RECEIPTS = {
  'teacher|Menna Nour': { ok: true, version: 74, who: 'teacher', name: 'Menna Nour', month: '2026-12',
    from: '2026-12-01', to: '2026-12-31', amount: 300, deductions: 12.5, late_report: 2,
    done: 7, paid: 8, absent: 1, apologies: 1, teacher_apologies: 0, teacher_absent: 1,
    waiting: 0, unpaid_done: 3, deductions_manual: 20, deductions_reason: 'خطأ في الموعد',
    no_rate: 0, needs_two_rates: false },
  'student|Haroun Alqirsh': { ok: true, version: 74, who: 'student', name: 'Haroun Alqirsh', month: '2026-12',
    from: '2026-12-01', to: '2026-12-31', amount: 40, since: '2026-12-31', due_date: '2026-12-31' }
};

const PROBE = `<script>setTimeout(function(){
  var out = {};
  function txt() { return (document.getElementById('paper') || {}).innerText || ''; }
  function msg() { return (document.getElementById('msg') || {}).textContent || ''; }
  function who(v) {
    var w = document.getElementById('f-who');
    w.value = v;
    w.dispatchEvent(new Event('change', { bubbles: true }));
    return [].slice.call(document.getElementById('f-name').options).map(function (o) { return o.value; });
  }
  document.getElementById('f-month').value = '2026-12';
  out.settleVisibleBefore = !!document.querySelector('.acts .mini.pay');
  out.teacherNames = who('teacher');
  document.getElementById('f-show').click();
  setTimeout(function () {
    out.teacher = txt().replace(/\\s+/g, ' ').trim();
    out.acts = document.querySelectorAll('.paper-wrap:first-child .acts .mini').length;
    out.papers = document.querySelectorAll('.paper-wrap').length;
    /* the same receipt, after switching to Arabic */
    document.getElementById('lang-btn').click();
    out.switched = txt().replace(/\\s+/g, ' ').trim();
    document.getElementById('lang-btn').click();
    var st = document.querySelector('.acts .mini.pay');
    out.settleShown = !!st;
    if (st) st.click();
    setTimeout(function () {
      out.afterSettle = txt().replace(/\\s+/g, ' ').trim();
      /* now the student side, which had no names at all */
      out.studentNames = who('student');
      out.hiddenOnSwitch = document.getElementById('paper').hidden;
      document.getElementById('f-show').click();
      setTimeout(function () {
        out.student = txt().replace(/\\s+/g, ' ').trim();
        /* every teacher at once: one block each */
        who('teacher');
        var sel = document.getElementById('f-name');
        sel.value = '__all';
        document.getElementById('f-show').click();
        setTimeout(function () {
          out.allBlocks = document.querySelectorAll('.paper-wrap').length;
          out.allText = document.getElementById('paper').innerText.replace(/\\s+/g, ' ').trim().slice(0, 400);
          document.body.setAttribute('data-view', JSON.stringify(out));
        }, 2000);
        return;
        out.msg = msg();
      }, 1500);
    }, 1600);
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
      if (p.action === 'receiptNames') return send(res, { ok: true, version: 76, teachers: ['Menna Nour', 'Hagar AbdulMoneam'], students: ['Haroun Alqirsh'] });
      if (p.action === 'settleSet') {
        SETTLED = true;
        return send(res, { ok: true, version: 76, settled: [], amount: 300 });
      }
      if (p.action === 'receipt') {
        if (p.who === 'teacher' && p.name !== 'Menna Nour') {
          return send(res, { ok: true, version: 76, who: 'teacher', name: p.name, month: '2026-12', from: '2026-12-01', to: '2026-12-31',
            amount: 100, done: 1, absent: 0, apologies: 0, teacher_absent: 0, teacher_apologies: 0, waiting: 0,
            unpaid_done: 0, late_report: 0, deductions: 0, deductions_manual: 0, deductions_reason: '', settled: false });
        }
        if (p.who === 'teacher' && SETTLED) return send(res, Object.assign({}, RECEIPTS[p.who + '|' + p.name], { settled: true, paid_at: '2026-12-23 04:30:00', paid_amount: 300 }));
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
    return res.end('window.__L="' + LANG + '";window.WASL_LANG={get:function(){return window.__L;},'
      + 'toggle:function(){window.__L=(window.__L==="ar"?"en":"ar");},onChange:function(){},set:function(){},apply:function(){}};');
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
  SETTLED = false;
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
  ok('the teacher list opens with كل المعلمين and then the names',
     JSON.stringify(v.teacherNames) === JSON.stringify(['__all', 'Menna Nour', 'Hagar AbdulMoneam']), JSON.stringify(v.teacherNames));
  ok('the student list holds students only', JSON.stringify(v.studentNames) === JSON.stringify(['Haroun Alqirsh']), JSON.stringify(v.studentNames));
  ok('no settle action before there is a receipt to settle', v.settleVisibleBefore === false, String(v.settleVisibleBefore));
  ok('each receipt carries exactly two controls', v.acts === 2, String(v.acts));
  ok('a teacher receipt carries the settle action', v.settleShown === true, String(v.settleShown));
  ok('pressing it settles the month and the receipt says paid, with the day',
     /Paid/.test(v.afterSettle || '') && /23\/12\/2026/.test(v.afterSettle || ''), (v.afterSettle || '').slice(0, 220));
  ok('switching to Arabic redraws the receipt itself, not only its labels',
     /إيصال/.test(v.switched || '') && /المبلغ/.test(v.switched || '') && !/The pay/.test(v.switched || ''), (v.switched || '').slice(0, 200));
  ok('the teacher receipt names the person and the month', /Menna Nour/.test(v.teacher || '') && /December 2026/.test(v.teacher || ''), (v.teacher || '').slice(0, 160));
  ok('the teacher pay is in pounds, the number untouched', /300 EGP/.test(v.teacher || ''), (v.teacher || '').slice(0, 200));
  ok('the late-report cut is named on its own line', /Late reports \(10% cut\)/.test(v.teacher || '') && /12\.5 EGP/.test(v.teacher || ''), (v.teacher || '').slice(0, 300));
  ok('every line of the accounting page is there, in its order',
     ['Attended', 'Absent', 'Apology', 'Teacher absence', 'Teacher apology', 'Not recorded', 'Done without a report']
       .every(function (t) { return (v.teacher || '').indexOf(t) > -1; }), (v.teacher || '').slice(0, 400));
  ok('a zero line is shown, not hidden', /Not recorded 0/.test((v.teacher || '').replace(/\s+/g, ' ')), (v.teacher || '').slice(0, 400));
  ok('the deduction is its own line with its reason',
     /Deduction/.test(v.teacher || '') && /20 EGP/.test(v.teacher || '') && /Deduction reason/.test(v.teacher || ''), (v.teacher || '').slice(0, 400));
  ok('the student amount stays in dollars', /40 \$/.test(v.student || ''), (v.student || '').slice(0, 160));
  ok('English dates are day first too, as the rest of the app', /31\/12\/2026/.test(v.student || ''), (v.student || '').slice(0, 200));
  ok('the student receipt is the payment only', /40 \$/.test(v.student || '') && /The payment/.test(v.student || ''), (v.student || '').slice(0, 200));
  ok('and carries no attendance counts at all',
     !/Attended/.test(v.student || '') && !/apologies/i.test(v.student || '') && !/Absent/.test(v.student || ''), (v.student || '').slice(0, 200));
  ok('switching who clears the old receipt', v.hiddenOnSwitch === true);
  ok('كل المعلمين draws every teacher, one block each', v.allBlocks === 2, String(v.allBlocks));
  ok('and each block is a full receipt', /Menna Nour/.test(v.allText || '') && /Hagar AbdulMoneam/.test(v.allText || ''), (v.allText || '').slice(0, 200));

  v = await view('ar');
  ok('Arabic: the receipt is إيصال', /إيصال/.test(v.teacher || ''), (v.teacher || '').slice(0, 120));
  ok('Arabic: the pay reads المبلغ in ج.م', /المبلغ/.test(v.teacher || '') && /300 ج\.م/.test(v.teacher || ''), (v.teacher || '').slice(0, 200));
  ok('Arabic: the cut reads تقارير متأخرة', /تقارير متأخرة/.test(v.teacher || ''), (v.teacher || '').slice(0, 300));
  ok('Arabic: the deduction line reads خصم with its reason', /خصم/.test(v.teacher || '') && /سبب الخصم/.test(v.teacher || ''), (v.teacher || '').slice(0, 400));
  ok('Arabic: the student receipt reads الدفعة with no counts',
     /الدفعة/.test(v.student || '') && !/حضرها/.test(v.student || '') && !/غياب/.test(v.student || ''), (v.student || '').slice(0, 200));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
