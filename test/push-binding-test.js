/* The reminders' phone half: "on" only for a confirmed subscription that belongs to the person
   signed in; a phone that belonged to someone else is detached before anyone else is bound.
   Synthetic recipients only - a fake push service, no real account, nothing sent.
   node test/push-binding-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8267;

const FAKE = `
window.OneSignalDeferred = [];
window.__fake = {
  permission: true,
  sub: { id: '', optedIn: false },
  logins: [], logouts: 0, optOuts: 0,
  init: function () { return Promise.resolve(); },
  login: function (n) { this.logins.push(n); },
  logout: function () { this.logouts++; return Promise.resolve(); },
  Notifications: { requestPermission: function () { return Promise.resolve(window.__fake.permission); } },
  User: {}
};
window.__fake.User.PushSubscription = {
  get id() { return window.__fake.sub.id; },
  get optedIn() { return window.__fake.sub.optedIn; },
  optIn: function () { window.__fake.sub.optedIn = true; return Promise.resolve(); },
  optOut: function () { window.__fake.optOuts++; window.__fake.sub.optedIn = false; return Promise.resolve(); }
};
`;

const PROBE = `<script>
window.WASL_SESSION = { read: function () { return { role: 'student', name: window.__who, token: 'tok-1' }; }, clear: function () {} };
window.__who = 'Haroun Alqirsh';
(function () {
  var out = { steps: [] };
  function step(name, value) { out.steps.push(name + '=' + value); }
  setTimeout(function () {
    var fake = window.__fake;
    window.OneSignalDeferred.forEach(function (fn) { try { fn(fake); } catch (e) { step('init', 'threw:' + e.message); } });
    setTimeout(function () {
      /* 1. the browser granted permission, but there is no subscription yet */
      step('permissionOnly', window.WASL_PUSH.state());
      /* 2. a confirmed subscription appears, and the person binds the phone */
      fake.sub.id = 'sub-1'; fake.sub.optedIn = false;
      window.WASL_PUSH.bind().then(function (st) {
        step('afterBind', st);
        step('owner', (JSON.parse(localStorage.getItem('wasl_push_owner_v1') || 'null') || {}).name || '');
        step('login', fake.logins.join(','));
        /* 3. someone else signs in on the same phone */
        window.__who = 'Salem KSA';
        return window.WASL_PUSH.bind();
      }).then(function (st) {
        step('afterSecondPerson', st);
        step('logouts', fake.logouts);
        step('optOuts', fake.optOuts);
        step('owner2', (JSON.parse(localStorage.getItem('wasl_push_owner_v1') || 'null') || {}).name || '');
        /* 4. signing out lets the phone go */
        return window.WASL_PUSH.forget();
      }).then(function () {
        step('afterForget', localStorage.getItem('wasl_push_owner_v1') === null ? 'cleared' : 'kept');
        step('logoutsAfterForget', fake.logouts);
        document.body.setAttribute('data-view', JSON.stringify({ steps: out.steps }));
      });
    }, 300);
  }, 1500);
})();
</script></body>`;

function send(res, o) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => send(res, { ok: true, version: 69, lessons: [] }));
    return;
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-push-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_PUSH_CONFIG={appId:"test-app",verified:true};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"student",name:"Haroun Alqirsh",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "en";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};');
  }
  if (u.pathname === '/fake.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end(FAKE);
  }
  if (u.pathname === '/hub.html') {
    let h = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
    /* the fake push service stands in for OneSignal, and the probe drives the steps */
    h = h.replace('<script src="wasl-push.js?v=2"></script>', '<script src="/fake.js"></script><script src="wasl-push.js?v=2"></script>');
    h = h.replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(h);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view() {
  return new Promise(resolve => {
    execFile('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1000', '--virtual-time-budget=15000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/hub.html'], { timeout: 60000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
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
  const v = await view();
  const steps = {};
  (v.steps || []).forEach(s => { const i = s.indexOf('='); steps[s.slice(0, i)] = s.slice(i + 1); });

  ok('permission alone is not "on"', steps.permissionOnly === 'off', steps.permissionOnly);
  ok('a confirmed subscription for this person reads "on"', steps.afterBind === 'on', steps.afterBind);
  ok('the binding is stored against the person', steps.owner === 'Haroun Alqirsh', steps.owner);
  ok('the phone is bound to that person at the push service', steps.login === 'Haroun Alqirsh', steps.login);
  ok('another person signing in is bound, not left on the first', steps.afterSecondPerson === 'on', steps.afterSecondPerson);
  ok('the first person was detached first', Number(steps.logouts) >= 1 && Number(steps.optOuts) >= 1,
     JSON.stringify([steps.logouts, steps.optOuts]));
  ok('the binding now names the second person', steps.owner2 === 'Salem KSA', steps.owner2);
  ok('signing out lets the phone go', steps.afterForget === 'cleared', steps.afterForget);
  ok('and detaches it at the push service again', Number(steps.logoutsAfterForget) >= 2, steps.logoutsAfterForget);

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
