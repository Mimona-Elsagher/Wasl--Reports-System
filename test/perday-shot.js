/* The per-day rows at 390px: each chosen day with its own time box and its own length box.
   node test/perday-shot.js  ->  /downloads/perday-<lang>.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8123;

const SCHEDULES = [];
const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    /* the form is on the page and the students are in */
    var openBtn = document.getElementById('opt-schedule');
    if (openBtn && openBtn.offsetParent !== null) { openBtn.click(); }
    var mode = document.querySelector('#f-mode .mode[data-mode="each"]');
    var days = document.querySelectorAll('#f-days .day');
    if (mode && days.length === 7) {
      mode.click();
      days[1].click(); days[3].click(); days[5].click();
      var len = document.getElementById('f-length');
      if (len) { len.value = '45'; len.dispatchEvent(new Event('change', { bubbles: true })); }
      setTimeout(function () {
        var time = document.getElementById('f-time');
        if (time) { time.value = '17:00'; time.dispatchEvent(new Event('change', { bubbles: true })); }
        setTimeout(function () {
          var boxes = document.querySelectorAll('#f-daytimes [data-dlen]');
          if (boxes[1]) { boxes[1].value = '60'; boxes[1].dispatchEvent(new Event('change', { bubbles: true })); }
          document.body.setAttribute('data-ready', '1');
        }, 200);
      }, 200);
      return;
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
      if (body.action === 'scheduleList') return send({ ok: true, version: 61, schedules: SCHEDULES });
      if (body.action === 'lessonList') return send({ ok: true, version: 61, lessons: [] });
      if (body.action === 'teacherPeople') return send({ ok: true, version: 61, people: [{ name: 'Menna Nour' }] });
      if (body.action === 'list') return send({ ok: true, version: 61, names: ['Haroun Alqirsh'] });
      return send({ ok: true, version: 61 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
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
    console.log(await shot('http://127.0.0.1:' + PORT + '/schedules.html', '/downloads/perday-' + lang + '.png', 390));
  }
  server.close();
})();
