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

const BASE_FEES = [
  { student: 'Haroun Alqirsh', monthly_usd: 40, from_date: '2026-12-01' }
];
let FEES = BASE_FEES.slice();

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
  out.feeRows = [].slice.call(document.querySelectorAll('#lines .mrow')).map(function (b) {
    return b.innerText.replace(/\\s+/g, ' ').trim();
  });
  /* choosing one student narrows the list and the total with it */
  if (sel) {
    sel.value = 'Salem KSA';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    out.one = [].slice.call(document.querySelectorAll('#lines .scard')).map(function (b) { return b.innerText.replace(/\\s+/g, ' ').trim(); });
    out.oneTotal = (document.getElementById('total-count') || {}).textContent;
    sel.value = '';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  /* she changes one amount in place and it saves */
  var btn = [].slice.call(document.querySelectorAll('#lines [data-fee]')).filter(function (b) {
    return /Salem/.test(b.getAttribute('data-fee'));
  })[0];
  if (btn) {
    btn.click();
    var box = document.getElementById('fee-box');
    out.editOpened = !!box;
    if (box) { box.value = '25'; document.getElementById('fee-save').click(); }
  }
  setTimeout(function () {
    out.afterRows = [].slice.call(document.querySelectorAll('#lines .mrow')).map(function (b) {
      return b.innerText.replace(/\\s+/g, ' ').trim();
    });
    out.msg = (document.getElementById('msg') || {}).textContent;
    document.body.setAttribute('data-view', JSON.stringify(out));
  }, 1200);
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
      if (p.action === 'feeList') return send(res, { ok: true, version: 70, fees: FEES });
      if (p.action === 'feeSet') {
        /* only a real amount, with the role the page holds, is accepted */
        const good = p.student && String(p.monthly_usd).trim() !== '' && p.__role === 'admin';
        if (!good) return send(res, { ok: false, error: 'not-admin' });
        FEES.push({ student: p.student, monthly_usd: Number(p.monthly_usd), from_date: p.from_date });
        return send(res, { ok: true, version: 70, fees: FEES });
      }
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
  FEES = BASE_FEES.slice();   /* each run starts from the same sheet */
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
  ok('the amount she set sits beside the name', /Monthly: 40 \$/.test((v.feeRows || [])[0] || ''), JSON.stringify(v.feeRows));
  ok('a student with no amount says so plainly', /Monthly: not set/.test((v.feeRows || [])[1] || ''), JSON.stringify(v.feeRows));
  ok('the amount opens a field in place', v.editOpened === true);
  ok('the new amount saves and shows at once', /Monthly: 25 \$/.test((v.afterRows || [])[1] || ''), JSON.stringify(v.afterRows));
  ok('choosing one student narrows the list', (v.one || []).length === 1 && /Salem KSA/.test((v.one || [])[0] || ''), JSON.stringify(v.one));
  ok('and the total follows what is shown', v.oneTotal === '1', String(v.oneTotal));

  v = await view('ar');
  ok('Arabic: the list reads كل الطلاب first', /كل الطلاب/.test((v.options || [])[0] || ''), JSON.stringify(v.options));
  ok('Arabic: the total is حصة', /حصة/.test(v.sub || ''), v.sub);
  ok('Arabic: the amount reads الشهري', /الشهري: 40 \$/.test((v.feeRows || [])[0] || ''), JSON.stringify(v.feeRows));
  ok('Arabic: no amount set reads غير محدد', /غير محدد/.test((v.feeRows || [])[1] || ''), JSON.stringify(v.feeRows));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
