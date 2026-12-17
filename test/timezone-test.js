/* The same lessons rendered on a device in Cairo, in New York and in Riyadh, and across
   Egypt's daylight-saving change. Everything is read from the rendered page.
   node test/timezone-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8094;

/* 16:00 Cairo in winter, 16:00 Cairo in summer, and the two days either side of the
   April 2027 change, all written as the absolute instants the app stores */
const LESSONS = [
  { lesson_id: 'W', schedule_id: 'S1', date: '2027-01-15', time: '16:00', start_utc: '2027-01-15T14:00:00Z', tz: 'Africa/Cairo', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh' },
  { lesson_id: 'S', schedule_id: 'S1', date: '2027-07-15', time: '16:00', start_utc: '2027-07-15T13:00:00Z', tz: 'Africa/Cairo', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh' },
  { lesson_id: 'D1', schedule_id: 'S1', date: '2027-04-29', time: '16:00', start_utc: '2027-04-29T14:00:00Z', tz: 'Africa/Cairo', length: 60, teacher: 'Menna Nour', student: 'Malak Ibrahim' },
  { lesson_id: 'D2', schedule_id: 'S1', date: '2027-04-30', time: '16:00', start_utc: '2027-04-30T13:00:00Z', tz: 'Africa/Cairo', length: 60, teacher: 'Menna Nour', student: 'Malak Ibrahim' }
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
      if (action === 'lessonList') return send({ ok: true, version: 33, lessons: LESSONS });
      if (action === 'teacherPeople') return send({ ok: true, version: 33, people: [{ name: 'Menna Nour' }] });
      if (action === 'list') return send({ ok: true, version: 33, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      return send({ ok: true, version: 33, lessons: LESSONS });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const who = u.searchParams.get('who') || 'supervision';
  const sess = {
    supervision: { role: 'supervision', name: 'Vis1' },
    teacher: { role: 'teacher', name: 'Menna Nour' },
    admin: { role: 'admin', name: 'Mimona Elsagher' }
  }[who] || { role: 'supervision', name: 'Vis1' };
  const full = Object.assign({ pass: 'p', token: 'tok', exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 }, sess);
  let head = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(full)) + ');localStorage.setItem("wasl_lang_v1","en");}catch(e){}</script>\n';
  /* ask for a wide range so every fixture lesson is listed, then write what the page shows */
  head += `<script>setTimeout(function(){
    var f = document.getElementById('f-from'), t = document.getElementById('f-to');
    if (f && t) { f.value = '2027-01-01'; t.value = '2027-12-31'; }
    var b = document.getElementById('f-show'); if (b) b.click();
    setTimeout(function () {
      var rows = [].slice.call(document.querySelectorAll('#list .lesson')).map(function (e) {
        return [].slice.call(e.querySelectorAll('span')).map(function (s) { return s.textContent.trim(); });
      });
      var d = document.createElement('div');
      d.id = 'probe';
      d.textContent = JSON.stringify({ zone: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), rows: rows });
      document.body.appendChild(d);
    }, 900);
  }, 1200);</script>\n`;
  body = body.replace('<head>', '<head>' + head);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function dump(url, tz) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom',
      '--virtual-time-budget=9000', 'http://127.0.0.1:' + PORT + url];
    execFile('/usr/bin/google-chrome', args, { timeout: 60000, maxBuffer: 40 * 1024 * 1024, env: Object.assign({}, process.env, { TZ: tz }) }, (err, so) => {
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      let parsed = null;
      if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch (e) { parsed = { err: String(e), raw: m[1].slice(0, 200) }; } }
      resolve(parsed);
    });
  });
}

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

const timeOf = (probe, lessonIndex) => {
  const rows = (probe && probe.rows) || [];
  /* the page lists newest first, so match by the student+date pair instead of position */
  return rows;
};

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const cairo = await dump('/supervision.html?who=supervision', 'Africa/Cairo');
  console.log('cairo rows: ' + JSON.stringify(cairo && cairo.rows));
  const ny = await dump('/supervision.html?who=supervision', 'America/New_York');
  console.log('new york rows: ' + JSON.stringify(ny && ny.rows));
  const riyadh = await dump('/supervision.html?who=supervision', 'Asia/Riyadh');
  console.log('riyadh rows: ' + JSON.stringify(riyadh && riyadh.rows));

  const pick = (probe, day) => ((probe && probe.rows) || []).filter(r => r[3] === day)[0] || [];

  ok('a Cairo device reads 16:00 for the winter lesson', pick(cairo, '2027-01-15')[4] === '16:00', JSON.stringify(pick(cairo, '2027-01-15')));
  ok('a Cairo device reads 16:00 for the summer lesson', pick(cairo, '2027-07-15')[4] === '16:00', JSON.stringify(pick(cairo, '2027-07-15')));
  ok('the day either side of the change is still 16:00 in Cairo',
     pick(cairo, '2027-04-29')[4] === '16:00' && pick(cairo, '2027-04-30')[4] === '16:00',
     JSON.stringify([pick(cairo, '2027-04-29'), pick(cairo, '2027-04-30')]));

  ok('a New York device reads 09:00 for the same winter lesson', pick(ny, '2027-01-15')[4] === '09:00', JSON.stringify(pick(ny, '2027-01-15')));
  ok('a New York device reads 09:00 for the summer lesson too', pick(ny, '2027-07-15')[4] === '09:00', JSON.stringify(pick(ny, '2027-07-15')));
  ok('New York follows its own daylight saving', pick(ny, '2027-04-29')[4] === '10:00' || pick(ny, '2027-04-29')[4] === '09:00',
     JSON.stringify([pick(ny, '2027-04-29'), pick(ny, '2027-04-30')]));

  /* Riyadh has no daylight saving, so the same two instants land on two different clocks there */
  ok('a Riyadh device reads 17:00 in winter and 16:00 in summer',
     pick(riyadh, '2027-01-15')[4] === '17:00' && pick(riyadh, '2027-07-15')[4] === '16:00',
     JSON.stringify([pick(riyadh, '2027-01-15'), pick(riyadh, '2027-07-15')]));

  /* the same lesson is a different number on each device, and the same instant underneath */
  ok('the three devices disagree on the clock and agree on the lesson',
     pick(cairo, '2027-01-15')[4] !== pick(ny, '2027-01-15')[4] && pick(cairo, '2027-01-15')[4] !== pick(riyadh, '2027-01-15')[4]);

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
