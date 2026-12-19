"""The per-day rows in a mobile browser engine at a phone's width.
   Serves the page with a stub bridge, opens the per-day form, picks four days, sets a time
   and a length, then reports the size of every box and saves a screenshot.
   python3 test/mobile-perday-shot.py  ->  /downloads/mobile-perday-<lang>-<width>.png
"""
import json, os, threading, http.server, socketserver, functools, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8399

PROBE = """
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
      [1,3,5,6].forEach(function (i) { if (days[i]) days[i].click(); });
      var len = document.getElementById('f-length');
      if (len) { len.value = '45'; len.dispatchEvent(new Event('change', { bubbles: true })); }
      setTimeout(function () {
        /* unless ?empty=1, the first day gets 5:00 pm and the second 6:30 pm */
        var boxes = document.querySelectorAll('#f-daytimes [data-dtime]');
        if (location.search.indexOf('empty=1') < 0) {
          if (boxes[0]) { boxes[0].value = '17:00'; boxes[0].dispatchEvent(new Event('change', { bubbles: true })); }
          if (boxes[1]) { boxes[1].value = '18:30'; boxes[1].dispatchEvent(new Event('change', { bubbles: true })); }
        }
        setTimeout(function () {
          /* ?tap=1 asks the phone's own picker to open, to prove it is there */
          if (location.search.indexOf('tap=1') > -1) {
            var t = document.querySelector('#f-daytimes [data-dtime]');
            if (t) {
              t.focus();
              try { if (t.showPicker) t.showPicker(); window.__picker = 'asked'; } catch (e) { window.__picker = String(e); }
            }
          }
          /* the longest word in the minutes list, chosen, so the shot shows it in full */
          [].forEach.call(document.querySelectorAll('#f-daytimes [data-dlen]'), function (sel) {
            var long = [].filter.call(sel.options, function (o) { return o.value === '75'; })[0];
            if (long) sel.value = '75';
          });
          document.body.setAttribute('data-ready', '1');
        }, 200);
      }, 150);
      return;
    }
    if (tries++ > 200) { document.body.setAttribute('data-ready', '0'); return; }
    setTimeout(again, 50);
  })();
})();
</script>
</body>"""

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/wasl-config.js':
            body = ('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:%d/exec",'
                    'TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};' % PORT).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/javascript')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        if path == '/wasl-session.js':
            body = b'window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher"};}};'
            self.send_response(200); self.send_header('Content-Type', 'application/javascript')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        if path == '/wasl-lang.js':
            lang = self.server.lang
            body = ('window.WASL_LANG={get:function(){return "%s";},toggle:function(){}};'
                    'document.documentElement.lang="%s";document.documentElement.dir="%s";'
                    % (lang, lang, 'rtl' if lang == 'ar' else 'ltr')).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/javascript')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        if path == '/schedules.html':
            with open(os.path.join(ROOT, 'schedules.html'), encoding='utf-8') as f:
                html = f.read().replace('</body>', PROBE)
            body = html.encode()
            self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        return super().do_GET()

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n).decode('utf-8', 'ignore')
        try:
            body = json.loads(raw or '{}')
        except Exception:
            body = {}
        action = body.get('action')
        out = {'ok': True, 'version': 61}
        if action == 'scheduleList':
            out['schedules'] = []
        elif action == 'lessonList':
            out['lessons'] = []
        elif action == 'teacherPeople':
            out['people'] = [{'name': 'Menna Nour'}]
        elif action == 'list':
            out['names'] = ['Haroun Alqirsh']
        data = json.dumps(out).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)


def boxes(page):
    return page.evaluate("""() => {
      const rows = [...document.querySelectorAll('#f-daytimes .dtime')];
      return rows.map(r => {
        const t = r.querySelector('select[data-dtime]');
        const n = r.querySelector('select[data-dlen]');
        const box = el => { if (!el) return null; const b = el.getBoundingClientRect();
          return {w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.x), y: Math.round(b.y)}; };
        return {time: box(t), length: box(n), name: (r.querySelector('.dname')||{}).textContent};
      });
    }""")


def dates(page):
    return page.evaluate('''() => {
      const s = document.getElementById('f-start'), e = document.getElementById('f-end');
      const b = el => { const r = el.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x)}; };
      return {start: b(s), end: b(e), vw: window.innerWidth};
    }''')


def main():
    srv = socketserver.TCPServer(('127.0.0.1', PORT), Handler)
    srv.allow_reuse_address = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    report = {}
    IPHONE = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
              '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    ANDROID = ('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) '
               'Chrome/121.0.0.0 Mobile Safari/537.36')
    combos = [
        ('iphone', IPHONE, 'ar', 390, True),
        ('iphone', IPHONE, 'en', 390, False),
        ('android', ANDROID, 'ar', 390, True),
        ('android', ANDROID, 'en', 390, False),
        ('iphone', IPHONE, 'ar', 375, True),
        ('android', ANDROID, 'en', 375, False),
        ('iphone', IPHONE, 'en', 375, False),
    ]
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for family, ua, lang, width, empty in combos:
            srv.lang = lang
            ctx = browser.new_context(viewport={'width': width, 'height': 844},
                                      device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=ua)
            page = ctx.new_page()
            q = '?empty=1&tap=1' if empty else ''
            page.goto('http://127.0.0.1:%d/schedules.html%s' % (PORT, q), wait_until='load')
            page.wait_for_selector('body[data-ready="1"]', timeout=15000)
            page.wait_for_timeout(400)
            out = '/downloads/mobile-%s-%s-%d%s.png' % (family, lang, width, '-empty' if empty else '')
            page.screenshot(path=out, full_page=True)
            report['%s-%s-%d%s' % (family, lang, width, '-empty' if empty else '')] = {
                'shot': out,
                'ready': page.get_attribute('body', 'data-ready'),
                'picker': page.evaluate('window.__picker || null'),
                'kinds': page.evaluate("""() => [...document.querySelectorAll('#f-daytimes [data-dtime]')].map(el => el.type)"""),
                'clip': page.evaluate("""() => {
                    const out = [];
                    const c = document.createElement('canvas').getContext('2d');
                    for (const sel of document.querySelectorAll('#f-daytimes [data-dlen]')) {
                      const cs = getComputedStyle(sel);
                      c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
                      const opt = sel.options[sel.selectedIndex];
                      const text = opt ? opt.textContent : '';
                      const need = c.measureText(text).width;
                      const inner = sel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
                      out.push({text: text, need: Math.round(need), inner: Math.round(inner)});
                    }
                    return out;
                }"""),
                'boxes': page.evaluate("""() => [...document.querySelectorAll('#f-daytimes [data-dtime]')].map(el => { const r = el.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), value: el.value}; })"""),
            }
            ctx.close()
        browser.close()
    srv.shutdown()
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
