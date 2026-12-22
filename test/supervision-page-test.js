/* The supervision lessons page: two compact dropdowns of one style, teachers pick several, the
   time column carries Egypt time alone, and the page is called Schedules.
   node test/supervision-page-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8261;

const LESSONS = [
  { lesson_id: 'L1', date: '2026-12-21', time: '00:00', length: 15, student: 'Haroun Alqirsh', teacher: 'Menna Nour',
    status: 'absent', start_utc: '2026-12-21T22:00:00Z', tz: 'Africa/Cairo', student_zone: 'America/New_York' },
  { lesson_id: 'L2', date: '2026-12-21', time: '19:00', length: 15, student: 'Haroun Alqirsh', teacher: 'Hagar AbdulMoneam',
    status: 'done', start_utc: '2026-12-21T17:00:00Z', tz: 'Africa/Cairo', student_zone: 'America/New_York' }
];

const PROBE = `<script>setTimeout(function(){
  var out = {};
  var tHost = document.getElementById('f-teachers');
  var sHost = document.getElementById('f-student');
  var tBtn = tHost ? tHost.querySelector('.pick-btn') : null;
  var sBtn = sHost ? sHost.querySelector('.pick-btn') : null;
  out.tallBlock = !!document.querySelector('.teachers');
  out.sameStyle = !!(tBtn && sBtn && tBtn.className === sBtn.className);
  out.teacherSummary = tBtn ? tBtn.textContent.trim() : '';
  out.studentSummary = sBtn ? sBtn.textContent.trim() : '';
  out.title = document.getElementById('title').textContent.trim();
  out.docTitle = document.title;
  out.back = document.getElementById('back').textContent.trim();
  /* nothing ticked anywhere, and the list still shows every lesson */
  if (tBtn) tBtn.click();
  var tp = tHost.querySelector('.pick-panel');
  var tRows = tp ? [].slice.call(tp.querySelectorAll('.pick-item')) : [];
  out.teacherRows = tRows.map(function (r) { return r.textContent.trim(); });
  out.teacherTicked = tRows.filter(function (r) { return r.classList.contains('on'); }).length;
  out.teacherHasSearch = !!(tp && tp.querySelector('.pick-search'));
  document.body.click();
  if (sBtn) sBtn.click();
  var sp = sHost.querySelector('.pick-panel');
  var sRows = sp ? [].slice.call(sp.querySelectorAll('.pick-item')) : [];
  out.studentRows = sRows.map(function (r) { return r.textContent.trim(); });
  out.studentTicked = sRows.filter(function (r) { return r.classList.contains('on'); }).length;
  var ss = sp ? sp.querySelector('.pick-search') : null;
  out.studentHasSearch = !!ss;
  if (ss) { ss.value = 'sal'; ss.dispatchEvent(new Event('input', { bubbles: true })); }
  out.studentFiltered = sp ? [].slice.call(sp.querySelectorAll('.pick-item')).map(function (r) { return r.textContent.trim(); }) : [];
  document.body.click();
  /* the list with nothing picked: every lesson of the day is there */
  var from = document.getElementById('f-from'), to = document.getElementById('f-to');
  from.value = '2026-12-20'; to.value = '2026-12-22';
  document.getElementById('f-show').click();
  setTimeout(function () {
    out.text = document.getElementById('list').innerText.replace(/\\s+/g, ' ').trim();
    /* one teacher ticked: only his lessons, and the field reads his name */
    if (tBtn) tBtn.click();
    var rows = [].slice.call(tHost.querySelectorAll('.pick-item'));
    if (rows[1]) rows[1].click();
    out.afterOnePick = tBtn ? tBtn.textContent.trim() : '';
    var rows2 = [].slice.call(tHost.querySelectorAll('.pick-item'));
    if (rows2[0]) rows2[0].click();
    out.afterTwoPicks = tBtn ? tBtn.textContent.trim() : '';
    document.body.setAttribute('data-view', JSON.stringify(out));
  }, 900);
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
      if (body.action === 'lessonList') return send(res, { ok: true, version: 69, lessons: LESSONS });
      if (body.action === 'teacherPeople') return send(res, { ok: true, version: 69,
        people: [{ name: 'Menna Nour' }, { name: 'Hagar AbdulMoneam' }, { name: 'Aziza Elnelly' }] });
      return send(res, { ok: true, version: 69, names: ['Haroun Alqirsh', 'Salem KSA'] });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"supervision",name:"Rabab",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/supervision.html') {
    const h = fs.readFileSync(path.join(ROOT, 'supervision.html'), 'utf8').replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

let LANG = 'ar';
function view(lang) {
  LANG = lang;
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1200', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/supervision.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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
  ok('the tall checkbox block is gone', v.tallBlock === false, String(v.tallBlock));
  ok('both filters are the same control', v.sameStyle === true, JSON.stringify([v.teacherSummary, v.studentSummary]));
  ok('teachers read all teachers while nothing is ticked', /كل المعلمين/.test(v.teacherSummary || ''), v.teacherSummary);
  ok('students read all students while nothing is ticked', /كل الطلاب/.test(v.studentSummary || ''), v.studentSummary);
  ok('the teachers list opens with nothing ticked', v.teacherTicked === 0, String(v.teacherTicked));
  ok('the students list opens with nothing ticked', v.studentTicked === 0, String(v.studentTicked));
  ok('the teachers list carries every teacher', JSON.stringify(v.teacherRows) === JSON.stringify(['Menna Nour', 'Hagar AbdulMoneam', 'Aziza Elnelly']), JSON.stringify(v.teacherRows));
  ok('both lists have a search box', v.teacherHasSearch === true && v.studentHasSearch === true, JSON.stringify([v.teacherHasSearch, v.studentHasSearch]));
  ok('typing a name finds that student', JSON.stringify(v.studentFiltered) === JSON.stringify(['Salem KSA']), JSON.stringify(v.studentFiltered));
  ok('with nothing picked the page shows every lesson',
     /Menna Nour/.test(v.text || '') && /Hagar AbdulMoneam/.test(v.text || ''), (v.text || '').slice(0, 160));
  const bare = s => String(s || '').replace(/\u25BE/g, '').trim();
  ok('one tick reads that teacher back', bare(v.afterOnePick) === 'Hagar AbdulMoneam', v.afterOnePick);
  ok('a second tick adds him too, multi-select intact', bare(v.afterTwoPicks) === 'Hagar AbdulMoneam · Menna Nour', v.afterTwoPicks);
  ok('the time column is Egypt time alone, with no bracketed student time',
     !/\(\d{1,2}:\d{2}\)/.test(v.text || ''), (v.text || '').slice(0, 160));
  ok('the page is called الجداول', v.title === 'الجداول' && /الجداول/.test(v.docTitle || ''), v.title + ' | ' + v.docTitle);

  v = await view('en');
  ok('English: the page is called Schedules', v.title === 'Schedules' && /Schedules/.test(v.docTitle || ''), v.title);
  ok('English: teachers read All teachers', /All teachers/.test(v.teacherSummary || ''), v.teacherSummary);
  ok('English: nothing is ticked on open', v.teacherTicked === 0 && v.studentTicked === 0, JSON.stringify([v.teacherTicked, v.studentTicked]));

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
