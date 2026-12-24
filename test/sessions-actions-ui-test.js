/* The five actions on a session in "Sessions in this period": three statuses, edit and
   delete, who may use them, and what a refusal says. Real Chrome at 390px, Arabic.
   node test/sessions-actions-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8104;

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1', time: '19:00', length: 30,
    start_date: '2026-12-21', end_date: '2027-01-31', period: 'weekly', state: 'active' }
];

function seed() {
  return [
    { lesson_id: 'L1', schedule_id: 'S1', date: '2026-12-21', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', marked_by: '', marked_role: '', trial: false },
    { lesson_id: 'L2', schedule_id: 'S1', date: '2026-12-28', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false },
    { lesson_id: 'L3', schedule_id: 'S1', date: '2027-01-04', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'absent', marked_by: 'Mimona Elsagher', marked_role: 'admin', trial: false }
  ];
}

let LESSONS = seed();
let posted = [];
let currentRole = 'admin';

function canSet(role, me, l) {
  if (!l.status) return true;
  if (role === 'admin') return true;
  if (role === 'support') return String(l.marked_role || '') === 'support';
  if (role === 'teacher') return String(l.marked_role || '') === 'teacher' && l.teacher === me;
  return false;
}
function locked(l) {
  return { ok: false, error: 'locked', version: 48, lesson_id: l.lesson_id, recorded_by: l.marked_by || '', recorded_role: l.marked_role || '' };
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
      const me = currentRole === 'admin' ? 'Mimona Elsagher' : 'Rabab';
      const byId = id => LESSONS.filter(l => l.lesson_id === id)[0];
      if (body.action === 'scheduleList') return send({ ok: true, version: 48, schedules: SCHEDULES });
      if (body.action === 'lessonList') return send({ ok: true, version: 48, lessons: LESSONS });
      if (body.action === 'teacherPeople') return send({ ok: true, version: 48, people: [{ name: 'Menna Nour' }, { name: 'Aziza Elnelly' }] });
      if (body.action === 'list') return send({ ok: true, version: 48, names: ['Haroun Alqirsh'] });
      if (body.action === 'lessonMark') {
        const l = byId(body.lesson_id);
        if (!l) return send({ ok: false, error: 'lesson not found', version: 48 });
        if (currentRole === 'teacher' && l.status) {
          return send({ ok: false, error: 'mark-final', version: 49, lesson_id: l.lesson_id, recorded_by: l.marked_by || '', recorded_role: l.marked_role || '' });
        }
        const clearing = body.status === '' || body.status === 'clear';
        if (clearing && currentRole !== 'admin') return send({ ok: false, error: 'only-admin-clears', version: 48 });
        if (!clearing && !canSet(currentRole, me, l)) return send(locked(l));
        if (clearing) { l.status = ''; l.marked_by = ''; l.marked_role = ''; return send({ ok: true, version: 48, status: '' }); }
        l.status = body.status; l.marked_by = me; l.marked_role = currentRole;
        return send({ ok: true, version: 48, status: body.status, recorded_role: currentRole });
      }
      if (body.action === 'lessonEdit') {
        const l = byId(body.lesson_id);
        if (!l) return send({ ok: false, error: 'lesson not found', version: 48 });
        if (!canSet(currentRole, me, l)) return send(locked(l));
        if (body.clear === true && currentRole !== 'admin') return send({ ok: false, error: 'only-admin-clears', version: 48 });
        if (body.date) l.date = body.date;
        if (body.time) l.time = body.time;
        if (body.length) l.length = Number(body.length);
        if (body.status) { l.status = body.status; l.marked_by = me; l.marked_role = currentRole; }
        if (body.clear === true) { l.status = ''; l.marked_by = ''; l.marked_role = ''; }
        return send({ ok: true, version: 48, lesson_id: l.lesson_id });
      }
      if (body.action === 'lessonDelete') {
        const l = byId(body.lesson_id);
        if (!l) return send({ ok: false, error: 'lesson not found', version: 48 });
        if (!canSet(currentRole, me, l)) return send(locked(l));
        LESSONS = LESSONS.filter(x => x.lesson_id !== body.lesson_id);
        return send({ ok: true, version: 48, lesson_id: body.lesson_id });
      }
      return send({ ok: true, version: 48 });
    });
    return;
  }
  if (u.pathname === '/frame.html') {
    const src = '/schedules.html' + (u.searchParams.get('src') || '');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}iframe{border:0;width:390px;height:2000px;display:block}</style></head><body>'
      + '<iframe id="f" src="' + src + '"></iframe>'
      + '<script>setTimeout(function(){var d=document.getElementById("f").contentDocument;var p=d.getElementById("probe");var o=document.createElement("div");o.id="probe";o.textContent=p?p.textContent:JSON.stringify({missing:true,title:d.title});document.body.appendChild(o);},22000);<\/script>'
      + '</body></html>');
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  if (u.pathname === '/schedules.html') {
    const lang = u.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const flow = u.searchParams.get('flow') || 'admin-all';
    const sess = JSON.stringify({ role: currentRole, name: currentRole === 'admin' ? 'Mimona Elsagher' : 'Rabab', pass: 'p', token: 'tok', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    body = body.replace('<head>', `<head>
<style>#probe{display:none!important}</style>
<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','${lang}');}catch(e){}
window.__dlg = 0;
window.confirm = function () { window.__dlg++; return true; };
window.alert = function () { window.__dlg++; };
(function () {
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function until(fn, ms) {
    var end = Date.now() + (ms || 12000);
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
  function set(id, v) { var el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }
  var FLOW = ${JSON.stringify(flow)};
  setTimeout(async function () {
    var out = { flow: FLOW, role: ${JSON.stringify('')} };
    try {
      out.role = (JSON.parse(localStorage.getItem('wasl_role_v1')) || {}).role;
      document.getElementById('opt-list').click();
      await wait(300);
      set('q-from', '2026-12-01');
      set('q-to', '2027-01-31');
      await until(function () { return document.querySelectorAll('#list .sess-one').length === 3; }, 12000);
      var rows = [].slice.call(document.querySelectorAll('#list .sess-one'));
      out.rowCount = rows.length;
      out.rowText = rows.map(function (r) { return flat(r); });
      out.buttons = rows.map(function (r) {
        return [].slice.call(r.querySelectorAll('.sess-acts .mini')).map(function (b) {
          /* an icon button has no word of its own: mark it so a test can tell the two apart */
          var face = b.querySelector('svg') ? '[icon:' + (b.getAttribute('aria-label') || '') + ']' : flat(b);
          return face + (b.className.indexOf('on') > -1 ? '*' : '') + (b.className.indexOf('locked') > -1 ? '!' : '');
        });
      });
      /* the one dropdown that changes the state, with only what this role may set offered */
      out.selects = rows.map(function (r) {
        var sel = r.querySelector('.status-select');
        if (!sel) return null;
        return {
          label: flat(r.querySelector('.pick-lbl')),
          value: sel.value,
          shown: flat(sel.options[sel.selectedIndex] || {}),
          placeholder: sel.className.indexOf('placeholder') > -1,
          locked: sel.className.indexOf('locked') > -1,
          options: [].slice.call(sel.options).map(function (o) {
            return { value: o.value, text: flat(o), disabled: o.disabled };
          })
        };
      });
      out.stateWords = rows.map(function (r) { return flat(r.querySelector('.sess-state')); });
      /* no status button may cross the card it belongs to, and nothing may widen the page */
      out.overflow = rows.map(function (r) {
        var card = r.getBoundingClientRect();
        return [].slice.call(r.querySelectorAll('.sess-acts .mini')).filter(function (b) {
          var bb = b.getBoundingClientRect();
          return bb.right > card.right + 0.5 || bb.left < card.left - 0.5;
        }).length;
      });
      out.scrollWidth = document.documentElement.scrollWidth;
      out.clientWidth = document.documentElement.clientWidth;
      out.countLine = flat(document.querySelector('.sessions-block .block-head'));

      function mark(lessonId, st) {
        /* the teacher's small icons where they exist, the dropdown everywhere else */
        var b = document.querySelector('#list [data-smark="' + lessonId + '"][data-st="' + st + '"]');
        if (b) return b.click();
        var sel = document.querySelector('#list [data-sstatus="' + lessonId + '"]');
        if (!sel) return;
        sel.value = st;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      function msgNow() { return flat(document.getElementById('msg')); }

      if (FLOW === 'admin-all') {
        /* three statuses, on a lesson the teacher recorded */
        mark('L2', 'absent');
        await until(function () { return msgNow().length > 3; });
        out.afterAbsent = msgNow();
        await wait(600);
        /* the clear option puts it back to still scheduled */
        mark('L2', 'clear');
        await until(function () { return /مجدولة|scheduled/.test(msgNow()); });
        out.afterClear = msgNow();
        await wait(600);
        /* edit: a new time */
        document.querySelector('#list [data-sedit="L3"]').click();
        await wait(300);
        out.editorShown = !!document.getElementById('s-time');
        var tSel = document.getElementById('s-teacher');
        out.teacherShown = !!tSel;
        out.teacherValue = tSel ? tSel.value : '';
        out.teacherChoices = tSel ? [].map.call(tSel.options, function (o) { return o.value; }) : [];
        set('s-time', '20:00');
        document.querySelector('#list [data-ssave="L3"]').click();
        await until(function () { return /تم الحفظ|Saved/.test(msgNow()); });
        out.afterEdit = msgNow();
        await wait(700);
        /* delete one row, and only one */
        var del = document.querySelector('#list [data-sdel="L1"]');
        del.click();
        await wait(250);
        out.armedLabel = del.textContent;
        out.rowsBeforeDelete = document.querySelectorAll('#list .sess-one').length;
        del.click();
        await until(function () { return document.querySelectorAll('#list .sess-one').length === 2; }, 8000);
        out.rowsAfterDelete = document.querySelectorAll('#list .sess-one').length;
        out.afterDelete = msgNow();
        out.countAfter = flat(document.querySelector('.sessions-block .block-head'));
        out.leftIds = [].slice.call(document.querySelectorAll('#list [data-sedit]')).map(function (b) { return b.getAttribute('data-sedit'); });
      } else if (FLOW === 'admin-read') {
        /* nothing is changed: the read-only pass that checks the words in English */
      } else if (FLOW === 'teacher') {
        /* the unrecorded lesson is open, the recorded one is not, and it says why */
        mark('L1', 'absent');
        await until(function () { return msgNow().length > 3; });
        out.teacherOwnMark = msgNow();
        await wait(700);
        mark('L2', 'done');
        await until(function () { return /مسجّلة|recorded/.test(msgNow()); });
        out.teacherFinal = msgNow();
        out.teacherButtons = [].slice.call(document.querySelectorAll('#list .sess-one')).map(function (r) {
          return [].slice.call(r.querySelectorAll('.sess-acts .mini')).map(function (b) {
            return flat(b) + (b.className.indexOf('locked') > -1 ? '!' : '');
          }).join('|');
        });
      } else {
        /* support: the unrecorded lesson is open to them */
        mark('L1', 'done');
        await until(function () { return msgNow().length > 3; });
        out.supportOwnMark = msgNow();
        await wait(700);
        /* the teacher-recorded one is not */
        mark('L2', 'absent');
        await until(function () { return /سجّلها|recorded by/.test(msgNow()); });
        out.supportLockedStatus = msgNow();
        document.querySelector('#list [data-sedit="L2"]').click();
        await wait(300);
        document.querySelector('#list [data-ssave="L2"]').click();
        await until(function () { return /سجّلها|recorded by/.test(msgNow()); });
        out.supportLockedEdit = msgNow();
        /* the row is still open in its editor: close it before trying the delete */
        document.querySelector('#list [data-scancel]').click();
        await wait(300);
        var d2 = document.querySelector('#list [data-sdel="L2"]');
        d2.click(); await wait(250);
        d2.click();
        await until(function () { return /سجّلها|recorded by/.test(msgNow()); });
        out.supportLockedDelete = msgNow();
        out.rowsLeft = document.querySelectorAll('#list .sess-one').length;
        out.dialogs = window.__dlg || 0;
      }
      out.dialogs = window.__dlg || 0;
    } catch (e) { out.error = String(e && e.message); }
    var d = document.createElement('div');
    d.id = 'probe';
    d.textContent = JSON.stringify(out);
    document.body.appendChild(d);
  }, 1300);
})();
</script>`);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function render(url, shot) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=500,2000', '--virtual-time-budget=45000', '--screenshot=' + shot,
      '--dump-dom', 'http://127.0.0.1:' + PORT + '/frame.html?src=' + encodeURIComponent(url.replace('/schedules.html', ''))];
    execFile('/usr/bin/google-chrome', args, { timeout: 110000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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

  LESSONS = seed(); posted = []; currentRole = 'admin';
  const admin = await render('/schedules.html?lang=ar&flow=admin-all', '/downloads/wasl-sessions-admin-ar.png');
  const sentAdmin = posted.filter(p => /^lesson(Mark|Edit|Delete)$/.test(p.action || ''));
  console.log('admin: ' + JSON.stringify(admin));

  LESSONS = seed(); posted = []; currentRole = 'support';
  const support = await render('/schedules.html?lang=ar&flow=support', '/downloads/wasl-sessions-support-ar.png');
  const sentSupport = posted.filter(p => /^lesson(Mark|Edit|Delete)$/.test(p.action || ''));
  console.log('support: ' + JSON.stringify(support));

  LESSONS = seed(); posted = []; currentRole = 'admin';
  const adminEn = await render('/schedules.html?lang=en&flow=admin-read', '/downloads/wasl-sessions-admin-en.png');

  LESSONS = seed(); posted = []; currentRole = 'teacher';
  const teacher = await render('/schedules.html?lang=ar&flow=teacher', '/downloads/wasl-sessions-teacher-ar.png');
  console.log('teacher: ' + JSON.stringify(teacher));

  ok('in English an unrecorded lesson shows the prompt and a recorded one its own word',
     adminEn && adminEn.selects[0].value === '' && adminEn.selects[0].shown === 'Choose'
     && adminEn.selects[0].placeholder === true
     && adminEn.selects[1].value === 'done' && adminEn.selects[1].shown === 'Attended'
     && adminEn.selects[1].placeholder === false,
     JSON.stringify([adminEn && adminEn.selects[0] && adminEn.selects[0].shown,
                     adminEn && adminEn.selects[1] && adminEn.selects[1].shown]));

  /* ---- the row itself ---- */
  ok('each session carries one status dropdown, edit and delete, and its state',
     admin && admin.buttons.length === 3 && admin.buttons.every(b => b.length === 2)
     && admin.selects.every(s2 => s2 && s2.options.length === 7)
     && admin.stateWords[0] === '' && admin.stateWords[1] === 'تمت',
     JSON.stringify([admin && admin.buttons[0], admin && admin.selects && admin.selects[0]]));
  ok('the edit and the delete on a session are a pencil and a basket, not two words',
     admin && admin.buttons.every(b => b.length === 2 && b.every(x => x.indexOf('[icon:') === 0)),
     JSON.stringify(admin && admin.buttons[0]));
  ok('no status button crosses its card, and the page does not widen',
     admin && admin.overflow && admin.overflow.every(n => n === 0)
       && admin.scrollWidth <= admin.clientWidth,
     JSON.stringify([admin && admin.overflow, admin && admin.scrollWidth, admin && admin.clientWidth]));
  ok('the list is the prompt, then the five, then the clear choice for administration',
     admin && admin.selects[0].options.map(o => o.text).join('|') === 'اختر|تمت|غياب|اعتذار|غياب من المعلم|اعتذار من المعلم|ما زالت مجدولة'
     && admin.selects[0].options[6].value === 'clear',
     admin && admin.selects[0].options.map(o => o.text).join('|'));
  ok('an unrecorded lesson shows no state at all, only the dropdown prompt',
     admin && admin.stateWords[0] === '',
     JSON.stringify([admin && admin.stateWords[0]]));
  ok('an unrecorded lesson shows the prompt, not a state',
     admin && admin.selects[0].value === '' && admin.selects[0].shown === 'اختر'
     && admin.selects[0].placeholder === true,
     JSON.stringify([admin && admin.selects[0].value, admin && admin.selects[0].shown]));
  ok('a recorded lesson shows that state\'s own word',
     admin && admin.selects[1].value === 'done' && admin.selects[1].shown === 'تمت'
     && admin.selects[1].placeholder === false && admin.stateWords[1] === 'تمت',
     JSON.stringify([admin && admin.selects[1].value, admin && admin.selects[1].shown]));
  ok('the first session row is the earliest date in the filtered range',
     admin && (function () {
       const dates = admin.rowText.map(t => (t.match(/\d{4}-\d{2}-\d{2}/) || [])[0]).filter(Boolean);
       return dates.length > 1 && dates[0] === dates.slice().sort()[0];
     })(),
     admin && admin.rowText.map(t => (t.match(/\d{4}-\d{2}-\d{2}/) || [])[0]).join(','));

  ok('the row still shows student, teacher, date, time and status',
     admin && /Haroun Alqirsh/.test(admin.rowText[0]) && /Menna Nour/.test(admin.rowText[0])
     && /2026-12-21/.test(admin.rowText[0]) && /19:00/.test(admin.rowText[0]),
     admin && admin.rowText[0]);
  ok('no sideways scroll at 390px', admin && admin.scrollWidth === admin.clientWidth,
     JSON.stringify([admin && admin.scrollWidth, admin && admin.clientWidth]));
  ok('no browser dialog anywhere in the flow', admin && admin.dialogs === 0, admin && admin.dialogs);

  /* ---- admin ---- */
  ok('admin sets a status on a lesson the teacher recorded', admin && /تم الحفظ/.test(admin.afterAbsent || '')
     && sentAdmin.some(p => p.action === 'lessonMark' && p.lesson_id === 'L2' && p.status === 'absent'),
     JSON.stringify([admin && admin.afterAbsent, sentAdmin.map(p => p.action + ':' + (p.status || ''))]));
  ok('choosing the clear option puts a lesson back to still scheduled', admin && /مجدولة/.test(admin.afterClear || ''),
     admin && admin.afterClear);
  ok('edit opens the same fields and saves', admin && admin.editorShown === true && /تم الحفظ/.test(admin.afterEdit || '')
     && sentAdmin.some(p => p.action === 'lessonEdit' && p.lesson_id === 'L3' && p.time === '20:00'),
     JSON.stringify(sentAdmin.filter(p => p.action === 'lessonEdit')));
  ok('the edit form carries the teacher as a field of its own, with the lesson\'s teacher chosen',
     admin && admin.teacherShown === true && admin.teacherValue === 'Menna Nour'
       && admin.teacherChoices.indexOf('Aziza Elnelly') > -1,
     JSON.stringify([admin && admin.teacherValue, admin && admin.teacherChoices]));
  ok('saving the edit sends the teacher with it',
     sentAdmin.some(p => p.action === 'lessonEdit' && p.lesson_id === 'L3' && p.teacher === 'Menna Nour'),
     JSON.stringify(sentAdmin.filter(p => p.action === 'lessonEdit').map(p => p.teacher)));
  ok('the delete arms first and names the lesson',
     admin && /^احذف 21\/12 19:00؟ اضغط مرة أخرى$/.test(admin.armedLabel || ''), admin && admin.armedLabel);
  ok('the delete removes exactly one lesson and leaves its neighbours',
     admin && admin.rowsBeforeDelete === 3 && admin.rowsAfterDelete === 2
     && admin.leftIds.join(',') === 'L2,L3' && sentAdmin.filter(p => p.action === 'lessonDelete').length === 1,
     JSON.stringify([admin && admin.rowsBeforeDelete, admin && admin.rowsAfterDelete, admin && admin.leftIds]));
  ok('the count above the block follows the delete',
     admin && /\u0662/.test(admin.countAfter || '') && admin.countAfter !== admin.countLine,
     JSON.stringify([admin && admin.countLine, admin && admin.countAfter]));

  /* ---- support ---- */
  ok('support sets a status on a lesson nobody recorded', support && /تم الحفظ/.test(support.supportOwnMark || '')
     && sentSupport.some(p => p.action === 'lessonMark' && p.lesson_id === 'L1'),
     JSON.stringify([support && support.supportOwnMark]));
  ok('support is refused the status on a teacher-recorded lesson, and told who recorded it',
     support && /سجّلها المعلم Menna Nour/.test(support.supportLockedStatus || '')
     && /الإدارة وحدها تعدّلها/.test(support.supportLockedStatus || ''), support && support.supportLockedStatus);
  ok('support is refused the edit there too', support && /سجّلها المعلم/.test(support.supportLockedEdit || ''),
     support && support.supportLockedEdit);
  ok('support is refused the delete there too', support && /سجّلها المعلم/.test(support.supportLockedDelete || ''),
     support && support.supportLockedDelete);
  const l2 = LESSONS.filter(l => l.lesson_id === 'L2')[0];
  ok('nothing of the teacher-recorded lesson changed, and no row went missing',
     support && support.rowsLeft === 3 && l2 && l2.status === 'done' && l2.marked_by === 'Menna Nour'
     && l2.marked_role === 'teacher' && l2.time === '19:00',
     JSON.stringify([support && support.rowsLeft, l2]));
  ok('support is offered the prompt and the five, and no way to clear one',
     support && support.selects.every(s2 => s2 && s2.options.length === 6
       && s2.options.every(o => o.value !== 'clear')
       && s2.options.filter(o => o.value !== '').length === 5),
     JSON.stringify(support && support.selects && support.selects[0] && support.selects[0].options));
  ok('support cannot touch a lesson administration recorded: locked, every status disabled',
     support && support.selects[2] && support.selects[2].value === 'absent'
     && support.selects[2].shown === 'غياب'
     && support.selects[2].locked === true
     && support.selects[2].options.length === 6
     && support.selects[2].options.every(o => o.disabled),
     JSON.stringify(support && support.selects && support.selects[2]));
  ok('support sees no browser dialog either', support && support.dialogs === 0, support && support.dialogs);

  /* ---- a teacher never reaches this page: it is staff-only, and the teacher's
     final-mark rule lives on the hub, where they mark from ---- */
  ok('a teacher is sent away from the schedules page to the hub',
     teacher && teacher.missing === true, JSON.stringify(teacher));

  ok('no page errors', !(admin && admin.error) && !(support && support.error) && !(teacher && teacher.error),
     JSON.stringify([admin && admin.error, support && support.error, teacher && teacher.error]));

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
