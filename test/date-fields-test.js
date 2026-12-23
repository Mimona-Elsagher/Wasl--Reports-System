/* Every date field in the app, on her phone width: a date box must be wide enough to read and
   tap, a stored date must show in it, and a field left empty must never wipe the stored date.
   node test/date-fields-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8231;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const PEOPLE = [{ name: 'Haroun Alqirsh', zone: 'Africa/Cairo', age: 9, lang: 'ar', since: '2026-01-15' }];
let POSTED = [];

const MEASURE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    if (tries++ < 60 && !document.body.getAttribute('data-ready')) { setTimeout(again, 100); return; }
    var out = { lang: document.documentElement.lang, dir: document.documentElement.dir, dates: [] };
    [].forEach.call(document.querySelectorAll('input[type=date]'), function (i) {
      var r = i.getBoundingClientRect();
      if (!i.offsetParent && r.width === 0) return;   /* inside a panel that is not open yet */
      out.dates.push({ id: i.id || i.className, w: Math.round(r.width), h: Math.round(r.height),
                       app: getComputedStyle(i).webkitAppearance });
    });
    document.body.setAttribute('data-dates', JSON.stringify(out));
  })();
})();
</script>`;

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var list = document.getElementById('list');
    var head = document.getElementById('list-toggle');
    if (!list || !head || !list.querySelector('[data-edit]')) {
      if (tries++ > 200) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    head.click();
    list.querySelector('[data-edit]').click();
    var el = document.getElementById('es-0');
    var r = el ? el.getBoundingClientRect() : { width: 0, height: 0 };
    var out = { value: el ? el.value : null, width: Math.round(r.width), height: Math.round(r.height),
                app: el ? getComputedStyle(el).webkitAppearance : '',
                overflow: Math.round(document.documentElement.scrollWidth - window.innerWidth) };
    /* now blank it and save: the record must keep the date it already had */
    if (el && window.__CLEAR__) {
      el.value = '';
      var save = document.querySelector('[data-ssave="0"]');
      if (save) save.click();
    }
    document.body.setAttribute('data-view', JSON.stringify(out));
  })();
})();
</script>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const js = s => { res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(s); };
  if (u.pathname === '/exec') {
    if (req.method === 'POST') {
      let b = ''; req.on('data', c => b += c);
      req.on('end', () => {
        let body = {}; try { body = JSON.parse(b || '{}'); } catch (e) {}
        POSTED.push(body);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (body.action === 'zoneList') return res.end(JSON.stringify({ ok: true, zones: PEOPLE }));
        return res.end(JSON.stringify({ ok: true, people: PEOPLE, places: [] }));
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, names: ['Haroun Alqirsh'] }));
  }
  if (u.pathname === '/wasl-config.js') return js('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",SHEET_ID:"x"};');
  if (u.pathname === '/wasl-session.js') return js('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"p",token:"t",tokenExp:Date.now()+86400000};},token:function(){return "t";},clear:function(){}};');
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  let body = fs.readFileSync(f);
  if (/\.html$/.test(u.pathname)) {
    body = String(body)
      .replace('</head>', `<script>try{localStorage.setItem('wasl_role_v1',JSON.stringify({role:'admin',name:'Mimona',pass:'p',token:'t',tokenExp:Date.now()+86400000,exp:Date.now()+86400000}));}catch(e){}
${u.searchParams.get('lang') ? "try{localStorage.setItem('wasl_lang_v1','" + u.searchParams.get('lang') + "');}catch(e){}" : "try{localStorage.removeItem('wasl_lang_v1');}catch(e){}"}
${u.searchParams.get('clear') ? 'window.__CLEAR__=1;' : ''}</script></head>`)
      .replace('</body>', MEASURE + PROBE + '</body>');
  }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html; charset=utf-8' });
  res.end(body);
});

function open(page, lang, clear) {
  POSTED = [];
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1500', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/' + page + '?lang=' + lang + (clear ? '&clear=1' : '')];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try { out = JSON.parse((m ? m[1] : '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch (e) {}
      resolve(out);
    });
  });
}

function measure(page, lang) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1500', '--virtual-time-budget=10000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/' + page + '?lang=' + lang + '&measure=1'];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-dates="([^"]*)"/);
      let list = [];
      try { list = JSON.parse((m ? m[1] : '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) {}
      resolve(list);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  /* the stored start date shows, and the box is a real box, in both languages */
  let v = await open('names.html', 'en');
  ok('the stored start date shows in the edit card', v.value === '2026-01-15', JSON.stringify(v.value));
  ok('the date box is wide enough to read', v.width >= 300, 'width=' + v.width);
  ok('it keeps the phone date control, not a blank box', v.app !== 'none', v.app);
  v = await open('names.html', 'ar');
  ok('Arabic: the stored date shows too', v.value === '2026-01-15', JSON.stringify(v.value));
  ok('Arabic: same width', v.width >= 300, 'width=' + v.width);

  /* blank the field, save: the stored date must survive */
  await open('names.html', 'en', true);
  const zone = POSTED.filter(b => b.action === 'zoneSet').pop() || {};
  ok('a blank start field never wipes the stored date', zone.since === '2026-01-15', JSON.stringify(zone.since));

  /* first visit with nothing saved: English, left to right */
  const first = await measure('names.html', '');
  ok('a first visit opens in English, left to right', first.dir === 'ltr' && first.lang === 'en', JSON.stringify([first.lang, first.dir]));
  const kept = await measure('names.html', 'ar');
  ok('a saved Arabic choice stays Arabic', kept.dir === 'rtl' && kept.lang === 'ar', JSON.stringify([kept.lang, kept.dir]));

  /* every page that carries a date field, at 390, in both languages: the box is wide enough
     to read and tap, and nothing is pushed off the screen */
  const PAGES = ['names.html', 'schedules.html', 'teacher-log.html', 'money-students.html',
                 'student-schedule.html', 'money.html', 'daily-report.html', 'settings.html',
                 'team.html', 'supervision.html', 'receipt.html', 'accounting.html', 'hub.html'];
  const seen = [];
  for (const page of PAGES) {
    for (const lang of ['ar', 'en']) {
      const m = await measure(page, lang);
      const dates = (m && m.dates) || [];
      const narrow = dates.filter(d => d.w < 200);
      ok(page + ' (' + lang + '): every date box is wide enough',
         narrow.length === 0, dates.length ? JSON.stringify(dates) : 'no date field on this page');
      if (dates.length) seen.push(page + ':' + dates.length + ':' + lang);
    }
  }
  console.log('date fields measured: ' + seen.join(', '));

  server.close();
  process.exit(fails ? 1 : 0);
})();
