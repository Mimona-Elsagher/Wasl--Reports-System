/* Whose clock a lesson is read on.
   Staff — teacher, technical support, administration, supervision — read Egypt time always,
   whatever zone the phone is set to. A student reads the place administration stored for them.
   A lesson with no stored instant keeps the day and time the schedule wrote.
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

/* a student's day, fixed so the reading does not depend on when the test runs:
   17:00 UTC is 19:00 Cairo and 12:00 in New York */
const FIXED = Date.parse('2026-12-19T12:00:00Z');
const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = ${FIXED};
  function F(a, b, c, d, e, f, g) {
    if (!(this instanceof F)) return new R(FIXED).toString();
    if (arguments.length === 0) return new R(FIXED);
    if (arguments.length === 1) return new R(a);
    return new R(a, b === undefined ? 0 : b, c || 0, d || 0, e || 0, f || 0, g || 0);
  }
  F.prototype = R.prototype; F.now = function () { return FIXED; };
  F.parse = R.parse; F.UTC = R.UTC; window.Date = F;
})();
</script>`;

const STUDENT_LESSON = [
  { lesson_id: 'T1', date: '2026-12-19', time: '19:00', start_utc: '2026-12-19T17:00:00Z', tz: 'Africa/Cairo',
    length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: false, report_ms: 0 }
];

let STUDENT_ZONE = 'America/New_York';
/* what administration typed in the place field, which is what the card must read */
let STUDENT_LABEL = '';
let MODE = 'staff';          /* which page this run is serving: the hub is the student's */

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
      if (action === 'lessonList') {
        if (MODE === 'student') {
          return send({ ok: true, version: 68, lessons: STUDENT_LESSON.map(l => Object.assign({}, l, { student_zone: STUDENT_ZONE, student_zone_label: STUDENT_LABEL })) });
        }
        return send({ ok: true, version: 66, lessons: LESSONS });
      }
      if (action === 'zoneList') return send({ ok: true, version: 68, zones: [], me: STUDENT_ZONE, me_label: STUDENT_LABEL });
      if (action === 'teacherPeople') return send({ ok: true, version: 66, people: [{ name: 'Menna Nour' }] });
      if (action === 'list') return send({ ok: true, version: 66, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      return send({ ok: true, version: 66, lessons: LESSONS });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const who = u.searchParams.get('who') || 'supervision';
  if (/\.html$/.test(u.pathname)) MODE = u.pathname === '/hub.html' ? 'student' : 'staff';
  const sess = {
    supervision: { role: 'supervision', name: 'Vis1' },
    teacher: { role: 'teacher', name: 'Menna Nour' },
    admin: { role: 'admin', name: 'Mimona Elsagher' },
    student: { role: 'student', name: 'Haroun Alqirsh' }
  }[who] || { role: 'supervision', name: 'Vis1' };
  const full = Object.assign({ pass: 'p', token: 'tok', exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 }, sess);
  let head = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(full)) + ');localStorage.setItem("wasl_lang_v1","en");}catch(e){}</script>\n';
  if (u.pathname === '/supervision.html') {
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
  } else {
    head += CLOCK + `<script>setTimeout(function(){
      var b = document.getElementById('hub-today');
      var d = document.createElement('div');
      d.id = 'probe';
      d.textContent = JSON.stringify({
        zone: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
        view: (window.WASL_TIME ? WASL_TIME.zone() : ''),
        card: b ? b.innerText.replace(/\\s+/g, ' ').trim() : ''
      });
      document.body.appendChild(d);
    }, 2500);</script>\n`;
  }
  body = body.replace('<head>', '<head>' + head);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function dump(url, tz) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom',
      '--virtual-time-budget=12000', 'http://127.0.0.1:' + PORT + url];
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

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const pick = (probe, day) => ((probe && probe.rows) || []).filter(r => r[3] === day)[0] || [];

  /* ---------- the staff side reads Egypt time, on any phone ---------- */
  const cairo = await dump('/supervision.html?who=supervision', 'Africa/Cairo');
  const ny = await dump('/supervision.html?who=supervision', 'America/New_York');
  const riyadh = await dump('/supervision.html?who=supervision', 'Asia/Riyadh');

  ok('a Cairo device reads 16:00', pick(cairo, '2027-01-15')[4] === '16:00', JSON.stringify(pick(cairo, '2027-01-15')));
  ok('a New York device reads 16:00 too, not 09:00', pick(ny, '2027-01-15')[4] === '16:00', JSON.stringify(pick(ny, '2027-01-15')));
  ok('a Riyadh device reads 16:00 too, not 17:00', pick(riyadh, '2027-01-15')[4] === '16:00', JSON.stringify(pick(riyadh, '2027-01-15')));
  ok('the summer lesson is 16:00 on all three', pick(cairo, '2027-07-15')[4] === '16:00'
     && pick(ny, '2027-07-15')[4] === '16:00' && pick(riyadh, '2027-07-15')[4] === '16:00',
     JSON.stringify([pick(cairo, '2027-07-15'), pick(ny, '2027-07-15'), pick(riyadh, '2027-07-15')]));
  ok('and the days either side of the change are 16:00 everywhere',
     ['2027-04-29', '2027-04-30'].every(d => [cairo, ny, riyadh].every(p => pick(p, d)[4] === '16:00')),
     JSON.stringify([pick(ny, '2027-04-29'), pick(ny, '2027-04-30')]));
  ok('so three phones in three zones agree on the clock', pick(cairo, '2027-01-15')[4] === pick(ny, '2027-01-15')[4]
     && pick(cairo, '2027-01-15')[4] === pick(riyadh, '2027-01-15')[4]);

  /* ---------- a student reads the place stored for them ---------- */
  STUDENT_ZONE = 'America/New_York';
  const sNy = await dump('/hub.html?who=student', 'Africa/Cairo');
  ok('a student placed in New York reads New York time on a Cairo phone', /12:00 pm/.test(sNy && sNy.card || ''),
     (sNy && sNy.card || '').slice(0, 160));
  ok('and the card names the clock it is on', /New York time/.test(sNy && sNy.card || ''), (sNy && sNy.card || '').slice(0, 160));
  ok('the student view follows the place, not the phone', (sNy && sNy.view) === 'America/New_York', sNy && sNy.view);

  STUDENT_ZONE = 'Asia/Riyadh';
  const sRiyadh = await dump('/hub.html?who=student', 'America/New_York');
  ok('a student placed in Riyadh reads Riyadh time on a New York phone', /8:00 pm/.test(sRiyadh && sRiyadh.card || ''),
     (sRiyadh && sRiyadh.card || '').slice(0, 160));
  ok('and names Riyadh', /Saudi Arabia/.test(sRiyadh && sRiyadh.card || ''), (sRiyadh && sRiyadh.card || '').slice(0, 160));

  /* she typed EST: the card reads EST, though the conversion is still New York's */
  STUDENT_ZONE = 'America/New_York';
  STUDENT_LABEL = 'EST';
  const sEst = await dump('/hub.html?who=student', 'Africa/Cairo');
  ok('a place typed as EST reads EST on the card', /EST time/.test(sEst && sEst.card || ''),
     (sEst && sEst.card || '').slice(0, 160));
  ok('and the clock is still New York\'s', /12:00 pm/.test(sEst && sEst.card || ''), (sEst && sEst.card || '').slice(0, 160));
  STUDENT_LABEL = '';

  STUDENT_ZONE = 'Africa/Cairo';
  const sCairo = await dump('/hub.html?who=student', 'America/New_York');
  ok('a student placed in Egypt reads 7:00 pm on the same New York phone', /7:00 pm/.test(sCairo && sCairo.card || ''),
     (sCairo && sCairo.card || '').slice(0, 160));

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
