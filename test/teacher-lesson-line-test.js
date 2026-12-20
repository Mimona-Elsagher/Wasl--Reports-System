/* The lesson line on the teacher's Sessions & Schedules page: the lesson's mark rides on the
   lesson's own line, in front of it, and the report badge rides at the end of the student's
   line, so a card is two lines and never three.
   node test/teacher-lesson-line-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8161;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'en';
/* a fixed clock, so the fixture's day is the page's day whenever this runs */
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
  { lesson_id: 'L1', date: '2026-12-19', time: '19:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: true },
  { lesson_id: 'L2', date: '2026-12-19', time: '20:00', length: 30, teacher: 'Menna Nour', student: 'Salem KSA',
    status: 'apologized', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false },
  { lesson_id: 'L3', date: '2026-12-19', time: '21:00', length: 15, teacher: 'Menna Nour', student: 'Haroun Alqirsh',
    status: 'done', marked_by: 'Menna Nour', marked_role: 'teacher', trial: false, has_report: false }
];

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var cards = document.querySelectorAll('#list .lesson');
    if (cards.length >= 3) {
      var out = [].map.call(cards, function (c) {
        var when = c.querySelector('.when');
        var who = c.querySelector('.who');
        var chip = c.querySelector('.st');
        var tag = c.querySelector('.tag.missing');
        var lbl = chip ? chip.querySelector('.lbl') : null;
        var ico = chip ? chip.querySelector('.ico') : null;
        return {
          kids: c.children.length,
          chipInWhen: !!(when && chip && when.contains(chip)),
          chipAtEdge: !!(chip && chip.parentNode === c && chip === c.lastElementChild),
          iconAboveWord: !!(ico && lbl && ico.compareDocumentPosition(lbl) & 4),
          hasWord: !!(lbl && lbl.textContent.trim()),
          tagInWho: !!(tag && who && who.contains(tag)),
          tagOwnLine: !!(tag && tag.parentNode === c),
          tagInChip: !!(tag && chip && chip.contains(tag))
        };
      });
      document.body.setAttribute('data-view', JSON.stringify(out));
      return;
    }
    if (tries++ > 200) { document.body.setAttribute('data-view', '[]'); return; }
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
      if (body.action === 'lessonList') return res.end(JSON.stringify({ ok: true, version: 62, lessons: LESSONS }));
      return res.end(JSON.stringify({ ok: true, version: 62 }));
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
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

function view() {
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

(async () => {
  await new Promise(r => server.listen(PORT, r));

  for (const lang of ['en', 'ar']) {
    LANG = lang;
    const cards = await view();
    const label = lang === 'ar' ? 'Arabic' : 'English';
    ok(label + ': every lesson card is the text and the mark, side by side',
       cards.length === 3 && cards.every(c => c.kids === 2 && !c.chipInWhen),
       JSON.stringify(cards.map(c => [c.kids, c.chipInWhen])));
    ok(label + ': the mark sits at the far edge, as the administration page draws it',
       cards.length === 3 && cards.every(c => c.chipAtEdge && c.hasWord),
       JSON.stringify(cards.map(c => [c.chipAtEdge, c.hasWord])));
    ok(label + ': the icon sits above its word',
       cards.length === 3 && cards.every(c => c.iconAboveWord || !c.hasWord),
       JSON.stringify(cards.map(c => c.iconAboveWord)));
    /* only the done lesson with no report carries the badge; where it sits is the question */
    const badged = cards.filter(c => c.tagInWho || c.tagOwnLine);
    ok(label + ': the report badge sits on the student line, never on the mark',
       badged.length === 1 && badged[0].tagInWho && !badged[0].tagOwnLine && !badged[0].tagInChip,
       JSON.stringify(cards.map(c => [c.tagInWho, c.tagOwnLine])));
  }

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
