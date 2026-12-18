/* Money page against the real bridge code: what the bridge actually sends, and what the page shows.
   node test/money-repro.js -> screenshots in /downloads/money-repro-*.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const { fixture } = require('./_head.js');
const ROOT = path.join(__dirname, '..');
const PORT = 8097;

const { ctx } = fixture();
const A = { __role: 'admin', __staff: 'Mimona Elsagher' };

/* a teacher, two rates that take effect on a date, and a December of lessons like hers */
ctx.rateSet(Object.assign({}, A, { teacher: 'Menna Nour', rate: 100, lang: 'ar', from_date: '2026-12-01' }));
ctx.rateSet(Object.assign({}, A, { teacher: 'Menna Nour', rate: 120, lang: 'en', from_date: '2026-12-01' }));
ctx.rateSet(Object.assign({}, A, { teacher: 'Aziza Elnelly', rate: 90, lang: 'ar', from_date: '2026-12-01' }));
ctx.scheduleSave(Object.assign({}, A, {
  student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1,3', time: '19:00', length: 30,
  start_date: '2026-12-01', period: 'weekly', end_date: '2026-12-31'
}));
/* the five counts the page now shows, with both teacher-recorded splits */
const T = { __role: 'teacher', __staff: 'Menna Nour', name: 'Menna Nour' };
const S = { __role: 'support', __staff: 'Rabab' };
const one = (date, time) => ctx.lessonAdd(Object.assign({}, A, {
  date: date, time: time, length: 60, teacher: 'Menna Nour', student: 'Haroun Alqirsh'
}));
const a1 = one('2026-12-08', '08:00');
ctx.lessonMark(Object.assign({}, T, { lesson_id: a1.lesson_id, status: 'absent' }));
const a2 = one('2026-12-09', '08:00');
ctx.lessonMark(Object.assign({}, S, { lesson_id: a2.lesson_id, status: 'absent' }));
const a3 = one('2026-12-10', '08:00');
ctx.lessonMark(Object.assign({}, T, { lesson_id: a3.lesson_id, status: 'apologized' }));
const a4 = one('2026-12-11', '08:00');
ctx.lessonMark(Object.assign({}, T, { lesson_id: a4.lesson_id, status: 'done' }));
ctx.saveReport(Object.assign({}, T, { kind: 'daily', date: '2026-12-11', teacher: 'Menna Nour',
  student: 'Haroun Alqirsh', report: 'a real report', lesson_id: a4.lesson_id }));
const a5 = one('2026-12-12', '08:00');
ctx.lessonMark(Object.assign({}, T, { lesson_id: a5.lesson_id, status: 'done' }));
one('2026-12-13', '08:00');   /* still has no status */
/* a trial in the period: it is outside the money and must sit on its own line */
ctx.lessonAdd(Object.assign({}, A, {
  date: '2026-12-22', time: '12:00', length: 30, teacher: 'Menna Nour', student: 'Haroun Alqirsh', trial: true
}));
const EARN = ctx.earnings(Object.assign({}, A, { from: '2026-12-01', to: '2026-12-31' }));
const PEOPLE = ctx.teacherPeople(A).people;
const RATES = ctx.rateList(A).rates;

fs.writeFileSync('/tmp/earnings-real.json', JSON.stringify(EARN, null, 1));
console.log('earnings keys: ' + Object.keys(EARN).join(','));
console.log('teachers[0]: ' + JSON.stringify(EARN.teachers[0]));
console.log('total: ' + JSON.stringify(EARN.total));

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
      const action = body.action || '';
      if (action === 'earnings') return send(EARN);
      if (action === 'teacherPeople') return send({ ok: true, version: 38, people: PEOPLE });
      if (action === 'rateList') return send({ ok: true, version: 38, rates: RATES });
      return send({ ok: true, version: 38 });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const lang = u.searchParams.get('lang') || 'ar';
  const sess = { role: 'admin', name: 'Mimona Elsagher', pass: 'p', token: 'tok-admin',
                 exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 };
  const seed = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(sess))
    + ');localStorage.setItem("wasl_lang_v1","' + lang + '");}catch(e){}</script>\n';
  body = body.replace('<head>', '<head>' + seed);
  body = body.replace('</body>', `<script>setTimeout(function(){
      var lines = [].slice.call(document.querySelectorAll('#lines .line')).map(function (e) { return e.textContent.replace(/\\s+/g,' ').trim(); });
      var d = document.createElement('div'); d.id='probe';
      d.textContent = JSON.stringify({ msg: (document.getElementById('msg')||{}).textContent,
        total: (document.getElementById('total-amount')||{}).textContent,
        sub: (document.getElementById('total-sub')||{}).textContent, lines: lines,
        ratesCard: !!document.getElementById('rates-card'),
        trials: (document.getElementById('trials-line')||{}).textContent,
        trialsStyle: (function(){var e=document.getElementById('trials-line'); return e? (e.getAttribute('style')||'(none)')+'|'+getComputedStyle(e).display : 'missing';})(),
        rateWords: ((document.body.innerText||'').match(/سعر|rate|السعر/gi)||[]).length });
      document.body.appendChild(d);
    }, 2000);</script></body>`);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function chrome(url, shot, dump) {
  const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--window-size=390,1400'];
  if (dump) args.push('--dump-dom', '--virtual-time-budget=9000');
  else args.push('--screenshot=' + shot, '--virtual-time-budget=9000');
  args.push(url);
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', args, { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      if (dump) {
        const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
        let parsed = null;
        if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch (e) { parsed = { err: String(e) }; } }
        resolve(parsed);
      } else setTimeout(() => resolve(shot), 300);
    });
  });
}

server.listen(PORT, async () => {
  for (const lang of ['ar', 'en']) {
    const url = 'http://127.0.0.1:' + PORT + '/money.html?lang=' + lang + '&t=1';
    const probe = await chrome(url, null, true);
    console.log('\n--- ' + lang + ' ---');
    console.log(JSON.stringify(probe, null, 1));
    await chrome(url, '/downloads/money-repro-' + lang + '.png', false);
  }
  server.close();
});
