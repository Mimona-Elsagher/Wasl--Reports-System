/* Marking from a notification: the tap reaches the bridge with the lesson's own id and the status,
   a dropped answer is retried once in silence, and a refusal names its cause in the page's language
   instead of a shrug. Also: the bell is not hidden under the two fixed navigation pills.
   node test/mark-from-notification-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8205;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';
let MODE = 'ok';          /* ok | day-passed | mark-final | drop-once */
let calls = [];           /* what the page sent */
let dropped = 0;

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = new R('2026-12-20T16:28:00').getTime();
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
  /* today, its time gone by: his to record, with the marks in the notification */
  { lesson_id: 'LES1', date: '2026-12-20', time: '10:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo',
    start_utc: '2026-12-20T08:00:00Z' },
  /* yesterday, never recorded: the line is there to read, with nothing to tap */
  { lesson_id: 'LES2', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Mona Ali',
    status: '', marked_by: '', marked_role: '', trial: false, has_report: false, tz: 'Africa/Cairo',
    start_utc: '2026-12-19T17:00:00Z' }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var card = document.getElementById('hub-missing');
    var btn = card && card.querySelector('.lesson-acts button.done');
    if (!btn) {
      if (tries++ > 200) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    var bell = document.getElementById('teacher-bell');
    var nav = document.getElementById('wasl-nav');
    var shell = document.querySelector('.app-shell');
    var lang = document.getElementById('lang-btn');
    var br = bell.getBoundingClientRect(), nr = nav.getBoundingClientRect();
    var sr = shell.getBoundingClientRect(), lr = lang.getBoundingClientRect();
    var vis = function () { return getComputedStyle(card).display !== 'none' && card.offsetParent !== null; };
    var seen = { atStart: vis() };
    bell.click();
    seen.afterFirstTap = vis();
    bell.click();
    seen.afterSecondTap = vis();
    bell.click();   /* leave it open for the rest of the test */
    btn.click();
    setTimeout(function () {
      var msg = document.getElementById('hub-msg');
      var out = {
        msg: msg ? msg.textContent : '',
        tappable: card.querySelectorAll('.notif-open').length,
        readOnly: [].map.call(card.querySelectorAll('.notif-read'), function (r) { return r.textContent; }).join(' | '),
        toggle: seen,
        bellBelowNav: Math.round(br.top) >= Math.round(nr.bottom),
        gapLeft: Math.round(br.left - sr.left),
        gapRight: Math.round(sr.right - lr.right),
        bellLeft: bell ? Math.round(bell.getBoundingClientRect().left) : -1,
        navRight: nav ? Math.round(nav.getBoundingClientRect().right) : -1,
        /* marking it done without a report turns the line into the report line: the unmarked
           line must be gone, and the report line is what is left waiting */
        unmarkedGone: !document.querySelector('#hub-missing .notif-open'),
        reportLine: !!document.querySelector('#hub-missing a.lesson-link')
      };
      document.body.setAttribute('data-view', JSON.stringify(out));
    }, 4000);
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
      if (body.action === 'lessonList') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, version: 64, lessons: LESSONS }));
      }
      if (body.action === 'lessonMark') {
        calls.push({ lesson_id: body.lesson_id, status: body.status });
        if (MODE === 'drop-once' && dropped++ === 0) {
          /* the answer never arrives: the connection dies after the write was sent */
          return req.socket.destroy();
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (MODE === 'day-passed') return res.end(JSON.stringify({ ok: false, error: 'day-passed', version: 64 }));
        if (MODE === 'mark-final') return res.end(JSON.stringify({ ok: false, error: 'mark-final', recorded_by: 'Rabab', version: 64 }));
        return res.end(JSON.stringify({ ok: true, version: 64 }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, version: 64 }));
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"teacher",name:"Menna Nour",pass:"",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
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

function view(lang, mode) {
  LANG = lang; MODE = mode; calls = []; dropped = 0;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=20000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      out.calls = calls.slice();
      resolve(out);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('en', 'ok');
  ok('only today\'s line carries marks to tap', v.tappable === 1, 'tappable=' + v.tappable);
  ok('yesterday\'s line is there to read, in two words and the lesson',
     /^Not recorded: Mona Ali · \d\d\/\d\d\/\d{4}$/.test((v.readOnly || '').trim()), (v.readOnly || '').slice(0, 140));
  ok('the tap sends the lesson\'s own id and the status',
     v.calls.length >= 1 && v.calls[0].lesson_id === 'LES1' && v.calls[0].status === 'done',
     JSON.stringify(v.calls));
  ok('a good save says nothing', !v.msg, v.msg);
  ok('and the unmarked line leaves the notifications, leaving the report line',
     v.unmarkedGone === true && v.reportLine === true, JSON.stringify([v.unmarkedGone, v.reportLine]));

  v = await view('en', 'day-passed');
  ok('a refusal names its cause, not a shrug', /too old to record/i.test(v.msg || ''), v.msg);

  v = await view('ar', 'day-passed');
  ok('Arabic: the same refusal, in Arabic', /أقدم من أن تُسجَّل/.test(v.msg || ''), v.msg);

  v = await view('en', 'mark-final');
  ok('an already recorded lesson says who recorded it', /already recorded by Rabab/i.test(v.msg || ''), v.msg);

  v = await view('ar', 'mark-final');
  ok('Arabic: and says it in Arabic', /مسجّلة بالفعل من Rabab/.test(v.msg || ''), v.msg);

  v = await view('en', 'drop-once');
  ok('a dropped answer is tried again in silence', v.calls.length === 2 && !v.msg,
     JSON.stringify([v.calls, v.msg]));
  ok('and the second answer is the one that counts', v.unmarkedGone === true,
     JSON.stringify([v.unmarkedGone, v.reportLine]));

  ok('the bell sits below the navigation pills, not under them', v.bellBelowNav === true);
  ok('the bell and the language button keep the same space from each edge',
     Math.abs((v.gapLeft || 0) - (v.gapRight || 0)) <= 2, JSON.stringify([v.gapLeft, v.gapRight]));
  ok('the notifications start closed', v.toggle && v.toggle.atStart === false, JSON.stringify(v.toggle));
  ok('the bell opens them', v.toggle && v.toggle.afterFirstTap === true, JSON.stringify(v.toggle));
  ok('tapping it again closes them', v.toggle && v.toggle.afterSecondTap === false, JSON.stringify(v.toggle));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
