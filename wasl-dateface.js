/* A date or a time field that the phone cannot push around.
   The real input stays exactly where it was, so every read of .value and every save is unchanged.
   It is laid transparently over a box we draw ourselves, and that box is what the person sees.
   The box is the width of its cell, always: the native control never dictates a width. */
(function () {
    if (window.__waslDateFace) return;
    window.__waslDateFace = 1;

    var CSS = ''
        + '.dateface{position:relative;width:100%;min-width:0;max-width:100%;height:40px;box-sizing:border-box;'
        + 'display:flex;align-items:center;padding:0 10px;background:#fff;border:1.5px solid #e6d8b6;'
        + 'border-radius:10px;overflow:hidden;}'
        + '.dateface-show{display:block;width:100%;min-width:0;font-family:inherit;font-size:14px;font-weight:700;'
        + 'color:#5b4a2f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;}'
        + '.dateface-show.empty{color:#a89a7d;font-weight:600;}'
        + '.dateface input[type="date"],.dateface input[type="time"],.dateface input[type="month"],'
        + '.dateface input[type="datetime-local"]{position:absolute;inset:0;width:100%;height:100%;'
        + 'min-width:0;max-width:none;opacity:0;border:0;padding:0;margin:0;background:transparent;'
        + 'font-size:16px;color:transparent;}'
        + '.dateface input::-webkit-date-and-time-value{opacity:0;}'
        + '.dateface input::-webkit-datetime-edit{opacity:0;}'
        + 'html.wasl-dark .dateface{background:#241f18;border-color:#4a3f2c;}'
        + 'html.wasl-dark .dateface-show{color:#e8dcc0;}';

    function style() {
        if (document.getElementById('dateface-css')) return;
        var st = document.createElement('style');
        st.id = 'dateface-css';
        st.textContent = CSS;
        (document.head || document.documentElement).appendChild(st);
    }

    function ar() {
        try { return !!(window.WASL_LANG && WASL_LANG.get() === 'ar'); } catch (e) { return false; }
    }
    function hint(kind) {
        var h = { date: ['Pick the date', 'اختر التاريخ'], time: ['Pick the time', 'اختر الوقت'],
                  month: ['Pick the month', 'اختر الشهر'] }[kind] || ['Pick a value', 'اختر قيمة'];
        return ar() ? h[1] : h[0];
    }
    function two(n) { return (n < 10 ? '0' : '') + n; }
    function digits(t) {
        if (!ar()) return t;
        return String(t).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[Number(d)]; });
    }
    function showDate(v) {
        var p = String(v || '').split('-');
        return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '';
    }
    function showMonth(v) {
        var p = String(v || '').split('-');
        return p.length === 2 ? p[1] + '/' + p[0] : '';
    }
    function showTime(v) {
        var p = String(v || '').split(':');
        if (p.length < 2) return '';
        var h = Number(p[0]), m = p[1];
        var pm = h >= 12;
        var h12 = h % 12; if (h12 === 0) h12 = 12;
        return h12 + ':' + m + ' ' + (ar() ? (pm ? 'مساءً' : 'صباحًا') : (pm ? 'PM' : 'AM'));
    }

    function paint(inp) {
        var box = inp.__dfBox;
        if (!box) return;
        var out = box.querySelector('.dateface-show');
        var v = String(inp.value || '');
        var kind = inp.type;
        var text = kind === 'time' ? showTime(v) : (kind === 'month' ? showMonth(v) : showDate(v));
        var want = v ? (text || v) : hint(kind);
        var cls = 'dateface-show' + (v ? '' : ' empty');
        want = digits(want);
        if (out.textContent !== want) out.textContent = want;
        if (out.className !== cls) out.className = cls;
        inp.__dfValue = v;
    }

    function wrap(inp) {
        if (!inp || inp.__dfBox || inp.type === 'hidden') return;
        var parent = inp.parentNode;
        if (!parent) return;
        /* the Arabic wrapper may have taken the field first: its own written line goes, because
           our box writes the value now */
        try {
            if (String(parent.className || '').indexOf('ar-face-wrap') > -1) {
                var old = parent.querySelector('.ar-face');
                if (old) old.parentNode.removeChild(old);
            }
        } catch (e) {}
        var box = document.createElement('div');
        box.className = 'dateface';
        var out = document.createElement('span');
        out.className = 'dateface-show';
        parent.insertBefore(box, inp);
        box.appendChild(out);
        box.appendChild(inp);
        inp.__dfBox = box;
        ['input', 'change', 'blur', 'focus', 'keyup'].forEach(function (ev) {
            inp.addEventListener(ev, function () { paint(inp); });
        });
        box.addEventListener('click', function () { try { inp.focus(); inp.showPicker && inp.showPicker(); } catch (e) {} });
        /* a value the page writes itself lands on the box the same moment it lands on the input */
        try {
            var proto = Object.getPrototypeOf(inp);
            var desc = Object.getOwnPropertyDescriptor(proto, 'value') ||
                       Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
            if (desc && desc.get && desc.set) {
                Object.defineProperty(inp, 'value', {
                    configurable: true,
                    get: function () { return desc.get.call(inp); },
                    set: function (v) { desc.set.call(inp, v); paint(inp); }
                });
            }
        } catch (e) {}
        paint(inp);
    }

    function scan() {
        /* an input that another script moved out of its box goes back into it */
        var moved = document.querySelectorAll('.dateface input');
        for (var k = 0; k < moved.length; k++) {
            var m = moved[k];
            if (m.__dfBox && m.parentNode !== m.__dfBox) { m.__dfBox.appendChild(m); paint(m); }
        }
        var list = document.querySelectorAll('input[type="date"],input[type="time"],input[type="month"],input[type="datetime-local"]');
        for (var i = 0; i < list.length; i++) wrap(list[i]);
    }

    function repaintAll() {
        var list = document.querySelectorAll('.dateface input');
        for (var i = 0; i < list.length; i++) paint(list[i]);
    }

    function start() {
        style();
        scan();
        /* a form filled from the bridge, or a panel opened later, gets the same treatment */
        try {
            new MutationObserver(function () { scan(); })
                .observe(document.body, { childList: true, subtree: true });
        } catch (e) {}
        window.WASL_DATEFACE = { repaint: repaintAll, scan: scan };
        /* other scripts on the page may move fields around after this runs */
        [150, 500, 1200, 2500].forEach(function (ms) { setTimeout(function () { scan(); repaintAll(); }, ms); });
        if (window.WASL_LANG && WASL_LANG.onChange) WASL_LANG.onChange(function () { repaintAll(); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
