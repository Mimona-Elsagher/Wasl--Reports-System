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
  ok: true, version: 33, from: plus(-30), to: plus(0),
  teachers: [
    { teacher: 'Menna Nour', paid: 6, paid_minutes: 360, amount: 600, done: 5, absent: 1, apologized: 2, waiting: 3, unpaid_done: 1, trial: 1, no_rate: 0 },
    { teacher: 'Aziza Elnelly', paid: 4, paid_minutes: 240, amount: 320, done: 4, absent: 0, apologized: 1, waiting: 2, unpaid_done: 0, trial: 0, no_rate: 0 }
  ],
  total: { paid: 10, paid_minutes: 600, amount: 920 },
  rates: [
    { teacher: 'Menna Nour', rate: 100, from_date: '2026-01-01', created_at: '', created_by: 'Mimona Elsagher' },
    { teacher: 'Menna Nour', rate: 120, from_date: '2026-12-01', created_at: '', created_by: 'Mimona Elsagher' },
    { teacher: 'Aziza Elnelly', rate: 80, from_date: '2026-06-01', created_at: '', created_by: 'Mimona Elsagher' }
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

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const shots = [];
  shots.push(await shoot('/supervision.html?who=supervision', '/downloads/pages-supervision.png', 390, 1200));
  shots.push(await shoot('/teacher-log.html?who=teacher', '/downloads/pages-teacher-log.png', 390, 1300));
  shots.push(await shoot('/money.html?who=admin', '/downloads/pages-money-admin.png', 390, 1400));
  shots.push(await shoot('/money.html?who=teacher', '/downloads/pages-money-teacher.png', 390, 1000));
  shots.push(await shoot('/hub.html?who=student', '/downloads/pages-hub-student.png', 390, 1400));
  console.log('shots: ' + shots.map(s => s.shot).join(' '));
  shots.forEach(s => { if (s.err) console.log('error ' + s.shot + ': ' + s.err); });
  server.close();
})();
