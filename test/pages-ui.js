/* The new screens: the supervision list, the teacher's log, the money page, the student hub.
   node test/pages-ui.js  -> screenshots in /downloads/pages-*.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8096;

const two = n => (n < 10 ? '0' : '') + n;
const dk = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return dk(d); };

const LESSONS = [
  { lesson_id: 'L1', schedule_id: 'S1', date: plus(0), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', marked_at: '', marked_by: '', has_report: false, on_schedule: true },
  { lesson_id: 'L2', schedule_id: 'S1', date: plus(0), time: '18:30', length: 45, teacher: 'Aziza Elnelly', student: 'Malak Ibrahim', status: 'absent', marked_at: '', marked_by: 'Aziza Elnelly', has_report: false, on_schedule: true },
  { lesson_id: 'L3', schedule_id: 'S1', date: plus(-3), time: '17:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done', marked_at: '', marked_by: 'Menna Nour', has_report: true, on_schedule: true },
  { lesson_id: 'L4', schedule_id: 'S1', date: plus(4), time: '19:00', length: 45, teacher: 'Menna Nour', student: 'Malak Ibrahim', status: 'apologized', marked_at: '', marked_by: 'Menna Nour', has_report: false, on_schedule: true },
  { lesson_id: 'L5', schedule_id: '', date: plus(2), time: '10:00', length: 45, teacher: 'Menna Nour', student: 'Malak Ibrahim', status: 'done', marked_at: '', marked_by: 'Menna Nour', has_report: true, trial: true, on_schedule: false }
];

/* what the bridge sends a supervision token: no status, no report */
const SUP_LESSONS = LESSONS.map(l => {
  const c = Object.assign({}, l);
  delete c.status; delete c.marked_at; delete c.marked_by; delete c.has_report; delete c.edited_at; delete c.edited_by;
  return c;
});

const EARNINGS_ADMIN = {
  ok: true, version: 36, from: plus(-30), to: plus(0),
  teachers: [
    { teacher: 'Menna Nour', paid: 2, paid_minutes: 120, amount: 220, done: 1, absent: 1, apologized: 0, waiting: 0,
      unpaid_done: 0, trial: 0, no_rate: 0, arabic: 1, english: 1, needs_two_rates: false },
    { teacher: 'Aziza Elnelly', paid: 2, paid_minutes: 120, amount: 180, done: 0, absent: 2, apologized: 0, waiting: 0,
      unpaid_done: 0, trial: 0, no_rate: 0, arabic: 1, english: 1, needs_two_rates: true }
  ],
  total: { paid: 4, paid_minutes: 240, amount: 400 },
  rates: [
    { teacher: 'Menna Nour', lang: 'ar', rate: 100, from_date: '2026-01-01', created_at: '', created_by: 'Mimona Elsagher' },
    { teacher: 'Menna Nour', lang: 'en', rate: 120, from_date: '2026-01-01', created_at: '', created_by: 'Mimona Elsagher' },
    { teacher: 'Aziza Elnelly', lang: 'ar', rate: 90, from_date: '2026-06-01', created_at: '', created_by: 'Mimona Elsagher' }
  ]
};

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
    return;
  }
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      const action = body.action || u.searchParams.get('action') || '';
      const who = u.searchParams.get('who') || 'admin';
      if (action === 'lessonList') return send({ ok: true, version: 33, lessons: who === 'supervision' ? SUP_LESSONS : LESSONS });
      if (action === 'teacherPeople') return send({ ok: true, version: 33, people: [{ name: 'Menna Nour' }, { name: 'Aziza Elnelly' }, { name: 'Hagar AbdulMoneam' }] });
      if (action === 'list') return send({ ok: true, version: 33, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      if (action === 'earnings') return send(EARNINGS_ADMIN);
      if (action === 'rateList') return send({ ok: true, version: 33, rates: EARNINGS_ADMIN.rates });
      if (action === 'scheduleList') return send({ ok: true, version: 33, schedules: [] });
      return send({ ok: true, version: 33, lessons: LESSONS });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const who = u.searchParams.get('who') || 'admin';
  if (u.searchParams.get('act') === 'money') {
    body = body.replace('</body>', `<script>setTimeout(function(){
      var lines = [].slice.call(document.querySelectorAll('#lines .line')).map(function (e) { return e.textContent.replace(/\s+/g,' ').trim(); });
      var flags = [].slice.call(document.querySelectorAll('#lines .flag')).map(function (e) { return e.textContent.trim(); });
      var rates = [].slice.call(document.querySelectorAll('#rates .rate')).map(function (e) { return e.textContent.replace(/\s+/g,' ').trim(); });
      var d = document.createElement('div');
      d.id = 'probe';
      d.textContent = JSON.stringify({ total: (document.getElementById('total-amount')||{}).textContent,
        sub: (document.getElementById('total-sub')||{}).textContent, lines: lines, flags: flags, rates: rates });
      document.body.appendChild(d);
    }, 2200);</script></body>`);
  }
  const sess = {
    admin: { role: 'admin', name: 'Mimona Elsagher' },
    support: { role: 'support', name: 'Rabab' },
    supervision: { role: 'supervision', name: 'Vis1' },
    teacher: { role: 'teacher', name: 'Menna Nour' },
    student: { role: 'student', name: 'Haroun Alqirsh' }
  }[who] || { role: 'admin', name: 'Mimona Elsagher' };
  const full = Object.assign({ pass: 'p', token: 'tok-' + who, exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 }, sess);
  const seed = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(full)) + ');localStorage.setItem("wasl_lang_v1","ar");}catch(e){}</script>\n';
  body = body.replace('<head>', '<head>' + seed);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function shoot(url, shot, width, height) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=' + (width || 390) + ',' + (height || 1100), '--screenshot=' + shot,
      '--virtual-time-budget=9000', 'http://127.0.0.1:' + PORT + url];
    execFile('/usr/bin/google-chrome', args, { timeout: 60000 }, err => {
      setTimeout(() => resolve({ shot, err: err ? String(err.message || err).slice(0, 200) : '' }), 300);
    });
  });
}

function dump(url) {
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom',
      '--virtual-time-budget=12000', 'http://127.0.0.1:' + PORT + url], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      let parsed = null;
      if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch (e) { parsed = { err: String(e) }; } }
      resolve(parsed);
    });
  });
}

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const cash = await dump('/money.html?who=admin&act=money');
  console.log('money page: ' + JSON.stringify(cash));
  ok('the overall total is the sum of the two rates', !!cash && cash.total === '400.00', cash && cash.total);
  ok('each teacher line shows the amount and the languages',
     !!cash && cash.lines.length === 2 && cash.lines[0].indexOf('220.00') > -1 && cash.lines[0].indexOf('عربي 1') > -1
     && cash.lines[0].indexOf('إنجليزي 1') > -1, JSON.stringify(cash && cash.lines));
  ok('the teacher with one rate is flagged on the page',
     !!cash && cash.flags.length === 1 && cash.flags[0].indexOf('سعر واحد') > -1, JSON.stringify(cash && cash.flags));
  ok('the rate history shows which language each rate is for',
     !!cash && cash.rates.length === 3 && cash.rates.filter(r => r.indexOf('إنجليزي') > -1).length === 1,
     JSON.stringify(cash && cash.rates));
  const shots = [];
  shots.push(await shoot('/supervision.html?who=supervision', '/downloads/pages-supervision.png', 390, 1200));
  shots.push(await shoot('/teacher-log.html?who=teacher', '/downloads/pages-teacher-log.png', 390, 1300));
  shots.push(await shoot('/money.html?who=admin', '/downloads/pages-money-admin.png', 390, 1400));
  shots.push(await shoot('/money.html?who=teacher', '/downloads/pages-money-teacher.png', 390, 1000));
  shots.push(await shoot('/hub.html?who=student', '/downloads/pages-hub-student.png', 390, 1400));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nmoney checks passed');
  console.log('shots: ' + shots.map(s => s.shot).join(' '));
  shots.forEach(s => { if (s.err) console.log('error ' + s.shot + ': ' + s.err); });
  server.close();
})();
