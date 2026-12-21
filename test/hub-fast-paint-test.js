/* The page shows before the day is read — the frame and a line saying it is on its way — and it
   keeps nothing about the day on the device. The lessons belong to the person signed in, and a
   phone gets handed on: no earlier session's lessons may ever be painted for the next one.
   node test/hub-fast-paint-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8220;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const FIXED = new Date('2026-12-19T10:00:00').getTime();
const DELAY = 1500;      /* the bridge takes a moment to answer */

const CLOCK = `
<script>
(function () {
  var R = Date, FIXED = ${FIXED};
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

/* what an earlier session on this same phone left behind, in the shape the old build wrote it */
const LEFTOVER = { at: FIXED - 3 * 3600 * 1000, lessons: [
  { lesson_id: 'X1', date: '2026-12-19', time: '16:00', length: 30, teacher: 'Earlier Teacher', student: 'Earlier Student', trial: false }
] };
const SEED = `<script>try{
  localStorage.setItem('wasl_hub_day_student_Haroun Alqirsh', JSON.stringify(${JSON.stringify(LEFTOVER)}));
  localStorage.setItem('wasl_hub_day_teacher_Menna Nour', JSON.stringify(${JSON.stringify(LEFTOVER)}));
}catch(e){}</script>`;

/* what this session's own answer brings back */
const MINE = [
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Own Teacher', student: 'Haroun Alqirsh', trial: false }
];

const EARLY = `
<script>
(function () {
  window.__waslShots = {};
  var b = document.getElementById('hub-today');
  var t = document.getElementById('hub-tabs');
  window.__waslShots.early = {
    text: b ? b.innerText.replace(/\\s+/g, ' ').trim() : '',
    tabs: !!t && getComputedStyle(t).display !== 'none'
  };
})();
</script>`;

const PROBE = `
<script>
(function () {
  setTimeout(function () {
    var b = document.getElementById('hub-today');
    var shots = window.__waslShots || {};
    var store = '';
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); store += k + '=' + localStorage.getItem(k) + ' '; } } catch (e) {}
    shots.late = { text: b ? b.innerText.replace(/\\s+/g, ' ').trim() : '', store: store };
    /* the way out clears the session before it leaves the page; the page itself is not left
       here, because leaving it would take the reading with it */
    shots.afterSwitch = (function () {
      try { window.WASL_SESSION.clear(); return localStorage.getItem('wasl_role_v1'); } catch (e) { return 'n/a'; }
    })();
    document.body.setAttribute('data-view', JSON.stringify(shots));
  }, ${DELAY + 1500});
})();
</script>
</body>`;

let SEED_ON = false;
let MODE = 'ok';          /* ok | unauth */
let ROLE = 'student';
let NAME = 'Haroun Alqirsh';

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (body.action === 'lessonList') {
          if (MODE === 'unauth') return res.end(JSON.stringify({ ok: false, error: 'unauthorized', version: 66 }));
          return res.end(JSON.stringify({ ok: true, version: 66, lessons: MINE }));
        }
        res.end(JSON.stringify({ ok: true, version: 66 }));
      }, DELAY);
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){try{var v=localStorage.getItem("wasl_role_v1");if(v)return JSON.parse(v);}catch(e){}'
      + 'return {role:"' + ROLE + '",name:"' + NAME + '",token:"t",tokenExp:Date.now()+86400000};},'
      + 'clear:function(){try{localStorage.removeItem("wasl_role_v1");}catch(e){}}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "en";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/hub.html') {
    let html = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    html = html.replace('<head>', '<head>' + CLOCK + (SEED_ON ? SEED : ''))
               .replace(/<script src="wasl-hub\.js\?v=\d+"><\/script>/, function (m) { return m + EARLY; })
               .replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(seed, role, name, mode) {
  SEED_ON = !!seed;
  MODE = mode || 'ok';
  ROLE = role || 'student';
  NAME = name || 'Haroun Alqirsh';
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=25000', '--dump-dom',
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

  let v = await view(false);
  const early = (v.early || {}), late = (v.late || {});
  ok('the frame is on the screen at once', early.tabs === true);
  ok('and the day says it is on its way rather than standing blank',
     /Loading|جارٍ التحميل/.test(early.text || ''), early.text);
  ok('the answer fills the day', /Own Teacher/.test(late.text || ''), late.text);
  ok('the day is not kept on the device', !/wasl_hub_day/.test(late.store || ''),
     (late.store || '').slice(0, 160));
  ok('and no lesson of it is in the storage', !/Own Teacher|Earlier Teacher/.test(late.store || ''),
     (late.store || '').slice(0, 160));
  ok('signing out clears the session', v.afterSwitch === null, String(v.afterSwitch));
  ok('and the way out is the one that clears it',
     /getElementById\('switch-name'\)[\s\S]{0,400}WASL_SESSION\.clear\(\)/.test(
       fs.readFileSync(path.join(ROOT, 'wasl-hub.js'), 'utf8')));

  /* the same phone, a session that came after somebody else used it */
  v = await view(true, 'student', 'Haroun Alqirsh');
  const early2 = (v.early || {}), late2 = (v.late || {});
  ok('an earlier session\'s stored day is never painted, not even for a moment',
     !/Earlier Teacher/.test(early2.text || ''), early2.text);
  ok('and the fresh answer is what the screen shows', /Own Teacher/.test(late2.text || ''), late2.text);
  ok('the leftover is cleared away, not kept', !/wasl_hub_day/.test(late2.store || ''),
     (late2.store || '').slice(0, 120));

  /* a teacher's phone after a student used it: nothing of the student's day appears */
  v = await view(true, 'teacher', 'Menna Nour');
  const early3 = (v.early || {});
  ok('a different account never sees the previous one\'s lessons',
     !/Earlier Teacher|Earlier Student/.test(early3.text || ''), early3.text);

  /* nothing anywhere in the app writes a lesson to the device */
  const pages = ['wasl-hub.js', 'student-schedule.html', 'teacher-log.html', 'wasl-session.js'];
  const dirty = pages.filter(function (f) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    /* reading a key is not keeping one: only a write of lesson or report data counts */
    return /localStorage\.setItem\([^)]*(lesson|report|wasl_hub_day)/i.test(src);
  });
  ok('no page keeps a lesson or a report on the device', dirty.length === 0, JSON.stringify(dirty));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
