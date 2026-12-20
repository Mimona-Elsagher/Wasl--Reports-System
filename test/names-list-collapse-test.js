/* The students page and the teachers page: what is on screen when they open is the adding form,
   and under it a closed block with the list's name. The list itself opens when the block is
   tapped, and closes again on the next tap.
   node test/names-list-collapse-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8195;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const NAMES = ['Haroun Alqirsh', 'Mona Ali', 'Salem KSA'];
let LANG = 'en';

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var box = document.getElementById('list-body');
    var head = document.getElementById('list-toggle');
    if (!box || !head || tries++ < 20) { if (tries > 200) { document.body.setAttribute('data-view', '{}'); return; } setTimeout(again, 50); return; }
    var add = document.querySelector('.add-form');
    var out = {
      head: (document.getElementById('list-title') || {}).textContent || '',
      headVisible: !!head.offsetParent,
      addVisible: !!add.offsetParent,
      closedAtOpen: box.hidden === true && box.offsetParent === null,
      sub: (document.getElementById('sub') || {}).textContent || '',
      addFields: !!document.getElementById('new-name'),
      ratesAtOpen: (function () { var r = document.getElementById('new-rates'); return r ? getComputedStyle(r).display !== 'none' : false; })()
    };
    head.click();
    out.openOnTap = box.hidden === false && box.offsetParent !== null;
    out.itemsOnTap = box.querySelectorAll('.item').length;
    out.expanded = head.getAttribute('aria-expanded');
    out.firstItem = (box.querySelector('.item') || {}).innerText || '';
    head.click();
    out.closedOnSecondTap = box.hidden === true && box.offsetParent === null;
    out.collapsedAgain = head.getAttribute('aria-expanded');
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
          return res.end(JSON.stringify({ ok: true, zones: NAMES.map(n => ({ name: n, zone: 'Africa/Cairo', age: 12, lang: 'ar', since: '2026-01-05' })) }));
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
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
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
  ok('students page opens on the adding form', v.addVisible === true && v.addFields === true);
  ok('the list block is there with its name', v.headVisible === true && v.head === 'List of all students', v.head);
  ok('the list itself is closed when the page opens', v.closedAtOpen === true);
  ok('tapping the block opens the list', v.openOnTap === true && v.itemsOnTap === 3, 'items=' + v.itemsOnTap);
  ok('the block says it is open', v.expanded === 'true', v.expanded);
  ok('the list shows the people in it', /Haroun/.test(v.firstItem || ''), (v.firstItem || '').slice(0, 60));
  ok('tapping again closes it', v.closedOnSecondTap === true && v.collapsedAgain === 'false', v.collapsedAgain);

  v = await view('ar', 'students');
  ok('Arabic: the block is called the students list', v.head === 'قائمة بكل الطلاب', v.head);
  ok('Arabic: closed at open, opens on tap, closes again',
     v.closedAtOpen === true && v.openOnTap === true && v.closedOnSecondTap === true);

  v = await view('en', 'teachers');
  ok('teachers page opens on the adding form, with the prices in it',
     v.addVisible === true && v.ratesAtOpen === true);
  ok('the teachers block carries its own name', v.head === 'List of all teachers', v.head);
  ok('the teachers list is closed at open and opens on tap',
     v.closedAtOpen === true && v.openOnTap === true);

  v = await view('ar', 'teachers');
  ok('Arabic: the block is called the teachers list', v.head === 'قائمة بكل المعلمين', v.head);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
