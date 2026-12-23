/* The lessons list: a lesson whose day has gone by with nothing recorded on it is not a blank
   column. It carries the clock and the words "Not recorded" / «لم تُسجل», drawn exactly like the
   other states, in the same column. A lesson of today, or of a day still to come, stays blank
   until something is recorded.
   node test/lesson-not-recorded-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8207;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = new R('2026-12-19T22:00:00').getTime();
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
  /* yesterday, never recorded: the clock and its word */
  { lesson_id: 'A', date: '2026-12-18', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Past Unmarked',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
  /* today, never recorded: nothing yet, the day is not over */
  { lesson_id: 'B', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Today Unmarked',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
  /* tomorrow: nothing */
  { lesson_id: 'C', date: '2026-12-20', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Future Lesson',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false },
  /* a past day that was recorded: its own state, not this one */
  { lesson_id: 'D', date: '2026-12-18', time: '21:00', length: 30, teacher: 'Menna Nour', student: 'Past Done',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: true },
  /* a past trial: not paid, so nothing recorded on it is not a state either */
  { lesson_id: 'E', date: '2026-12-17', time: '10:00', length: 30, teacher: 'Menna Nour', student: 'Past Trial',
    status: '', marked_by: '', marked_role: '', trial: true, has_report: false }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    /* the list opens on today's lessons and forward; widen it back so the past days are in it */
    if (!window.__widened) {
      window.__widened = 1;
      var from = document.getElementById('f-from');
      var show = document.getElementById('f-show');
      if (from) from.value = '2026-12-01';
      if (show) show.click();
    }
    var cards = document.querySelectorAll('#list .lesson');
    if (cards.length >= 5) {
      var out = [].map.call(cards, function (c) {
        var chip = c.querySelector('.st');
        var lbl = chip ? chip.querySelector('.lbl') : null;
        var ico = chip ? chip.querySelector('.ico') : null;
        return {
          who: (c.querySelector('.who') || {}).textContent || '',
          cls: chip ? chip.className : '',
          word: lbl ? lbl.textContent.trim() : '',
          hasIcon: !!ico,
          iconAboveWord: !!(ico && lbl && (ico.compareDocumentPosition(lbl) & 4)),
          column: chip ? Math.round(chip.getBoundingClientRect().width) : 0
        };
      });
      document.body.setAttribute('data-view', JSON.stringify(out));
      return;
    }
    if (tries++ > 400) {
      document.body.setAttribute('data-view', JSON.stringify([{ who: 'NONE', body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300) }]));
      return;
    }
    setTimeout(again, 50);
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
    return res.end('window.WASL_SESSION={read:function(){return {role:"teacher",name:"Menna Nour"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/teacher-log.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(ROOT, 'teacher-log.html'), 'utf8')
      .replace('<head>', '<head>' + CLOCK).replace('</body>', PROBE));
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

function view(lang) {
  LANG = lang;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=9000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/teacher-log.html'];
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

const pick = (v, who) => (v || []).filter(r => r.who.indexOf(who) > -1)[0] || {};

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('en');
  console.log('ROWS', JSON.stringify(v).slice(0, 900));
  let a = pick(v, 'Past Unmarked');
  ok('a past day with nothing recorded shows the clock', /not-recorded/.test(a.cls || '') && a.hasIcon === true, JSON.stringify(a));
  ok('and says "Not recorded"', a.word === 'Not recorded', a.word);
  ok('the icon sits above its word, in the same column', a.iconAboveWord === true && a.column === 64, JSON.stringify([a.iconAboveWord, a.column]));

  let b = pick(v, 'Today Unmarked');
  ok('today, nothing recorded, stays blank', !b.hasIcon && (b.word || '') === '', JSON.stringify(b));

  let c = pick(v, 'Future Lesson');
  ok('a day still to come stays blank', !c.hasIcon && (c.word || '') === '', JSON.stringify(c));

  let d = pick(v, 'Past Done');
  ok('a recorded past lesson keeps its own state', /st done/.test(d.cls || '') && d.word === 'Done', JSON.stringify(d));

  let e = pick(v, 'Past Trial');
  ok('a past trial is not called unrecorded', !/not-recorded/.test(e.cls || ''), JSON.stringify(e));

  v = await view('ar');
  a = pick(v, 'Past Unmarked');
  ok('Arabic: the clock and «لم تُسجل»', /not-recorded/.test(a.cls || '') && a.word === 'لم يتم التسجيل' && a.hasIcon === true, JSON.stringify(a));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
