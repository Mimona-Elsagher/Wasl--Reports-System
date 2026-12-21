/* The page shows before the day is read: the frame and a line saying it is on its way, and — when
   this device already read the day earlier today — the day itself, at once, while the bridge is
   still being asked. The fresh answer replaces it when it lands.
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
/* the bridge either answers at once or never answers at all: a bridge that never answers is the
   one honest way to see what the page has on the screen before any answer exists */
let MODE = 'slow';      /* slow: the bridge takes a moment | fast: it answers at once */
const DELAY = 1500;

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

/* what the device read earlier today: one lesson, the same one the bridge is about to send */
const CACHED = [
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Cached Teacher', student: 'Haroun Alqirsh', trial: false }
];
const FRESH = [
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Fresh Teacher', student: 'Haroun Alqirsh', trial: false }
];

function seedScript(seed) {
  if (!seed) return '';
  return `<script>try{localStorage.setItem('wasl_hub_day_student_Haroun Alqirsh', JSON.stringify(${JSON.stringify({ at: FIXED - 3 * 3600 * 1000, lessons: CACHED })}));}catch(e){}</script>`;
}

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
    shots.late = { text: b ? b.innerText.replace(/\\s+/g, ' ').trim() : '' };
    document.body.setAttribute('data-view', JSON.stringify(shots));
  }, ${DELAY + 1500});
})();
</script>
</body>`;

let SEED = false;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      const send = () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (body.action === 'lessonList') return res.end(JSON.stringify({ ok: true, version: 66, lessons: FRESH }));
        res.end(JSON.stringify({ ok: true, version: 66 }));
      };
      if (MODE === 'fast') return send();
      setTimeout(send, DELAY);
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
    return res.end('window.WASL_LANG={get:function(){return "en";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/hub.html') {
    let html = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    html = html.replace('<head>', '<head>' + CLOCK + seedScript(SEED))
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

function view(seed, mode) {
  SEED = !!seed;
  MODE = mode || 'slow';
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

  let v = await view(false, 'slow');
  const early = (v.early || {});
  ok('the frame is on the screen at once', early.tabs === true);
  ok('and the day says it is on its way rather than standing blank',
     /Loading|جارٍ التحميل/.test(early.text || ''), early.text);

  v = await view(true, 'slow');
  const early2 = (v.early || {});
  ok('a day already read today shows at once, before the answer lands',
     /Cached Teacher/.test(early2.text || ''), early2.text);
  ok('and it is not the loading line', !/Loading|جارٍ التحميل/.test(early2.text || ''), early2.text);

  v = await view(true, 'fast');
  const late = (v.late || {});
  ok('the fresh answer takes its place when it lands', /Fresh Teacher/.test(late.text || ''), late.text);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
