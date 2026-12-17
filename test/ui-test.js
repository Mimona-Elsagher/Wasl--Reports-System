/* Drives the real settings.html in headless Chrome against the real bridge code
   running in memory. node test/ui-test.js  -> screenshots in /downloads/ui-*.png */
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
  Settings: makeSheet('Settings', [
    ['Setting', 'Value'],
    ['Delete password', 'delpass1'],
    ['Admin password', 'adminpass1'],
    ['Support & supervision password', 'supportpass1']
  ]),
  Staff: makeSheet('Staff', [
    ['الدور', 'الاسم', 'مفعّل', 'أضيف في'],
    ['admin', 'Head', 'نعم', '2026-12-01'],
    ['support', 'رباب', 'نعم', '2026-12-01'],
    ['support', 'Menna', 'نعم', '2026-12-02'],
    ['supervision', 'Vis1', 'نعم', '2026-12-01']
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
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const out = ctx.doPost({ postData: { contents: body } }).getContent();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(out);
    });
    return;
  }
  if (u.pathname === '/report') {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => { lastReport = JSON.parse(body); res.end('ok'); });
    return;
  }
  if (u.pathname === '/frame.html') {
    /* a real 390px viewport: Chrome refuses a window narrower than 500, an iframe does not */
    const w = Number(u.searchParams.get('w') || 390), h = Number(u.searchParams.get('h') || 844);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><html><body style="margin:0;background:#ddd">'
      + '<iframe src="/settings.html?demo=1&act=measure" style="width:' + w + 'px;height:' + h + 'px;border:0;display:block"></iframe>'
      + '</body></html>');
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG = { SHEET_ID: "x", SCRIPT_URL: "http://127.0.0.1:' + PORT + '/exec", TEACHER_TAB: "Teacher", STUDENT_TAB: "Student" };');
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const act = u.searchParams.get('act') || '';
  if (u.pathname === '/settings.html') {
    body = body.replace('<head>', '<head>' + bootstrap(act || 'load'));
  } else if (act) {
    /* the page a refused session lands on: same seeded session, a reporter only */
    body = body.replace('<head>', '<head>' + seed(act) +
      '<script>setTimeout(function(){ fetch("/report", { method: "POST", body: JSON.stringify({ url: location.pathname, html: document.documentElement.innerHTML }) }); }, 1600);</script>');
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

function run(act, width, page) {
  return new Promise((resolve) => {
    lastReport = null;
    const shot = '/downloads/ui-' + act + '.png';
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=' + (width || 390) + ',900', '--screenshot=' + shot,
      '--virtual-time-budget=9000', '--disable-features=IsolateOrigins',
      'http://127.0.0.1:' + PORT + (page || '/settings.html') + '?demo=1&act=' + act];
    execFile('/usr/bin/google-chrome', args, { timeout: 60000 }, (err, so, se) => {
      setTimeout(() => resolve({ shot, err: err ? String(err.message || err).slice(0, 200) : '' }), 300);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  if (process.argv[2] === 'measure') {
    for (const w of [320, 360, 390, 430]) {
      await run('measure', 900, '/frame.html?w=' + w);
      console.log('iframe ' + w + ' -> ' + JSON.stringify(lastReport));
    }
    for (const w of [768, 1400]) {
      await run('measure', w);
      console.log('window ' + w + ' -> ' + JSON.stringify(lastReport));
    }
    server.close();
    return;
  }

  /* 1: the page as an admin opens it */
  const a = await run('load');
  const r1 = lastReport || {};
  ok('page opens for an administration session', r1.url === '/settings.html', r1.url);
  ok('title is the Arabic Settings heading', r1.title === 'الإعدادات', JSON.stringify(r1.title));
  ok('the role password states are shown, not the passwords', /الإدارة: مظبوطة/.test(r1.stateAdmin) && /الدعم والإشراف: مظبوطة/.test(r1.stateStaff), r1.stateAdmin + ' | ' + r1.stateStaff);
  ok('every person is listed', (r1.names || []).join(',') === 'Head,رباب,Menna,Vis1', (r1.names || []).join(','));
  ok('everybody starts on the role password', (r1.badges || []).every(b => b === 'كلمة سر الدور'), (r1.badges || []).join(','));
  const noScripts = h => String(h || '').replace(/<script[\s\S]*?<\/script>/g, '');
  ok('no password value is in the page', !/adminpass1|supportpass1|delpass1/.test(noScripts(r1.html)));
  ok('the password boxes start empty', (r1.passInputValue || []).join('') === '', JSON.stringify(r1.passInputValue));

  /* 2: setting a personal password for one person */
  const b = await run('set');
  const r2 = lastReport || {};
  ok('saving says Saved', r2.msg === 'تم الحفظ.', JSON.stringify(r2.msg));
  ok('that person now shows her own password', (r2.badges || []).filter(x => x === 'كلمة سر خاصة').length === 1, (r2.badges || []).join(','));
  ok('the rest stay on the role password', (r2.badges || []).filter(x => x === 'كلمة سر الدور').length === 3);
  ok('the typed password is not left in the page', !/rabab999/.test(noScripts(r2.html)));
  const inSheet = sheets.Staff.getRange(3, 5).getDisplayValue();
  ok('it landed in the sheet, fifth column', inSheet === 'rabab999', inSheet);
  ok('the role password is untouched in the sheet', sheets.Settings.getRange('B4').getDisplayValue() === 'supportpass1');

  /* 3: changing a role password */
  const c = await run('role');
  const r3 = lastReport || {};
  ok('changing the administration password says Saved', r3.msg === 'تم الحفظ.', JSON.stringify(r3.msg));
  ok('the box is cleared after saving', (r3.passInputValue || []).every(v => v === ''), JSON.stringify(r3.passInputValue));
  ok('the new role password is in the sheet', sheets.Settings.getRange('B3').getDisplayValue() === 'newadmin9');
  ok('a personal password still works after the role password changed',
    !!ctx.staffLogin({ role: 'support', name: 'رباب', pass: 'rabab999' }).token);
  ok('the old administration password is refused',
    (() => { try { ctx.staffLogin({ role: 'admin', name: 'Head', pass: 'adminpass1' }); return false; } catch (e) { return e.message === 'wrong-password'; } })());
  ok('the new administration password opens it', !!ctx.staffLogin({ role: 'admin', name: 'Head', pass: 'newadmin9' }).token);
  ok('the support role password is still what it was',
    !!ctx.staffLogin({ role: 'supervision', name: 'Vis1', pass: 'supportpass1' }).token);

  /* 4: a support session cannot open the page at all */
  const d = await run('support');
  const r4 = lastReport || {};
  ok('a support session never lands on the settings page', r4.url !== '/settings.html', String(r4.url));
  ok('and no settings content is served to it', !/الإعدادات/.test(noScripts(r4.html)));

  /* 5: the hub a support session does get has no Settings entry */
  const e = await run('hub', 390, '/hub.html');
  const r5 = lastReport || {};
  ok('a support session gets the hub', r5.url === '/hub.html', String(r5.url));
  ok('the hub shows no Settings entry to support', !/settings\.html/.test(noScripts(r5.html)));

  /* 6: an administration session does get the Settings entry */
  const f = await run('adminhub', 390, '/hub.html');
  const r6 = lastReport || {};
  ok('an administration session gets the hub', r6.url === '/hub.html', String(r6.url));
  ok('the hub shows the Settings entry to administration', /settings\.html/.test(noScripts(r6.html)));
  ok('and the entry is labelled in Arabic', /الإعدادات/.test(noScripts(r6.html)));

  console.log('\nscreenshots: ' + [a, b, c, d, e, f].map(x => x.shot).join(' '));
  console.log(fails ? fails + ' FAILED' : 'all checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
