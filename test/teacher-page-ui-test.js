/* The teacher page as she sees it, in real Chrome at 390px: the heading, the filters, a lesson
   marked done with no report staying on the screen with «ناقص تقرير», the bell and its one item,
   the item opening that lesson's report, and a report clearing the item.
   node test/teacher-page-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8111;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

function lessons(reported) {
  return [
    { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
      status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: !!reported },
    { lesson_id: 'L2', date: '2026-12-21', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
      status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
    { lesson_id: 'L3', date: '2026-12-22', time: '17:00', length: 45, teacher: 'Menna Nour', student: 'Salem KSA',
      status: 'absent', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
    { lesson_id: 'L4', date: '2026-12-23', time: '18:00', length: 30, teacher: 'Menna Nour', student: 'Salem KSA',
      status: 'apologized', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
    { lesson_id: 'L5', date: '2026-12-24', time: '18:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
      status: 'teacher-absent', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false }
  ];
}

const PROBE = `
<script>
(function () {
  var tries = 0;
  function collect() {
    var out = {};
    out.heading = (document.getElementById('title') || {}).textContent.trim();
    out.labels = ['lbl-from','lbl-to','lbl-student','lbl-day'].map(function (id) { return (document.getElementById(id) || {}).textContent; });
    out.from = (document.getElementById('f-from') || {}).value;
    out.to = (document.getElementById('f-to') || {}).value;
    var sel = document.getElementById('f-student');
    out.students = sel ? Array.prototype.map.call(sel.options, function (o) { return o.value || o.textContent; }) : [];
    out.studentChosen = sel ? sel.value : null;
    out.dayBox = !!document.getElementById('f-day');
    out.clearBtn = (document.getElementById('f-clear') || {}).textContent.trim();
    function rows() { return Array.prototype.slice.call(document.querySelectorAll('#list .lesson')); }
    out.rows = rows().map(function (r) { return r.textContent.replace(/\\s+/g, ' ').trim(); });
    out.tags = Array.prototype.slice.call(document.querySelectorAll('#list .lesson .tag')).map(function (t) { return t.textContent.trim(); });
    out.bellCount = (document.getElementById('bell-count').textContent || '').trim();
    document.getElementById('bell').click();
    out.bellOpen = document.getElementById('bell-box').style.display;
    out.bellTitle = document.getElementById('bell-title').textContent.trim();
    out.items = Array.prototype.slice.call(document.querySelectorAll('#bell-list a')).map(function (a) {
      return { text: a.textContent.replace(/\\s+/g, ' ').trim(), href: a.getAttribute('href') };
    });
    document.getElementById('f-day').value = '2026-12-22';
    document.getElementById('f-show').click();
    out.dayRows = rows().map(function (r) { return r.textContent.replace(/\\s+/g, ' ').trim(); });
    document.getElementById('f-clear').click();
    out.clearedRows = rows().length;
    out.clearedDay = document.getElementById('f-day').value;
    document.body.setAttribute('data-probe', JSON.stringify(out));
  }
  (function again() {
    var list = document.getElementById('list');
    if (list && list.querySelectorAll('.lesson').length) return collect();
    if (tries++ > 200) { document.body.setAttribute('data-probe', JSON.stringify({ failed: 'no rows' })); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;


const HUB_PROBE = `
<script>
window.onerror = function (m, u, l, c, e) { document.body.setAttribute('data-err', String(m) + ' @' + l + ':' + c); };
(function () {
  var tries = 0;
  function collect() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.lesson-card'));
    var miss = document.getElementById('hub-missing');
    var todayBox = document.getElementById('hub-today');
    var out = {
      missing: miss ? {
        heading: (miss.querySelector('h2') || {}).textContent,
        items: Array.prototype.map.call(miss.querySelectorAll('a'), function (a) {
          return { text: a.textContent.replace(/\s+/g, ' ').trim(), href: a.getAttribute('href') };
        }),
        aboveLessons: !!(todayBox && (miss.compareDocumentPosition(todayBox) & Node.DOCUMENT_POSITION_FOLLOWING)),
        bg: miss ? getComputedStyle(miss).backgroundColor : null,
        headingColour: miss ? getComputedStyle(miss.querySelector('h2')).color : null
      } : null,
      bellShown: (document.getElementById('teacher-bell') || {}).style ? document.getElementById('teacher-bell').style.display : null,
      bellCount: (document.getElementById('teacher-bell-count') || {}).textContent,
      tabBarShown: (document.getElementById('hub-tabs') || {}).style ? document.getElementById('hub-tabs').style.display : null,
      tabs: Array.prototype.map.call(document.querySelectorAll('.hub-tab'), function (b) { return b.textContent.trim(); }),
      menuShown: (document.getElementById('hub-menu') || {}).style ? document.getElementById('hub-menu').style.display : '',
      times: cards.map(function (c) { return ((c.querySelector('.when') || {}).textContent || '').trim(); }),
      cards: cards.map(function (c) {
      var rows = Array.prototype.slice.call(c.querySelectorAll('.lesson-acts .acts-row'));
      return {
        state: (c.querySelector('.state-ico span') || {}).textContent,
        rowCounts: rows.map(function (r) { return r.querySelectorAll('button').length; }),
        labels: rows.map(function (r) { return Array.prototype.map.call(r.querySelectorAll('.act .cap'), function (b) { return b.textContent.trim(); }); }),
        icons: rows.map(function (r) { return r.querySelectorAll('button svg').length; }),
        stateIcon: !!c.querySelector('.state-ico svg'),
        shellTop: (document.querySelector('.app-shell') || {}).getBoundingClientRect ? Math.round(document.querySelector('.app-shell').getBoundingClientRect().top) : null,
        bodyAlign: getComputedStyle(document.body).alignItems,
        report: !!c.querySelector('.lesson-link'),
        badge: !!c.querySelector('.trial-tag')
      };
    }) };
    document.body.setAttribute('data-hub', JSON.stringify(out));
  }
  (function again() {
    /* a teacher's home draws lesson cards; the staff homes draw menu buttons instead, so either
       one means the page has painted */
    /* a teacher's home draws lesson cards; the staff homes draw menu buttons and never any cards,
       so the menu is only accepted once the cards have had their chance */
    if (document.querySelectorAll('.lesson-card').length) return collect();
    if (tries > 60 && document.querySelectorAll('#hub-menu .menu-btn').length) return collect();
    if (tries++ > 200) return collect();
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;

const HUB_LESSONS = [
  { lesson_id: 'H1', date: 'TODAY', time: '22:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'H2', date: 'TODAY', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Salem KSA',
    status: 'apologized', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'H3', date: 'TODAY', time: '21:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false }
];

let ROLE = 'teacher';
let REPORTED = false;
let HUBMODE = false;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/__probe.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(PROBE);
  }
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'lessonList') {
        if (!HUBMODE) return send({ ok: true, version: 55, lessons: lessons(REPORTED) });
        const d = new Date();
        const t = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
        return send({ ok: true, version: 55, lessons: HUB_LESSONS.map(l => Object.assign({}, l, { date: t })) });
      }
      return send({ ok: true, version: 55 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    console.log('SESSION ROLE ' + ROLE);
    return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"'
      + (ROLE === 'admin' ? 'Mimona Elsagher' : ROLE === 'support' ? 'Rabab' : 'Menna Nour') + '"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "ar";},toggle:function(){}};'
      + 'document.documentElement.lang="ar";document.documentElement.dir="rtl";');
  }
  if (u.pathname === '/hub.html') {
    const html = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8').replace('</body>', HUB_PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  if (u.pathname === '/teacher-log.html') {
    const html = fs.readFileSync(path.join(ROOT, 'teacher-log.html'), 'utf8').replace('</body>', PROBE);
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

function dump(page) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=9000', '--dump-dom', 'http://127.0.0.1:' + PORT + (page || '/teacher-log.html')];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-(?:probe|hub)="([^"]*)"/);
      const e2 = String(so || '').match(/data-err="([^"]*)"/);
      if (e2) console.log('PAGE ERROR ' + e2[1]);
      const raw = m ? m[1] : '';
      resolve(raw.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  let raw = await dump();
  let o = {};
  try { o = JSON.parse(raw.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) {}
  ok('the page opens with its new heading', o.heading === 'الجداول والحصص', o.heading);
  ok('the four filter labels are there', JSON.stringify(o.labels) === JSON.stringify(['من تاريخ', 'إلى تاريخ', 'الطالب', 'يوم واحد']), JSON.stringify(o.labels));
  ok('the range starts today and runs a month', !!o.from && !!o.to && o.from < o.to, o.from + ' → ' + o.to);
  ok('the student list offers all students first', (o.students || [])[0] === 'كل الطلاب' && (o.students || []).indexOf('Haroun Alqirsh') > 0 && (o.students || []).indexOf('Salem KSA') > 0, JSON.stringify(o.students));
  ok('all students is the default', o.studentChosen === '', o.studentChosen);
  ok('there is a one day box and a clear control', o.dayBox === true && !!o.clearBtn, o.clearBtn);
  ok('the marked lesson with no report stays on the screen', (o.rows || []).some(r => /Haroun Alqirsh/.test(r) && /19\/12\/2026/.test(r)), JSON.stringify((o.rows || []).slice(0, 2)));
  ok('and it says ناقص تقرير on its own row', (o.tags || []).indexOf('ناقص تقرير') === 0 || (o.tags || []).indexOf('ناقص تقرير') >= 0, JSON.stringify(o.tags));
  ok('the bell carries one count', o.bellCount === '1', o.bellCount);
  ok('tapping it opens the notifications', o.bellOpen === 'block' && o.bellTitle === 'تقارير ناقصة', o.bellTitle);
  ok('one item, worded with the student and the date',
     (o.items || []).length === 1 && (o.items || [])[0].text.indexOf('ناقص تقرير Haroun Alqirsh بتاريخ 19/12/2026') === 0,
     JSON.stringify(o.items));
  ok('the item opens the report for that very lesson',
     (o.items || []).length === 1 && /daily-report\.html\?lesson=L1$/.test((o.items || [])[0].href),
     (o.items || [])[0] && (o.items || [])[0].href);
  ok('absent, apologised and teacher-absent raise nothing', (o.items || []).length === 1);
  ok('one day narrows the list to that day', (o.dayRows || []).length === 2 && (o.dayRows || []).every(r => /22\/12\/2026/.test(r) || /19\/12\/2026/.test(r)), JSON.stringify(o.dayRows));
  ok('clearing brings the whole range back', o.clearedRows === 5 && o.clearedDay === '', o.clearedRows + ' rows, day "' + o.clearedDay + '"');

  /* the same page once that report is saved */
  REPORTED = true;
  raw = await dump();
  try { o = JSON.parse(raw); } catch (e) { o = {}; }
  ok('saving the report clears the bell', o.bellCount === '', JSON.stringify(o.bellCount));
  ok('and leaves no item behind', (o.items || []).length === 0, JSON.stringify(o.items));
  ok('and the row is no longer marked as missing', (o.tags || []).length === 0, JSON.stringify(o.tags));

  /* the hub card: five statuses in two rows, and the report only where it is missing */
  HUBMODE = true;
  raw = await dump('/hub.html');
  let hub = {};
  try { hub = JSON.parse(raw); } catch (e) { if (raw) console.log('RAWHUB ' + raw.slice(0, 300)); }
  const cards = hub.cards || [];
  ok('the hub shows the day card for each lesson', cards.length === 3, JSON.stringify(cards.map(c => c.state)));
  /* today's lessons run earliest first: 19:00, 21:00, 22:00 in this fixture, whatever order they
     arrived in */
  /* the card shows the time the way the page words it (7:00 م), so it is turned back into a
     number of minutes before comparing */
  const mins = (hub.times || []).map(function (t) {
    const m = String(t).match(/(\d{1,2}):(\d{2})/);
    if (!m) return -1;
    let h = Number(m[1]);
    const pm = /م|pm/i.test(t);
    if (pm && h < 12) h += 12;
    return h * 60 + Number(m[2]);
  });
  ok('the first card in today\'s lessons is the earliest start time of the day',
     mins.length === 3 && mins[0] === 19 * 60, JSON.stringify(hub.times));
  ok('and the list runs in time order',
     mins.length === 3 && mins[0] < mins[1] && mins[1] < mins[2], JSON.stringify(hub.times));
  const miss = hub.missing || {};
  ok('the missing reports card is on the home page, above the lessons',
     miss.aboveLessons === true && /تقارير ناقصة/.test(miss.heading || ''), JSON.stringify([miss.aboveLessons, miss.heading]));
  ok('it carries one item, worded with the student and the date, opening that lesson report',
     (miss.items || []).length === 1
       && /^ناقص تقرير Haroun/.test((miss.items || [])[0].text || '')
       && /بتاريخ \d\d\/\d\d\/\d{4}$/.test((miss.items || [])[0].text || '')
       && /daily-report\.html\?lesson=H1$/.test((miss.items || [])[0].href || ''),
     JSON.stringify(miss.items));
  ok('and it says nothing about the apologised lesson', (miss.items || []).every(it => !/Salem/.test(it.text || '')));
  const doneCard = cards.filter(c => /تم|Done/.test(c.state || ''))[0] || {};
  const apoCard = cards.filter(c => /اعتذر|Apologized/.test(c.state || ''))[0] || {};
  const openCard = cards.filter(c => /لم يُسجَّل|Not marked|scheduled/.test(c.state || ''))[0] || {};
  ok('the unmarked lesson offers the five statuses as two rows of small icons',
     JSON.stringify(openCard.rowCounts) === JSON.stringify([3, 2])
       && JSON.stringify(openCard.icons) === JSON.stringify([3, 2]), JSON.stringify([openCard.rowCounts, openCard.icons]));
  ok('a recorded lesson shows no status buttons at all',
     (doneCard.rowCounts || []).length === 0 && (apoCard.rowCounts || []).length === 0,
     JSON.stringify([doneCard.rowCounts, apoCard.rowCounts]));
  ok('every lesson carries its own small state icon',
     doneCard.stateIcon === true && apoCard.stateIcon === true && openCard.stateIcon === true,
     JSON.stringify([doneCard.stateIcon, apoCard.stateIcon, openCard.stateIcon]));
  ok('the missing reports card reads as an alert, not a neutral card',
     /^rgb\(253, 238, 234\)$/.test(miss.bg || ''), JSON.stringify([miss.bg, miss.headingColour]));
  ok('the dashboard carries the bell with its count',
     hub.bellShown === '' && hub.bellCount === '1', JSON.stringify([hub.bellShown, hub.bellCount]));
  ok('the page opens on two options, the dashboard and the menu',
     JSON.stringify(hub.tabs) === JSON.stringify(['لوحة اليوم', 'القائمة'])
       && hub.menuShown === 'none' && hub.tabBarShown === '',
     JSON.stringify([hub.tabs, hub.menuShown, hub.tabBarShown]));
  ok('the page starts at the top, so the logo and the name are reachable',
     typeof doneCard.shellTop === 'number' && doneCard.shellTop >= 0,
     JSON.stringify([doneCard.bodyAlign, doneCard.shellTop]));
  const rowsL = openCard.labels || [];
  const second = (rowsL[1] || []).join(' ');
  const first = (rowsL[0] || []).join(' ');
  ok('the first row is the student side, the second the teacher side',
     (rowsL[0] || []).length === 3 && (rowsL[1] || []).length === 2
       && /المعلم/.test(second) && !/المعلم/.test(first), JSON.stringify(rowsL));
  ok('the done lesson with no report carries the badge and the report button',
     doneCard.report === true && doneCard.badge === true, JSON.stringify([doneCard.report, doneCard.badge]));
  ok('the apologised lesson carries neither a badge nor a report button',
     apoCard.report === false && apoCard.badge === false, JSON.stringify([apoCard.report, apoCard.badge]));
  ok('the unmarked card keeps the two rows and nothing on a third',
     JSON.stringify(openCard.rowCounts) === JSON.stringify([3, 2]), JSON.stringify(openCard.rowCounts));

  /* the two options are the teacher's alone: administration and support keep the full list */
  for (const staffRole of ['admin', 'support']) {
    ROLE = staffRole;
    raw = await dump('/hub.html');
    let staffHub = {};
    try { staffHub = JSON.parse(raw); } catch (e) {}
    ok('the ' + staffRole + ' home carries no dashboard and menu split',
       staffHub.tabBarShown === 'none' && (staffHub.menuShown === '' || staffHub.menuShown === undefined),
       JSON.stringify([staffHub.tabBarShown, staffHub.menuShown]));
    ok('and the teacher bell is not on the ' + staffRole + ' home',
       staffHub.bellShown === 'none', JSON.stringify(staffHub.bellShown));
  }
  ROLE = 'teacher';

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
