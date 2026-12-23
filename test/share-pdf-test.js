/* The receipt's share button: a real PDF file handed to the phone's share sheet, built inside
   the tap; and the print dialog when the browser cannot share files.
   node test/share-pdf-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8287;
const OUT = '/tmp/share-receipt.pdf';
let LANG = 'ar';

const REC = { ok: true, version: 73, who: 'teacher', name: 'Menna Nour', month: '2026-12',
  from: '2026-12-01', to: '2026-12-31', amount: 320.5, deductions: 12.5, late_report: 2,
  lessons: 9, done: 7, paid: 8, absent: 1, apologies: 1, teacher_apologies: 1, teacher_absent: 0,
  no_rate: 0, needs_two_rates: false };

const STUB = `<script>
window.__shared = null; window.__printed = 0; window.__noShare = false;
try {
  Object.defineProperty(navigator, 'canShare', { configurable: true, writable: true,
    value: function (o) { return !window.__noShare && !!(o && o.files && o.files.length); } });
  Object.defineProperty(navigator, 'share', { configurable: true, writable: true,
    value: function (o) {
      var f = o.files[0];
      window.__shared = { name: f.name, type: f.type, size: f.size };
      f.arrayBuffer().then(function (b) {
        var u8 = new Uint8Array(b), bin = '';
        for (var i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
        return fetch('/pdf', { method: 'POST', body: JSON.stringify({ name: f.name, b64: btoa(bin) }) });
      });
      return Promise.resolve();
    } });
} catch (e) { window.__stubError = String(e); }
window.print = function () { window.__printed++; };
window.__err = '';
window.addEventListener('error', function (e) { window.__err += String(e.message) + ' | '; });
</script>`;

const PROBE = `<script>setTimeout(function(){
  var out = {};
  out.stubError = (window.__stubError || '') + ' ERR:' + (window.__err || '');
  out.label = '';
  out.disabledBefore = !document.querySelector('.acts .mini.share');
  document.getElementById('f-month').value = '2026-12';
  document.getElementById('f-who').value = 'teacher';
  document.getElementById('f-who').dispatchEvent(new Event('change', { bubbles: true }));
  document.getElementById('f-show').click();
  setTimeout(function () {
    var shBtn = document.querySelector('.acts .mini.share');
    out.label = shBtn ? shBtn.textContent : '';
    out.enabledAfter = !!shBtn && shBtn.disabled === false;
    if (shBtn) shBtn.click();
    setTimeout(function () {
      out.shared = window.__shared;
      /* now a browser that cannot share files: it must print, not fail */
      window.__noShare = true;
      window.__printed = 0;
      var sb = document.querySelector('.acts .mini.share');
      if (sb) sb.click();
      setTimeout(function () {
        out.printed = window.__printed;
        document.body.setAttribute('data-view', JSON.stringify(out));
      }, 400);
    }, 1500);
  }, 1200);
}, 2600);</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/pdf') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      try {
        const j = JSON.parse(b || '{}');
        fs.writeFileSync(OUT, Buffer.from(j.b64, 'base64'));
        fs.writeFileSync(OUT + '.name', j.name);
      } catch (e) {}
      send(res, { ok: true });
    });
    return;
  }
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let p = {};
      try { p = JSON.parse(b || '{}'); } catch (e) {}
      if (p.action === 'receiptNames') return send(res, { ok: true, version: 76, teachers: ['Menna Nour'], students: ['Haroun Alqirsh'] });
      if (p.action === 'receipt') return send(res, REC);
      return send(res, { ok: true, version: 73 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"p",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/receipt.html') {
    let h = fs.readFileSync(path.join(ROOT, 'receipt.html'), 'utf8');
    h = h.replace('</head>', STUB + '</head>').replace('</body>', PROBE);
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
  try { fs.unlinkSync(OUT); } catch (e) {}
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1200', '--virtual-time-budget=20000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/receipt.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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

  let v = await view('ar');
  ok('the share label is two words at most, with the reports icon',
     /\uD83D\uDCE4/.test(v.label || '') && /مشاركة/.test(v.label || '')
       && (v.label || '').replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim().split(/\s+/).length <= 2, v.label);
  ok('no share control before there is a receipt', v.disabledBefore === true, String(v.disabledBefore));
  ok('and alive once the receipt is drawn', v.enabledAfter === true, String(v.enabledAfter));
  ok('a real PDF file goes to the share sheet',
     !!v.shared && v.shared.type === 'application/pdf' && /^Wasl-2026-12-Menna-Nour\.pdf$/.test(v.shared.name || ''),
     JSON.stringify(v.shared));
  ok('the file is not empty', !!v.shared && v.shared.size > 20000, String(v.shared && v.shared.size));
  const pdf = fs.existsSync(OUT) ? fs.readFileSync(OUT) : Buffer.alloc(0);
  ok('the bytes are a PDF', pdf.slice(0, 5).toString() === '%PDF-', pdf.slice(0, 8).toString());
  ok('and it is closed properly', pdf.slice(-6).toString().trim() === '%%EOF', JSON.stringify(pdf.slice(-8).toString()));
  ok('a browser that cannot share files prints instead', v.printed === 1, String(v.printed));

  /* keep the Arabic one for a look at the rendered page */
  try { fs.copyFileSync(OUT, '/tmp/share-receipt-ar.pdf'); } catch (e) {}

  v = await view('en');
  ok('English: the label is Share with the icon', /Share/.test(v.label || '') && /\uD83D\uDCE4/.test(v.label || ''), v.label);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
