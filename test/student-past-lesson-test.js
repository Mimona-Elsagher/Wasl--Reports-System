/* A student's lesson that has ended says how it went in one word, on a faint tint, and offers no
   room; a lesson still to come stays plain. node test/student-past-lesson-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8255;
const FIXED = new Date('2026-12-19T20:00:00').getTime();   /* 20:00, lessons at 18:00 and 22:00 */

const CLOCK = `<script>(function(){var R=Date,F=${FIXED};function D(a,b,c,d,e,f,g){if(!(this instanceof D))return new R(F).toString();if(arguments.length===0)return new R(F);if(arguments.length===1)return new R(a);return new R(a,b===undefined?0:b,c||0,d||0,e||0,f||0,g||0);}D.prototype=R.prototype;D.now=function(){return F};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();</script>`;

const L = (id, time, status, zoom) => ({ lesson_id: id, date: '2026-12-19', time: time, length: 30,
  teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: false, status: status, report_ms: 0,
  student_zoom: zoom || '', teacher_zoom: '' });

const LESSONS = [
  L('P1', '18:00', 'done'),          /* ended, attended */
  L('P2', '18:10', 'absent'),        /* ended, absent */
  L('P3', '18:20', ''),              /* ended, nothing recorded */
  L('F1', '22:00', '', 'https://zoom.us/j/222'),  /* still ahead, with a room */
  L('F2', '23:00', 'done')          /* marked early: still no colour, its time has not come */
];

let LANG = 'en';
const PROBE = `<script>setTimeout(function(){
  var cards = [].slice.call(document.querySelectorAll('#hub-today .lesson-card'));
  document.body.setAttribute('data-view', JSON.stringify({
    words: cards.map(function (c) { var w = c.querySelector('.ended-word'); return w ? w.textContent.trim() : ''; }),
    tones: cards.map(function (c) { return c.className; }),
    joins: cards.map(function (c) { return !!c.querySelector('.join-side'); }),
    bg: cards.map(function (c) { return getComputedStyle(c).backgroundColor; }),
    opacity: cards.map(function (c) { return getComputedStyle(c).opacity; }),
    text: document.getElementById('hub-today').innerText.replace(/\\s+/g, ' ').trim()
  }));
}, 2200);</script></body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'lessonList') return send({ ok: true, version: 69, lessons: LESSONS });
      if (body.action === 'zoneList') return send({ ok: true, version: 69, zones: [], me: 'Africa/Cairo', me_label: 'Egypt' });
      return send({ ok: true, version: 69 });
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
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/hub.html') {
    let h = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    h = h.replace('<head>', '<head>' + CLOCK).replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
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
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1200', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try { out = JSON.parse((m ? m[1] : '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) {}
      resolve(out);
    });
  });
}

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  let v = await view('en');
  ok('a past lesson carries no word at all', (v.words || []).every(w => w === ''), JSON.stringify(v.words));
  ok('a past lesson nobody recorded is faded, not red',
     /ended faded/.test((v.tones || [])[2] || '') && parseFloat((v.opacity || [])[2]) < 1,
     JSON.stringify([(v.tones || [])[2], (v.opacity || [])[2]]));
  ok('attended is tinted green', /ended ok/.test((v.tones || [])[0] || ''), (v.tones || [])[0]);
  ok('absent is tinted red', /ended no/.test((v.tones || [])[1] || ''), (v.tones || [])[1]);
  ok('a recorded past lesson is faded as a whole, not only tinted',
     (v.opacity || []).slice(0, 3).every(o => parseFloat(o) < 1), JSON.stringify(v.opacity));
  ok('the unrecorded one sits back furthest', parseFloat((v.opacity || [])[2] || 1) < parseFloat((v.opacity || [])[0] || 1),
     JSON.stringify(v.opacity));
  ok('the tint is faint, not a fill', (v.bg || []).every(c => /^rgb\(2[0-9]{2}, 2[0-9]{2}, 2[0-9]{2}\)$/.test(c || '')), JSON.stringify(v.bg));
  ok('a lesson still ahead keeps the plain card', /^lesson-card$/.test(((v.tones || [])[3] || '').trim()), (v.tones || [])[3]);
  ok('a lesson marked before its time takes no colour either', /^lesson-card$/.test(((v.tones || [])[4] || '').trim()), (v.tones || [])[4]);
  ok('no room on a lesson that has ended', (v.joins || []).slice(0, 3).every(x => x === false), JSON.stringify(v.joins));
  ok('the details are still there', /Menna Nour/.test(v.text || '') && /30 min/.test(v.text || ''), (v.text || '').slice(0, 120));

  v = await view('ar');
  ok('Arabic: still no words, colour only', (v.words || []).every(w => w === ''), JSON.stringify(v.words));
  ok('Arabic: never خلصت', !/خلصت/.test(v.text || ''), (v.text || '').slice(0, 120));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
