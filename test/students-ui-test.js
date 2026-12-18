/* The students page as support and as administration: the start-date field on add and on
   edit, the edit form opening every field, and no delete control for support.
   node test/students-ui-test.js  -> screenshots in /downloads/students-*.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8095;

let lastZoneSet = null;
const PEOPLE = [
  { name: 'Haroun Alqirsh', role: 'student', zone: 'Africa/Cairo', age: '12', lang: 'ar', since: '2026-07-01' },
  { name: 'Malak Ibrahim', role: 'student', zone: 'Asia/Riyadh', age: '9', lang: 'en', since: '' },
  { name: 'Nour', role: 'student', zone: '', age: '', lang: 'ar', since: '' }
];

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
      if (action === 'zoneList') return send({ ok: true, version: 50, zones: PEOPLE });
      if (action === 'list') return send({ ok: true, version: 50, names: PEOPLE.map(p => p.name) });
      if (action === 'rateList') return send({ ok: true, version: 50, rates: [] });
      if (action === 'zoneSet') { lastZoneSet = body; return send({ ok: true, version: 50, places: PEOPLE }); }
      if (action === 'renameName') return send({ ok: true, version: 50, names: PEOPLE.map(p => p.name) });
      if (action === 'deleteName') return send({ ok: false, error: 'only-admin-deletes', version: 50 });
      if (action === 'add') return send({ ok: true, version: 50, name: body.name, since: body.since || '', names: PEOPLE.map(p => p.name).concat([body.name]) });
      return send({ ok: true, version: 50 });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const role = u.searchParams.get('who') === 'admin' ? 'admin' : 'support';
  const sess = { role: role, name: role === 'admin' ? 'Mimona Elsagher' : 'Rabab', pass: 'p', token: 'tok-' + role, exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 };
  let head = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(sess)) + ');localStorage.setItem("wasl_lang_v1","' + (u.searchParams.get('lang') || 'ar') + '");}catch(e){}</script>\n';
  if (u.searchParams.get('act')) {
    head += `<script>setTimeout(function(){ try {
      var edit = document.querySelector('[data-edit="0"]');
      if (edit) edit.click();
      setTimeout(function () {
        var box = document.getElementById('ed-0');
        var d = document.createElement('div');
        d.id = 'probe';
        d.textContent = JSON.stringify({
          deletes: document.querySelectorAll('[data-del]').length,
          edits: document.querySelectorAll('[data-edit]').length,
          globe: document.querySelectorAll('[data-zone]').length,
          sinceLabel: (document.getElementById('lbl-new-since') || {}).textContent,
          sinceAdd: !!document.getElementById('new-since'),
          editShown: box ? (box.offsetParent !== null) : false,
          fields: ['nm-0', 'ez-0', 'ea-0', 'el-0', 'es-0'].map(function (id) { return !!document.getElementById(id); }),
          sinceValue: (document.getElementById('es-0') || {}).value,
          placeValue: (document.getElementById('ez-0') || {}).value,
          ageValue: (document.getElementById('ea-0') || {}).value,
          langValue: (document.getElementById('el-0') || {}).value,
          facts: [].slice.call(document.querySelectorAll('.zone-line')).map(function (e) { return e.textContent.trim(); }),
          addSinceVisible: (function () { var e = document.getElementById('since-row'); return e ? e.offsetParent !== null : false; })()
        });
        document.body.appendChild(d);
        var save = document.querySelector('[data-ssave="0"]');
        if (save) save.click();
      }, 600);
    } catch (err) { var d = document.createElement('div'); d.id = 'probe'; d.textContent = JSON.stringify({ error: String(err && err.message || err) }); document.body.appendChild(d); } }, 1500);</script>\n`;
  }
  body = body.replace('<head>', '<head>' + head);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function run(url, shot) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--window-size=390,1200'];
    if (shot) args.push('--screenshot=' + shot);
    else args.push('--dump-dom');
    args.push('--virtual-time-budget=9000', 'http://127.0.0.1:' + PORT + url);
    execFile('/usr/bin/google-chrome', args, { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      if (shot) { setTimeout(() => resolve(shot), 300); return; }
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

  const sup = await run('/names.html?kind=students&who=support&act=1&lang=ar');
  console.log('support: ' + JSON.stringify(sup));
  ok('support gets no delete control on a student', sup && sup.deletes === 0, sup && sup.deletes);
  ok('support gets the edit control', sup && sup.edits === 3, sup && sup.edits);
  ok('the globe is gone from the students section', sup && sup.globe === 0, sup && sup.globe);
  ok('the add form carries the start date, labelled بدأ من', sup && sup.sinceAdd === true && sup.sinceLabel === 'بدأ من' && sup.addSinceVisible === true,
     sup && (sup.sinceLabel + '|' + sup.addSinceVisible));
  ok('the edit form opens every field', sup && sup.editShown === true && sup.fields.every(Boolean), sup && JSON.stringify(sup.fields));
  ok('it opens on the facts already stored', sup && sup.sinceValue === '2026-07-01' && sup.placeValue === 'مصر' && sup.ageValue === '12' && sup.langValue === 'ar',
     sup && [sup.sinceValue, sup.placeValue, sup.ageValue, sup.langValue].join('|'));
  ok('the row shows the date beside the other facts', sup && sup.facts[0].indexOf('بدأ من: 01/07/2026') > -1, sup && sup.facts[0]);
  ok('a student with no date shows no date on the row', sup && sup.facts[2].indexOf('بدأ من') < 0, sup && sup.facts[2]);
  ok('support saving sends the whole record', !!lastZoneSet && lastZoneSet.role === 'student' && lastZoneSet.since === '2026-07-01' &&
     String(lastZoneSet.age) === '12' && lastZoneSet.lang === 'ar', JSON.stringify(lastZoneSet));

  const adm = await run('/names.html?kind=students&who=admin&act=1&lang=ar');
  ok('administration keeps the delete control', adm && adm.deletes === 3, adm && adm.deletes);

  await run('/names.html?kind=students&who=support&lang=ar', '/downloads/students-support-ar.png');
  await run('/names.html?kind=students&who=support&lang=en', '/downloads/students-support-en.png');
  console.log('shots: /downloads/students-support-ar.png /downloads/students-support-en.png');

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
