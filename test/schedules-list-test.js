/* The schedules list: general info only for a chosen student, the sessions of the range with
   their status icons, in both languages, at phone width. Renders real screenshots.
   node test/schedules-list-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8097;

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0', time: '16:00', length: 60,
    start_date: '2026-11-01', end_date: '2027-03-01', period: 'weekly', state: 'active' },
  { schedule_id: 'S2', student: 'Malak Ibrahim', teacher: 'Aziza Elnelly', days: '1', time: '17:00', length: 45,
    start_date: '2026-11-01', end_date: '2027-03-01', period: 'weekly', state: 'active' },
  { schedule_id: 'S3', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly', days: '0', time: '18:00', length: 45,
    start_date: '2026-11-01', end_date: '2027-03-01', period: 'weekly', state: 'active' }
];
const LESSONS = [
  { lesson_id: 'L1', schedule_id: 'S1', date: '2026-12-06', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done', has_report: true, on_schedule: true },
  { lesson_id: 'L2', schedule_id: 'S1', date: '2026-12-13', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'absent', has_report: false, on_schedule: true },
  { lesson_id: 'L3', schedule_id: 'S1', date: '2026-12-20', time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'apologized', has_report: false, on_schedule: true },
  { lesson_id: 'L4', schedule_id: 'S3', date: '2026-12-06', time: '18:00', length: 45, teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh', status: '', has_report: false, on_schedule: true },
  { lesson_id: 'L5', schedule_id: 'S2', date: '2026-12-07', time: '17:00', length: 45, teacher: 'Aziza Elnelly', student: 'Malak Ibrahim', status: 'done', has_report: true, on_schedule: true }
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
      if (action === 'scheduleList') return send({ ok: true, version: 39, schedules: SCHEDULES });
      if (action === 'teacherPeople') return send({ ok: true, version: 39, people: [{ name: 'Menna Nour' }, { name: 'Aziza Elnelly' }] });
      if (action === 'list') return send({ ok: true, version: 39, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      if (action === 'lessonList') return send({ ok: true, version: 39, lessons: LESSONS });
      return send({ ok: true, version: 39 });
    });
    return;
  }
  /* a phone-width frame: headless Chrome will not open a window narrower than 500px, so the
     page is shown inside a 390px frame and the shot is cropped to it */
  if (u.pathname === '/frame.html') {
    const src = '/schedules.html' + (u.searchParams.get('src') || '');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}iframe{border:0;width:390px;height:2000px;display:block}</style></head><body>'
      + '<iframe id="f" src="' + src + '"></iframe>'
      + '<script>setTimeout(function(){var d=document.getElementById("f").contentDocument;var p=d.getElementById("probe");var o=document.createElement("div");o.id="probe";o.textContent=p?p.textContent:JSON.stringify({missing:true,title:d.title});document.body.appendChild(o);},7000);<\/script>'
      + '</body></html>');
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  if (u.pathname === '/schedules.html') {
    const lang = u.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const who = u.searchParams.get('who') || 'student';
    const sess = JSON.stringify({ role: 'admin', name: 'Mimona Elsagher', pass: 'p', token: 'tok', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    const student = who === 'student' ? 'Haroun Alqirsh' : '';
    body = body.replace('</head>', `<style>#probe{display:none!important}</style>
<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','${lang}');}catch(e){}
window.confirm = function () { return true; };
setTimeout(function () {
  var opt = document.getElementById('opt-list');
  if (opt) opt.click();
  setTimeout(function () {
    var f = document.getElementById('q-from'), t = document.getElementById('q-to');
    f.value = '2026-12-01'; t.value = '2026-12-31';
    f.dispatchEvent(new Event('change', { bubbles: true }));
    t.dispatchEvent(new Event('change', { bubbles: true }));
    ${student ? `var s = document.getElementById('q-student'); s.value = ${JSON.stringify(student)}; s.dispatchEvent(new Event('change', { bubbles: true }));` : ''}
    setTimeout(function () {
      var flat = function (e) { return e.textContent.replace(/\\s+/g, ' ').trim(); };
      var heads = [].slice.call(document.querySelectorAll('#list .block-head')).map(flat);
      var d = document.createElement('div');
      d.id = 'probe';
      d.textContent = JSON.stringify({
        lang: document.documentElement.getAttribute('lang'),
        dir: document.documentElement.getAttribute('dir'),
        heads: heads,
        infoBlocks: document.querySelectorAll('#list .info-block').length,
        schedBlocks: document.querySelectorAll('#list .sch').length,
        schNos: [].slice.call(document.querySelectorAll('#list .sch .sch-no')).map(flat),
        sessions: document.querySelectorAll('#list .sess-one').length,
        states: [].slice.call(document.querySelectorAll('#list .sess-state')).map(function (e) {
          return e.className.replace('sess-state ', '') + '|' + flat(e.querySelector('.lbl')) + '|' + (e.querySelector('svg') ? 'svg' : 'no-svg');
        }),
        who: [].slice.call(document.querySelectorAll('#list .sess-who')).length,
        kv: [].slice.call(document.querySelectorAll('#list .sess-one .kv .k')).map(flat).slice(0, 4),
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        errs: (window.__errs || []).slice(0, 3),
        text: (document.getElementById('list') || {}).textContent.replace(/\\s+/g, ' ').slice(0, 300)
      });
      document.body.appendChild(d);
    }, 900);
  }, 900);
}, 1500);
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
      '--window-size=500,2000', '--virtual-time-budget=20000', '--screenshot=' + shot,
      '--dump-dom', 'http://127.0.0.1:' + PORT + '/frame.html?src=' + encodeURIComponent(url.replace('/schedules.html', ''))];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const rangeAr = await render('/schedules.html?lang=ar&who=range', '/downloads/wasl-range-ar.png');
  const studAr = await render('/schedules.html?lang=ar&who=student', '/downloads/wasl-student-ar.png');
  const rangeEn = await render('/schedules.html?lang=en&who=range', '/downloads/wasl-range-en.png');
  const studEn = await render('/schedules.html?lang=en&who=student', '/downloads/wasl-student-en.png');
  console.log('range-ar: ' + JSON.stringify(rangeAr));
  console.log('student-ar: ' + JSON.stringify(studAr));
  console.log('range-en: ' + JSON.stringify(rangeEn));
  console.log('student-en: ' + JSON.stringify(studEn));

  ok('no student: no general info block', !!rangeAr && rangeAr.infoBlocks === 0 && rangeAr.schedBlocks === 0);
  ok('no student: the sessions heading counts the period', !!rangeAr && rangeAr.heads.length === 1 && /الحصص في هذه الفترة · ٥/.test(rangeAr.heads[0]), JSON.stringify(rangeAr && rangeAr.heads));
  ok('no student: every session of the range is listed', !!rangeAr && rangeAr.sessions === 5, String(rangeAr && rangeAr.sessions));
  ok('no student: each session names its student and teacher', !!rangeAr && rangeAr.who === 5, String(rangeAr && rangeAr.who));
  ok('a chosen student: the general info block is there, headed معلومات عامة',
     !!studAr && studAr.infoBlocks === 1 && studAr.heads[0] === 'معلومات عامة', JSON.stringify(studAr && studAr.heads));
  ok('a chosen student: his two schedules are in the block', !!studAr && studAr.schedBlocks === 2, String(studAr && studAr.schedBlocks));
  ok('two schedules are numbered, so neither reads as the same one twice',
     !!studAr && studAr.schNos.length === 2 && /الجدول ١ من ٢/.test(studAr.schNos[0]) && /الجدول ٢ من ٢/.test(studAr.schNos[1]),
     JSON.stringify(studAr && studAr.schNos));
  ok('one schedule carries no counter', !!rangeAr && rangeAr.schNos.length === 0, JSON.stringify(rangeAr && rangeAr.schNos));
  ok('a chosen student: the sessions heading counts his four', !!studAr && /الحصص في هذه الفترة · ٤/.test(studAr.heads[1] || ''), JSON.stringify(studAr && studAr.heads));
  ok('a chosen student: his four sessions are listed', !!studAr && studAr.sessions === 4, String(studAr && studAr.sessions));
  ok('the four statuses carry an icon and the word under it',
     !!studAr && ['done|تمت|svg', 'absent|غياب|svg', 'apologized|اعتذار|svg', 'scheduled|مجدولة|svg']
       .every(s => (studAr.states || []).indexOf(s) > -1), JSON.stringify(studAr && studAr.states));
  ok('English reads General info and the count',
     !!studEn && studEn.heads[0] === 'General info' && /Sessions in this period · 4/.test(studEn.heads[1] || ''), JSON.stringify(studEn && studEn.heads));
  ok('English without a student shows the sessions alone',
     !!rangeEn && rangeEn.infoBlocks === 0 && /Sessions in this period · 5/.test(rangeEn.heads[0] || ''), JSON.stringify(rangeEn && rangeEn.heads));
  ok('nothing runs past the edge at phone width',
     [rangeAr, studAr, rangeEn, studEn].every(o => o && o.scrollWidth <= o.clientWidth),
     JSON.stringify([rangeAr, studAr, rangeEn, studEn].map(o => o && [o.scrollWidth, o.clientWidth])));
  ok('no page errors', [rangeAr, studAr, rangeEn, studEn].every(o => o && !(o.errs || []).length),
     JSON.stringify([rangeAr, studAr, rangeEn, studEn].map(o => o && o.errs)));

  console.log(fails ? fails + ' FAILED' : 'all checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
