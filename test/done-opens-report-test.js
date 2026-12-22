/* «تم» is a lesson that happened: the mark saves and the report screen opens on the same move.
   Every other mark stays where it is. node test/done-opens-report-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8253;
const FIXED = new Date('2026-12-19T20:00:00').getTime();

const CLOCK = `<script>(function(){var R=Date,F=${FIXED};function D(a,b,c,d,e,f,g){if(!(this instanceof D))return new R(F).toString();if(arguments.length===0)return new R(F);if(arguments.length===1)return new R(a);return new R(a,b===undefined?0:b,c||0,d||0,e||0,f||0,g||0);}D.prototype=R.prototype;D.now=function(){return F};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();</script>`;

const LESSON = [{ lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour',
  student: 'Haroun Alqirsh', trial: false, has_report: false, report_ms: 0 }];

let WHICH = 'done';
const SEEN = [];
const PROBE = `<script>window.onerror=function(m,u,l){document.title='ERR:'+m+'@'+l;};setTimeout(function(){
  var b = document.querySelector('.lesson-card .lesson-acts button.${'${WHICH}'}');
  if (b) b.click();
}, 1600);</script></body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      SEEN.push(body.action);
      if (body.action === 'lessonList') return send({ ok: true, version: 68, lessons: LESSON });
      return send({ ok: true, version: 68 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"teacher",name:"Menna Nour",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "en";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/daily-report.html') {
    /* the report screen, as far as this test is concerned: it must be asked for with this lesson */
    SEEN.push('daily-report.html' + (u.search || ''));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!DOCTYPE html><html><body>REPORT SCREEN ' + (u.search || '') + '</body></html>');
  }
  if (u.pathname === '/hub.html') {
    let h = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    h = h.replace('<head>', '<head>' + CLOCK).replace('</body>', PROBE.replace('${WHICH}', WHICH));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function dump(which) {
  WHICH = which;
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu',
      '--window-size=390,1200', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 },
      (err, so) => resolve(String(so || '')));
  });
}

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  await dump('done');
  ok('marking «تم» opens the report screen',
     SEEN.some(x => /^daily-report\.html/.test(x)), JSON.stringify(SEEN));
  ok('and it is that lesson\'s report',
     SEEN.some(x => /^daily-report\.html\?lesson=L1$/.test(x)), JSON.stringify(SEEN));
  ok('the mark is saved before the page moves', SEEN.indexOf('lessonMark') > -1 && SEEN.indexOf('lessonMark') < SEEN.findIndex(x => /^daily-report/.test(x)),
     JSON.stringify(SEEN));

  SEEN.length = 0;
  const dom2 = await dump('absent');
  ok('marking absent stays on the dashboard', !SEEN.some(x => /^daily-report/.test(x)), JSON.stringify(SEEN));
  ok('and the dashboard is still the page', /Today's lessons|Today’s lessons/.test(dom2));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
