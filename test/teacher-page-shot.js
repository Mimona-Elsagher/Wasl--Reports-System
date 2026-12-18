/* The teacher page as she sees it: real Chrome at 390px, Arabic and English.
   node test/teacher-page-shot.js  -> screenshots in /downloads/teacher-*.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8110;

const HUB = [
  { lesson_id: 'H1', date: '2026-12-18', time: '22:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'H2', date: '2026-12-18', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Salem KSA',
    status: 'apologized', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'H3', date: '2026-12-18', time: '21:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false }
];

const LESSONS = [
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'L2', date: '2026-12-21', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
  { lesson_id: 'L3', date: '2026-12-22', time: '17:00', length: 45, teacher: 'Menna Nour', student: 'Salem KSA',
    status: 'absent', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'L4', date: '2026-12-23', time: '18:00', length: 30, teacher: 'Menna Nour', student: 'Salem KSA',
    status: 'apologized', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'L5', date: '2026-12-24', time: '18:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'teacher-absent', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false }
];

let HUBMODE = false;
let ROLE = 'teacher';
function serve(lang) {
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/exec') {
      let b = '';
      req.on('data', c => { b += c; });
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(b || '{}'); } catch (e) {}
        if (body.action === 'lessonList') return send({ ok: true, version: 55, lessons: (HUBMODE ? HUB : LESSONS) });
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
      const who = ROLE === 'admin' ? 'Mimona Elsagher' : ROLE === 'support' ? 'Rabab' : 'Menna Nour';
      return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"' + who + '"};}};');
    }
    if (u.pathname === '/wasl-lang.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      return res.end('window.WASL_LANG={get:function(){return "' + lang + '";},toggle:function(){}};'
        + 'document.documentElement.lang="' + lang + '";document.documentElement.dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '";');
    }
    const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
    const ext = path.extname(f);
    const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
    res.writeHead(200, { 'Content-Type': type });
    res.end(fs.readFileSync(f));
  });
}

function shot(url, out, height) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,' + (height || 1500), '--virtual-time-budget=8000', '--screenshot=' + out, url];
    execFile('/usr/bin/google-chrome', args, { timeout: 60000, maxBuffer: 20 * 1024 * 1024 }, (err, so, se) => {
      resolve({ out, err: err ? String(err.message || err) : '' });
    });
  });
}

(async () => {
  const out = [];
  for (const lang of ['ar', 'en']) {
    const server = serve(lang);
    await new Promise(r => server.listen(PORT, r));
    out.push(await shot('http://127.0.0.1:' + PORT + '/teacher-log.html', '/downloads/teacher-' + lang + '.png'));
    out.push(await shot('http://127.0.0.1:' + PORT + '/teacher-log.html#bell', '/downloads/teacher-' + lang + '-bell.png'));
    HUBMODE = true;
    ROLE = 'teacher';
    out.push(await shot('http://127.0.0.1:' + PORT + '/hub.html', '/downloads/hub-' + lang + '.png'));
    out.push(await shot('http://127.0.0.1:' + PORT + '/hub.html#menu', '/downloads/hub-' + lang + '-menu.png'));
    HUBMODE = false;
    for (const r of ['admin', 'support']) {
      ROLE = r;
      out.push(await shot('http://127.0.0.1:' + PORT + '/hub.html', '/downloads/hub-' + r + '-' + lang + '.png'));
    }
    ROLE = 'teacher';
    server.close();
  }
  out.forEach(o => console.log((o.err ? 'ERR ' + o.err + ' ' : '') + o.out));
})();
