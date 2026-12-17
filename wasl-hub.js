/* Wasl hub: the screen a student or a teacher lands on right after typing their name.
   Both roles share this file; the page sets data-hub-role. */
(function () {
    var KEY = 'wasl_role_v1';

    /* One list to add to. A new screen is one more line here. */
    var PAGES = [
        { en: 'Monthly reports', ar: 'التقارير الشهرية', href: 'monthly-report.html' },
        { en: 'Daily reports', ar: 'التقارير اليومية', href: 'daily-report.html' }
    ];

    var want = (document.body.getAttribute('data-hub-role') || 'student').toLowerCase();
    var role = null;
    try { role = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!role || role.role !== want || !role.name) {
        location.replace('index.html');
        return;
    }

    document.getElementById('who').textContent = role.name;

    function lang() {
        return window.WASL_LANG ? WASL_LANG.get() : 'en';
    }

    function renderMenu() {
        var l = lang();
        var menu = document.getElementById('hub-menu');
        menu.innerHTML = '';
        PAGES.forEach(function (p) {
            var a = document.createElement('a');
            a.className = 'menu-btn';
            a.href = p.href;
            a.textContent = l === 'ar' ? p.ar : p.en;
            menu.appendChild(a);
        });
    }

    renderMenu();

    var pill = document.getElementById('lang-btn');
    if (pill) {
        pill.addEventListener('click', function () {
            if (window.WASL_LANG) WASL_LANG.toggle();
            renderMenu();
        });
    }

    document.getElementById('switch-name').addEventListener('click', function () {
        try { sessionStorage.removeItem(KEY); } catch (e) {}
        location.href = 'index.html';
    });
})();
