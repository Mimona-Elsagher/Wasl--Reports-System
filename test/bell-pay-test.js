/* The bell: the day's payments for administration and support (support without amounts), and a
   teacher's settled months. node test/bell-pay-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8293;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

let ROLE = 'admin';
let DUE = [{ student: 'Haroun Alqirsh', amount: 40, since: '2026-12-31' },
           { student: 'Salem KSA', amount: '', since: '2026-12-31' }];
let SETTLED = [];
let NOTICES = [];

const PROBE = `<script>setTimeout(function(){
  if ("${'${ROLE}'}" === 'teacher' || "${'${ROLE}'}" === 'student') {
    var card = document.getElementById('hub-missing');
    document.body.setAttribute('data-view', JSON.stringify({
      hidden: !card,
      list: card ? card.innerText.replace(/\\s+/g, ' ').trim() : ''
    }));
    return;
  }
  var btn = document.getElementById('hub-bell');
  var out = { hidden: btn ? btn.hidden : null };
  if (btn && !btn.hidden) {
    btn.click();
    setTimeout(function () {
      out.list = (document.getElementById('bell-list') || {}).innerText.replace(/\\s+/g, ' ').trim();
      document.body.setAttribute('data-view', JSON.stringify(out));
    }, 1500);
  } else {
    document.body.setAttribute('data-view', JSON.stringify(out));
  }
}, 2600);</script></body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let p = {};
      try { p = JSON.parse(b || '{}'); } catch (e) {}
      if (p.action === 'feesDue') {
        /* the bridge itself withholds the amount from support */
        const due = ROLE === 'support' ? DUE.map(x => ({ student: x.student, amount: '', since: x.since })) : DUE;
        return send({ ok: true, version: 75, date: '2026-12-31', due: due });
      }
      if (p.action === 'settleList') return send({ ok: true, version: 75, settled: SETTLED });
      if (p.action === 'noticeList') return send({ ok: true, version: 77, notices: NOTICES });
      if (p.action === 'lessonList') return send({ ok: true, version: 75, lessons: [] });
      return send({ ok: true, version: 75 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"'
      + (ROLE === 'admin' ? 'Mimona Elsagher' : (ROLE === 'support' ? 'Rabab' : 'Menna Nour')) + '",pass:""};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "ar";},toggle:function(){},onChange:function(){}};'
      + 'document.documentElement.lang="ar";document.documentElement.dir="rtl";');
  }
  if (u.pathname === '/hub.html') {
    const html = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8').replace('</body>', PROBE.split('${ROLE}').join(ROLE));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view() {
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=14000', '--dump-dom', 'http://127.0.0.1:' + PORT + '/hub.html'],
      { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
        const m = String(so || '').match(/data-view="([^"]*)"/);
        let out = {};
        try { out = JSON.parse((m ? m[1] : '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) {}
        resolve(out);
      });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  ROLE = 'admin';
  let v = await view();
  ok('administration has a bell on a payment day', v.hidden === false, String(v.hidden));
  ok('it names the student and the amount', /Haroun Alqirsh/.test(v.list || '') && /40 \$/.test(v.list || ''), (v.list || '').slice(0, 160));
  ok('a student with no amount is named with none', /Salem KSA/.test(v.list || '') && /غير محدد/.test(v.list || ''), (v.list || '').slice(0, 200));

  ROLE = 'support';
  v = await view();
  ok('support gets the same bell', v.hidden === false, String(v.hidden));
  ok('naming the student, with no amount anywhere',
     /Haroun Alqirsh/.test(v.list || '') && !/\d+ \$/.test(v.list || '') && !/غير محدد/.test(v.list || ''), (v.list || '').slice(0, 200));
  ok('and says only that the renewal day came', /موعد التجديد/.test(v.list || ''), (v.list || '').slice(0, 200));

  ROLE = 'teacher';
  DUE = [];
  SETTLED = [{ teacher: 'Menna Nour', month: '2026-12', amount: 300, paid_at: '2026-12-23 04:19:46' }];
  v = await view();
  ok('a teacher sees the pay notice in his own notifications card', /تم إرسال راتب شهر ديسمبر/.test(v.list || ''), (v.list || '').slice(0, 200));
  ok('with no amount on it', !/\d+ \$/.test(v.list || ''), (v.list || '').slice(0, 200));

  SETTLED = [];
  v = await view();
  ok('a teacher with nothing settled and no lesson waiting has no card', v.hidden === true, String(v.hidden));

  /* a student's own reminder, in the language his record says */
  ROLE = 'student';
  NOTICES = [{ student: 'Haroun Alqirsh', kind: 'renewal', lang: 'ar', month: '2026-12', created_at: '2026-12-23 04:40:00' }];
  v = await view();
  ok('a student sees her own renewal wording, opening as a letter',
     /السلام عليكم/.test(v.list || '') && /عساكم بخير/.test(v.list || '') && /تذكير بتجديد الإشتراك بإذن الله/.test(v.list || '')
     && /عائلة أكاديمية وَصْل/.test(v.list || ''), (v.list || '').slice(0, 160));
  NOTICES = [{ student: 'Haroun Alqirsh', kind: 'renewal', lang: 'en', month: '2026-12', created_at: '2026-12-23 04:40:00' }];
  v = await view();
  ok('an English student gets her English wording',
     /Alsalam Alaikum/.test(v.list || '') && /insha'Allah/.test(v.list || '') && /A reminder to renew your subscription/.test(v.list || '')
     && /Wasl Academy family/.test(v.list || ''), (v.list || '').slice(0, 160));
  NOTICES = [];
  v = await view();
  ok('and with nothing to tell him there is no card', v.hidden === true, String(v.hidden));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
