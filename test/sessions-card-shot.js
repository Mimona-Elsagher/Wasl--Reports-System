/* The sessions card at 390px, Arabic and English: the five statuses inside the card.
   node test/sessions-card-shot.js  -> /downloads/sessions-<lang>.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8114;

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1', time: '19:00', length: 30,
    start_date: '2026-12-18', end_date: '2027-01-31', period: 'weekly', state: 'active' }
];
const LESSONS = [
  { lesson_id: 'L1', schedule_id: 'S1', date: '2026-12-18', time: '19:00', length: 30, teacher: 'Menna Nour',
    student: 'Haroun Alqirsh', status: 'apologized', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'L2', schedule_id: 'S1', date: '2026-12-18', time: '22:00', length: 30, teacher: 'Menna Nour',
    student: 'Haroun Alqirsh', status: '', marked_by: '', marked_role: '', trial: false, has_report: false }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var opt = document.getElementById('opt-list');
    if (opt && !document.body.getAttribute('data-opened')) {
      document.body.setAttribute('data-opened', '1');
      opt.click();
    }
    var from = document.getElementById('q-from'), to = document.getElementById('q-to');
    if (from && to && document.getElementById('q-from').offsetParent !== null) {
      if (!from.value) {
        from.value = '2026-12-01'; to.value = '2026-12-31';
        from.dispatchEvent(new Event('change', { bubbles: true }));
        to.dispatchEvent(new Event('change', { bubbles: true }));
        from.dispatchEvent(new Event('input', { bubbles: true }));
        to.dispatchEvent(new Event('input', { bubbles: true }));
      }
      var rows = document.querySelectorAll('.sess-one');
      if (rows.length) {
        /* ?open=1 lays the dropdown's own option list open, so the shot shows what it offers */
        if (location.search.indexOf('open=1') > -1) {
          /* the page re-renders the list, so keep laying the option list open */
          if (!window.__opening) {
            window.__opening = setInterval(function () {
              var sel = document.querySelector('.status-select');
              if (sel) { sel.setAttribute('size', '6'); sel.focus(); }
            }, 60);
          }
        }
        document.body.setAttribute('data-ready', '1'); return;
      }
    }
    if (tries++ > 200) { document.body.setAttribute('data-ready', '0'); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;

let LANG = 'ar';
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'scheduleList') return send({ ok: true, version: 56, schedules: SCHEDULES });
      if (body.action === 'lessonList') return send({ ok: true, version: 56, lessons: LESSONS });
      if (body.action === 'teacherPeople') return send({ ok: true, version: 56, people: [{ name: 'Menna Nour' }] });
      if (body.action === 'list') return send({ ok: true, version: 56, names: ['Haroun Alqirsh'] });
      return send({ ok: true, version: 56 });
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
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/schedules.html') {
    const html = fs.readFileSync(path.join(ROOT, 'schedules.html'), 'utf8').replace('</body>', PROBE);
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

function shot(url, out, width) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=' + width + ',1600', '--virtual-time-budget=12000', '--screenshot=' + out, url];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 20 * 1024 * 1024 }, (err) => resolve(out));
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  for (const lang of ['ar', 'en']) {
    LANG = lang;
    console.log(await shot('http://127.0.0.1:' + PORT + '/schedules.html', '/downloads/sessions-' + lang + '.png', 390));
    console.log(await shot('http://127.0.0.1:' + PORT + '/schedules.html', '/downloads/sessions-' + lang + '-320.png', 320));
    console.log(await shot('http://127.0.0.1:' + PORT + '/schedules.html?open=1', '/downloads/sessions-' + lang + '-open.png', 390));
  }
  server.close();
})();
