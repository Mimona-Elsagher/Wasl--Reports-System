/* The teachers page and the money page, checked on a rendered phone-width page.
   node test/teachers-ui.js -> screenshots in /downloads/teachers-*.png */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const { fixture } = require('./_head.js');
const ROOT = process.env.WASL_ROOT || path.join(__dirname, '..');
const PORT = 8098;

/* the real bridge code, so the money page is fed what the bridge actually sends */
const { ctx } = fixture();
const A = { __role: 'admin', __staff: 'Mimona Elsagher' };
ctx.rateSet(Object.assign({}, A, { teacher: 'Menna Nour', rate: 100, lang: 'ar', from_date: '2026-12-01' }));
ctx.rateSet(Object.assign({}, A, { teacher: 'Menna Nour', rate: 120, lang: 'en', from_date: '2026-12-01' }));
ctx.rateSet(Object.assign({}, A, { teacher: 'Aziza Elnelly', rate: 90, lang: 'ar', from_date: '2026-12-01' }));
ctx.scheduleSave(Object.assign({}, A, {
  student: 'Haroun Alqirsh', teacher: 'Menna Nour', days: '1,3', time: '19:00', length: 30,
  start_date: '2026-12-01', period: 'weekly', end_date: '2026-12-31'
}));
const les = ctx.lessonList(Object.assign({}, A, { from: '2026-12-01', to: '2026-12-31' })).lessons || [];
if (les[0]) ctx.lessonMark(Object.assign({}, A, { lesson_id: les[0].lesson_id, status: 'absent' }));
const EARN = ctx.earnings(Object.assign({}, A, { from: '2026-12-01', to: '2026-12-31' }));

/* what an older or mis-wired bridge could send back: no dates, a bare count as total,
   rows without names. The page must still name every line and never print undefined. */
const EARN_ODD = { ok: true, version: 38, total: 2, rows: [{ amount: 0 }, { amount: 0 }] };

let state = {
  teachers: ['Menna Nour', 'Aziza Elnelly', 'Hagar AbdulMoneam'],
  students: ['Haroun Alqirsh', 'Malak Ibrahim'],
  zones: [
    { name: 'Menna Nour', zone: 'Africa/Cairo', age: '', lang: 'ar' },
    { name: 'Aziza Elnelly', zone: 'Africa/Cairo', age: '', lang: 'ar' },
    { name: 'Hagar AbdulMoneam', zone: 'Africa/Cairo', age: '', lang: 'en' },
    { name: 'Haroun Alqirsh', zone: 'Africa/Cairo', age: '9', lang: 'ar' },
    { name: 'Malak Ibrahim', zone: 'Europe/London', age: '11', lang: 'en' }
  ],
  rates: [
    { teacher: 'Menna Nour', lang: 'ar', rate: 100, from_date: '2026-12-01' },
    { teacher: 'Menna Nour', lang: 'en', rate: 120, from_date: '2026-12-01' },
    { teacher: 'Aziza Elnelly', lang: 'ar', rate: 90, from_date: '2026-12-01' }
  ]
};
const POSTED = [];

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const send = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/wasl-config.js') {
    const odd = /odd=1/.test(req.headers.referer || '');
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec' + (odd ? '?odd=1' : '') + '",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');
    return;
  }
  if (u.pathname === '/exec') {
    if (req.method === 'GET') {
      const kind = u.searchParams.get('kind') === 'teacher' ? 'teachers' : 'students';
      return send({ ok: true, version: 38, kind: kind, names: state[kind] });
    }
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(b || '{}'); } catch (e) {}
      const action = body.action || '';
      POSTED.push(body);
      if (action === 'zoneList') return send({ ok: true, version: 38, zones: state.zones });
      if (action === 'rateList') return send({ ok: true, version: 38, rates: state.rates });
      if (action === 'zoneSet') {
        const z = state.zones.filter(x => x.name !== body.name);
        z.push({ name: body.name, zone: body.zone, age: body.age || '', lang: body.lang || '' });
        state.zones = z;
        return send({ ok: true, version: 38, zones: state.zones });
      }
      if (action === 'renameName') {
        state.teachers = state.teachers.map(n => (n === body.from ? body.to : n));
        state.students = state.students.map(n => (n === body.from ? body.to : n));
        return send({ ok: true, version: 38, name: body.to, names: body.kind === 'teacher' ? state.teachers : state.students });
      }
      if (action === 'rateSet') {
        state.rates = state.rates.filter(r => !(r.teacher === body.teacher && r.lang === body.lang && r.from_date === body.from_date));
        state.rates.push({ teacher: body.teacher, lang: body.lang, rate: Number(body.rate), from_date: body.from_date });
        return send({ ok: true, version: 38, rates: state.rates });
      }
      if (action === 'add') {
        const list = body.kind === 'teacher' ? state.teachers : state.students;
        list.push(body.name);
        return send({ ok: true, version: 38, name: body.name, zone: body.zone, names: list });
      }
      if (action === 'earnings') return send(u.searchParams.get('odd') ? EARN_ODD : EARN);
      if (action === 'teacherPeople') return send({ ok: true, version: 38, people: state.teachers.map(n => ({ name: n })) });
      if (action === 'deleteName') {
        state.teachers = state.teachers.filter(n => n !== body.name);
        state.students = state.students.filter(n => n !== body.name);
        return send({ ok: true, version: 38, names: body.kind === 'teacher' ? state.teachers : state.students });
      }
      return send({ ok: true, version: 38 });
    });
    return;
  }
  const file = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('no'); return; }
  let body = fs.readFileSync(file, 'utf8');
  const who = u.searchParams.get('who') || 'admin';
  const lang = u.searchParams.get('lang') || 'ar';
  const sess = { admin: { role: 'admin', name: 'Mimona Elsagher' }, support: { role: 'support', name: 'Rabab' } }[who]
    || { role: 'admin', name: 'Mimona Elsagher' };
  const full = Object.assign({ pass: 'p', token: 'tok-' + who, exp: Date.now() + 3600000, tokenExp: Date.now() + 3600000 }, sess);
  const seed = '<script>try{localStorage.setItem("wasl_role_v1",' + JSON.stringify(JSON.stringify(full))
    + ');localStorage.setItem("wasl_lang_v1","' + lang + '");}catch(e){}</script>\n';
  body = body.replace('<head>', '<head>' + seed);
  if (u.searchParams.get('probe')) {
    const probe = fs.readFileSync(path.join(__dirname, 'teachers-probe.js'), 'utf8');
    body = body.replace('</body>', '<script>' + probe + '</script></body>');
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});

function run(url, shot, dump) {
  const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--window-size=390,1500'];
  if (dump) args.push('--dump-dom', '--virtual-time-budget=9000');
  else args.push('--screenshot=' + shot, '--virtual-time-budget=9000');
  args.push(url);
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', args, { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      if (dump) {
        const m = String(so || '').match(/<div id="probe">([\s\S]*?)<\/div>/);
        let parsed = null;
        if (m) { try { parsed = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')); } catch (e) { parsed = { err: String(e), raw: m[1].slice(0, 400) }; } }
        resolve(parsed);
      } else setTimeout(() => resolve(shot), 300);
    });
  });
}

const base = 'http://127.0.0.1:' + PORT;
const results = [];
const check = (label, cond, extra) => { results.push((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : '')); };

server.listen(PORT, async () => {
  if (process.env.ONLY === 'rename') {
    const one = await run(base + '/names.html?kind=teachers&who=admin&lang=ar&probe=1&dump=1&mode=rename&t=99', null, true);
    console.log('posts: ' + JSON.stringify(POSTED));
    console.log('msg: ' + (one && one.afterSaveMsg));
    console.log('rows: ' + JSON.stringify(one && one.rowsAfter));
    server.close();
    return;
  }
  /* 1. the teachers page, administration, Arabic, with the edit panel open and a save made */
  const t1 = await run(base + '/names.html?kind=teachers&who=admin&lang=ar&probe=1&dump=1&t=1', null, true);
  fs.writeFileSync('/tmp/teachers-probe.json', JSON.stringify(t1, null, 1));
  console.log('=== teachers admin (ar) ===');
  console.log(JSON.stringify(t1, null, 1));

  /* 1b. renaming only: the teacher's rates must follow the new name */
  const t1b = await run(base + '/names.html?kind=teachers&who=admin&lang=ar&probe=1&dump=1&mode=rename&t=13', null, true);
  const ratePosts = POSTED.filter(b => b.action === 'rateSet');
  console.log('\n=== rename only: posts ===');
  console.log(JSON.stringify(ratePosts));
  console.log('rowsAfter: ' + JSON.stringify(t1b && t1b.rowsAfter));

  /* 2. the teachers page, support */
  const t2 = await run(base + '/names.html?kind=teachers&who=support&lang=en&probe=1&dump=1&t=2', null, true);
  console.log('\n=== teachers support (en) ===');
  console.log(JSON.stringify(t2, null, 1));

  /* 3. the students page keeps the globe and the language */
  const t3 = await run(base + '/names.html?kind=students&who=admin&lang=ar&probe=1&dump=1&t=3', null, true);
  console.log('\n=== students admin (ar) ===');
  console.log(JSON.stringify(t3, null, 1));

  /* 4. the money page with the bridge's real payload, and with an odd one */
  const m1 = await run(base + '/money.html?who=admin&lang=ar&probe=1&dump=1&t=4', null, true);
  console.log('\n=== money admin (ar, real payload) ===');
  console.log(JSON.stringify(m1, null, 1));
  const m2 = await run(base + '/money.html?who=admin&lang=en&probe=1&dump=1&t=5', null, true);
  console.log('\n=== money admin (en, real payload) ===');
  console.log(JSON.stringify(m2, null, 1));
  const m3 = await run(base + '/money.html?who=admin&lang=ar&probe=1&dump=1&odd=1&t=6', null, true);
  console.log('\n=== money admin (ar, odd payload) ===');
  console.log(JSON.stringify(m3, null, 1));

  /* screenshots */
  await run(base + '/names.html?kind=teachers&who=admin&lang=ar&shot=1&t=7', '/downloads/teachers-ar.png', false);
  await run(base + '/names.html?kind=teachers&who=admin&lang=en&shot=1&t=8', '/downloads/teachers-en.png', false);
  await run(base + '/names.html?kind=teachers&who=admin&lang=ar&probe=open&t=9', '/downloads/teachers-edit-ar.png', false);
  await run(base + '/names.html?kind=teachers&who=admin&lang=en&probe=open&t=12', '/downloads/teachers-edit-en.png', false);
  await run(base + '/money.html?who=admin&lang=ar&shot=1&t=10', '/downloads/money-ar.png', false);
  await run(base + '/money.html?who=admin&lang=en&shot=1&t=11', '/downloads/money-en.png', false);

  console.log('\n' + results.join('\n'));
  server.close();
});
