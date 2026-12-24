/* Which build is this phone showing? A small, quiet mark in the corner of every page, and one
   line at the top when the copy on screen is older than the one that is published.

   The line exists because of 24 Dec 2026: an iOS home-screen icon kept opening a dead copy of
   the app while the site itself was fine, and nothing on the screen said so. */
(function () {
    var BUILD = window.WASL_BUILD || '2026-12-24-10';

    function draw() {
        if (!BUILD || document.getElementById('wasl-build')) return;
        var el = document.createElement('div');
        el.id = 'wasl-build';
        el.textContent = BUILD;
        el.setAttribute('title', 'build ' + BUILD);
        el.style.cssText = 'position:fixed;left:6px;bottom:4px;z-index:9999;font:600 9px/1.2 -apple-system,Tahoma,sans-serif;'
            + 'color:rgba(120,105,80,.75);pointer-events:none;letter-spacing:.02em;';
        document.body.appendChild(el);
    }

    function ar() {
        try { return !!(window.WASL_LANG && WASL_LANG.get() === 'ar'); } catch (e) { return false; }
    }
    function parts(v) {
        var m = String(v == null ? '' : v).match(/(\d{4})-(\d{2})-(\d{2})-(\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] : null;
    }
    /* is the published mark a later build than the one on screen? */
    function later(published, here) {
        var a = parts(published), b = parts(here);
        if (!a || !b) return false;
        for (var i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] > b[i];
        return false;
    }

    /* the one line: two words, a tap, and the same page asked for again with a query the cache
       has never seen, so it really loads the new file instead of replaying the old one */
    function line() {
        var el = document.getElementById('wasl-stale');
        if (el) return el;
        el = document.createElement('button');
        el.id = 'wasl-stale';
        el.type = 'button';
        el.textContent = ar() ? 'نسخة قديمة — تحديث' : 'Old copy - reload';
        el.style.cssText = 'position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:10000;'
            + 'font:800 11px/1.2 -apple-system,Tahoma,sans-serif;padding:6px 10px;border-radius:999px;'
            + 'border:1px solid #d9c69a;background:#fdf7ea;color:#7a5c1e;white-space:nowrap;'
            + 'box-shadow:0 2px 6px rgba(90,70,30,.16);cursor:pointer;';
        el.addEventListener('click', function () {
            location.replace(location.pathname + '?t=' + Date.now());
        });
        document.body.appendChild(el);
        return el;
    }

    /* ask for the published mark with a throwaway query: nothing appears when the answer never
       comes, when the two marks agree, or when the line was already shown this visit */
    function check() {
        if (navigator.onLine === false) return;
        try { if (sessionStorage.getItem('wasl_stale_once')) return; } catch (e) {}
        var src = '', scripts = document.getElementsByTagName('script');
        for (var i = 0; i < scripts.length; i++) {
            var s = scripts[i].getAttribute('src') || '';
            if (s.indexOf('wasl-build.js') > -1) { src = s.split('?')[0]; break; }
        }
        if (!src) return;
        var quiet = false;
        setTimeout(function () { quiet = true; }, 7000);
        fetch(src + '?t=' + Date.now(), { cache: 'no-store' })
            .then(function (r) { return r.text(); })
            .then(function (t) {
                if (quiet) return;
                var m = String(t).match(/(\d{4}-\d{2}-\d{2}-\d+)/);
                if (!m || !later(m[1], BUILD)) return;
                try { sessionStorage.setItem('wasl_stale_once', '1'); } catch (e) {}
                line();
            })
            ['catch'](function () {});
    }

    function start() {
        draw();
        setTimeout(check, 1200);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
