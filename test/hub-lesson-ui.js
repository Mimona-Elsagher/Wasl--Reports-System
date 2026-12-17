/* The hub with today's lessons on top, and the lessons card on the schedules page.
   node test/hub-lesson-ui.js  -> screenshots in /downloads/hub-*.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8097;

const today = (() => { const d = new Date(); const two = n => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); })();

function plus(n) { const d = new Date(); d.setDate(d.getDate() + n); const two = x => (x < 10 ? '0' : '') + x; return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }

const LESSONS = [
  { lesson_id: 'L1', schedule_id: 'S1', date: today, time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', marked_at: '', marked_by: '', has_report: false },
  { lesson_id: 'L2', schedule_id: 'S1', date: today, time: '18:30', length: 45, teacher: 'Menna Nour', student: 'Malak Ibrahim', status: 'absent', marked_at: '2026-12-17 18:40:00', marked_by: 'Menna Nour', has_report: false },
  { lesson_id: 'L3', schedule_id: 'S1', date: plus(30), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', marked_at: '', marked_by: '', has_report: false },
  { lesson_id: 'L4', schedule_id: 'S1', date: plus(55), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Malak Ibrahim', status: '', marked_at: '', marked_by: '', has_report: false },
  { lesson_id: 'L5', schedule_id: 'S1', date: plus(240), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', marked_at: '', marked_by: '', has_report: false, on_schedule: true },
  { lesson_id: 'L6', schedule_id: 'S1', date: plus(6), time: '12:00', length: 45, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done', marked_at: '2026-12-17 12:10:00', marked_by: 'Menna Nour', has_report: true, on_schedule: false },
  { lesson_id: 'L7', schedule_id: '', date: today, time: '10:00', length: 45, teacher: 'Menna Nour', student: 'Malak Ibrahim', status: '', marked_at: '', marked_by: '', has_report: false, trial: true, on_schedule: false }
];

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
      if (action === 'lessonList') return send({ ok: true, version: 32, lessons: LESSONS });
      if (action === 'lessonMark') return send({ ok: true, version: 32, lesson_id: body.lesson_id });
      if (action === 'scheduleList') return send({ ok: true, version: 32, schedules: [{
        schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0,3',
        time: '16:00', length: 60, start_date: plus(-30), end_date: plus(300),
        period: 'weekly', state: 'active'
      }] });
      if (action === 'teacherPeople') return send({ ok: true, version: 32, people: [{ name: 'Menna Nour' }] });
      if (action === 'list') return send({ ok: true, version: 32, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      if (action === 'myStudents') return send({ ok: true, version: 32, students: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      return send({ ok: true, version: 32, lessons: LESSONS });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const sess = u.searchParams.get('who') === 'admin'
    ? { role: 'admin', name: 'Mimona Elsagher', pass: 'p', token: 'tok-admin', exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 }
    : { role: 'teacher', name: 'Menna Nour', pass: 'p', token: 'tok-teach', exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 };
  let seed = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(sess)) + ');localStorage.setItem("wasl_lang_v1","ar");}catch(e){}</script>\n';
  if (u.searchParams.get('act') === 'trial') {
    seed += '<script>setTimeout(function(){ var b=document.getElementById("tab-trial"); if(b) b.click(); }, 1500);</script>\n';
  }
  body = body.replace('<head>', '<head>' + seed);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function shoot(url, shot, width, height) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=' + (width || 390) + ',' + (height || 1000), '--screenshot=' + shot,
      '--virtual-time-budget=9000', 'http://127.0.0.1:' + PORT + url];
    execFile('/usr/bin/google-chrome', args, { timeout: 60000 }, err => {
      setTimeout(() => resolve({ shot, err: err ? String(err.message || err).slice(0, 200) : '' }), 300);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const a = await shoot('/hub.html?who=teacher', '/downloads/hub-teacher.png', 390);
  const b = await shoot('/schedules.html?who=admin', '/downloads/hub-lessons-admin.png', 390, 2000);
  const c = await shoot('/schedules.html?who=admin&act=trial', '/downloads/hub-trial-form.png', 390, 900);
  console.log('shots: ' + a.shot + ' ' + b.shot + ' ' + c.shot);
  if (a.err) console.log('hub error: ' + a.err);
  if (b.err) console.log('schedules error: ' + b.err);
  server.close();
})();
