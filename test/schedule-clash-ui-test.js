/* The clash a save runs into: the message she reads, in both languages at phone width.
   node test/schedule-clash-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8099;

const MONDAYS = ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'];
const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1', time: '19:00', length: 30,
    start_date: '2026-12-21', end_date: '2027-01-11', period: 'weekly', state: 'active' },
  { schedule_id: 'S2', student: 'Salma Adel', teacher: 'Aziza Elnelly', days: '1', time: '19:00', length: 30,
    start_date: '2026-12-21', end_date: '2027-01-11', period: 'weekly', state: 'active' }
];
const LESSONS = [];
MONDAYS.forEach((d, i) => {
  LESSONS.push({ lesson_id: 'L1' + i, schedule_id: 'S1', date: d, time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '' });
  LESSONS.push({ lesson_id: 'L2' + i, schedule_id: 'S2', date: d, time: '19:00', length: 30, teacher: 'Aziza Elnelly', student: 'Salma Adel', status: '' });
});

let posted = [];

/* the bridge's own rule, so the page is tested against the answer it really gets */
function mins(t) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; }
function span(t, len) { const s = mins(t); return s < 0 ? null : [s, s + (Number(len) || 0)]; }
function overlap(a, b) { return a[0] < b[1] && b[0] < a[1]; }
function hhmm(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
function clash(body) {
  const days = String(body.days || '').split(',').filter(x => x !== '').map(Number);
  const from = body.start_date, to = body.end_date || body.start_date;
  const want = span(body.time, body.length);
  const out = [];
  for (let d = new Date(from + 'T00:00:00'); ; d.setDate(d.getDate() + 1)) {
    const key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    if (key > to) break;
    if (days.indexOf(d.getDay()) < 0) continue;
    LESSONS.forEach(l => {
      if (l.date !== key) return;
      const have = span(l.time, l.length);
      if (!have || !overlap(want, have)) return;
      const sameTeacher = l.teacher === body.teacher, sameStudent = l.student === body.student;
      if (!sameTeacher && !sameStudent) return;
      const sch = SCHEDULES.filter(s => s.schedule_id === l.schedule_id)[0] || {};
      out.push({ kind: sameTeacher ? 'teacher' : 'student', date: key, from: l.time, to: hhmm(have[1]),
                 teacher: l.teacher, student: l.student, schedule_id: l.schedule_id,
                 period_start: sch.start_date || '', period_end: sch.end_date || '' });
    });
  }
  return out;
}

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
      posted.push(body);
      const action = body.action || '';
      if (action === 'scheduleList') return send({ ok: true, version: 45, schedules: SCHEDULES });
      if (action === 'teacherPeople') return send({ ok: true, version: 45, people: [{ name: 'Menna Nour' }, { name: 'Aziza Elnelly' }, { name: 'Hagar AbdulMoneam' }] });
      if (action === 'list') return send({ ok: true, version: 45, names: ['Haroun Alqirsh', 'Muhammad Abdullah', 'Salma Adel'] });
      if (action === 'lessonList') return send({ ok: true, version: 45, lessons: LESSONS });
      if (action === 'scheduleSave') {
        const hit = clash(body);
        if (hit.length) return send({ ok: false, error: 'conflict', version: 45, conflicts: hit.slice(0, 3), more: hit.length - Math.min(3, hit.length), total: hit.length });
        return send({ ok: true, version: 45, added: true, created: 1, schedules: SCHEDULES });
      }
      return send({ ok: true, version: 45 });
    });
    return;
  }
  if (u.pathname === '/frame.html') {
    const src = '/schedules.html' + (u.searchParams.get('src') || '');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}iframe{border:0;width:390px;height:2000px;display:block}</style></head><body>'
      + '<iframe id="f" src="' + src + '"></iframe>'
      + '<script>setTimeout(function(){var d=document.getElementById("f").contentDocument;var p=d.getElementById("probe");var o=document.createElement("div");o.id="probe";o.textContent=p?p.textContent:JSON.stringify({missing:true,title:d.title});document.body.appendChild(o);},16000);<\/script>'
      + '</body></html>');
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  if (u.pathname === '/schedules.html') {
    const lang = u.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const who = u.searchParams.get('who') === 'support' ? 'support' : 'admin';
    const form = u.searchParams.get('form') || 'teacher';
    const sess = JSON.stringify({ role: who, name: who === 'admin' ? 'Mimona Elsagher' : 'Rabab', pass: 'p', token: 'tok', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    body = body.replace('</head>', `<style>#probe{display:none!important}</style>
<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','${lang}');}catch(e){}
(function () {
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function until(fn, ms) {
    var end = Date.now() + (ms || 10000);
    return new Promise(function (resolve, reject) {
      (function step() {
        var v = null;
        try { v = fn(); } catch (e) {}
        if (v) return resolve(v);
        if (Date.now() > end) return reject(new Error('timeout'));
        setTimeout(step, 120);
      })();
    });
  }
  function flat(el) { return el ? el.textContent.replace(/\\s+/g, ' ').trim() : ''; }
  var FORMS = ${JSON.stringify({
    teacher: { student: 'Muhammad Abdullah', teacher: 'Menna Nour', time: '19:00', length: '30', start: '2026-12-21', end: '2026-12-21' },
    student: { student: 'Haroun Alqirsh', teacher: 'Hagar AbdulMoneam', time: '19:00', length: '30', start: '2026-12-21', end: '2026-12-21' },
    many: { student: 'Muhammad Abdullah', teacher: 'Menna Nour', time: '19:00', length: '30', start: '2026-12-21', end: '2027-01-11' }
  })};
  setTimeout(async function () {
    var out = { lang: document.documentElement.getAttribute('lang') };
    try {
      var f = FORMS[${JSON.stringify(form)}];
      document.getElementById('opt-schedule').click();
      await wait(400);
      document.getElementById('f-student').value = f.student;
      document.getElementById('f-teacher').value = f.teacher;
      /* Monday, the day the fake data sits on: the row starts at Saturday */
      document.querySelectorAll('#f-days .day')[2].click();
      document.getElementById('f-time').value = f.time;
      document.getElementById('f-length').value = f.length;
      document.getElementById('f-start').value = f.start;
      document.getElementById('f-end').value = f.end;
      document.getElementById('f-save').click();
      await until(function () { return (document.getElementById('msg').textContent || '').length > 4; });
      var msg = document.getElementById('msg');
      out.text = msg.textContent;
      out.flat = flat(msg);
      out.cls = msg.className;
      out.whiteSpace = getComputedStyle(msg).whiteSpace;
      out.lines = msg.textContent.split('\\n').filter(function (x) { return x.trim() !== ''; }).length;
      out.height = Math.round(msg.getBoundingClientRect().height);
      out.scrollWidth = document.documentElement.scrollWidth;
      out.clientWidth = document.documentElement.clientWidth;
      /* nothing was saved: the form still holds what she typed */
      out.studentKept = document.getElementById('f-student').value;
      out.saveEnabled = !document.getElementById('f-save').disabled;
      out.errs = (window.__errs || []).slice(0, 3);
    } catch (e) { out.error = String(e && e.message); }
    var d = document.createElement('div');
    d.id = 'probe';
    d.textContent = JSON.stringify(out);
    document.body.appendChild(d);
  }, 1200);
})();
</script>
<script>window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message));});</script>
</head>`);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function render(url, shot) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=500,2000', '--virtual-time-budget=40000', '--screenshot=' + shot,
      '--dump-dom', 'http://127.0.0.1:' + PORT + '/frame.html?src=' + encodeURIComponent(url.replace('/schedules.html', ''))];
    execFile('/usr/bin/google-chrome', args, { timeout: 110000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      let parsed = null;
      if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) { parsed = { parseError: String(e), raw: m[1].slice(0, 400) }; } }
      resolve(parsed);
    });
  });
}

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

const AR_TEACHER = 'مش هينفع نحفظ: • فيه حصة تانية للمعلم Menna Nour يوم 21/12/2026 من 19:00 لـ 19:30 مع الطالب Haroun Alqirsh، جدول من 21/12/2026 لـ 11/01/2027.';
const EN_TEACHER = 'Can\'t save: • Menna Nour already has another lesson on 21/12/2026 from 19:00 to 19:30 with Haroun Alqirsh, schedule 21/12/2026 to 11/01/2027.';
const AR_STUDENT = 'مش هينفع نحفظ: • فيه حصة تانية للطالب Haroun Alqirsh يوم 21/12/2026 من 19:00 لـ 19:30 مع المعلم Menna Nour، جدول من 21/12/2026 لـ 11/01/2027.';
const EN_STUDENT = 'Can\'t save: • Haroun Alqirsh already has another lesson on 21/12/2026 from 19:00 to 19:30 with Menna Nour, schedule 21/12/2026 to 11/01/2027.';
const AR_MANY = 'مش هينفع نحفظ: '
  + '• فيه حصة تانية للمعلم Menna Nour يوم 21/12/2026 من 19:00 لـ 19:30 مع الطالب Haroun Alqirsh، جدول من 21/12/2026 لـ 11/01/2027. '
  + '• فيه حصة تانية للمعلم Menna Nour يوم 28/12/2026 من 19:00 لـ 19:30 مع الطالب Haroun Alqirsh، جدول من 21/12/2026 لـ 11/01/2027. '
  + '• فيه حصة تانية للمعلم Menna Nour يوم 04/01/2027 من 19:00 لـ 19:30 مع الطالب Haroun Alqirsh، جدول من 21/12/2026 لـ 11/01/2027. '
  + 'وفيه تعارض واحد تاني.';

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  posted = [];
  const arT = await render('/schedules.html?lang=ar&who=admin&form=teacher', '/downloads/wasl-clash-ar.png');
  const sentT = posted.filter(p => p.action === 'scheduleSave');
  console.log('ar-teacher: ' + JSON.stringify(arT));

  posted = [];
  const enT = await render('/schedules.html?lang=en&who=admin&form=teacher', '/downloads/wasl-clash-en.png');
  console.log('en-teacher: ' + JSON.stringify(enT));

  posted = [];
  const arS = await render('/schedules.html?lang=ar&who=support&form=student', '/downloads/wasl-clash-student-ar.png');
  const enS = await render('/schedules.html?lang=en&who=admin&form=student', '/downloads/wasl-clash-student-en.png');
  console.log('ar-student: ' + JSON.stringify(arS));

  posted = [];
  const arM = await render('/schedules.html?lang=ar&who=admin&form=many', '/downloads/wasl-clash-many-ar.png');
  console.log('ar-many: ' + JSON.stringify(arM));

  ok('the teacher clash is said in Arabic, word for word', arT && arT.flat === AR_TEACHER, JSON.stringify(arT && arT.flat));
  ok('it is shown as an error, not as a saved note', arT && /err/.test(arT.cls || ''), arT && arT.cls);
  ok('each clash gets its own line on a phone', arT && arT.whiteSpace === 'pre-line' && arT.lines === 2,
     JSON.stringify([arT && arT.whiteSpace, arT && arT.lines]));
  ok('nothing was written and the form keeps her typing', arT && arT.studentKept === 'Muhammad Abdullah' && arT.saveEnabled === true,
     JSON.stringify([arT && arT.studentKept, arT && arT.saveEnabled]));
  ok('the page does not scroll sideways at phone width', arT && arT.scrollWidth === arT.clientWidth,
     JSON.stringify([arT && arT.scrollWidth, arT && arT.clientWidth]));
  ok('the save was asked for exactly once and refused', sentT.length === 1, JSON.stringify(sentT.length));

  ok('the teacher clash is said in English, word for word', enT && enT.flat === EN_TEACHER, JSON.stringify(enT && enT.flat));
  ok('English keeps the line break too', enT && enT.lines === 2 && enT.whiteSpace === 'pre-line',
     JSON.stringify([enT && enT.lines, enT && enT.whiteSpace]));

  ok('a clash with the student\'s other teacher is said in Arabic', arS && arS.flat === AR_STUDENT, JSON.stringify(arS && arS.flat));
  ok('and in English', enS && enS.flat === EN_STUDENT, JSON.stringify(enS && enS.flat));

  ok('three clashes are shown and the rest are counted', arM && arM.flat === AR_MANY, JSON.stringify(arM && arM.flat));
  ok('five lines: the opening, three clashes and the count', arM && arM.lines === 5, arM && arM.lines);

  ok('no page errors', !(arT && arT.error) && !(enT && enT.error) && !(arS && arS.error) && !(enS && enS.error) && !(arM && arM.error),
     JSON.stringify([arT && arT.error, enT && enT.error, arS && arS.error, enS && enS.error, arM && arM.error]));

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
