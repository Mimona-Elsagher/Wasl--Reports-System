/* The schedules box: four choices plus the lessons, and a list that searches by student,
   teacher and date. Everything here is checked from the rendered page, not the source.
   node test/schedules-menu-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8095;

const two = n => (n < 10 ? '0' : '') + n;
const dk = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return dk(d); };

/* a Sunday and a Monday a week out, inside every schedule's period */
function nextWeekday(want) {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  while (d.getDay() !== want) d.setDate(d.getDate() + 1);
  return dk(d);
}
const SUNDAY = nextWeekday(0);
const MONDAY = nextWeekday(1);

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '0', time: '16:00', length: 60,
    start_date: plus(-30), end_date: plus(30), period: 'weekly', state: 'active' },
  { schedule_id: 'S2', student: 'Malak Ibrahim', teacher: 'Aziza Elnelly', days: '1', time: '17:00', length: 45,
    start_date: plus(-30), end_date: plus(30), period: 'weekly', state: 'active' },
  { schedule_id: 'S3', student: 'Haroun Alqirsh', teacher: 'Aziza Elnelly', days: '0', time: '18:00', length: 45,
    start_date: plus(-30), end_date: plus(30), period: 'weekly', state: 'active' }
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
      if (action === 'scheduleList') return send({ ok: true, version: 33, schedules: SCHEDULES });
      if (action === 'teacherPeople') return send({ ok: true, version: 33, people: [{ name: 'Menna Nour' }, { name: 'Aziza Elnelly' }] });
      if (action === 'list') return send({ ok: true, version: 33, names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      if (action === 'lessonList') return send({ ok: true, version: 33, lessons: [
        { lesson_id: 'L1', schedule_id: 'S1', date: plus(0), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', has_report: false, on_schedule: true }
      ] });
      return send({ ok: true, version: 33, schedules: SCHEDULES });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const who = u.searchParams.get('who') || 'admin';
  const sess = {
    admin: { role: 'admin', name: 'Mimona Elsagher' },
    supervision: { role: 'supervision', name: 'Vis1' },
    teacher: { role: 'teacher', name: 'Menna Nour' }
  }[who] || { role: 'admin', name: 'Mimona Elsagher' };
  const full = Object.assign({ pass: 'p', token: 'tok-' + who, exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 }, sess);
  let head = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(full)) + ');localStorage.setItem("wasl_lang_v1","ar");}catch(e){}</script>\n';

  /* a probe that drives the page and writes what it sees where the dump can read it */
  const act = u.searchParams.get('act') || '';
  const probe = (js) => '<script>setTimeout(function(){ try { ' + js + ' } catch (e) { document.title = "ERR " + e.message; } }, 1800);</script>\n';
  const collect = (name) => 'var out={'; 
  if (act) {
    head += probe(`
      function probe(name, extra) {
        var rows = [].slice.call(document.querySelectorAll('#list .sch .who')).map(function (e) { return e.textContent.trim(); });
        var opts = [].slice.call(document.querySelectorAll('#menu-card .menu-btn')).map(function (e) { return e.textContent.trim(); });
        var vis = function (id) { var el = document.getElementById(id); return !!el && el.offsetParent !== null; };
        var d = document.createElement('div');
        d.id = 'probe';
        d.textContent = JSON.stringify({
          name: name,
          options: opts,
          menuVisible: vis('menu-card'),
          formVisible: vis('sched-card'),
          oneVisible: vis('one-card'),
          listVisible: vis('list-card'),
          lessonsVisible: vis('lessons-card'),
          hasStudentSearch: !!document.getElementById('q-student') && vis('q-student'),
          hasTeacherSearch: !!document.getElementById('q-teacher') && vis('q-teacher'),
          hasDateSearch: !!document.getElementById('q-date') && vis('q-date'),
          rows: rows,
          extra: extra || null
        });
        document.body.appendChild(d);
      }
      var act = ${JSON.stringify(act)};
      var pick = function (id) { var el = document.getElementById(id); if (el) el.click(); };
      if (act === 'menu') { probe('menu'); }
      if (act === 'list') { pick('opt-list'); setTimeout(function () { probe('list'); }, 700); }
      if (act === 'lessons') { pick('opt-lessons'); setTimeout(function () { probe('lessons'); }, 700); }
      if (act === 'form') { pick('opt-schedule'); setTimeout(function () { probe('form'); }, 700); }
      if (act === 'student') {
        pick('opt-list');
        setTimeout(function () {
          var s = document.getElementById('q-student');
          s.value = 'Malak Ibrahim';
          s.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('student', s.value); }, 500);
        }, 700);
      }
      if (act === 'teacher') {
        pick('opt-list');
        setTimeout(function () {
          var t = document.getElementById('q-teacher');
          t.value = 'Aziza Elnelly';
          t.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('teacher', t.value); }, 500);
        }, 700);
      }
      if (act === 'date') {
        pick('opt-list');
        setTimeout(function () {
          var d = document.getElementById('q-date');
          d.value = ${JSON.stringify(SUNDAY)};
          d.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('date', d.value); }, 500);
        }, 700);
      }
      if (act === 'monday') {
        pick('opt-list');
        setTimeout(function () {
          var d = document.getElementById('q-date');
          d.value = ${JSON.stringify(MONDAY)};
          d.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('monday', d.value); }, 500);
        }, 700);
      }
      if (act === 'hub') {
        setTimeout(function () {
          var items = [].slice.call(document.querySelectorAll('#hub-menu .menu-btn, #hub-menu .hub-users')).map(function (e) { return e.textContent.trim(); });
          var d = document.createElement('div');
          d.id = 'probe';
          d.textContent = JSON.stringify({ name: 'hub', items: items });
          document.body.appendChild(d);
        }, 900);
      }
    `);
  }
  body = body.replace('<head>', '<head>' + head);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function dump(url) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom',
      '--virtual-time-budget=9000', 'http://127.0.0.1:' + PORT + url];
    execFile('/usr/bin/google-chrome', args, { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      if (process.env.DUMPTEXT) {
        const t = String(so || '').replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
          .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        console.log('TEXT(' + url + '): ' + t.slice(0, 700));
      }
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      let parsed = null;
      if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) { parsed = { parseError: String(e), raw: m[1].slice(0, 300) }; } }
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

  const menu = await dump('/schedules.html?who=admin&act=menu');
  ok('the schedules page opens on a menu, not a form', !!menu && menu.menuVisible === true && menu.formVisible === false,
     JSON.stringify(menu && { menu: menu.menuVisible, form: menu.formVisible }));
  const opts = (menu && menu.options) || [];
  console.log('options: ' + JSON.stringify(opts));
  ok('the menu holds the four choices', opts.length === 4 + 1 && opts.indexOf('إضافة جدول') > -1
     && opts.indexOf('إضافة حصة') > -1 && opts.indexOf('إضافة حصة تجريبية') > -1 && opts.indexOf('القايمة الكاملة') > -1);
  ok('the lessons live inside the same box', opts.indexOf('الدروس') > -1);

  const form = await dump('/schedules.html?who=admin&act=form');
  ok('picking add-a-schedule opens the form alone', !!form && form.formVisible === true && form.menuVisible === false);

  const list = await dump('/schedules.html?who=admin&act=list');
  ok('the full list opens with all three searches', !!list && list.listVisible === true
     && list.hasStudentSearch && list.hasTeacherSearch && list.hasDateSearch,
     JSON.stringify(list && { s: list.hasStudentSearch, t: list.hasTeacherSearch, d: list.hasDateSearch }));
  ok('the list starts with every schedule', !!list && list.rows.length === 3, JSON.stringify(list && list.rows));

  const byStudent = await dump('/schedules.html?who=admin&act=student');
  ok('searching by student narrows the list', !!byStudent && byStudent.rows.length === 1
     && byStudent.rows[0].indexOf('Malak Ibrahim') > -1, JSON.stringify(byStudent && byStudent.rows));

  const byTeacher = await dump('/schedules.html?who=admin&act=teacher');
  ok('searching by teacher narrows the list', !!byTeacher && byTeacher.rows.length === 2
     && byTeacher.rows.every(r => r.indexOf('Aziza Elnelly') > -1), JSON.stringify(byTeacher && byTeacher.rows));

  const byDate = await dump('/schedules.html?who=admin&act=date');
  ok('a date shows only the schedules that fall on it', !!byDate && byDate.rows.length === 2
     && byDate.rows.every(r => r.indexOf('Haroun Alqirsh') > -1), JSON.stringify(byDate && byDate.rows));

  const byMonday = await dump('/schedules.html?who=admin&act=monday');
  ok('another date shows the other schedule', !!byMonday && byMonday.rows.length === 1
     && byMonday.rows[0].indexOf('Malak Ibrahim') > -1, JSON.stringify(byMonday && byMonday.rows));

  const lessons = await dump('/schedules.html?who=admin&act=lessons');
  ok('the lessons option opens the lessons on their own', !!lessons && lessons.lessonsVisible === true && lessons.listVisible === false);

  const hub = await dump('/hub.html?who=admin&act=hub');
  const items = (hub && hub.items) || [];
  console.log('admin hub: ' + JSON.stringify(items));
  ok('the office hub has no lessons entry outside the schedules box', items.indexOf('الدروس') < 0);
  ok('the office hub still has the schedules box', items.indexOf('الجداول') > -1);

  const supHub = await dump('/hub.html?who=supervision&act=hub');
  const supItems = (supHub && supHub.items) || [];
  console.log('supervision hub: ' + JSON.stringify(supItems));
  ok('supervision keeps its lessons entry, it has no schedules box', supItems.indexOf('الدروس') > -1);

  if (process.env.SHOTS) {
    const shoot = (url, shot, h) => new Promise(r => {
      execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
        '--window-size=390,' + (h || 1100), '--screenshot=' + shot, '--virtual-time-budget=9000',
        'http://127.0.0.1:' + PORT + url], { timeout: 60000 }, () => setTimeout(r, 300));
    });
    await shoot('/schedules.html?who=admin', '/downloads/sched-menu.png', 900);
    await shoot('/schedules.html?who=admin&act=date', '/downloads/sched-list-date.png', 1500);
    await shoot('/schedules.html?who=admin&act=lessons', '/downloads/sched-lessons.png', 1200);
    console.log('shots written');
  }

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
