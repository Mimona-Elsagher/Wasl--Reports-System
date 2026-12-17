/* Home and Back, fixed at the top of every page.
   Home goes to the very first page (choose your role); Back is one step of history. */
(function () {
    function onRolePage() {
        return /index\.html$/.test(location.pathname) || /\/$/.test(location.pathname);
    }
    function css() {
        var st = document.createElement('style');
        st.id = 'wasl-nav-css';
        st.textContent =
            '#wasl-nav{position:fixed;top:8px;left:8px;z-index:88;display:flex;gap:6px;direction:ltr}'
            + '#wasl-nav button{width:38px;height:38px;border-radius:12px;border:1px solid #e2d6bd;'
            + 'background:#fffdf8;color:#8e733f;font-family:inherit;font-size:16px;line-height:1;'
            + 'display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;'
            + 'box-shadow:0 2px 8px rgba(61,44,29,.14)}'
            + '#wasl-nav button:active{background:#f4ecdc}'
            + 'html.wasl-dark #wasl-nav button{background:#2a231a;color:#e9d9b6;border-color:#54452f;'
            + 'box-shadow:0 2px 8px rgba(0,0,0,.4)}';
        document.head.appendChild(st);
    }
    function build() {
        if (onRolePage() || document.getElementById('wasl-nav')) return;
        css();
        var bar = document.createElement('div');
        bar.id = 'wasl-nav';
        bar.setAttribute('role', 'navigation');
        bar.innerHTML = '<button type="button" id="wasl-nav-back" aria-label="Back" title="Back">\u2190</button>'
            + '<button type="button" id="wasl-nav-home" aria-label="Home" title="Home">\uD83C\uDFE0</button>';
        document.body.appendChild(bar);
        document.getElementById('wasl-nav-back').addEventListener('click', function () {
            if (history.length > 1) history.back();
            else location.href = 'hub.html';
        });
        document.getElementById('wasl-nav-home').addEventListener('click', function () {
            location.href = 'index.html';
        });
        /* keep the page's own top edge clear of the two buttons */
        var pad = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
        if (pad < 50) document.body.style.paddingTop = '50px';
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
    else build();
})();
