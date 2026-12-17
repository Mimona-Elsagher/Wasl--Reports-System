/* Drives the real schedules.html in headless Chrome against the real bridge code in
   memory. node test/schedules-ui-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8099;
const code = fs.readFileSync(path.join(ROOT, 'bridge/Code.gs'), 'utf8');

/* ---- the in-memory sheet, same shape as test/pass-test.js ---- */
function makeSheet(name, rows) {
  const grid = (rows || []).map(r => r.slice());
  function cell(r, c) {
    while (grid.length < r) grid.push([]);
    const row = grid[r - 1];
    while (row.length < c) row.push('');
    return { get value() { return row[c - 1]; }, set value(v) { row[c - 1] = v; } };
  }
  const sheet = {
    getSheetName: () => name,
    getLastRow: () => { let n = 0; grid.forEach((r, i) => { if (r.some(v => String(v || '') !== '')) n = i + 1; }); return n; },
    getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
    setFrozenRows() {}, setColumnWidth() {},
    appendRow(vals) { const r = sheet.getLastRow() + 1; vals.forEach((v, i) => { cell(r, i + 1).value = v; }); },
    getRange(a, b, c, d) {
      let r0, c0, nr, nc;
      if (typeof a === 'string') {
        const m = a.match(/^([A-Z]+)(\d+)$/);
        r0 = Number(m[2]); c0 = m[1].split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0); nr = b || 1; nc = c || 1;
      } else { r0 = a; c0 = b; nr = c || 1; nc = d || 1; }
      const range = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r0 + i, c0 + j).value)),
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(cell(r0 + i, c0 + j).value == null ? '' : cell(r0 + i, c0 + j).value))),
        getValue: () => cell(r0, c0).value,
        getDisplayValue: () => String(cell(r0, c0).value == null ? '' : cell(r0, c0).value),
        setValue: v => { cell(r0, c0).value = v; return range; },
        setValues: vals => { vals.forEach((row, i) => row.forEach((v, j) => { cell(r0 + i, c0 + j).value = v; })); return range; },
        setNumberFormat: () => range, setFontWeight: () => range, setBackground: () => range
      };
      return range;
    }
  };
  return sheet;
}

const sheets = {
  Teacher: makeSheet('Teacher', [['الاسم'], ['Aziza Elnelly'], ['Menna Nour']]),
  Student: makeSheet('Student', [['الاسم'], ['Haroun Alqirsh'], ['Muhammad Abdullah']]),
  Settings: makeSheet('Settings', [
    ['Setting', 'Value'],
    ['Delete password', 'delpass1'],
    ['Admin password', 'adminpass1'],
    ['Support & supervision password', 'supportpass1']
  ]),
  Staff: makeSheet('Staff', [
    ['الدور', 'الاسم', 'مفعّل', 'أضيف في'],
    ['admin', 'Mimona Elsagher', 'نعم', '2026-12-01'],
    ['support', 'Rabab', 'نعم', '2026-12-01']
  ])
};
const cache = {}, props = {};
const book = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n, [])) };
const ctx = {
  Utilities: { getUuid: () => 'uuid-' + Math.random().toString(16).slice(2), formatDate: () => '2026-12-17 18:20:00' },
  Session: { getScriptTimeZone: () => 'Africa/Cairo' },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
  SpreadsheetApp: { openById: () => book },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Logger: { log() {} }, console
};
vm.createContext(ctx);
vm.runInContext(code, ctx);
const adminTok = ctx.saveToken('Head', 'admin').token;
const supportTok = ctx.saveToken('رباب', 'support').token;

/* ---- the page the browser gets: the real file plus a bootstrap line ---- */
function seed(act) {
  const who = (act === 'support' || act === 'hub')
    ? { role: 'support', name: 'رباب', pass: 'supportpass1', token: supportTok }
    : { role: 'admin', name: 'Head', pass: 'adminpass1', token: adminTok };
  const sess = Object.assign({}, who, { tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
  return `<script>try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(JSON.stringify(sess))});localStorage.setItem('wasl_lang_v1','ar');}catch(e){}</script>\n`;
}

function bootstrap(act) {
  const action = {
    load: 'setTimeout(go, 1400);',
    set: "setTimeout(function(){ var m=[].slice.call(document.querySelectorAll('.member')).filter(function(e){return e.querySelector('.nm').textContent.trim()==='رباب';})[0]; m.querySelector('[data-open]').click(); setTimeout(function(){ var r=m.getAttribute?null:null; var inp=document.querySelector('#people input[type=password]'); inp.value='rabab999'; var card=inp.closest('.member'); card.querySelector('[data-save]').click(); setTimeout(go, 1200); }, 300); }, 1400);",
    role: "setTimeout(function(){ document.getElementById('pass-admin').value='newadmin9'; document.getElementById('save-admin').click(); setTimeout(go, 1200); }, 1400);",
    support: 'setTimeout(go, 2000);',
    measure: 'setTimeout(function(){ var nav=document.getElementById("wasl-nav"); var card=document.querySelector(".app-shell"); var cs=getComputedStyle(document.body); var nr=nav?nav.getBoundingClientRect():null; var cr=card.getBoundingClientRect(); fetch("/report",{method:"POST",body:JSON.stringify({url:location.pathname,bodyPad:[cs.paddingTop,cs.paddingLeft,cs.paddingRight],nav:nr?[Math.round(nr.left),Math.round(nr.top),Math.round(nr.right),Math.round(nr.bottom)]:null,card:[Math.round(cr.left),Math.round(cr.top),Math.round(cr.right),Math.round(cr.bottom)],win:[window.innerWidth,window.innerHeight]})}); }, 1600);'
  }[act] || 'setTimeout(go, 1400);';
  const go = `
    function go(){
      var out = {
        url: location.pathname,
        title: (document.getElementById('title')||{}).textContent || '',
        sub: (document.getElementById('sub')||{}).textContent || '',
        stateAdmin: (document.getElementById('state-admin')||{}).textContent || '',
        stateStaff: (document.getElementById('state-staff')||{}).textContent || '',
        msg: (document.getElementById('msg')||{}).textContent || '',
        names: [].slice.call(document.querySelectorAll('.nm')).map(function(e){return e.textContent.trim();}),
        badges: [].slice.call(document.querySelectorAll('.badge')).map(function(e){return e.textContent.trim();}),
        passInputValue: [].slice.call(document.querySelectorAll('#pass-admin,#pass-staff')).map(function(e){return e.value;}),
        html: document.documentElement.innerHTML
      };
      fetch('/report', { method: 'POST', body: JSON.stringify(out) });
    }
    ${action}`;
  return seed(act) + `<script>${go}</script>`;
}


let lastReport = null;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    const chunks = [];
    req.on('data', c => { chunks.push(c); });
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      let out;
      if (body) out = ctx.doPost({ postData: { contents: body } }).getContent();
      else out = ctx.doGet({ parameter: Object.fromEntries(u.searchParams) }).getContent();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(out);
    });
    return;
  }
  if (u.pathname === '/report') {
    const chunks = [];
    req.on('data', c => { chunks.push(c); });
    req.on('end', () => { lastReport = JSON.parse(Buffer.concat(chunks).toString('utf8')); res.end('ok'); });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:8096/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  if (u.pathname === '/schedules.html') {
    const sess = JSON.stringify({ role: 'admin', name: 'Mimona Elsagher', pass: 'adminpass1', token: adminTok, tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    body = body.replace('</head>', `<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','ar');}catch(e){}
window.confirm = function () { return true; };
function report(o){ fetch('/report', { method: 'POST', body: JSON.stringify(o) }); }
function snap(tag){
  var cards = [].slice.call(document.querySelectorAll('#list .sch')).map(function (c) { return c.textContent.replace(/\s+/g, ' ').trim(); });
  var html0 = (document.querySelector('#list .sch') || {}).innerHTML || '';
  return { tag: tag, cards: cards, msg: (document.getElementById('msg')||{}).textContent || '',
           days: document.querySelectorAll('#f-days .day').length,
           students: ((document.getElementById('f-student')||{}).__items||[]).length,
           teachers: ((document.getElementById('f-teacher')||{}).__items||[]).length,
           title: (document.getElementById('title')||{}).textContent || '',
           html0: html0.slice(0, 160) };
}
setTimeout(function(){
  /* the page opens on the choices: walk into add-a-schedule first */
  var opt = document.getElementById('opt-schedule');
  if (opt) opt.click();
  setTimeout(function(){
  var out = { start: snap('loaded') };
  /* fill the form and save */
  document.getElementById('f-student').value = 'Haroun Alqirsh';
  document.getElementById('f-teacher').value = 'Menna Nour';
  var pills = document.querySelectorAll('#f-days .day');
  pills[1].click(); pills[3].click();
  document.getElementById('f-time').value = '17:30';
  document.getElementById('f-length').value = '45';
  document.getElementById('f-start').value = '2026-12-20';
  document.getElementById('f-end').value = '2027-12-20';
  document.getElementById('f-save').click();
  setTimeout(function(){
    var qs = document.getElementById('q-student');
    if (qs) { qs.value = 'Haroun Alqirsh'; qs.dispatchEvent(new Event('change', { bubbles: true })); }
    out.afterSave = snap('after save');
    /* editing happens from the list, which is where the save left us */
    var qs2 = document.getElementById('q-student');
    if (qs2) { qs2.value = 'Haroun Alqirsh'; qs2.dispatchEvent(new Event('change', { bubbles: true })); }
    var edit = document.querySelector('#list [data-edit]');
    if (edit) edit.click();
    setTimeout(function(){
      out.editing = { time: document.getElementById('f-time').value, len: document.getElementById('f-length').value,
                      title: (document.getElementById('form-title')||{}).textContent || '' };
      document.getElementById('f-time').value = '16:00';
      document.getElementById('f-length').value = '60';
      document.getElementById('f-save').click();
      setTimeout(function(){
        out.afterEdit = snap('after edit');
        var stop = document.querySelector('#list [data-stop]');
        if (stop) stop.click();
        setTimeout(function(){ out.afterStop = snap('after stop'); report(out); }, 900);
      }, 900);
    }, 500);
  }, 900);
  }, 400);
}, 1200);
</script>
</head>`);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

(async () => {
  await new Promise(r => server.listen(8096, '127.0.0.1', r));
  await new Promise((resolve) => {
    lastReport = null;
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=430,900', '--screenshot=/downloads/schedules-ui.png', '--virtual-time-budget=20000',
      'http://127.0.0.1:8096/schedules.html'], { timeout: 90000 }, () => setTimeout(resolve, 400));
  });
  const o = lastReport || {};
  let sheetRows = [];
  try {
    const sh = sheets.Schedules;
    const last = sh.getLastRow();
    sheetRows = last > 1 ? sh.getRange(2, 1, last - 1, 8).getDisplayValues() : [];
  } catch (e) { console.log('sheet read failed: ' + e.message); }
  console.log('raw: ' + JSON.stringify(o).slice(0, 900));
  ok('the page opens in Arabic with the right title', (o.start || {}).title === 'الجداول', (o.start || {}).title);
  ok('seven day buttons are drawn', (o.start || {}).days === 7);
  ok('the student picker is filled from the sheet', (o.start || {}).students === 2, String((o.start || {}).students));
  ok('the teacher picker is filled from People', (o.start || {}).teachers === 2, String((o.start || {}).teachers));
  ok('saving says Saved', (o.afterSave || {}).msg === 'تم الحفظ.', JSON.stringify((o.afterSave || {}).msg));
  ok('the new schedule is listed', ((o.afterSave || {}).cards || []).length === 1, JSON.stringify((o.afterSave || {}).cards));
  const cardA = ((o.afterSave || {}).cards || [''])[0] || '';
  ok('the card shows the teacher, the days, the time and the length',
     cardA.indexOf('Menna Nour') > -1 && cardA.indexOf('الأحد') > -1 && cardA.indexOf('17:30') > -1 && cardA.indexOf('45') > -1, cardA);
  ok('the sheet holds the student exactly as chosen',
     (sheetRows[0] || [])[1] === 'Haroun Alqirsh', JSON.stringify((sheetRows[0] || [])[1]));
  ok('the form is cleared after saving', (o.afterSave || {}).cards.length === 1);
  ok('editing loads the schedule into the form', (o.editing || {}).time === '17:30' && (o.editing || {}).len === '45', JSON.stringify(o.editing));
  ok('the edit is saved and shown', /16:00/.test(((o.afterEdit || {}).cards || [''])[0] || '') && /60/.test(((o.afterEdit || {}).cards || [''])[0] || ''),
     ((o.afterEdit || {}).cards || [''])[0]);
  ok('stopping marks it stopped', /موقوف/.test(((o.afterStop || {}).cards || [''])[0] || ''), ((o.afterStop || {}).cards || [''])[0]);

  console.log(fails ? fails + ' FAILED' : 'all checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
