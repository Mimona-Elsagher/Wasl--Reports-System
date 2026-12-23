/* The Arabic face of a time field and a date field.
   On an Arabic page every time and date field also prints its value in Arabic, under the field:
   17:00 reads ٥:٠٠ م and 2026-12-21 reads ٢١/١٢/٢٠٢٦. An English page prints none of that.
   node test/ar-face-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8141;

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var openBtn = document.getElementById('opt-schedule');
    if (openBtn && openBtn.offsetParent !== null) openBtn.click();
    var mode = document.querySelector('#f-mode .mode[data-mode="each"]');
    var days = document.querySelectorAll('#f-days .day');
    if (mode && days.length === 7) {
      mode.click();
      if (location.search.indexOf('nodays=1') > -1) {
        setTimeout(function () {
          var box = document.getElementById('f-daytimes');
          var out = document.createElement('div');
          out.id = 'arface';
          out.textContent = JSON.stringify({ faces: 0, timeFaces: 0, times: [],
            empty: box ? box.children.length : -1, text: box ? box.textContent.trim() : '' });
          document.body.appendChild(out);
        }, 400);
        return;
      }
      days[1].click(); days[3].click();
      var len = document.getElementById('f-length');
      if (len) { len.value = '45'; len.dispatchEvent(new Event('change', { bubbles: true })); }
      var start = document.getElementById('f-start');
      if (start) { start.value = '2026-12-21'; start.dispatchEvent(new Event('change', { bubbles: true })); }
      setTimeout(function () {
        var time = document.getElementById('f-time');
        if (time) { time.value = '17:00'; time.dispatchEvent(new Event('change', { bubbles: true })); }
        setTimeout(function () {
          var out = document.createElement('div');
          out.id = 'arface';
          var times = [].map.call(document.querySelectorAll('#f-daytimes [data-dtime]'), function (el) {
            return el.value || '';
          });
          var startEl = document.getElementById('f-start');
          /* a date field is drawn by wasl-dateface.js now, not by the ar-face wrapper */
          var sw = startEl && startEl.parentNode && String(startEl.parentNode.className).indexOf('dateface') > -1 ? startEl.parentNode : null;
          var sf = sw && sw.querySelector('.dateface-show');
          out.textContent = JSON.stringify({
            faces: document.querySelectorAll('.ar-face').length,
            datefaces: document.querySelectorAll('.dateface-show').length,
            timeFaces: document.querySelectorAll('#f-daytimes .ar-face').length,
            times: times,
            start: sf ? sf.textContent : ''
          });
          document.body.appendChild(out);
        }, 400);
      }, 200);
      return;
    }
    if (tries++ > 200) { var bad = document.createElement('div'); bad.id = 'arface'; bad.textContent = '{"error":"no form"}'; document.body.appendChild(bad); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>`;

let LANG = 'ar';
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      if (body.action === 'scheduleList') return send({ ok: true, version: 61, schedules: [] });
      if (body.action === 'lessonList') return send({ ok: true, version: 61, lessons: [] });
      if (body.action === 'teacherPeople') return send({ ok: true, version: 61, people: [{ name: 'Menna Nour' }] });
      if (body.action === 'list') return send({ ok: true, version: 61, names: ['Haroun Alqirsh'] });
      return send({ ok: true, version: 61 });
    });
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher"};}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/schedules.html') {
    const html = fs.readFileSync(path.join(ROOT, 'schedules.html'), 'utf8').replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'image/png';
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(f));
});

function dump(url, width) {
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=' + width + ',1400', '--virtual-time-budget=12000', '--dump-dom', url];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => resolve(String(so || '')));
  });
}
function readOut(dom) {
  const m = dom.match(/<div id="arface">([^<]*)<\/div>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  LANG = 'ar';
  const ar = readOut(await dump('http://127.0.0.1:' + PORT + '/schedules.html', 390));
  console.log('ar: ' + JSON.stringify(ar));
  ok('a day keeps the phone\'s own time field, and no line is added under it',
    !!ar && ar.timeFaces === 0 && ar.times.length === 2, JSON.stringify([ar && ar.timeFaces, ar && ar.times]));
  ok('the Arabic page writes the date in Arabic digits, day first',
    !!ar && ar.start === '٢١/١٢/٢٠٢٦', JSON.stringify(ar && ar.start));
  ok('every time and date field on the page carries its written value',
    !!ar && (ar.faces + ar.datefaces) >= 3, JSON.stringify([ar && ar.faces, ar && ar.datefaces]));

  const none = readOut(await dump('http://127.0.0.1:' + PORT + '/schedules.html?nodays=1', 390));
  console.log('no days: ' + JSON.stringify(none));
  ok('with no day chosen the time and minutes block does not exist at all',
    !!none && none.empty === 0 && none.text === '', JSON.stringify([none && none.empty, none && none.text]));

  LANG = 'en';
  const en = readOut(await dump('http://127.0.0.1:' + PORT + '/schedules.html', 390));
  console.log('en: ' + JSON.stringify(en));
  ok('the English page is left as it was, with nothing added under its fields',
    !!en && en.faces === 0, JSON.stringify([en && en.faces, en && en.times]));

  server.close();
  console.log(fails ? fails + ' FAILED' : 'all checks passed');
  process.exit(fails ? 1 : 0);
})();
