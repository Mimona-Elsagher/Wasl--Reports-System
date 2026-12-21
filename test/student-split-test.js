/* The student's page: the same split the teacher's page has. It opens on the dashboard, which is
   today's lessons and nothing else; the menu carries the two report doors and «جدولي», which opens
   the student's own schedule — the teacher, the days, the time, the length — with two dates under
   it to look at any stretch.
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
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: 'done', trial: false, has_report: true },
  { lesson_id: 'L2', date: '2026-12-22', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', status: '', trial: false, has_report: false },
  { lesson_id: 'L3', date: '2026-12-24', time: '19:00', length: 45, teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh', status: '', trial: false, has_report: false }
];

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '6,1,3', time: '19:00', length: 30,
    start_date: '2026-12-01', end_date: '2027-03-01', period: 'weekly', state: 'active' }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var tabs = document.getElementById('hub-tabs');
    var today = document.getElementById('hub-today');
    if (!tabs || !today || !today.children.length) {
      if (tries++ > 300) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    var out = {};
    out.tabsShown = getComputedStyle(tabs).display !== 'none';
    out.tabLabels = [].map.call(document.querySelectorAll('.hub-tab'), function (b) { return b.textContent.trim(); });
    out.startTab = (document.querySelector('.hub-tab.on') || {}).getAttribute
      ? document.querySelector('.hub-tab.on').getAttribute('data-tab') : '';
    out.today = today.textContent.replace(/\\s+/g, ' ').trim();
    /* the dashboard is today's lessons only: the schedule is not on it */
    out.scheduleOnDashboard = !!today.querySelector('#sched-panel');

    document.getElementById('tab-menu').click();
    var menu = document.getElementById('hub-menu');
    out.menuItems = [].map.call(menu.querySelectorAll('.menu-btn'), function (b) { return b.textContent.trim(); });

    document.getElementById('hub-schedule').click();
    setTimeout(function () {
      var panel = document.getElementById('sched-panel');
      out.panelOpen = !!panel && getComputedStyle(panel).display !== 'none';
      out.rows = panel ? panel.querySelector('#sched-rows').textContent.replace(/\\s+/g, ' ').trim() : '';
      var from = document.getElementById('sched-from'), to = document.getElementById('sched-to');
      out.rangeShown = !!(from && to && getComputedStyle(from).display !== 'none');
      out.defaultFrom = from ? from.value : '';
      document.getElementById('sched-show').click();
      setTimeout(function () {
        var list = document.getElementById('sched-list');
        out.range = list ? list.textContent.replace(/\\s+/g, ' ').trim() : '';
        out.rangeRows = list ? list.querySelectorAll('.lesson-card').length : 0;
        /* narrow the stretch: only the last of the three falls inside it */
        from.value = '2026-12-23'; to.value = '2026-12-25';
        document.getElementById('sched-show').click();
        setTimeout(function () {
          out.narrowed = list ? list.textContent.replace(/\\s+/g, ' ').trim() : '';
          out.narrowedRows = list ? list.querySelectorAll('.lesson-card').length : 0;
          document.body.setAttribute('data-view', JSON.stringify(out));
        }, 900);
      }, 900);
    }, 900);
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
      if (body.action === 'lessonList') return res.end(JSON.stringify({ ok: true, version: 65, lessons: LESSONS }));
      if (body.action === 'scheduleList') return res.end(JSON.stringify({ ok: true, version: 65, schedules: SCHEDULES }));
      return res.end(JSON.stringify({ ok: true, version: 65 }));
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
     && !/22\/12|24\/12/.test(v.today || ''), (v.today || '').slice(0, 120));
  ok('and the schedule is not on it', v.scheduleOnDashboard === false);
  ok('the menu carries the two report doors and جدولي',
     (v.menuItems || []).join(' | ') === 'Monthly reports | Daily reports | My schedule', JSON.stringify(v.menuItems));
  ok('جدولي opens the schedule', v.panelOpen === true);
  ok('it shows the teacher, the days, the time and the length',
     /Menna Nour/.test(v.rows || '') && /Sat/.test(v.rows || '') && /19:00/.test(v.rows || '') && /30 min/.test(v.rows || ''),
     v.rows);
  ok('two dates sit under it', v.rangeShown === true && v.defaultFrom === '2026-12-19', JSON.stringify([v.rangeShown, v.defaultFrom]));
  ok('and the stretch lists the lessons in it', v.rangeRows === 3, 'rows=' + v.rangeRows);
  ok('narrowing the dates narrows the list', v.narrowedRows === 1 && /24\/12\/2026|12\/24\/2026/.test(v.narrowed || ''),
     JSON.stringify([v.narrowedRows, v.narrowed]));

  v = await view('ar');
  ok('Arabic: the tabs and the dashboard', v.tabsShown === true && v.startTab === 'dash');
  ok('Arabic: the menu is التقارير الشهرية · التقارير اليومية · جدولي',
     (v.menuItems || []).join(' | ') === 'التقارير الشهرية | التقارير اليومية | جدولي', JSON.stringify(v.menuItems));
  ok('Arabic: the schedule row is in Arabic', /منة|Menna/.test(v.rows || '') && /السبت/.test(v.rows || '') && /دقيقة/.test(v.rows || ''), v.rows);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
