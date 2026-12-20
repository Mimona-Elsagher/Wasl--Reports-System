/* The students and teachers page: the adding form and the list are two white blocks of their own,
   the count stays above them, and a search under the count narrows the list to what is typed while
   offering the page's own names.
   node test/names-cards-search-test.js */
const fs = require('fs'), path = require('path'), http = require('http');
const { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8202;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}

const NAMES = ['Haroun Alqirsh', 'Mona Ali', 'Salem KSA'];
let LANG = 'en';

const PROBE = `
<script>
(function () {
  var tries = 0;
  (function again() {
    var list = document.getElementById('list');
    var search = document.getElementById('list-search');
    var body = document.getElementById('list-body');
    if (!list || !search || !body || !list.querySelector('.item') || !document.getElementById('search-names').children.length) {
      if (tries++ > 200) { document.body.setAttribute('data-view', '{}'); return; }
      setTimeout(again, 50); return;
    }
    var add = document.querySelector('.add-form');
    var block = document.querySelector('.list-block');
    var shell = document.querySelector('.app-shell');
    var cs = function (el) { return getComputedStyle(el); };
    var out = {
      shellBg: cs(shell).backgroundColor,
      shellShadow: cs(shell).boxShadow,
      addBg: cs(add).backgroundColor,
      addRadius: cs(add).borderTopLeftRadius,
      addBorder: cs(add).borderTopWidth,
      blockBg: cs(block).backgroundColor,
      blockRadius: cs(block).borderTopLeftRadius,
      blockBorder: cs(block).borderTopWidth,
      apart: Math.round(block.getBoundingClientRect().top - add.getBoundingClientRect().bottom),
      topCount: !!document.getElementById('sub'),
      /* nothing above the adding form may carry the count: it lives in the block only */
      pageTop: (function () {
        var shell = document.querySelector('.app-shell');
        var add = document.querySelector('.add-form');
        var out = '';
        [].forEach.call(shell.children, function (el) {
          if (el === add) return;
          if (el.contains(add) || el.tagName === 'DIV') return;
          out += ' ' + (el.textContent || '');
        });
        return out.replace(/\s+/g, ' ').trim();
      })(),
      placeholder: search.placeholder,
      suggestions: document.getElementById('search-names').children.length,
      closedAtFirst: body.hidden === true,
      searchInsideBlock: !!search.closest('.list-block'),
      searchHiddenWhenClosed: search.offsetParent === null,
      countInsideBlock: (function () {
        var c = document.getElementById('list-count');
        return c ? { text: c.textContent, inBlock: !!c.closest('.list-block') } : null;
      })()
    };
    /* open the block by hand: the search lives inside it now */
    document.getElementById('list-toggle').click();
    out.searchShownWhenOpen = search.offsetParent !== null;
    out.countAboveFirst = (function () {
      var c = document.getElementById('list-count');
      var first = list.querySelector('.item');
      if (!c || !first) return null;
      return Math.round(c.getBoundingClientRect().top) < Math.round(first.getBoundingClientRect().top);
    })();
    search.value = 'mon';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    out.afterType = {
      open: list.hidden === false,
      items: list.querySelectorAll('.item').length,
      first: (list.querySelector('.item-top') || {}).textContent || '',
      count: (document.getElementById('list-count') || {}).textContent || ''
    };
    search.value = 'zzz';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    out.noMatch = list.innerText.replace(/\\s+/g, ' ').trim();
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    out.afterClear = list.querySelectorAll('.item').length;
    document.body.setAttribute('data-view', JSON.stringify(out));
  })();
})();
</script>
</body>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    if (req.method === 'POST') {
      let b = '';
      req.on('data', c => { b += c; });
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(b || '{}'); } catch (e) {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (body.action === 'zoneList') {
          return res.end(JSON.stringify({ ok: true, zones: NAMES.map(n => ({ name: n, zone: 'Africa/Cairo', age: 12, lang: 'ar', since: '2026-01-05' })) }));
        }
        if (body.action === 'rateList') {
          return res.end(JSON.stringify({ ok: true, rates: [{ teacher: 'Haroun Alqirsh', rate: '100', lang: 'ar', from_date: '2026-01-01' }] }));
        }
        return res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, names: NAMES }));
  }
  if (u.pathname === '/wasl-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:' + PORT + '/exec"};');
  }
  if (u.pathname === '/wasl-session.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"",token:"t",tokenExp:Date.now()+86400000};},clear:function(){}};');
  }
  if (u.pathname === '/wasl-lang.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end('window.WASL_LANG={get:function(){return "' + LANG + '";},toggle:function(){},onChange:function(){},set:function(){},apply:function(){}};'
      + 'document.documentElement.lang="' + LANG + '";document.documentElement.dir="' + (LANG === 'ar' ? 'rtl' : 'ltr') + '";');
  }
  if (u.pathname === '/names.html') {
    let html = fs.readFileSync(path.join(ROOT, 'names.html'), 'utf8').replace('</body>', PROBE);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  const f = path.join(ROOT, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : 'text/html' });
  res.end(fs.readFileSync(f));
});

function view(lang, kind) {
  LANG = lang;
  return new Promise(resolve => {
    const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=390,1400', '--virtual-time-budget=12000', '--dump-dom',
      'http://127.0.0.1:' + PORT + '/names.html?kind=' + kind];
    execFile('/usr/bin/google-chrome', args, { timeout: 90000, maxBuffer: 40 * 1024 * 1024 }, (err, so) => {
      const m = String(so || '').match(/data-view="([^"]*)"/);
      let out = {};
      try {
        out = JSON.parse((m ? m[1] : '')
          .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch (e) {}
      resolve(out);
    });
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));

  let v = await view('en', 'students');
  ok('the page itself is no longer one card', v.shellBg === 'rgba(0, 0, 0, 0)' && v.shellShadow === 'none',
     JSON.stringify([v.shellBg, v.shellShadow]));
  ok('the adding form is a white block of its own',
     v.addBg === 'rgb(255, 255, 255)' && v.addRadius === '18px' && v.addBorder === '1px',
     JSON.stringify([v.addBg, v.addRadius, v.addBorder]));
  ok('the list is a white block of its own',
     v.blockBg === 'rgb(255, 255, 255)' && v.blockRadius === '18px' && v.blockBorder === '1px',
     JSON.stringify([v.blockBg, v.blockRadius, v.blockBorder]));
  ok('the two blocks are apart, not one card', v.apart >= 12, 'gap=' + v.apart);
  ok('no count line is left above the adding form', v.topCount === false && !/names/.test(v.pageTop || ''),
     JSON.stringify([v.topCount, v.pageTop]));
  ok('the search lives inside the list block', v.searchInsideBlock === true);
  ok('the search is not on screen while the list is closed', v.searchHiddenWhenClosed === true);
  ok('opening the block brings the search out', v.searchShownWhenOpen === true);
  ok('the count is inside the block too, above the first name',
     v.countInsideBlock && v.countInsideBlock.inBlock === true && /3 names/.test(v.countInsideBlock.text || '') && v.countAboveFirst === true,
     JSON.stringify([v.countInsideBlock, v.countAboveFirst]));
  ok('the page offers its own names as you type', v.suggestions === 3, 'options=' + v.suggestions);
  ok('the list is still closed before anything is opened', v.closedAtFirst === true);
  ok('typing opens the list and narrows it',
     v.afterType && v.afterType.open === true && v.afterType.items === 1 && /Mona/.test(v.afterType.first || ''),
     JSON.stringify(v.afterType));
  ok('the count in the block does not change while searching', /3 names/.test((v.afterType || {}).count || ''), (v.afterType || {}).count);
  ok('a name that is not there says so', /No name matches/.test(v.noMatch || ''), (v.noMatch || '').slice(0, 60));
  ok('clearing the box brings the whole list back', v.afterClear === 3, 'items=' + v.afterClear);

  v = await view('ar', 'students');
  ok('Arabic: two blocks of their own', v.addBg === 'rgb(255, 255, 255)' && v.blockBg === 'rgb(255, 255, 255)' && v.apart >= 12);
  ok('Arabic: the search asks for a student by name', /ابحث عن طالب بالاسم/.test(v.placeholder || ''), v.placeholder);
  ok('Arabic: typing narrows the list', v.afterType && v.afterType.items === 1);
  ok('Arabic: a name that is not there says so', /لا يوجد اسم مطابق/.test(v.noMatch || ''), (v.noMatch || '').slice(0, 40));

  v = await view('en', 'teachers');
  ok('teachers: the search asks for a teacher by name', /Search for a teacher/.test(v.placeholder || ''), v.placeholder);
  ok('teachers: two blocks of their own', v.addBg === 'rgb(255, 255, 255)' && v.blockBg === 'rgb(255, 255, 255)');

  server.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
  process.exit(fails ? 1 : 0);
})();
