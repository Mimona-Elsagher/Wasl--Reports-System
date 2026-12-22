/* The student's page: the same split the teacher's page has. It opens on the dashboard, which is
   today's lessons and nothing else, and the card leads with the time; the menu carries the two
   report doors and «جدولي», which is a page of its own, the same way the reports open.
   node test/student-split-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8212;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = new R('2026-12-19T10:00:00').getTime();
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

const LESSONS = [
  /* done with no report: the teacher's badge for that must never reach a student's card */
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: false, status: 'done', has_report: false },
  { lesson_id: 'L2', date: '2026-12-22', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: false },
  { lesson_id: 'L3', date: '2026-12-24', time: '19:00', length: 45, teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh', trial: false }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var tabs = document.getElementById('hub-tabs');
    var today = document.getElementById('hub-today');
    var t = today ? today.innerText.trim() : '';
    if (!tabs || !today || !t || /Loading|جارٍ التحميل/.test(t)) {
      if (tries++ > 300) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    var out = {};
    out.tabsShown = getComputedStyle(tabs).display !== 'none';
    out.tabLabels = [].map.call(document.querySelectorAll('.hub-tab'), function (b) { return b.textContent.trim(); });
    out.startTab = (document.querySelector('.hub-tab.on') || {}).getAttribute
      ? document.querySelector('.hub-tab.on').getAttribute('data-tab') : '';
    out.today = today.textContent.replace(/\\s+/g, ' ').trim();
    /* the time is the loudest thing on the card: it has a box of its own, the length under it
       and the teacher below that */
    var box = today.querySelector('.time-box');
    out.timeBox = !!box;
    out.big = box && box.querySelector('.time-big') ? box.querySelector('.time-big').textContent.trim() : '';
    out.bigSize = box && box.querySelector('.time-big') ? parseFloat(getComputedStyle(box.querySelector('.time-big')).fontSize) : 0;
    out.dur = box && box.querySelector('.time-dur') ? box.querySelector('.time-dur').textContent.trim() : '';
    out.tchr = box && box.querySelector('.time-tchr') ? box.querySelector('.time-tchr').textContent.trim() : '';
    /* the box sits above everything else on the card */
    out.boxFirst = !!(box && box.parentNode && box.parentNode.firstElementChild === box);
    /* a student's card says nothing about a missing report */
    out.badge = /Report missing|ناقص تقرير/.test(today.textContent || '');

    document.getElementById('tab-menu').click();
    var menu = document.getElementById('hub-menu');
    out.menuItems = [].map.call(menu.querySelectorAll('.menu-btn'), function (b) { return b.textContent.trim(); });
    var mine = document.getElementById('hub-schedule');
    out.mineTag = mine ? mine.tagName : '';
    out.mineHref = mine ? (mine.getAttribute('href') || '') : '';
    out.scheduleOnDashboard = !!today.querySelector('#sched-panel, .sched-range');
    document.body.setAttribute('data-view', JSON.stringify(out));
  })();
})();
</script>
</body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (body.action === 'lessonList') return res.end(JSON.stringify({ ok: true, version: 66, lessons: LESSONS }));
      return res.end(JSON.stringify({ ok: true, version: 66 }));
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
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/hub.html') {
    let html = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    html = html.replace('<head>', '<head>' + CLOCK).replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(lang) {
  LANG = lang;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1500', '--virtual-time-budget=20000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('en');
  ok('the student page carries the two tabs', v.tabsShown === true, JSON.stringify(v.tabLabels));
  ok('it opens on the dashboard', v.startTab === 'dash', v.startTab);
  ok('the dashboard is today\'s lessons only', /Menna Nour/.test(v.today || '') && /7:00|19:00/.test(v.today || '')
     && !/22\/12|24\/12/.test(v.today || ''), (v.today || '').slice(0, 140));
  ok('the time has a box of its own, first on the card', v.timeBox === true && v.boxFirst === true);
  ok('the time is the loudest thing on the card', v.bigSize >= 24 && /7:00|19:00/.test(v.big || ''),
     JSON.stringify([v.big, v.bigSize]));
  ok('the length sits under the time', /30 min/.test(v.dur || ''), v.dur);
  ok('and the teacher under the length', /Menna Nour/.test(v.tchr || ''), v.tchr);
  ok('the menu carries the two report doors and جدولي',
     (v.menuItems || []).join(' | ') === 'Monthly reports | Daily reports | My schedule', JSON.stringify(v.menuItems));
  ok('جدولي is a door to its own page, not a panel inside this one',
     v.mineTag === 'A' && v.mineHref === 'student-schedule.html', JSON.stringify([v.mineTag, v.mineHref]));
  ok('the schedule is not on the dashboard', v.scheduleOnDashboard === false);
  ok('a student card never carries the teacher\'s missing-report badge', v.badge === false);

  v = await view('ar');
  ok('Arabic: the tabs and the dashboard', v.tabsShown === true && v.startTab === 'dash');
  ok('Arabic: the menu is التقارير الشهرية · التقارير اليومية · جدولي',
     (v.menuItems || []).join(' | ') === 'التقارير الشهرية | التقارير اليومية | جدولي', JSON.stringify(v.menuItems));
  ok('Arabic: the card still leads with the time, in a box', v.timeBox === true && /٧:٠٠|7:00/.test(v.big || ''), v.big);
  ok('Arabic: the length under it, in Arabic', /دقيقة/.test(v.dur || ''), v.dur);
  ok('Arabic: no missing-report badge on a student card', v.badge === false);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
