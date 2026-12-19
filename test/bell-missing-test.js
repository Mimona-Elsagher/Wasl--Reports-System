/* The bell on the hub, for administration and support: the day that has just ended, and the
   lessons of it whose reports are not in yet.

   It is computed from the lessons each time the page opens, never stored; it names the student
   and the teacher of each lesson; it cannot be tapped; and when every report of that day is in
   there is nothing at all, not even a bell to open. A lesson is on it on exactly the rule the
   lesson card's "report missing" badge uses.

   It also holds that what a teacher adds to the reports is no longer announced to administration
   or support: the page must never ask for that list again.
   node test/bell-missing-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8151;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let LANG = 'ar';
let LESSONS = [];
let RECENT_CALLED = 0;

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var btn = document.getElementById('hub-bell');
    var list = document.getElementById('bell-list');
    if (btn && !btn.hidden && !window.__opened) { window.__opened = 1; btn.click(); }
    if (tries > 12) {
      var block = list ? list.querySelector('.bell-missing') : null;
      var rows = block ? [].map.call(block.querySelectorAll('.bell-missing-row'), function (r) {
        return { text: r.innerText.replace(/\\s+/g, ' ').trim(),
                 clickable: !!r.querySelector('button,a') || r.tagName === 'BUTTON' };
      }) : [];
      document.body.setAttribute('data-view', JSON.stringify({
        btnHidden: btn ? !!btn.hidden : true,
        hasBlock: !!block,
        head: block ? (block.querySelector('.bell-missing-head') || {}).innerText : '',
        rows: rows,
        listText: list ? list.innerText.replace(/\\s+/g, ' ').slice(0, 400) : ''
      }));
      return;
    }
    tries++;
    setTimeout(again, 120);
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
      if (body.action === 'recent') {
        RECENT_CALLED++;
        return res.end(JSON.stringify({ ok: true, version: 62, items: [
          { kind: 'daily', row: 9, date: '2026-12-19', teacher: 'Aziza Elnelly', student: 'Haroun Alqirsh', addedAt: '2026-12-19 00:27:10' }
        ] }));
      }
      if (body.action === 'lessonList') {
        return res.end(JSON.stringify({ ok: true, version: 62, lessons: LESSONS }));
      }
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
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"",token:"t",tokenExp:Date.now()+86400000};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/hub.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8').replace('</body>', PROBE));
  }
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

function view(query) {
  RECENT_CALLED = 0;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1600', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html' + (query || '')];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      out.recentCalled = RECENT_CALLED;
      resolve(out);
    });
  });
}

const MISSING = { lesson_id: 'L1', date: '2026-12-18', time: '03:12', length: 15, teacher: 'Menna Nour',
  student: 'Haroun Alqirsh', status: 'done', has_report: false, trial: false };
const REPORTED = { lesson_id: 'L2', date: '2026-12-18', time: '17:00', length: 30, teacher: 'Hagar AbdulMoneam',
  student: 'Salem KSA', status: 'done', has_report: true, trial: false };
const APOLOGY = { lesson_id: 'L3', date: '2026-12-18', time: '18:00', length: 30, teacher: 'Aziza Elnelly',
  student: 'Mona Ali', status: 'apologized', has_report: false, trial: false };
const UNMARKED = { lesson_id: 'L4', date: '2026-12-18', time: '20:00', length: 30, teacher: 'Aziza Elnelly',
  student: 'Yara Samir', status: '', has_report: false, trial: false };

(async () => {
  await new Promise(r => server.listen(PORT, r));

  LESSONS = [MISSING, REPORTED, APOLOGY, UNMARKED];
  LANG = 'ar';
  let v = await view('?notif=2026-12-18');
  ok('the finished day has a list when a report is missing', v.hasBlock === true, JSON.stringify(v).slice(0, 200));
  ok('the bell is there to open', v.btnHidden === false, 'btnHidden=' + v.btnHidden);
  ok('it names the lesson whose report is not in',
     v.rows.length === 1 && /Haroun Alqirsh/.test(v.rows[0].text) && /Menna Nour/.test(v.rows[0].text), JSON.stringify(v.rows));
  ok('a lesson with a saved report is not on it', !/Salem KSA/.test(v.listText || ''));
  ok('an apology is not on it', !/Mona Ali/.test(v.listText || ''));
  ok('a lesson not marked yet is not on it', !/Yara Samir/.test(v.listText || ''));
  ok('the heading says what the list is, in Arabic', /دروس بلا تقرير/.test(v.head || ''), v.head);
  ok('it cannot be tapped', v.rows.length === 1 && v.rows[0].clickable === false, JSON.stringify(v.rows));
  ok('no report addition is announced to administration any more',
     v.recentCalled === 0 && !/أُضيف|تقرير يومي/.test(v.listText || ''), 'recent=' + v.recentCalled + ' ' + (v.listText || '').slice(0, 120));

  /* every report in: nothing at all, not an empty card and not a bell to open */
  LESSONS = [REPORTED, APOLOGY, UNMARKED];
  v = await view('?notif=2026-12-18');
  ok('with every report in there is no card and no heading', v.hasBlock === false, JSON.stringify(v).slice(0, 120));
  ok('and no bell to open', v.btnHidden === true, 'btnHidden=' + v.btnHidden);

  /* the English wording */
  LESSONS = [MISSING];
  LANG = 'en';
  v = await view('?notif=2026-12-18');
  ok('the English heading names the same list', /Lessons without a report/.test(v.head || ''), v.head);
  ok('and English still names the student and the teacher',
     v.rows.length === 1 && /Haroun Alqirsh/.test(v.rows[0].text) && /Menna Nour/.test(v.rows[0].text), JSON.stringify(v.rows));

  /* the day it asks for: yesterday, so a page opened at 00:05 shows the day that just ended */
  const asked = [];
  const probeServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/wasl-config.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + (PORT + 1) + '/exec"};');
    }
    if (u.pathname === '/wasl-session.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"",token:"t",tokenExp:Date.now()+86400000};}};');
    }
    if (u.pathname === '/wasl-lang.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      return res.end('window.WASL_LANG={get:function(){return "ar";},toggle:function(){},onChange:function(){},set:function(){}};'
        + 'document.documentElement.lang="ar";document.documentElement.dir="rtl";');
    }
    if (u.pathname === '/hub.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(ROOT, 'hub.html')));
    }
    if (req.method === 'GET' && u.pathname !== '/exec') {
      const f = path.join(ROOT, u.pathname);
      if (fs.existsSync(f) && !fs.statSync(f).isDirectory()) {
        const ext = path.extname(f);
        res.writeHead(200, { 'Content-Type': ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png' });
        return res.end(fs.readFileSync(f));
      }
      res.writeHead(404); return res.end('no');
    }
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'lessonList') asked.push(body.from);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, lessons: [] }));
    });
  });
  await new Promise(r => probeServer.listen(PORT + 1, r));
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yKey = y.getFullYear() + '-' + ('0' + (y.getMonth() + 1)).slice(-2) + '-' + ('0' + y.getDate()).slice(-2);
  await new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu',
      '--virtual-time-budget=6000', '--dump-dom', 'http://127.0.0.1:' + (PORT + 1) + '/hub.html'],
      { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, () => resolve());
  });
  probeServer.close();
  ok('with no day named it asks for the day that just ended', asked.length > 0 && asked[0] === yKey, JSON.stringify(asked));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
