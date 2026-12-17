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

            /* one door to every list of people */
            var users = document.createElement('button');
            users.type = 'button';
            users.className = 'menu-btn hub-users';
            users.id = 'hub-users';
            users.innerHTML = '<span>' + L('Users', 'المستخدمين') + '</span><span class="hub-users-caret">\u25BE</span>';
            menu.appendChild(users);

            var sub = document.createElement('div');
            sub.id = 'hub-users-sub';
            sub.className = 'hub-users-sub';
            var items = [
                { en: 'Students', ar: 'الطلاب', href: 'names.html?kind=students' },
                { en: 'Teachers', ar: 'المعلمون', href: 'names.html?kind=teachers' },
                { en: 'Technical Support', ar: 'الدعم الفني', href: 'team.html?role=support' },
                { en: 'Supervision', ar: 'الإشراف', href: 'team.html?role=supervision' }
            ];
            /* the administration list belongs to administration alone */
            if (role.role === 'admin') {
                items.push({ en: 'Administration', ar: 'الإدارة', href: 'team.html?role=admin' });
            }
            items.forEach(function (it) {
                var a = document.createElement('a');
                a.className = 'hub-sub-btn';
                a.href = it.href;
                a.textContent = L(it.en, it.ar);
                sub.appendChild(a);
            });
            menu.appendChild(sub);
            users.addEventListener('click', function () {
                var open = sub.classList.toggle('open');
                users.classList.toggle('open', open);
                var c = users.querySelector('.hub-users-caret');
                if (c) c.textContent = open ? '\u25B4' : '\u25BE';
            });
        }

        /* the schedules screen belongs to administration and technical support */
        if (role.role === 'admin' || role.role === 'support') {
            var sch = document.createElement('a');
            sch.className = 'menu-btn';
            sch.id = 'hub-schedules';
            sch.href = 'schedules.html';
            sch.textContent = L('Schedules', 'الجداول');
            menu.appendChild(sch);
        }

        /* the settings page sits with the administration entries, and only an
           administration session ever sees it */
        if (role.role === 'admin') {
            var set = document.createElement('a');
            set.className = 'menu-btn';
            set.id = 'hub-settings';
            set.href = 'settings.html';
            set.textContent = L('Settings', 'الإعدادات');
            menu.appendChild(set);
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
