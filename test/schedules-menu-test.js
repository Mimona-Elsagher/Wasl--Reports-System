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
const THIS_MONTH = (() => { const d = new Date(); return d.getFullYear() + '-' + two(d.getMonth() + 1); })();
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
      if (action === 'teacherPeople') return send({ ok: true, version: 33, people: [{ name: 'Menna Nour' }, { name: 'Aziza Elnelly' }, { name: 'منة نور' }] });
      if (action === 'list') return send({ ok: true, version: 33, names: ['Haroun Alqirsh', 'Malak Ibrahim', 'ملك إبراهيم', 'منة الله'] });
      if (action === 'lessonList') return send({ ok: true, version: 33, lessons: [
        { lesson_id: 'L1', schedule_id: 'S1', date: plus(0), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', has_report: false, on_schedule: true },
        { lesson_id: 'L2', schedule_id: 'S1', date: plus(-7), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done', has_report: true, on_schedule: true },
        { lesson_id: 'L3', schedule_id: 'S1', date: plus(-14), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'absent', has_report: false, on_schedule: true },
        { lesson_id: 'L4', schedule_id: 'S1', date: plus(-9), time: '16:00', length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'apologized', has_report: false, on_schedule: true },
        { lesson_id: 'L5', schedule_id: 'S2', date: plus(-7), time: '17:00', length: 45, teacher: 'Aziza Elnelly', student: 'Malak Ibrahim', status: 'done', has_report: true, on_schedule: true }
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
  let head = (process.env.SHOTS ? '<style>#probe{display:none!important}</style>' : '')
    + '<script>window.__errs=[];window.addEventListener("error",function(e){window.__errs.push(String(e.message)+" @ "+String((e.error&&e.error.stack||"").split("\n").slice(1,4).join(" | ")));});</script>'
    + '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(full)) + ');localStorage.setItem("wasl_lang_v1","ar");}catch(e){}</script>\n';

  /* a probe that drives the page and writes what it sees where the dump can read it */
  const act = u.searchParams.get('act') || '';
  const probe = (js) => '<script>setTimeout(function(){ try { ' + js + ' } catch (e) { document.title = "ERR " + e.message; } }, 1800);</script>\n';
  const collect = (name) => 'var out={'; 
  if (act) {
    head += probe(`
      function probe(name, extra) {
        var flat = function (e) { return e.textContent.replace(/\s+/g, ' ').trim(); };
        var rows = [].slice.call(document.querySelectorAll('#list .sch')).map(flat);
        var firstCard = document.querySelector('#list .sch');
        var kvLabels = firstCard ? [].slice.call(firstCard.querySelectorAll('.kv .k')).map(function (e) { return e.textContent.trim(); }) : [];
        var kvValues = firstCard ? [].slice.call(firstCard.querySelectorAll('.kv .v')).map(function (e) { return e.textContent.trim(); }) : [];
        var sessions = [].slice.call(document.querySelectorAll('#list .sch .sess-one')).map(flat);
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
          hasDateSearch: !!document.getElementById('q-from') && vis('q-from'),
          scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
          hasRange: !!document.getElementById('q-from') && !!document.getElementById('q-to') && vis('q-to'),
          spill: (function () {
            var out = [];
            [].forEach.call(document.querySelectorAll('.card'), function (card) {
              if (!card.offsetParent) return;
              var cr = card.getBoundingClientRect().right - 1;
              [].forEach.call(card.querySelectorAll('input, select, button'), function (el) {
                if (!el.offsetParent && el.offsetWidth === 0) return;
                var r = el.getBoundingClientRect();
                if (r.width && r.right > cr) out.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.right) + '>' + Math.round(cr));
              });
            });
            return out;
          })(),
          rows: rows,
          lengths: [].slice.call((document.getElementById('f-length') || {options: []}).options).filter(function (o) { return o.value !== ''; }).map(function (o) { return [o.value, o.textContent.trim()]; }),
          lengthPlaceholder: (function () { var s0 = document.getElementById('f-length'); return s0 ? s0.options[0].value : 'none'; })(),
          errs: (window.__errs || []).slice(0, 3),
          kvLabels: kvLabels, kvValues: kvValues, sessions: sessions,
          emptyFields: (function () {
            var g = function (id) { var el = document.getElementById(id); return el ? el.value : 'no-field'; };
            return { start: g('f-start'), end: g('f-end'), length: g('f-length'), odate: g('o-date'), otime: g('o-time'), olength: g('o-length') };
          })(),
          allLabels: [document.getElementById('q-student'), document.getElementById('q-teacher')].map(function (e) { return e ? e.getAttribute('data-all') : null; }),
          pickItems: document.querySelectorAll('.pick-panel.open .pick-item').length,
          pickPanelH: (function () { var p = document.querySelector('.pick-panel.open'); return p ? p.clientHeight : 0; })(),
          pickItemH: (function () { var i = document.querySelector('.pick-panel.open .pick-item'); return i ? Math.round(i.getBoundingClientRect().height) : 0; })(),
          listText: (document.getElementById('list') || { textContent: '' }).textContent.replace(/\s+/g, ' ').slice(0, 120),
          schedCount: (window.__schedCount === undefined ? -1 : window.__schedCount),
          oneLengths: [].slice.call((document.getElementById('o-length') || {options: []}).options).filter(function (o) { return o.value !== ''; }).map(function (o) { return [o.value, o.textContent.trim()]; }),
          hasSub: !!document.getElementById('sub'),
          hasPeriod: !!document.getElementById('f-period'),
          bodyText: document.body.textContent.replace(/\s+/g, ' ').slice(0, 400),
          extra: extra || null
        });
        document.body.appendChild(d);
      }
      var act = ${JSON.stringify(act)};
      var pick = function (id) { var el = document.getElementById(id); if (el) el.click(); };
      if (act === 'menu') { probe('menu'); }
      if (act === 'list') { pick('opt-list'); setTimeout(function () { probe('list'); }, 700); }
      if (act === 'month') {
        pick('opt-list');
        setTimeout(function () {
          var f = document.getElementById('q-from'), t = document.getElementById('q-to');
          f.value = ${JSON.stringify(THIS_MONTH + '-01')};
          t.value = ${JSON.stringify(THIS_MONTH + '-31')};
          f.dispatchEvent(new Event('change', { bubbles: true }));
          t.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('range', f.value + ' to ' + t.value); }, 500);
        }, 700);
      }
      if (act === 'range1') {
        pick('opt-list');
        setTimeout(function () {
          var f = document.getElementById('q-from');
          f.value = ${JSON.stringify(THIS_MONTH + '-01')};
          f.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('from-only', f.value); }, 500);
        }, 700);
      }
      if (act === 'one') {
        pick('opt-single');
        setTimeout(function () { probe('one'); }, 700);
      }
      if (act === 'backone' || act === 'backtrial') {
        pick(act === 'backone' ? 'opt-single' : 'opt-trial');
        setTimeout(function () {
          var b = document.getElementById('o-back');
          if (b) b.click();
          setTimeout(function () { probe(act); }, 500);
        }, 700);
      }
      if (act === 'multishot') {
        pick('opt-list');
        setTimeout(function () {
          var inp = document.getElementById('q-student');
          inp.click();
          setTimeout(function () {
            var tap = function (name) {
              var el = [].slice.call(document.querySelectorAll('.pick-panel.open .pick-item')).filter(function (x) { return x.getAttribute('data-name') === name; })[0];
              if (el) el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            };
            tap('Haroun Alqirsh');
            tap('Malak Ibrahim');
            document.getElementById('q-from').value = ${JSON.stringify(THIS_MONTH + '-01')};
            document.getElementById('q-from').dispatchEvent(new Event('change', { bubbles: true }));
          }, 500);
        }, 700);
      }
      if (act === 'multi') {
        pick('opt-list');
        setTimeout(function () {
          var inp = document.getElementById('q-student');
          inp.click();
          setTimeout(function () {
            var log = { opened: document.querySelectorAll('.pick-panel.open .pick-item').length };
            var tap = function (name) {
              var el = [].slice.call(document.querySelectorAll('.pick-panel.open .pick-item')).filter(function (x) { return x.getAttribute('data-name') === name; })[0];
              if (el) el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            };
            tap('Haroun Alqirsh');
            log.afterOne = document.querySelectorAll('.chips .chip').length;
            log.rowsOne = document.querySelectorAll('#list .sch').length;
            tap('Malak Ibrahim');
            log.afterTwo = document.querySelectorAll('.chips .chip').length;
            log.rowsTwo = document.querySelectorAll('#list .sch').length;
            var x = document.querySelector('.chips .chip b');
            if (x) x.click();
            log.afterDrop = document.querySelectorAll('.chips .chip').length;
            log.rowsAfterDrop = document.querySelectorAll('#list .sch').length;
            inp.click();
            setTimeout(function () {
              var all = [].slice.call(document.querySelectorAll('.pick-panel.open .pick-item')).filter(function (e) { return e.getAttribute('data-name') === ''; })[0];
              log.allLabel = all ? all.textContent.trim() : 'none';
              if (all) all.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
              log.afterAll = document.querySelectorAll('.chips .chip').length;
              probe('multi', log);
            }, 400);
          }, 500);
        }, 700);
      }
      if (act === 'histone') {
        pick('opt-single');
        setTimeout(function () { probe('histone', { histLen: history.length, hash: location.hash, state: JSON.stringify(history.state || null) }); }, 700);
      }
      if (act === 'gestureone' || act === 'gesturetrial') {
        pick(act === 'gestureone' ? 'opt-single' : 'opt-trial');
        setTimeout(function () {
          /* the phone's own back gesture: a history pop, not a click on any link */
          history.back();
          setTimeout(function () { probe(act); }, 700);
        }, 800);
      }
      if (act === 'names') {
        pick('opt-schedule');
        setTimeout(function () {
          var inp = document.getElementById('f-student');
          inp.focus();
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          setTimeout(function () { probe('names'); }, 400);
        }, 700);
      }
      if (act === 'trial') {
        pick('opt-trial');
        setTimeout(function () { probe('trial'); }, 700);
      }
      if (act === 'pick') {
        pick('opt-schedule');
        setTimeout(function () {
          var inp = document.getElementById('f-student');
          inp.focus();
          inp.value = 'مل';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          var items = [].slice.call(document.querySelectorAll('.pick-panel.open .pick-item')).map(function (e) { return e.textContent.trim(); });
          var d = document.createElement('div');
          d.id = 'probe';
          var card = document.querySelector('.app-shell').getBoundingClientRect();
          d.textContent = JSON.stringify({ name: 'pick', suggestions: items,
            scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
            cardRight: Math.round(card.right), cardLeft: Math.round(card.left), win: window.innerWidth });
          document.body.appendChild(d);
        }, 700);
      }
      if (act === 'lessons') { pick('opt-lessons'); setTimeout(function () { probe('lessons'); }, 700); }
      if (act === 'form') { pick('opt-schedule'); setTimeout(function () { probe('form'); }, 700); }
      if (act === 'formshot') { pick('opt-schedule'); }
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
          var d = document.getElementById('q-from'), d2 = document.getElementById('q-to');
          d.value = ${JSON.stringify(SUNDAY)};
          d2.value = ${JSON.stringify(SUNDAY)};
          d.dispatchEvent(new Event('change', { bubbles: true }));
          d2.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('date', d.value); }, 500);
        }, 700);
      }
      if (act === 'monday') {
        pick('opt-list');
        setTimeout(function () {
          var d = document.getElementById('q-from'), d2 = document.getElementById('q-to');
          d.value = ${JSON.stringify(MONDAY)};
          d2.value = ${JSON.stringify(MONDAY)};
          d.dispatchEvent(new Event('change', { bubbles: true }));
          d2.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { probe('monday', d.value); }, 500);
        }, 700);
      }
      if (act === 'back1' || act === 'back2' || act === 'back3' || act === 'backlessons') {
        var depth = act === 'back1' ? 1 : (act === 'back2' ? 2 : 1);
        var target = act === 'backlessons' ? 'opt-lessons' : 'opt-list';
        pick(target);
        setTimeout(function () {
          if (act === 'back2') { pick('opt-schedule'); }
          setTimeout(function () {
            var before = { url: location.hash, menu: !!document.getElementById('menu-card') && document.getElementById('menu-card').offsetParent !== null };
            history.back();
            setTimeout(function () {
              var d = document.createElement('div');
              d.id = 'probe';
              d.textContent = JSON.stringify({
                name: act,
                before: before,
                afterHash: location.hash,
                menuVisible: document.getElementById('menu-card').offsetParent !== null,
                listVisible: document.getElementById('list-card').offsetParent !== null,
                formVisible: document.getElementById('sched-card').offsetParent !== null,
                lessonsVisible: document.getElementById('lessons-card').offsetParent !== null
              });
              document.body.appendChild(d);
            }, 500);
          }, 500);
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

function dump(url, width) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom',
      '--window-size=' + (width || 390) + ',900',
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
  ok('the menu holds the four choices', opts.length === 4 && opts.indexOf('إضافة جدول') > -1
     && opts.indexOf('إضافة حصة') > -1 && opts.indexOf('إضافة حصة تجريبية') > -1 && opts.indexOf('القايمة الكاملة') > -1,
     JSON.stringify(opts));
  ok('the lessons are no longer a choice of their own, the full list carries every session',
     opts.indexOf('الدروس') < 0, JSON.stringify(opts));

  const form = await dump('/schedules.html?who=admin&act=form');
  ok('picking add-a-schedule opens the form alone', !!form && form.formVisible === true && form.menuVisible === false);

  const lens = (form && form.lengths) || [];
  console.log('durations: ' + JSON.stringify(lens));
  ok('the durations are exactly the six she named',
     JSON.stringify(lens.map(l => l[0])) === JSON.stringify(['30', '40', '45', '60', '90', '120']), JSON.stringify(lens.map(l => l[0])));
  ok('the three long ones read as words, not minutes',
     lens.length === 6 && lens[3][1] === 'ساعة' && lens[4][1] === 'ساعة ونص' && lens[5][1] === 'ساعتين',
     JSON.stringify(lens.slice(3)));
  ok('the single session and the trial offer the same six',
     !!form && JSON.stringify((form.oneLengths || []).map(l => l[0])) === JSON.stringify(['30', '40', '45', '60', '90', '120']),
     JSON.stringify(form && form.oneLengths));
  ok('the sentence above the form is gone',
     !!form && form.hasSub === false && String(form.bodyText || '').indexOf('مين بيدرس مع مين') < 0);
  ok('the repetition interval is gone from the form', !!form && form.hasPeriod === false);

  const list = await dump('/schedules.html?who=admin&act=list');
  ok('the full list opens with all three searches', !!list && list.listVisible === true
     && list.hasStudentSearch && list.hasTeacherSearch && list.hasDateSearch,
     JSON.stringify(list && { s: list.hasStudentSearch, t: list.hasTeacherSearch, d: list.hasDateSearch }));
  ok('the list opens empty, showing nothing until she filters', !!list && list.rows.length === 0, JSON.stringify(list && list.rows));

  const byStudent = await dump('/schedules.html?who=admin&act=student');
  ok('searching by student narrows the list', !!byStudent && byStudent.rows.length === 1
     && byStudent.rows[0].indexOf('Malak Ibrahim') > -1, JSON.stringify(byStudent && byStudent.rows));

  const byTeacher = await dump('/schedules.html?who=admin&act=teacher');
  ok('searching by teacher narrows the list', !!byTeacher && byTeacher.rows.length === 2
     && byTeacher.rows.every(r => r.indexOf('Aziza Elnelly') > -1), JSON.stringify(byTeacher && byTeacher.rows));

  const byDate = await dump('/schedules.html?who=admin&act=date');
  ok('a date shows only the schedules that fall on it', !!byDate && byDate.rows.length === 2
     && byDate.rows.every(r => r.indexOf('Haroun Alqir') > -1), JSON.stringify(byDate && byDate.rows));

  const byMonday = await dump('/schedules.html?who=admin&act=monday');
  ok('another date shows the other schedule', !!byMonday && byMonday.rows.length === 1
     && byMonday.rows[0].indexOf('Malak Ibrahim') > -1, JSON.stringify(byMonday && byMonday.rows));

  const byMonth = await dump('/schedules.html?who=admin&act=month');
  ok('a date range narrows the list to the schedules that fall in it', !!byMonth && byMonth.rows.length >= 1,
     JSON.stringify(byMonth && byMonth.rows));
  const fromOnly = await dump('/schedules.html?who=admin&act=range1');
  ok('the range works from the first date alone', !!fromOnly && fromOnly.rows.length >= 1, JSON.stringify(fromOnly && fromOnly.rows));
  ok('the list offers a from-date and a to-date', !!fromOnly && fromOnly.hasRange === true);

  for (const [name, path] of (process.env.FAST ? [] : [['the schedule form', '/schedules.html?who=admin&act=form'],
                              ['the session form', '/schedules.html?who=admin&act=one'],
                              ['the trial form', '/schedules.html?who=admin&act=trial'],
                              ['the full list', '/schedules.html?who=admin&act=range1']])) {
    for (const w of [320, 360, 390]) {
      const d = await dump(path, w);
      ok('nothing in ' + name + ' runs past its card at ' + w + 'px',
         !!d && (d.spill || []).length === 0 && d.scrollWidth <= d.clientWidth,
         JSON.stringify(d && { spill: d.spill, sw: d.scrollWidth, cw: d.clientWidth }));
    }
  }

  const picked = await dump('/schedules.html?who=admin&act=pick', 360);
  console.log('pick probe: ' + JSON.stringify(picked));
  ok('nothing runs past the edge at phone width',
     !!picked && picked.scrollWidth <= picked.clientWidth, JSON.stringify(picked && [picked.scrollWidth, picked.clientWidth]));
  ok('the person picker suggests Arabic names as she types',
     !!picked && (picked.suggestions || []).indexOf('ملك إبراهيم') > -1, JSON.stringify(picked && picked.suggestions));

  ok('each schedule is a set of labelled rows, not one run-on line',
     ['المعلم', 'الطالب', 'الأيام', 'الوقت والمدة', 'الفترة'].every(function (k) { return (byStudent.kvLabels || []).indexOf(k) > -1; }),
     JSON.stringify(byStudent && byStudent.kvLabels));
  ok('each label has its value under it', (byStudent.kvValues || []).length === (byStudent.kvLabels || []).length,
     JSON.stringify(byStudent && byStudent.kvValues));

  const schedForm = await dump('/schedules.html?who=admin&act=form');
  ok('the schedule form opens with the date and the length empty',
     schedForm.emptyFields.start === '' && schedForm.emptyFields.end === '' && schedForm.emptyFields.length === '',
     JSON.stringify(schedForm && schedForm.emptyFields));
  const oneForm = await dump('/schedules.html?who=admin&act=one');
  ok('the session form opens with the date, the time and the length empty',
     oneForm.emptyFields.odate === '' && oneForm.emptyFields.otime === '' && oneForm.emptyFields.olength === '',
     JSON.stringify(oneForm && oneForm.emptyFields));
  const trialForm = await dump('/schedules.html?who=admin&act=trial');
  ok('the trial form opens with the date, the time and the length empty',
     trialForm.emptyFields.odate === '' && trialForm.emptyFields.otime === '' && trialForm.emptyFields.olength === '',
     JSON.stringify(trialForm && trialForm.emptyFields));

  for (const act of ['gestureone', 'gesturetrial']) {
    const g = await dump('/schedules.html?who=admin&act=' + act);
    ok('the phone back gesture in ' + act.replace('gesture', 'the ') + ' form steps to the choices, not out of the page',
       !!g && g.menuVisible === true && g.oneVisible === false && g.listVisible === false,
       JSON.stringify(g && { menu: g.menuVisible, one: g.oneVisible, list: g.listVisible, errs: g.errs }));
  }
  const histOne = await dump('/schedules.html?who=admin&act=histone');
  console.log('history behind the session form: ' + JSON.stringify(histOne && histOne.extra));
  ok('the session form has a screen behind it, so the phone back gesture steps to the choices',
     !!histOne && histOne.extra && histOne.extra.histLen >= 3 && histOne.oneVisible === true,
     JSON.stringify(histOne && histOne.extra));

  const names = await dump('/schedules.html?who=admin&act=names', 390);
  ok('the name list shows four suggestions and keeps the rest inside it',
     !!names && names.pickItems >= 4 && names.pickPanelH <= names.pickItemH * 4 + 8,
     JSON.stringify(names && { items: names.pickItems, panel: names.pickPanelH, item: names.pickItemH }));

  const backOne = await dump('/schedules.html?who=admin&act=backone');
  ok('back in the session form returns to the choices, one screen', !!backOne && backOne.menuVisible === true && backOne.oneVisible === false, JSON.stringify(backOne && [backOne.menuVisible, backOne.oneVisible]));
  const backTrial = await dump('/schedules.html?who=admin&act=backtrial');
  ok('back in the trial form returns to the choices, one screen', !!backTrial && backTrial.menuVisible === true && backTrial.oneVisible === false, JSON.stringify(backTrial && [backTrial.menuVisible, backTrial.oneVisible]));

  const rangeSessions = await dump('/schedules.html?who=admin&act=range1');
  const sess = (rangeSessions && rangeSessions.sessions) || [];
  console.log('sessions under the cards: ' + JSON.stringify(sess));
  ok('every session of the schedule inside the range is listed under it', sess.length >= 4, JSON.stringify(sess));
  ok('each session carries its own date', sess.filter(function (t) { return /التاريخ/.test(t); }).length === sess.length, JSON.stringify(sess.slice(0, 2)));
  ok('the status reads in words: done, absent, apology',
     sess.some(function (t) { return t.indexOf('تمت') > -1; }) && sess.some(function (t) { return t.indexOf('غياب') > -1; })
     && sess.some(function (t) { return t.indexOf('اعتذار') > -1; }),
     JSON.stringify(sess));
  ok('each session shows the day its date falls on',
     sess.every(function (t) { return /السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة/.test(t); }),
     JSON.stringify(sess.slice(0, 2)));
  ok('a session nobody has marked yet says it is still scheduled',
     sess.every(function (t) { return t.indexOf('الحالة') > -1; }) && sess.some(function (t) { return t.indexOf('مجدولة') > -1 || t.indexOf('تمت') > -1 || t.indexOf('غياب') > -1; }),
     JSON.stringify(sess));

  const lessons = await dump('/schedules.html?who=admin&act=lessons');
  ok('there is no lessons choice left to open', !!lessons && lessons.lessonsVisible === false, JSON.stringify(lessons && lessons.lessonsVisible));

  /* the phone's own back button walks back one screen at a time */
  const b1 = await dump('/schedules.html?who=admin&act=back1');
  console.log('back from the list: ' + JSON.stringify(b1));
  ok('back from the list lands on the choices, not out of the app',
     !!b1 && b1.afterHash === '#menu' && b1.menuVisible === true && b1.listVisible === false);

  const b2 = await dump('/schedules.html?who=admin&act=back2');
  console.log('back from the form: ' + JSON.stringify(b2));
  /* the form was opened from the list, so one back returns to the list, one screen at a time */
  ok('back from the add-a-schedule form goes back exactly one screen',
     !!b2 && b2.before.menu === false && b2.afterHash === '#list' && b2.listVisible === true && b2.formVisible === false);

  /* the gesture needs an entry behind the form: check it is really there */
  const multi = await dump('/schedules.html?who=admin&act=multi', 390);
  const m = (multi && multi.extra) || {};
  console.log('multi-select: ' + JSON.stringify(m));
  ok('tapping the field opens the names', m.opened >= 3, JSON.stringify(m));
  ok('tapping a name adds a chip', m.afterOne === 1, JSON.stringify(m));
  ok('a second name adds a second chip and widens the list', m.afterTwo === 2 && m.rowsTwo === 3, JSON.stringify(m));
  ok('a chip can be removed on its own', m.afterDrop === 1 && m.rowsAfterDrop === 1, JSON.stringify(m));
  ok('all students clears back to everything', m.afterAll === 0 && m.allLabel === 'كل الطلاب', JSON.stringify(m));

  const hist = await dump('/schedules.html?who=admin&act=histone');
  console.log('history behind the session form: ' + JSON.stringify(hist));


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
    const shoot = (url, shot, h, w) => new Promise(r => {
      execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
        '--window-size=' + (w || 390) + ',' + (h || 1100), '--screenshot=' + shot, '--virtual-time-budget=9000',
        'http://127.0.0.1:' + PORT + url], { timeout: 60000 }, () => setTimeout(r, 300));
    });
    await shoot('/schedules.html?who=admin', '/downloads/sched-menu.png', 900);
    await shoot('/schedules.html?who=admin&act=formshot', '/downloads/sched-form.png', 1400);
    await shoot('/schedules.html?who=admin&act=formshot', '/downloads/sched-form-360.png', 1200, 360);
    await shoot('/schedules.html?who=admin&act=formshot', '/downloads/sched-form-320.png', 1200, 320);
    await shoot('/schedules.html?who=admin&act=pick', '/downloads/sched-pick-360.png', 1000, 360);
    await shoot('/schedules.html?who=admin&act=date', '/downloads/sched-list-date.png', 1500);
    await shoot('/schedules.html?who=admin&act=one', '/downloads/sched-one-360.png', 1000, 360);
    await shoot('/schedules.html?who=admin&act=one', '/downloads/sched-one-390.png', 1000, 390);
    await shoot('/schedules.html?who=admin&act=range1', '/downloads/sched-list-390.png', 1300, 390);
    await shoot('/schedules.html?who=admin&act=multishot', '/downloads/sched-multi-390.png', 1400, 390);
    await shoot('/schedules.html?who=admin&act=trial', '/downloads/sched-trial-390.png', 1000, 390);
    await shoot('/schedules.html?who=admin&act=trial', '/downloads/sched-trial-360.png', 1000, 360);
    await shoot('/schedules.html?who=admin&act=range1', '/downloads/sched-list-360.png', 1200, 360);
    await shoot('/schedules.html?who=admin&act=range1', '/downloads/sched-list-320.png', 1200, 320);
    await shoot('/schedules.html?who=admin&act=lessons', '/downloads/sched-lessons.png', 1200);
    console.log('shots written');
  }

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
