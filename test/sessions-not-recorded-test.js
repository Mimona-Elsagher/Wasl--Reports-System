/* Sessions in this period, for administration and support: a lesson of a day that has gone by with
   nothing recorded on it shows the clock and «لم تُسجل» / "Not recorded", drawn like the other
   states; today's and the days to come stay empty.
   node test/sessions-not-recorded-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8208;

const SCHEDULES = [
  { schedule_id: 'S1', student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1', time: '19:00', length: 30,
    start_date: '2026-12-18', end_date: '2027-01-31', period: 'weekly', state: 'active' }
];
const LESSONS = [
  /* a day that has gone by, nothing recorded */
  { lesson_id: 'L1', schedule_id: 'S1', date: '2026-12-18', time: '19:00', length: 30, teacher: 'Menna Nour',
    student: 'Past Unmarked', status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
  /* today, nothing recorded yet */
  { lesson_id: 'L2', schedule_id: 'S1', date: '2026-12-19', time: '22:00', length: 30, teacher: 'Menna Nour',
    student: 'Today Unmarked', status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
  /* a day that has gone by, recorded */
  { lesson_id: 'L3', schedule_id: 'S1', date: '2026-12-17', time: '19:00', length: 30, teacher: 'Menna Nour',
    student: 'Past Done', status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: true }
];

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = new R('2026-12-19T23:30:00').getTime();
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

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var opt = document.getElementById('opt-list');
    if (opt && !document.body.getAttribute('data-opened')) {
      document.body.setAttribute('data-opened', '1');
      opt.click();
    }
    var from = document.getElementById('q-from'), to = document.getElementById('q-to');
    if (from && to && from.offsetParent !== null) {
      if (!from.value) {
        from.value = '2026-12-01'; to.value = '2026-12-31';
        from.dispatchEvent(new Event('change', { bubbles: true }));
        to.dispatchEvent(new Event('change', { bubbles: true }));
      }
      var rows = document.querySelectorAll('.sess-one');
      if (rows.length >= 3) {
        var out = [].map.call(rows, function (r) {
          var cell = r.querySelector('.sess-state');
          var lbl = cell ? cell.querySelector('.lbl') : null;
          var svg = cell ? cell.querySelector('svg') : null;
          var who = r.querySelector('.sess-who');
          return {
            who: who ? who.textContent.trim() : '',
            cls: cell ? cell.className : '',
            word: lbl ? lbl.textContent.trim() : '',
            hasIcon: !!svg,
            iconAboveWord: !!(svg && lbl && (svg.compareDocumentPosition(lbl) & 4)),
            column: cell ? Math.round(cell.getBoundingClientRect().width) : 0
          };
        });
        document.body.setAttribute('data-view', JSON.stringify(out));
        return;
      }
    }
    if (tries++ > 300) { document.body.setAttribute('data-view', '[]'); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;

let LANG = 'ar';
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'scheduleList') return send({ ok: true, version: 56, schedules: SCHEDULES });
      if (body.action === 'lessonList') return send({ ok: true, version: 56, lessons: LESSONS });
      if (body.action === 'teacherPeople') return send({ ok: true, version: 56, people: [{ name: 'Menna Nour' }] });
      if (body.action === 'list') return send({ ok: true, version: 56, names: ['Haroun Alqirsh'] });
      return send({ ok: true, version: 56 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/schedules.html') {
    const html = fs.readFileSync(path.join(ROOT, 'schedules.html'), 'utf8')
      .replace('<head>', '<head>' + CLOCK).replace('</body>', PROBE);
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

function shot(url, out, width) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=' + width + ',1600', '--virtual-time-budget=12000', '--screenshot=' + out, url];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 20 * 1024 * 1024 }, (err) => resolve(out));
  });
}

function view(lang) {
  LANG = lang;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=14000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/schedules.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = [];
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out);
    });
  });
}

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}
const pick = (v, who) => (v || []).filter(r => r.who.indexOf(who) > -1)[0] || {};

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('ar');
  let a = pick(v, 'Past Unmarked');
  ok('a past day with nothing recorded shows the clock and «لم تُسجل»',
     /not-recorded/.test(a.cls || '') && a.word === 'لم تُسجل' && a.hasIcon === true, JSON.stringify(a));
  ok('drawn like the others: icon above its word, in the 64px column',
     a.iconAboveWord === true && a.column === 64, JSON.stringify([a.iconAboveWord, a.column]));

  let b = pick(v, 'Today Unmarked');
  ok('today, nothing recorded, stays empty', !b.hasIcon && (b.word || '') === '', JSON.stringify(b));

  let c = pick(v, 'Past Done');
  ok('a recorded past lesson keeps its own state', /sess-state done/.test(c.cls || '') && c.word === 'تمت', JSON.stringify(c));

  v = await view('en');
  a = pick(v, 'Past Unmarked');
  ok('English: the clock and "Not recorded"', /not-recorded/.test(a.cls || '') && a.word === 'Not recorded', JSON.stringify(a));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
