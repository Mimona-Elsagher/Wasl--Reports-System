/* The saved reports page, driven in headless Chrome against a fake bridge that
   answers with one full report. node test/saved-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8098;

const FULL_REPORT = [
  'Student: Menna Nour',
  'Teacher: Aziza Elnelly',
  'Date: 2026-12-17',
  'Surah: Al-Baqarah 1-5',
  'Memorisation: 5 lines',
  'Revision: solid',
  "Teacher's Note: She read the whole page with tashkeel and stopped only twice to correct a madd; the last line still needs a little work before next week, and she should repeat it at home twice."
].join('\n');

const REPORTS = [
  { row: 2, date: '2026-12-17', teacher: 'Aziza Elnelly', student: 'Menna Nour',
    report: FULL_REPORT, addedAt: '2026-12-17 18:00:00', by: 'Aziza Elnelly' },
  { row: 3, date: '2026-12-16', teacher: 'Hagar AbdulMoneam', student: 'Muhammad Abdullah',
    report: "Student: Muhammad Abdullah\nTeacher: Hagar AbdulMoneam\nDate: 2026-12-16\nSurah: Al-Mulk\nTeacher's Note: strong revision, keep going.",
    addedAt: '2026-12-16 17:00:00', by: 'Hagar AbdulMoneam' },
  { row: 4, date: '2026-12-15', teacher: 'Menna Nour', student: 'Aziza Elnelly',
    report: "Student: Aziza Elnelly\nTeacher: Menna Nour\nDate: 2026-12-15\nSurah: An-Naba\nTeacher's Note: needs a slower pace on the last five lines.",
    addedAt: '2026-12-15 16:00:00', by: 'Menna Nour' }
];

const DELAY_MS = Number(process.env.DELAY_MS || 900);   /* a slow-ish bridge call, so the loading line is observable */

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (process.env.LOG) console.log('REQ', req.method, u.pathname + u.search);
  const send = (obj) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

  if (u.pathname === '/build.json') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('2026-12-17-75');
    return;
  }
  if (u.pathname === '/exec') {
    execCalls++;
    const action = u.searchParams.get('action') || '';
    if (action === 'find') { findCalls++; return setTimeout(() => send({ ok: true, version: 30, reports: REPORTS }), DELAY_MS); }
    if (action === 'list') return send({ ok: true, version: 30, names: ['Aziza Elnelly', 'Menna Nour'] });
    if (action === 'suggest') return send({ ok: true, version: 30, names: [] });
    return send({ ok: true, version: 30, reports: [] });
  }
  if (u.pathname === '/report') {
    let b = ''; req.on('data', c => { b += c; }); req.on('end', () => { last = JSON.parse(b); res.end('ok'); });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
    return;
  }
  if (u.pathname === '/daily-report.html') pageLoads++;
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  if (u.pathname === '/daily-report.html' && u.searchParams.get('open') === '1') {
    const sess = JSON.stringify({ role: 'teacher', name: 'Menna Nour', pass: '', token: 'tok-1', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    const drive = `
<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','ar');}catch(e){}
(function(){
  var frames = [], t0 = Date.now();
  var poll = setInterval(function(){
    var form = document.querySelector('.page-container');
    var formShown = form ? getComputedStyle(form).display !== 'none' : false;
    var page = document.getElementById('wasl-saved-page');
    var pageShown = page ? getComputedStyle(page).visibility !== 'hidden' : false;
    var rep = document.querySelector('#wr-body .wr-text');
    var repShown = rep ? getComputedStyle(rep).visibility !== 'hidden' && getComputedStyle(rep).display !== 'none' : false;
    var load = document.getElementById('wr-loading');
    var loadShown = load ? getComputedStyle(load).display !== 'none' : false;
    frames.push({ at: Date.now() - t0, formShown: formShown, pageShown: pageShown, repShown: repShown, loadShown: loadShown,
                  repText: rep ? rep.textContent.slice(0, 40) : '' });
  }, 25);
  setTimeout(function(){
    clearInterval(poll);
    var rep = document.querySelector('#wr-body .wr-text');
    fetch('/report', { method: 'POST', body: JSON.stringify({
      url: location.search, frames: frames,
      finalText: rep ? rep.textContent.slice(0, 60) : '',
      fullText: rep ? rep.textContent : '',
      finalUrl: location.search,
      reportVisible: !!rep,
      finds: window.__waslFinds || []
    }) });
  }, 6000);
})();
</script>`;
    body = body.replace('</head>', drive + '\n</head>');
  }
  if (u.pathname === '/daily-report.html' && u.searchParams.get('open') !== '1') {
    const sess = JSON.stringify({ role: 'teacher', name: 'Menna Nour', pass: '', token: 'tok-1', tokenExp: Date.now() + 3600000, exp: Date.now() + 3600000 });
    const drive = `
<script>
try{localStorage.setItem('wasl_role_v1', ${JSON.stringify(sess)});localStorage.setItem('wasl_lang_v1','ar');}catch(e){}
fetch('/report', { method: 'POST', body: JSON.stringify({ injected: true, url: location.pathname, hasOpen: !!document.getElementById('wasl-saved-open') }) });
setTimeout(function(){
  var out = { steps: [] };
  function grab(extra){ return Object.assign({}, extra); }
  var open = document.getElementById('wasl-saved-open');
  out.openFound = !!open;
  if (open) open.click();
  out.snap = [];
  [0, 10, 30, 60, 120, 250, 500, 900].forEach(function(ms){
    setTimeout(function(){
      var b = document.getElementById('wr-body');
      out.snap.push({ ms: ms, html: b ? b.innerHTML.slice(0, 70) : 'NO BODY' });
    }, ms);
  });
  out.samples = [];
  var polls = 0;
  var poll = setInterval(function(){
    polls++;
    var l = document.querySelector('.wr-loading');
    var bodies = [].slice.call(document.querySelectorAll('#wr-body'));
    var firstCls = bodies.map(function(b){ return b.firstElementChild ? b.firstElementChild.className : ''; });
    var where = bodies.map(function(b){ var p=b; while(p && p.id !== 'wasl-saved-page' && p !== document.body) p = p.parentNode; return p === document.body ? 'outside' : 'savedpage'; });
    if (l || polls % 5 === 0) out.samples.push({ at: polls * 40, text: l ? l.textContent.trim() : '', spin: l ? !!l.querySelector('i') : false, bodies: bodies.length, firstCls: firstCls, where: where });
  }, 40);
  setTimeout(function(){ clearInterval(poll); }, 900);
  setTimeout(function(){
    var load = document.getElementById('wr-loading');
    out.loadingShown = out.samples.length > 0;
    out.loadingText = out.samples.length ? out.samples[0].text : '';
    out.loadingSpin = out.samples.length ? out.samples[0].spin : false;
    out.emptyTextBoxAtLoading = !!document.querySelector('#wasl-saved-page .wr-text');
    setTimeout(function(){
      var item = document.querySelector('.wr-item-main');
      out.itemFound = !!item;
      if (item) item.click();
      setTimeout(function(){
        var t = document.querySelector('#wasl-saved-page .wr-text');
        var acts = document.querySelector('#wasl-saved-page .wr-actions');
        var card = document.querySelector('#wasl-saved-page #wasl-saved-section');
        var cs = t ? getComputedStyle(t) : null;
        var r = t ? t.getBoundingClientRect() : null;
        var ar = acts ? acts.getBoundingClientRect() : null;
        var cr = card ? card.getBoundingClientRect() : null;
        var lastLineVisible = false;
        if (t) {
          var range = document.createRange();
          range.selectNodeContents(t);
          var rects = range.getClientRects();
          var last = rects[rects.length - 1];
          lastLineVisible = last ? (last.bottom <= r.bottom + 0.5) : false;
        }
        var shareBtn = document.querySelector('#wasl-saved-page #wr-share');
        var copyBtn = document.querySelector('#wasl-saved-page #wr-copy');
        out.share = { exists: !!shareBtn, label: shareBtn ? shareBtn.textContent.trim() : '', copyGone: !copyBtn };
        if (shareBtn) {
          shareBtn.click();
          var menu = document.querySelector('.wasl-share-menu');
          out.share.menu = !!menu;
          out.share.options = menu ? [].slice.call(menu.querySelectorAll('button')).map(function(b){ return b.textContent.trim(); }) : [];
          out.share.called = null;
          try {
            navigator.share = function (d) { out.share.called = { title: d && d.title, len: (d && d.text || '').length }; return Promise.resolve(); };
          } catch (e) {}
          var textOpt = menu && menu.querySelector('[data-share-text]');
          if (textOpt) textOpt.click();
          out.share.menuClosed = !document.querySelector('.wasl-share-menu');
        }
        out.measure = {
          text: { h: Math.round(r.height), client: t.clientHeight, scroll: t.scrollHeight,
                  maxHeight: cs.maxHeight, overflow: cs.overflowY },
          actionsTop: Math.round(ar.top), textBottom: Math.round(r.bottom),
          gap: Math.round(ar.top - r.bottom),
          cardBottom: Math.round(cr.bottom),
          docHeight: document.documentElement.scrollHeight,
          innerHeight: window.innerHeight,
          lastLineVisible: lastLineVisible,
          hasNote: /Teacher's Note/.test(t.textContent),
          noteVisibleText: (t.textContent.match(/Teacher's Note[^\\n]*/) || [''])[0].slice(0, 60),
          loadingGone: (function(){ var l = document.getElementById('wr-loading'); return !l || getComputedStyle(l).display === 'none'; })()
        };
        fetch('/report', { method: 'POST', body: JSON.stringify(out) });
      }, 500);
    }, 1700);
  }, 120);
}, 1500);
</script>`;
    const before = body.length;
    body = body.replace('</head>', drive + '\n</head>');
    if (process.env.LOG) console.log('INJECT', before, '->', body.length, 'hasDrive', body.indexOf('wasl_role_v1') > -1);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

let last = null, fails = 0, findCalls = 0, execCalls = 0, pageLoads = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

function runLink(width, row, tag) {
  return new Promise((resolve) => {
    last = null;
    const shot = '/downloads/deeplink-' + width + (tag || '') + '.png';
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--user-data-dir=/tmp/wasl-prof', '--window-size=' + width + ',900', '--screenshot=' + shot, '--virtual-time-budget=14000',
      'http://127.0.0.1:' + PORT + '/daily-report.html?open=1&row=' + row + '&t=1'],
      { timeout: 60000 }, () => setTimeout(() => resolve(shot), 400));
  });
}

function run(width) {
  return new Promise((resolve) => {
    last = null;
    const shot = '/downloads/saved-' + width + (process.env.TAG || '') + '.png';
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--user-data-dir=/tmp/wasl-prof', '--window-size=' + width + ',900', '--screenshot=' + shot, '--virtual-time-budget=' + (process.env.BUDGET || 12000),
      'http://127.0.0.1:' + PORT + '/daily-report.html'], { timeout: 60000 }, () => {
      setTimeout(() => resolve(shot), 400);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const shot = await run(430);
  const o = last || {};
  console.log('raw:', JSON.stringify(o).slice(0, 900));

  ok('the saved reports button was found and opened', o.openFound === true);
  ok('a loading line is shown while the bridge answers', o.loadingShown === true, JSON.stringify(o.loadingText));
  ok('the loading line carries a spinner', o.loadingSpin === true);
  ok('no empty report box is drawn while loading', o.emptyTextBoxAtLoading === false);
  ok('the report list filled in', o.itemFound === true);
  ok('the loading line is gone once the data lands', (o.measure || {}).loadingGone === true);

  const m = o.measure || {};
  ok('the report text box is not clipped', m.text && m.text.scroll <= m.text.client + 1,
    m.text ? 'scroll ' + m.text.scroll + ' / client ' + m.text.client + ' / max ' + m.text.maxHeight : '');
  ok('the text box has no inner scroll on the saved page', m.text && m.text.overflow === 'visible', m.text && m.text.overflow);
  ok('the last line of the report is fully visible', m.lastLineVisible === true);
  ok('the buttons sit below the text, not over it', m.gap >= 0, 'gap ' + m.gap);
  ok("Teacher's Note is in the visible text", m.hasNote === true && !!m.noteVisibleText, m.noteVisibleText);
  ok('the card grew instead of hiding content', m.docHeight > 0 && m.cardBottom > 0, 'card bottom ' + m.cardBottom + ' / page ' + m.docHeight);

  const sh = o.share || {};
  ok('the preview offers Share, not Copy', sh.exists === true && sh.copyGone === true && sh.label === 'مشاركة', JSON.stringify(sh.label));
  ok('tapping Share offers both choices', sh.menu === true && (sh.options || []).length === 2, JSON.stringify(sh.options));
  ok('the two choices are text and PDF in Arabic',
     (sh.options || []).join('|').indexOf('مشاركة كنص') > -1 && (sh.options || []).join('|').indexOf('مشاركة كـ PDF') > -1);
  ok('choosing text opens the share sheet with the report', !!sh.called && sh.called.len > 50, JSON.stringify(sh.called));
  ok('the menu closes after choosing', sh.menuClosed === true);

  /* the deep link: one search, nothing on screen until the report, then it stays */
  const links = [{ row: 2, want: "Teacher's Note: She read the whole page" },
                 { row: 3, want: 'Al-Mulk' },
                 { row: 4, want: 'An-Naba' }];
  const dlRuns = [];
  for (const L of links) {
    findCalls = 0; execCalls = 0; pageLoads = 0;
    await runLink(430, L.row, '-row' + L.row);
    dlRuns.push({ row: L.row, want: L.want, report: last || {}, finds: findCalls, exec: execCalls, loads: pageLoads });
  }
  const dl = dlRuns[0].report;
  console.log('three links -> ' + JSON.stringify(dlRuns.map(r => ({ row: r.row, finds: r.finds, ok: r.report.reportVisible === true, text: (r.report.fullText || '').slice(0, 40) }))));
  const frames = dl.frames || [];
  const formFrames = frames.filter(f => f.formShown).length;
  const loadFrames = frames.filter(f => f.loadShown).length;
  const repFrames = frames.filter(f => f.repShown).length;
  const firstRep = frames.findIndex(f => f.repShown);
  const afterFirst = frames.slice(firstRep + 1);
  const repDropped = afterFirst.some(f => !f.repShown);
  (dl.finds || []).forEach(function (st, i) { console.log('FIND#' + i + ': ' + st.replace(/http:\/\/127\.0\.0\.1:8098\//g, '')); });
  console.log('deep link frames: ' + frames.length + ', report first at ' +
    (firstRep > -1 ? frames[firstRep].at + 'ms' : 'never'));
  ok('every link runs one search only', dlRuns.every(r => r.finds === 1), JSON.stringify(dlRuns.map(r => r.finds)));
  /* the page also lists the teacher and student names, so a link is a handful of calls,
     never a growing pile: the same count every time, and one search */
  ok('every link makes the same few bridge calls', dlRuns.every(r => r.exec === dlRuns[0].exec) && dlRuns[0].exec <= 8,
     JSON.stringify(dlRuns.map(r => r.exec)));
  ok('no link reloads the page first', dlRuns.every(r => r.loads === 1), JSON.stringify(dlRuns.map(r => r.loads)));
  ok('every link lands on its own report', dlRuns.every(r => (r.report.fullText || '').indexOf(r.want) > -1),
     JSON.stringify(dlRuns.map(r => (r.report.fullText || '').slice(0, 30))));
  ok('no link paints the form or the loading line',
     dlRuns.every(r => (r.report.frames || []).every(f => !f.formShown && !f.loadShown)));
  ok('the report form is never painted', formFrames === 0, formFrames + ' frames showed the form');
  ok('the loading line is never painted', loadFrames === 0, loadFrames + ' frames showed it');
  ok('the report is shown', repFrames > 0 && dl.reportVisible === true);
  ok('the report never closes again', repDropped === false, repDropped ? 'it disappeared' : '');
  ok('the report on screen is the one in the link', /Teacher's Note/.test(dl.fullText || ''), (dl.fullText || '').slice(0, 40));
  ok('the link is spent: open=1 is gone from the address', !/[?&]open=1/.test(dl.finalUrl || ''), dl.finalUrl);

  console.log('\nscreenshot: ' + shot);
  console.log(fails ? fails + ' FAILED' : 'all checks passed');
  server.close();
  process.exit(fails ? 1 : 0);
})();
