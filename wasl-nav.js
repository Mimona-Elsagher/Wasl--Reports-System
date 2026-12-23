/* Two controls, every page: Home fixed at the top-left, and one in-page Back pill
   inside the page header, opposite the language button. Back is one history step.

   A view that opens inside a page (a report step, the saved reports page) is a
   history entry of its own, so one press walks exactly one view back and never
   leaves the page early. A page opened with nothing behind it stays put. */
(function () {
    function onRolePage() {
        return /index\.html$/.test(location.pathname) || /\/$/.test(location.pathname);
    }
    /* the hub is the top of a role's area, so it carries no Back pill at all */
    function noBackPill() {
        return /hub\.html$/.test(location.pathname);
    }
    function css() {
        if (document.getElementById('wasl-nav-css')) return;
        var st = document.createElement('style');
        st.id = 'wasl-nav-css';
        st.textContent =
            '#wasl-nav{position:fixed;top:8px;left:8px;z-index:88;display:flex;direction:ltr}'
            + '#wasl-nav button{width:38px;height:38px;border-radius:12px;border:1px solid #e2d6bd;'
            + 'background:#fffdf8;color:#8e733f;font-family:inherit;font-size:16px;line-height:1;'
            + 'display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;'
            + 'box-shadow:0 2px 8px rgba(61,44,29,.14)}'
            + '#wasl-nav button:active{background:#f4ecdc}'
            + 'html.wasl-dark #wasl-nav button{background:#2a231a;color:#e9d9b6;border-color:#54452f;'
            + 'box-shadow:0 2px 8px rgba(0,0,0,.4)}'
            + '.wasl-back-pill{padding:7px 14px;border-radius:999px;border:1.5px solid #b4975a;background:#fff;'
            + 'color:#8e733f;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}'
            + '.wasl-back-pill:active{background:#f4ecdc}'
            + 'html.wasl-dark .wasl-back-pill{background:#2a231a;color:#e9d9b6;border-color:#54452f}';
        document.head.appendChild(st);
    }

    function backLabel() {
        var ar = !!(window.WASL_LANG && WASL_LANG.get() === 'ar');
        return ar ? '\u2192 \u0631\u062c\u0648\u0639' : '\u2190 Back';
    }

    /* exactly one history entry back, and never a routed destination */
    function goBack() {
        if (history.length > 1) history.back();
        /* nothing behind this page: stay where you are */
    }

    /* ---- views inside a page ---- */
    var listeners = [];
    var current = null;
    function viewOf(state) { return (state && state.waslView) || null; }
    function apply(name) {
        current = name || null;
        for (var i = 0; i < listeners.length; i++) {
            try { listeners[i](current); } catch (e) {}
        }
    }
    var VIEW = {
        /* a view opened on top of this one: one new history entry */
        open: function (name) {
            name = String(name || '');
            if (!name || name === current) return;
            try { history.pushState({ waslView: name }, '', location.href); } catch (e) {}
            apply(name);
        },
        /* the same entry now holds another view (no new entry) */
        replace: function (name) {
            name = String(name || '');
            try { history.replaceState(name ? { waslView: name } : null, '', location.href); } catch (e) {}
            apply(name);
        },
        /* this view closed by its own button: drop its entry */
        close: function () {
            if (viewOf(history.state)) { history.back(); return; }
            apply(null);
        },
        /* back to the page itself, its first view */
        base: function () { VIEW.replace(null); },
        current: function () { return current; },
        on: function (fn) {
            if (typeof fn !== 'function') return;
            listeners.push(fn);
            try { fn(current); } catch (e) {}
        }
    };
    window.WASL_VIEW = VIEW;
    window.addEventListener('popstate', function (e) { apply(viewOf(e.state)); });

    function build() {
        if (onRolePage()) return;
        css();

        /* 1. Home, fixed outside the card */
        if (!document.getElementById('wasl-nav')) {
            var bar = document.createElement('div');
            bar.id = 'wasl-nav';
            bar.setAttribute('role', 'navigation');
            bar.innerHTML = '<button type="button" id="wasl-nav-home" aria-label="Home" title="Home">\uD83C\uDFE0</button>'
                + '<button type="button" id="wasl-nav-menu" aria-label="Menu" title="Menu">\u2630</button>';
            document.body.appendChild(bar);
            document.getElementById('wasl-nav-home').addEventListener('click', function () {
                location.href = 'index.html';
            });
            /* the menu opens this role's own list of options */
            document.getElementById('wasl-nav-menu').addEventListener('click', function () {
                location.href = 'hub.html';
            });
            var pad = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
            if (pad < 50) document.body.style.paddingTop = '50px';
        }

        if (noBackPill()) {
            var old = document.getElementById('back');
            if (old) old.style.display = 'none';
            return;
        }

        /* 2. One Back pill inside the page header. Pages that already have one keep it. */
        var existing = document.getElementById('back');
        if (existing) {
            if (!existing.classList.contains('wasl-back-pill')) existing.classList.add('wasl-back-pill');
            /* a fresh node, so the page's own handler cannot route it anywhere else */
            var fresh = existing.cloneNode(true);
            existing.parentNode.replaceChild(fresh, existing);
            fresh.addEventListener('click', goBack);
            return;
        }
        var lang = document.getElementById('lang-btn');
        var row = lang && lang.parentNode;
        if (!row) return;
        var left = row.querySelector('.wasl-top-left');
        var pill = document.createElement('button');
        pill.type = 'button';
        pill.id = 'wasl-back';
        pill.className = 'wasl-back-pill';
        pill.textContent = backLabel();
        /* the pill follows the language, like every other label on the page */
        if (window.WASL_LANG && WASL_LANG.onChange) {
            WASL_LANG.onChange(function () { pill.textContent = backLabel(); });
        }
        pill.addEventListener('click', goBack);
        if (left) left.insertBefore(pill, left.firstChild);
        else row.insertBefore(pill, row.firstChild);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
    else build();
})();
