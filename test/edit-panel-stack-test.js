/* Opening a row's pencil on the students page or the teachers page: every field of that record
   stands under the one before it, full width, the same panel in both, on her phone width, in both
   languages. Nothing is squeezed into one horizontal line.
   node test/edit-panel-stack-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8199;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const NAMES = ['Haroun Alqirsh'];
let LANG = 'en';
let ROLE = 'admin';

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var list = document.getElementById('list');
    var head = document.getElementById('list-toggle');
    if (!list || !head || !list.querySelector('[data-edit],[data-tedit]')) {
      if (tries++ > 200) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    head.click();
    var pencil = list.querySelector('[data-edit],[data-tedit]');
    pencil.click();
    var box = document.getElementById('ed-0');
    var out = { display: getComputedStyle(box).display, labels: [], tops: [], widths: [], pageOverflow: 0 };
    out.labels = [].map.call(box.querySelectorAll('label.fld'), function (l) { return l.textContent.trim(); });
    var fields = [].slice.call(box.querySelectorAll('input, select'));
    out.fullWidth = [], out.pairWidth = [];
    fields.forEach(function (f) {
      var w = Math.round(f.getBoundingClientRect().width);
      if (f.closest('.pair')) out.pairWidth.push(w); else out.fullWidth.push(w);
    });
    /* the fields make separate lines: each line starts below the one before it. Only the pair
       (age and language, or the two rates) shares a line, and that is on purpose. */
    var tops = [], stacked = true;
    fields.forEach(function (f) {
      var t = Math.round(f.getBoundingClientRect().top);
      if (tops.indexOf(t) === -1) {
        if (tops.length && t <= tops[tops.length - 1]) stacked = false;
        tops.push(t);
      }
    });
    out.lines = tops.length;
    out.stacked = stacked;
    out.boxWidth = Math.round(box.getBoundingClientRect().width);
    out.pageOverflow = Math.round(document.documentElement.scrollWidth - window.innerWidth);
    out.saveVisible = !!box.querySelector('.save-row button');
    document.body.setAttribute('data-view', JSON.stringify(out));
  })();
})();
</script>
</body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    if (req.method === 'POST') {
      let b = '';
      req.on('data', c => { b += c; });
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(b || '{}'); } catch (e) {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (body.action === 'zoneList') {
          return res.end(JSON.stringify({ ok: true, zones: [{ name: 'Haroun Alqirsh', zone: 'Africa/Cairo', age: 12, lang: 'ar', since: '2026-01-05' }] }));
        }
        if (body.action === 'feeList') {
          return res.end(JSON.stringify({ ok: true, fees: [{ student: 'Haroun Alqirsh', monthly_usd: 45, from_date: '2026-01-05' }] }));
        }
        if (body.action === 'rateList') {
          return res.end(JSON.stringify({ ok: true, rates: [{ teacher: 'Haroun Alqirsh', rate: '100', lang: 'ar', from_date: '2026-01-01' }] }));
        }
        return res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, names: NAMES }));
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"' + ROLE + '",name:"Mimona Elsagher",pass:"",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/names.html') {
    let html = fs.readFileSync(path.join(ROOT, 'names.html'), 'utf8').replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(lang, kind) {
  LANG = lang;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/names.html?kind=' + kind];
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

  let v = await view('en', 'students');
  ok('the student panel is a block, not one line', v.display === 'block', v.display);
  ok('its fields stand under one another', v.stacked === true && v.lines === 6, 'lines=' + v.lines);
  ok('the fields on their own lines take the whole width',
     Array.isArray(v.fullWidth) && v.fullWidth.length === 5 && v.fullWidth.every(w => Math.abs(w - v.boxWidth) < 3),
     JSON.stringify([v.fullWidth, v.boxWidth]));
  ok('the pair shares one line, two halves, as designed',
     Array.isArray(v.pairWidth) && v.pairWidth.length === 2 && Math.abs(v.pairWidth[0] - v.pairWidth[1]) < 3 && v.pairWidth[0] < v.boxWidth,
     JSON.stringify(v.pairWidth));
  ok('the page does not scroll sideways', v.pageOverflow <= 0, 'overflow=' + v.pageOverflow);
  ok('Save is there under the fields', v.saveVisible === true);
  ok('the order is name, country, age and language, started',
     JSON.stringify(v.labels) === JSON.stringify(['Name', 'Country', 'Zoom link', 'Age', 'Language', 'Started on', 'Monthly amount']),
     JSON.stringify(v.labels));

  v = await view('ar', 'students');
  ok('Arabic: stacked and full width too', v.display === 'block' && v.stacked === true);
  ok('Arabic: the labels are Arabic',
     JSON.stringify(v.labels) === JSON.stringify(['الاسم', 'الدولة', 'رابط الزوم', 'العمر', 'اللغة', 'بدأ من', 'المبلغ الشهري']),
     JSON.stringify(v.labels));
  ok('Arabic: no sideways scroll', v.pageOverflow <= 0, 'overflow=' + v.pageOverflow);

  v = await view('en', 'teachers');
  ok('the teacher panel is the same block', v.display === 'block' && v.stacked === true);
  ok('the teacher panel keeps its own fields in order',
     JSON.stringify(v.labels) === JSON.stringify(['Name', 'Country', 'Zoom link', 'Rate per hour · Arabic', 'Rate per hour · English', 'Takes effect on']),
     JSON.stringify(v.labels));

  v = await view('ar', 'teachers');
  ok('Arabic: the teacher panel is stacked too', v.display === 'block' && v.stacked === true && v.pageOverflow <= 0,
     JSON.stringify([v.display, v.stacked, v.pageOverflow]));

  /* support keeps the record but not the monthly amount: amounts are the accounting page's */
  ROLE = 'support';
  v = await view('en', 'students');
  ok('support sees no monthly amount on the record', v.labels.indexOf('Monthly amount') === -1, JSON.stringify(v.labels));
  ok('support still opens the record', v.display === 'block' && v.saveVisible === true);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
