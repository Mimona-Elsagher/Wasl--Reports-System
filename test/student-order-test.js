/* A student's day runs in his own clock, so his list runs in his own order: 12:00 pm, then
   5:00 pm, then 9:00 pm, never the office's time strings. node test/student-order-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8257;
/* 21 December 2026, 21:53 in New York: the three lessons of his day have all ended */
const FIXED = Date.parse('2026-12-22T02:53:00Z');

const CLOCK = `<script>(function(){var R=Date,F=${FIXED};function D(a,b,c,d,e,f,g){if(!(this instanceof D))return new R(F).toString();if(arguments.length===0)return new R(F);if(arguments.length===1)return new R(a);return new R(a,b===undefined?0:b,c||0,d||0,e||0,f||0,g||0);}D.prototype=R.prototype;D.now=function(){return F};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();</script>`;

/* her screenshot, in his instants: 19:00 Cairo is 12:00 pm for him, 00:00 Cairo is 5:00 pm,
   04:00 Cairo is 9:00 pm */
const ZONE = 'America/New_York';
const L = (id, startUtc, status) => ({ lesson_id: id, schedule_id: 's1', date: '2026-12-21', time: '19:00',
  length: 15, teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: false, status: status, report_ms: 0,
  student_zoom: '', teacher_zoom: '', start_utc: startUtc, tz: 'Africa/Cairo',
  student_zone: ZONE, student_zone_label: 'EST' });

const LESSONS = [
  L('S9', '2026-12-22T02:00:00Z', 'done'),      /* 9:00 pm his time, added first on purpose */
  L('S12', '2026-12-21T17:00:00Z', 'done'),     /* 12:00 pm */
  L('S5', '2026-12-21T22:00:00Z', 'absent')     /* 5:00 pm */
];

let LANG = 'en';
const HUB_PROBE = `<script>setTimeout(function(){
  var cards = [].slice.call(document.querySelectorAll('#hub-today .lesson-card'));
  document.body.setAttribute('data-view', JSON.stringify({
    times: cards.map(function (c) { var t = c.querySelector('.time-big'); return t ? t.textContent.trim() : ''; }),
    tones: cards.map(function (c) { return c.className; })
  }));
}, 2200);</script></body>`;

const SCHED_PROBE = `<script>setTimeout(function(){
  var from = document.getElementById('f-from'), to = document.getElementById('f-to');
  if (from) { from.value = '2026-12-01'; }
  if (to) { to.value = '2026-12-31'; }
  var show = document.getElementById('f-show');
  if (show) show.click();
  setTimeout(function () {
    var rows = [].slice.call(document.querySelectorAll('#list .lesson .when'));
    document.body.setAttribute('data-view', JSON.stringify({
      order: rows.map(function (w) { return w.textContent.replace(/\\s+/g, ' ').trim(); })
    }));
  }, 600);
}, 2000);</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'lessonList') return send(res, { ok: true, version: 69, lessons: LESSONS });
      if (body.action === 'zoneList') return send(res, { ok: true, version: 69, zones: [], me: ZONE, me_label: 'EST' });
      if (body.action === 'scheduleList') return send(res, { ok: true, version: 69, schedules: [] });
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
    return res.end('window.WASL_SESSION={read:function(){return {role:"student",name:"Haroun Alqirsh",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/hub.html' || u.pathname === '/student-schedule.html') {
    let h = fs.readFileSync(path.join(ROOT, u.pathname.slice(1)), 'utf8');
    h = h.replace('<head>', '<head>' + CLOCK)
         .replace('</body>', u.pathname === '/hub.html' ? HUB_PROBE : SCHED_PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(page, lang) {
  LANG = lang;
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1200', '--virtual-time-budget=14000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/' + page], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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
const order = times => (times || []).map(t => String(t).replace(/[^\d:]/g, '').trim());

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('hub.html', 'en');
  ok('his day runs 12:00, 5:00, 9:00, not the office order',
     JSON.stringify(order(v.times)) === JSON.stringify(['12:00', '5:00', '9:00']), JSON.stringify(v.times));
  ok('the first card of his day is the earliest one, and it is green',
     /ended ok/.test((v.tones || [])[0] || ''), (v.tones || [])[0]);
  ok('the last card of his day is the latest one, and it is green',
     /ended ok/.test((v.tones || [])[2] || ''), (v.tones || [])[2]);
  ok('the middle card is the absent one', /ended no/.test((v.tones || [])[1] || ''), (v.tones || [])[1]);

  v = await view('hub.html', 'ar');
  ok('Arabic: the same order', JSON.stringify(order(v.times)) === JSON.stringify(['12:00', '5:00', '9:00']), JSON.stringify(v.times));

  v = await view('student-schedule.html', 'en');
  const clock = s => (String(s).match(/(\d{1,2}:\d{2})/) || [''])[1];
  ok('جدولي: the same order, earliest first',
     JSON.stringify((v.order || []).map(clock)) === JSON.stringify(['12:00', '5:00', '9:00']), JSON.stringify(v.order));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
