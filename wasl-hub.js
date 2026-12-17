/* Wasl hub: the screen every role lands on after signing in.
   The buttons are the same for everyone; what is inside them depends on the role. */
(function () {
    var KEY = 'wasl_role_v1';

    /* One list to add to. A new screen is one more line here. */
    var PAGES = [
        { en: 'Monthly reports', ar: 'التقارير الشهرية', href: 'monthly-report.html' },
        { en: 'Daily reports', ar: 'التقارير اليومية', href: 'daily-report.html' }
    ];

    var LABEL = {
        admin: ['Administration', 'الإدارة'],
        support: ['Technical Support', 'الدعم الفني'],
        supervision: ['Supervision', 'الإشراف'],
        teacher: ['Teacher', 'المعلم'],
        student: ['Student', 'الطالب']
    };

    var role = null;
    try { role = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!role || !role.role) {
        location.replace('index.html');
        return;
    }

    function lang() {
        return window.WASL_LANG ? WASL_LANG.get() : 'en';
    }
    function L(en, ar) { return lang() === 'ar' ? ar : en; }
    function roleLabel() {
        var v = LABEL[role.role] || [role.role, role.role];
        return L(v[0], v[1]);
    }

    function paintWho() {
        document.getElementById('who').textContent = String(role.name || '').trim() || roleLabel();
    }

    function renderMenu() {
        var menu = document.getElementById('hub-menu');
        menu.innerHTML = '';
        PAGES.forEach(function (p) {
            var a = document.createElement('a');
            a.className = 'menu-btn';
            a.href = p.href;
            a.textContent = L(p.en, p.ar);
            menu.appendChild(a);
        });
    }

    paintWho();
    renderMenu();

    var pill = document.getElementById('lang-btn');
    if (pill) {
        pill.addEventListener('click', function () {
            if (window.WASL_LANG) WASL_LANG.toggle();
            paintWho();
            renderMenu();
        });
    }

    document.getElementById('switch-name').addEventListener('click', function () {
        try { sessionStorage.removeItem(KEY); } catch (e) {}
        location.href = 'index.html';
    });
})();
