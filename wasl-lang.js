/* Wasl shared language switch.
   English is the base everywhere; Arabic is shown only after the reader taps the language pill. */
(function () {
    var KEY = 'wasl_lang_v1';
    var listeners = [];

    function stored() {
        try { return localStorage.getItem(KEY) === 'ar' ? 'ar' : 'en'; } catch (e) { return 'en'; }
    }
    function root() {
        return document.getElementById('html-root') || document.documentElement;
    }
    function apply(lang) {
        var l = lang === 'ar' ? 'ar' : 'en';
        var r = root();
        r.setAttribute('lang', l);
        r.setAttribute('dir', l === 'ar' ? 'rtl' : 'ltr');
        var i, els = document.querySelectorAll('[data-en]');
        for (i = 0; i < els.length; i++) {
            var v = els[i].getAttribute(l === 'ar' ? 'data-ar' : 'data-en');
            if (v !== null) els[i].textContent = v;
        }
        els = document.querySelectorAll('[data-ph-en]');
        for (i = 0; i < els.length; i++) {
            var p = els[i].getAttribute(l === 'ar' ? 'data-ph-ar' : 'data-ph-en');
            if (p !== null) els[i].setAttribute('placeholder', p);
        }
        return l;
    }
    function set(lang) {
        var l = lang === 'ar' ? 'ar' : 'en';
        try { localStorage.setItem(KEY, l); } catch (e) {}
        apply(l);
        for (var i = 0; i < listeners.length; i++) {
            try { listeners[i](l); } catch (e) {}
        }
        return l;
    }
    function toggle() { return set(stored() === 'ar' ? 'en' : 'ar'); }

    window.WASL_LANG = {
        get: stored,
        set: set,
        apply: apply,
        toggle: toggle,
        onChange: function (fn) { listeners.push(fn); }
    };
    apply(stored());
})();
