/* Which build is this phone showing? A small, quiet mark in the corner of every page. */
(function () {
    var BUILD = window.WASL_BUILD || '2026-12-24-4';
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
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', draw);
    else draw();
})();
