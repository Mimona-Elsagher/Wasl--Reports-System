/* Adding a person: every field is needed to save, except the date they started.
   node test/add-person-fields-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8273;
let LANG = 'ar';
let posted = [];

const PROBE = `<script>setTimeout(function(){
  var out = {};
  function fill(o) {
    document.getElementById('new-name').value = o.name || '';
    document.getElementById('new-zone').value = o.place || '';
    document.getElementById('new-zoom').value = o.zoom || '';
    document.getElementById('new-age').value = o.age || '';
  }
  function msg() { return document.getElementById('add-msg').textContent.trim(); }
  fill({ name: 'Test One' });
  document.getElementById('add-name').click();
  out.noPlace = msg();
  fill({ name: 'Test One', place: 'مصر' });
  document.getElementById('add-name').click();
  out.noZoom = msg();
  fill({ name: 'Test One', place: 'مصر', zoom: 'https://zoom.us/j/1' });
  document.getElementById('add-name').click();
  out.noAge = msg();
  out.feeFieldShown = (function () {
    var row = document.getElementById('fee-row');
    return !!row && row.style.display !== 'none';
  })();
  out.feeLabel = (document.getElementById('lbl-new-fee') || {}).textContent || '';
  /* with everything but the start date, it saves, and the amount she typed goes with it */
  fill({ name: 'Test One', place: 'مصر', zoom: 'https://zoom.us/j/1', age: '9' });
  document.getElementById('new-fee').value = '45';
  document.getElementById('add-name').click();
  setTimeout(function () {
    out.saved = msg();
    out.sinceEmpty = document.getElementById('new-since').value === '';
    out.feeCleared = document.getElementById('new-fee').value === '';
    document.body.setAttribute('data-view', JSON.stringify(out));
  }, 1200);
}, 2400);</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let p = {};
      try { p = JSON.parse(b || '{}'); } catch (e) {}
      if (p.action === 'add') return send(res, { ok: true, names: ['Test One'], zone: 'Africa/Cairo', since: '' });
      if (p.action === 'feeSet') { posted.push(p); return send(res, { ok: true, version: 70, fees: [] }); }
      if (p.action === 'zoneList') return send(res, { ok: true, zones: [] });
      return send(res, { ok: true, names: ['Test One'], people: [] });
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
  if (u.pathname === '/names.html') {
    const h = fs.readFileSync(path.join(ROOT, 'names.html'), 'utf8').replace('</body>', PROBE);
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
      '--window-size=390,1400', '--virtual-time-budget=14000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/names.html?kind=students'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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
  const v = await view('ar');
  ok('a person with no place is not saved', /اختاري المكان/.test(v.noPlace || ''), v.noPlace);
  ok('a person with no Zoom link is not saved', /رابط الزوم/.test(v.noZoom || ''), v.noZoom);
  ok('a person with no age is not saved', /اكتب العمر/.test(v.noAge || ''), v.noAge);
  ok('with everything but the start date it saves', /تمت الإضافة/.test(v.saved || ''), v.saved);
  ok('the start date was never required', v.sinceEmpty === true, String(v.sinceEmpty));
  ok('a student is asked for a monthly amount', v.feeFieldShown === true && /المبلغ الشهري/.test(v.feeLabel || ''), v.feeLabel);
  ok('the amount she typed was saved with the name', (posted || []).length === 1 && String((posted[0] || {}).monthly_usd) === '45', JSON.stringify(posted));
  ok('the amount field is cleared afterwards', v.feeCleared === true, String(v.feeCleared));
  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
