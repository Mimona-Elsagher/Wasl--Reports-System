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

    var role = window.WASL_SESSION ? WASL_SESSION.read() : null;
    if (!role || !role.role) {
        location.replace('index.html');
        return;
    }
    var isStaffRole = role.role === 'admin' || role.role === 'support' || role.role === 'supervision';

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
        /* administration and technical support only: the daily reports of today and yesterday,
           then the full student and teacher lists from the sheet */
        if (role.role === 'admin' || role.role === 'support') {
            var r = document.createElement('a');
            r.className = 'menu-btn';
            r.href = 'recent.html';
            r.textContent = L('Recent reports', 'التقارير الأخيرة');
            menu.appendChild(r);

            var s1 = document.createElement('a');
            s1.className = 'menu-btn';
            s1.href = 'names.html?kind=students';
            s1.textContent = L('Students', 'الطلاب');
            menu.appendChild(s1);

            var t1 = document.createElement('a');
            t1.className = 'menu-btn';
            t1.href = 'names.html?kind=teachers';
            t1.textContent = L('Teachers', 'المعلمون');
            menu.appendChild(t1);
        }
        /* administration only: who can sign in */
        if (role.role === 'admin') {
            var tm = document.createElement('a');
            tm.className = 'menu-btn';
            tm.href = 'team.html';
            tm.textContent = L('Team', 'الفريق');
            menu.appendChild(tm);
        }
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

    /* one clear way out: a teacher/student changes their name, staff sign out */
    var out = document.getElementById('switch-name');
    out.setAttribute('data-en', isStaffRole ? 'Sign out' : 'Change name');
    out.setAttribute('data-ar', isStaffRole ? 'تسجيل الخروج' : 'تغيير الاسم');
    if (window.WASL_LANG) WASL_LANG.apply(WASL_LANG.get());
    out.addEventListener('click', function () {
        if (window.WASL_SESSION) WASL_SESSION.clear();
        else { try { sessionStorage.removeItem(KEY); } catch (e) {} }
        location.href = 'index.html';
    });
})();
