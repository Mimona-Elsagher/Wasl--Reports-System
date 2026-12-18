/* The two remaining destructive buttons ask inside the page, not in a browser dialog her
   phone would swallow: deleting a name from the names list, and removing a staff password.
   node test/confirm-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8101;

let posted = [];

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
    return;
  }
  if (u.pathname === '/exec') {
    const action = u.searchParams.get('action') || '';
    if (req.method === 'GET') {
      posted.push({ action: action, get: true });
      if (action === 'list') return send({ ok: true, version: 47, kind: u.searchParams.get('kind') || 'student', names: ['Haroun Alqirsh', 'Malak Ibrahim'] });
      return send({ ok: true, version: 47 });
    }
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      posted.push(body);
      if (body.action === 'passList') return send({ ok: true, version: 47, rolePass: { admin: true, staff: true },
        staff: [{ row: 2, name: 'Rabab', role: 'support', active: true, hasPass: true }, { row: 3, name: 'Hala', role: 'supervision', active: true, hasPass: true }] });
      if (body.action === 'zoneList') return send({ ok: true, version: 47, zones: [], places: [] });
      if (body.action === 'rateList') return send({ ok: true, version: 47, rates: [] });
      if (body.action === 'deleteName') return send({ ok: true, version: 47, names: ['Malak Ibrahim'] });
      if (body.action === 'passClearName') return send({ ok: true, version: 47, staff: [{ row: 3, name: 'Hala', role: 'supervision', active: true, hasPass: true }] });
      return send({ ok: true, version: 47 });
    });
    return;
  }
  if (u.pathname === '/frame.html') {
    const src = '/page' + (u.searchParams.get('src') || '');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}iframe{border:0;width:390px;height:1800px;display:block}</style></head><body>'
      + '<iframe id="f" src="' + src + '"></iframe>'
      + '<script>setTimeout(function(){var d=document.getElementById("f").contentDocument;var p=d.getElementById("probe");var o=document.createElement("div");o.id="probe";o.textContent=p?p.textContent:JSON.stringify({missing:true,title:d.title});document.body.appendChild(o);},22000);<\/script>'
      + '</body></html>');
    return;
  }
  if (u.pathname.indexOf('/page/') === 0) {
    const file = path.join(ROOT, u.pathname.slice('/page/'.length));
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
    if (/wasl-config\.js$/.test(file)) {
      /* the page asks for it under /page/, and it must point at this harness, not the live bridge */
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
      return;
    }
    if (!/\.html$/.test(file)) {
      /* a script or a style: served as it is, never injected */
      const type = /\.js$/.test(file) ? 'application/javascript' : (/\.css$/.test(file) ? 'text/css' : 'text/plain');
      res.writeHead(200, { 'Content-Type': type });
      res.end(fs.readFileSync(file));
      return;
    }
    /* from the path, not the query: a page that redirects on load would drop the query */
    const which = /names/.test(u.pathname) ? 'names' : 'settings';
    const sess = JSON.stringify({ role: 'admin', name: 'Mimona Elsagher', pass: 'p', token: 'tok', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    let body = fs.readFileSync(file, 'utf8');
    /* the page's own sign-in guard sends it to hub.html in a bare browser; the harness signs
       in through storage instead, so the guard is neutralised and nothing else is touched */
    body = body.split("location.replace('hub.html'); return;").join("return;");
    body = body.replace('<head>', `<head>
<style>#probe{display:none!important}</style>
<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','ar');}catch(e){}
/* the page's sign-in guard runs before its own session script in a bare browser: stand it in */
if (!window.WASL_SESSION) window.WASL_SESSION = { read: function () { try { return JSON.parse(localStorage.getItem('wasl_role_v1')); } catch (e) { return null; } }, save: function () {}, clear: function () {} };
window.__dlg = 0;
window.confirm = function () { window.__dlg++; return true; };
window.alert = function () { window.__dlg++; };
(function () {
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function until(fn, ms) {
    var end = Date.now() + (ms || 10000);
    return new Promise(function (resolve, reject) {
      (function step() {
        var v = null;
        try { v = fn(); } catch (e) {}
        if (v) return resolve(v);
        if (Date.now() > end) return reject(new Error('timeout'));
        setTimeout(step, 120);
      })();
    });
  }
  function flat(el) { return el ? el.textContent.replace(/\\s+/g, ' ').trim() : ''; }
  setTimeout(async function () {
    var out = { which: ${JSON.stringify(which)} };
    try {
      if (${JSON.stringify(which)} === 'names') {
        await until(function () { return document.querySelectorAll('#list [data-del]').length > 0; }, 14000);
        var b = document.querySelector('#list [data-del]');
        out.before = b.textContent.trim();
        b.click();
        await wait(300);
        out.armed = document.querySelector('#list [data-del]').textContent.trim();
        out.msg = flat(document.getElementById('add-msg'));
        out.dialogAfterFirst = window.__dlg;
        out.listStillThere = document.querySelectorAll('#list [data-del]').length;
        /* a tap elsewhere puts it back */
        document.getElementById('title').click();
        await wait(300);
        out.afterOutside = document.querySelector('#list [data-del]').textContent.trim();
        out.msgAfterOutside = flat(document.getElementById('add-msg'));
        /* two taps on the button itself delete */
        var b2 = document.querySelector('#list [data-del]');
        b2.click(); await wait(250);
        document.querySelector('#list [data-del]').click(); await wait(700);
        out.dialogTotal = window.__dlg;
      } else {
        await until(function () { return document.querySelectorAll('#people [data-clear]').length > 0; }, 14000);
        var c = document.querySelector('#people [data-clear]');
        out.before = c.textContent.trim();
        c.click();
        await wait(300);
        out.armed = document.querySelector('#people [data-clear]').textContent.trim();
        out.msg = flat(document.getElementById('msg'));
        out.dialogAfterFirst = window.__dlg;
        document.querySelector('#people [data-clear]').click();
        await wait(700);
        out.dialogTotal = window.__dlg;
      }
      out.scrollWidth = document.documentElement.scrollWidth;
      out.clientWidth = document.documentElement.clientWidth;
    } catch (e) { out.error = String(e && e.message); }
    var d = document.createElement('div');
    d.id = 'probe';
    d.textContent = JSON.stringify(out);
    document.body.appendChild(d);
  }, 1200);
})();
</script>
</script>`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
    return;
  }
  res.writeHead(404); res.end('no');
});

function render(url, shot) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=500,1800', '--virtual-time-budget=40000', '--screenshot=' + shot,
      '--dump-dom', 'http://127.0.0.1:' + PORT + '/frame.html?src=' + encodeURIComponent(url)];
    execFile('/usr/bin/google-chrome', args, { timeout: 110000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      let parsed = null;
      if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) { parsed = { parseError: String(e), raw: m[1].slice(0, 300) }; } }
      resolve(parsed);
    });
  });
}

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  posted = [];
  const names = await render('/names.html?t=1', '/downloads/wasl-names-delete-ar.png');
  const sentNames = posted.filter(p => p.action === 'deleteName');
  console.log('names: ' + JSON.stringify(names));

  posted = [];
  const settings = await render('/settings.html?t=1', '/downloads/wasl-staff-pass-ar.png');
  const sentStaff = posted.filter(p => p.action === 'passClearName');
  console.log('settings: ' + JSON.stringify(settings));

  ok('deleting a name asks inside the page, not in a dialog',
     names && names.dialogAfterFirst === 0 && names.armed === 'تأكيد؟', JSON.stringify([names && names.dialogAfterFirst, names && names.armed]));
  ok('the armed state names whose name it is',
     names && /Haroun Alqirsh/.test(names.msg || '') && /اضغط على الزر مرة أخرى/.test(names.msg || ''), names && names.msg);
  ok('the first tap deletes nothing', names && names.listStillThere === 2 && names.before === '\uD83D\uDDD1\uFE0F',
     JSON.stringify([names && names.listStillThere, names && names.before]));
  ok('a tap elsewhere puts the button back', names.afterOutside === '🗑️' && names.msgAfterOutside === '',
     JSON.stringify([names && names.afterOutside, names && names.msgAfterOutside]));
  ok('two taps delete exactly once, with no dialog at all',
     sentNames.length === 1 && sentNames[0].name === 'Haroun Alqirsh' && names.dialogTotal === 0,
     JSON.stringify([sentNames, names && names.dialogTotal]));

  ok('removing a staff password asks inside the page',
     settings && settings.dialogAfterFirst === 0 && settings.armed === 'إزالة؟ اضغط مرة أخرى',
     JSON.stringify([settings && settings.dialogAfterFirst, settings && settings.armed]));
  ok('it names the person before anything happens',
     settings && /Rabab/.test(settings.msg || ''), settings && settings.msg);
  ok('the second tap removes it, once, with no dialog',
     sentStaff.length === 1 && sentStaff[0].row === 2 && settings.dialogTotal === 0,
     JSON.stringify([sentStaff, settings && settings.dialogTotal]));

  ok('no page errors', !(names && names.error) && !(settings && settings.error), JSON.stringify([names && names.error, settings && settings.error]));
  ok('no sideways scroll at 390px', names && names.scrollWidth === names.clientWidth && settings && settings.scrollWidth === settings.clientWidth,
     JSON.stringify([names && names.scrollWidth, settings && settings.scrollWidth]));

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
