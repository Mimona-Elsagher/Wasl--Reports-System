/* The students page: the place beside each name, picked from a list, and sent with a new name.
   node test/zone-ui-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8093;

let lastAdd = null;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
    return;
  }
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      const action = body.action || u.searchParams.get('action') || '';
      if (action === 'zoneList') return send({ ok: true, version: 35, zones: [
        { name: 'Haroun Alqirsh', role: 'student', zone: 'Asia/Riyadh', age: '12' },
        { name: 'Malak Ibrahim', role: 'student', zone: 'America/Los_Angeles', age: '9' }
      ] });
      if (action === 'list') return send({ ok: true, version: 35, names: ['Haroun Alqirsh', 'Malak Ibrahim', 'Nour'] });
      if (action === 'add') { lastAdd = body; return send({ ok: true, version: 35, name: body.name, zone: body.zone, age: body.age, names: ['Haroun Alqirsh', 'Malak Ibrahim', 'Nour', body.name] }); }
      if (action === 'zoneSet') return send({ ok: true, version: 35, zones: [] });
      return send({ ok: true, version: 35 });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const sess = { role: 'admin', name: 'Mimona Elsagher', pass: 'p', token: 'tok', exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 };
  let head = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(sess)) + ');localStorage.setItem("wasl_lang_v1","ar");}catch(e){}</script>\n';
  if (u.searchParams.get('act')) {
    head += `<script>setTimeout(function(){ try {
      var lines = [].slice.call(document.querySelectorAll('.zone-line')).map(function (e) { return e.textContent.trim(); });
      var addSel = document.getElementById('new-zone');
      var dl = document.getElementById('zone-list');
      var addOpts = dl ? [].slice.call(dl.options).map(function (o) { return (o.value || o.textContent).trim(); }) : [];
      var pick = document.querySelector('[data-edit="0"]');
      if (pick) pick.click();
      setTimeout(function () {
        var sel = document.getElementById('ez-0');
        var editOpts = sel ? [String(sel.value || '')] : [];
        var editShown = sel ? (sel.offsetParent !== null) : false;
        /* add a student with a place picked from the list */
        var inp = document.getElementById('new-name');
        var ageEl = document.getElementById('new-age');
        if (inp && addSel) { inp.value = 'Salem'; addSel.value = 'Canada'; }
        if (ageEl) ageEl.value = '11';
        var add = document.getElementById('add-name');
        if (add) add.click();
        /* Canada spans several zones, so a short pick appears instead of a guess */
        var choiceShown = (document.getElementById('zone-choice') || {}).offsetParent != null;
        var choiceOpts = [].slice.call((document.getElementById('zone-choice-sel') || {options: []}).options).map(function (o) { return o.textContent.trim(); });
        var pickSel = document.getElementById('zone-choice-sel');
        if (pickSel) { pickSel.value = 'America/Toronto'; }
        var use = document.getElementById('zone-choice-use');
        if (use) use.click();
        window.__choice = { shown: choiceShown, opts: choiceOpts };
        setTimeout(function () {
          var d = document.createElement('div');
          d.id = 'probe';
          d.textContent = JSON.stringify({ lines: lines, addOpts: addOpts, editOpts: editOpts, editShown: editShown,
            after: [].slice.call(document.querySelectorAll('.zone-line')).map(function (e) { return e.textContent.trim(); }),
            choice: window.__choice || null });
          document.body.appendChild(d);
        }, 900);
      }, 400);
    } catch (err) { var d=document.createElement('div'); d.id='probe'; d.textContent=JSON.stringify({error:String(err && err.message || err)}); document.body.appendChild(d); } }, 1500);</script>\n`;
  }
  body = body.replace('<head>', '<head>' + head);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function dump(url) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom', '--virtual-time-budget=9000',
      'http://127.0.0.1:' + PORT + url];
    execFile('/usr/bin/google-chrome', args, { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      if (process.env.DUMPTEXT) {
        const t = String(so || '').replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        console.log('TEXT: ' + t.slice(0, 1200));
      }
      const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
      let parsed = null;
      if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch (e) { parsed = { err: String(e), raw: m[1].slice(0, 200) }; } }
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
  const p = await dump('/names.html?kind=students&act=1');
  console.log(JSON.stringify(p).slice(0, 700));
  ok('every student shows the place beside the name',
     !!p && p.lines.length === 3 && p.lines[0].indexOf('السعودية') > -1, JSON.stringify(p && p.lines));
  ok('a student with no place shows Egypt', !!p && p.lines.some(l => l.indexOf('مصر') > -1));
  ok('the places are offered as a list while she types',
     !!p && p.addOpts.length > 10 && p.addOpts.indexOf('قطر') > -1, JSON.stringify(p && p.addOpts.slice(0, 6)));
  ok('the edit form opens on that person\'s own place', !!p && p.editShown === true && p.editOpts[0] === 'السعودية', JSON.stringify(p && p.editOpts));
  ok('a country with several zones asks her which', !!p && p.choice && p.choice.shown === true && p.choice.opts.length > 3, JSON.stringify(p && p.choice));
  ok('the place she picked is sent as a zone', !!lastAdd && lastAdd.zone === 'America/Toronto', JSON.stringify(lastAdd && lastAdd.zone));
  ok('the age is sent with the name', !!lastAdd && String(lastAdd.age) === '11', JSON.stringify(lastAdd && lastAdd.age));
  ok('the new name shows its place and age at once',
     !!p && p.after.some(l => l.indexOf('كندا') > -1 && l.indexOf('11') > -1), JSON.stringify(p && p.after));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
