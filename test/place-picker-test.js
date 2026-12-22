/* The place field: a list she picks from, searched in Arabic or in Latin letters, with her
   current pick at the top, and the label she picks is the label on the card.
   node test/place-picker-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8263;
let LANG = 'ar';

const PROBE = `<script>setTimeout(function(){
  var out = {};
  var edit = document.querySelector('[data-edit="0"]');
  if (edit) edit.click();
  var inp = document.getElementById('ez-0');
  var panel = document.getElementById('ezl-0');
  out.field = !!inp;
  out.valueBefore = inp ? inp.value : '';
  if (inp) { inp.focus(); inp.dispatchEvent(new Event('focus')); }
  out.rowsOnOpen = panel ? [].slice.call(panel.querySelectorAll('.pick-row')).map(function (r) { return r.textContent.trim(); }) : [];
  out.openOnFocus = !!(panel && panel.classList.contains('open'));
  function type(q) {
    inp.value = q;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    return [].slice.call(panel.querySelectorAll('.pick-row')).map(function (r) { return r.textContent.trim(); });
  }
  out.ar = type('نيويورك');
  out.latin = type('new york');
  out.countrySearch = type('أستراليا').slice(0, 4);
  /* pick the Arabic one and read the field back */
  inp.value = 'new york';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  var pick = panel.querySelector('.pick-row');
  out.pickedLabel = pick ? pick.textContent.trim() : '';
  if (pick) pick.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  out.valueAfter = inp.value;
  out.closedAfterPick = !panel.classList.contains('open');
  /* the new-person field uses the same list */
  var nz = document.getElementById('new-zone');
  var np = document.getElementById('new-zone-list');
  out.newFieldHasList = !!np;
  if (nz) { nz.value = 'سيدني'; nz.dispatchEvent(new Event('input', { bubbles: true })); }
  out.newRows = np ? [].slice.call(np.querySelectorAll('.pick-row')).map(function (r) { return r.textContent.trim(); }) : [];
  document.body.setAttribute('data-view', JSON.stringify(out));
}, 2400);</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'zoneList') return send(res, { ok: true, version: 69,
        zones: [{ name: 'Haroun Alqirsh', zone: 'America/New_York', zone_label: 'EST' }] });
      return send(res, { ok: true, version: 69, names: ['Haroun Alqirsh'] });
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

  ok('the place field is there', v.field === true);
  ok('her typed label is still what the field shows', v.valueBefore === 'EST', v.valueBefore);
  ok('opening the field opens the list', v.openOnFocus === true, String(v.openOnFocus));
  ok('the list opens whole when the field holds her own words', (v.rowsOnOpen || []).length >= 20, String((v.rowsOnOpen || []).length));
  ok('Arabic search finds New York', JSON.stringify(v.ar) === JSON.stringify(['أمريكا - نيويورك']), JSON.stringify(v.ar));
  ok('Latin search finds the same entry', JSON.stringify(v.latin) === JSON.stringify(['أمريكا - نيويورك']), JSON.stringify(v.latin));
  ok('a country search lists its states', (v.countrySearch || []).length >= 3 && /أستراليا/.test((v.countrySearch || []).join(' ')),
     JSON.stringify(v.countrySearch));
  ok('picking writes the picked label into the field', v.valueAfter === 'أمريكا - نيويورك', v.valueAfter);
  ok('and the list closes on the pick', v.closedAfterPick === true, String(v.closedAfterPick));
  ok('the new-person field uses the same list', v.newFieldHasList === true);
  ok('its search works too', JSON.stringify(v.newRows) === JSON.stringify(['أستراليا - سيدني']), JSON.stringify(v.newRows));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
