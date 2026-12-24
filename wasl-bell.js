/* Wasl bell: the day that has just ended, and the lessons of it whose reports are not in yet.
   Shown on the hub for Administration and Technical Support only.

   It is computed, never stored: the list is worked out from the lessons themselves each time
   the page opens, so it takes no room in the sheet and nothing is written for it. It names the
   student and the teacher of each lesson, it is read and not tapped, and when every report of
   that day is in there is nothing at all: no card, no heading, and no bell to open.

   A lesson is on the list on exactly the rule the lesson card's "report missing" badge uses:
   the lesson is done and no report has been saved for it. The two can never disagree.

   What a teacher adds to the reports is no longer announced to administration or support:
   that notification is gone for both roles. */
(function () {
    var CFG = window.WASL_CONFIG || {};
    var role = window.WASL_SESSION ? WASL_SESSION.read() : null;
    if (!role) return;
    /* administration and support read the day's gaps and the payments of the day. A teacher's
       notices live on his own home page, next to his lessons, not here. */
    var isStaff = role.role === 'admin' || role.role === 'support';
    if (!isStaff) return;
    if (!CFG.SCRIPT_URL) return;

    var row = document.querySelector('.top-row');
    if (!row) return;

    function isAr() {
        return (window.WASL_LANG ? WASL_LANG.get() : 'en') === 'ar';
    }
    function L(en, ar) { return isAr() ? ar : en; }

    /* ---------- the button: only there when there is something to tell ---------- */
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bell-pill';
    btn.id = 'hub-bell';
    btn.innerHTML = '<span class="bell-ico">🔔</span>';
    btn.setAttribute('aria-label', L('Notifications', 'التنبيهات'));
    btn.hidden = true;
    row.insertBefore(btn, row.firstChild);

    /* ---------- the panel ---------- */
    var wrap = document.createElement('div');
    wrap.className = 'bell-wrap';
    wrap.id = 'bell-wrap';
    wrap.hidden = true;
    wrap.innerHTML =
        '<div class="bell-card" role="dialog" aria-modal="true">' +
        '  <div class="bell-head"><h3 id="bell-title"></h3>' +
        '    <button type="button" class="bell-close" id="bell-close" aria-label="close">✕</button></div>' +
        '  <div class="bell-list" id="bell-list"></div>' +
        '</div>';
    document.body.appendChild(wrap);

    var listEl = wrap.querySelector('#bell-list');
    var titleEl = wrap.querySelector('#bell-title');

    function paintLabels() {
        btn.setAttribute('aria-label', L('Notifications', 'التنبيهات'));
        titleEl.textContent = L('Notifications', 'التنبيهات');
    }
    paintLabels();

    /* ---------- time helpers ---------- */
    function pad(n) { return ('0' + n).slice(-2); }
    function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function clock(d) {
        try {
            return new Intl.DateTimeFormat(isAr() ? 'ar-EG' : 'en-GB', {
                hour: 'numeric', minute: '2-digit', hour12: true
            }).format(d);
        } catch (e) {
            return pad(d.getHours()) + ':' + pad(d.getMinutes());
        }
    }
    function shortDate(d) {
        try {
            return new Intl.DateTimeFormat(isAr() ? 'ar-EG' : 'en-GB', {
                day: 'numeric', month: 'short', year: 'numeric'
            }).format(d);
        } catch (e) { return dayKey(d); }
    }
    function lessonClock(day, hhmm) {
        var m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/);
        var p = String(day || '').split('-');
        if (!m || p.length !== 3) return '';
        try { return clock(new Date(+p[0], +p[1] - 1, +p[2], +m[1], +m[2])); } catch (e) { return hhmm; }
    }

    /* the day this is about: the day that ended at the last midnight. It stays all day and the
       next midnight replaces it with the day that has just ended. ?notif=YYYY-MM-DD names a day
       instead, for a look at an older one and for the tests. */
    function dayToReport() {
        var named = String(location.search || '').match(/[?&]notif=(\d{4}-\d{2}-\d{2})/);
        if (named) return named[1];
        var now = new Date();
        return dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    }

    function post(body) {
        return fetch(CFG.SCRIPT_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); });
    }

    /* the lessons of that day whose report is not in: done, and no report saved for it */
    function missingOfDay(day) {
        if (!day) return Promise.resolve([]);
        return post({ action: 'lessonList', from: day, to: day, pass: String(role.pass || '') })
            .then(function (r) {
                var rows = (r && r.ok && r.lessons) || [];
                return rows.filter(function (x) { return x.status === 'done' && !x.has_report; });
            })
            .catch(function () { return []; });
    }

    function bellStyles() {
        if (document.getElementById('bell-missing-css')) return;
        var st = document.createElement('style');
        st.id = 'bell-missing-css';
        st.textContent =
            '.bell-missing{margin:0 0 4px;padding:10px 12px;border:1.5px solid #e6d8b6;border-radius:12px;background:#fdf8ee;}' +
            '.bell-missing-head{font-size:13px;font-weight:800;color:#8a6d3b;margin-bottom:4px;}' +
            '.bell-missing-row{padding:6px 0;border-top:1px solid #f1e7d3;}' +
            '.bell-missing-row:first-of-type{border-top:none;}';
        document.head.appendChild(st);
    }

    function missingBlock(day, rows) {
        var box = document.createElement('div');
        box.className = 'bell-missing';
        var head = document.createElement('div');
        head.className = 'bell-missing-head';
        var p = String(day || '').split('-');
        var label = p.length === 3 ? shortDate(new Date(+p[0], +p[1] - 1, +p[2])) : String(day || '');
        head.textContent = L('Lessons without a report · ' + label, 'دروس بلا تقرير · ' + label);
        /* 2026-12-23 -> 23/12/2026: a date on screen is day first, never the stored order */
        function dayFirst(iso) {
            var p = String(iso || '').split('-');
            return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || '');
        }

        box.appendChild(head);
        rows.forEach(function (x) {
            var line = document.createElement('div');
            line.className = 'bell-missing-row';
            var who = document.createElement('div');
            who.className = 'bell-who';
            who.textContent = x.student || '—';
            var meta = document.createElement('div');
            meta.className = 'bell-meta';
            meta.textContent = [x.teacher || '', lessonClock(day, x.time)].filter(function (t) { return !!t; }).join(' · ');
            line.appendChild(who);
            line.appendChild(meta);
            box.appendChild(line);
        });
        return box;
    }

    /* ---------- the payments of today, and a settled month ---------- */
    var MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    function monthName(key) {
        var m = Number(String(key || '').slice(5, 7));
        var y = String(key || '').slice(0, 4);
        if (!(m >= 1 && m <= 12)) return String(key || '');
        return isAr() ? (MONTHS_AR[m - 1] + ' ' + y) : (MONTHS_EN[m - 1] + ' ' + y);
    }
    function moneyText(v) {
        if (v === '' || v === null || v === undefined) return L('not set', 'غير محدد');
        return (Math.round(Number(v) * 100) / 100) + ' $';
    }

    function paymentsToday() {
        if (!isStaff) return Promise.resolve([]);
        return post({ action: 'feesDue', pass: String(role.pass || '') })
            .then(function (r) { return (r && r.ok && r.due) || []; })
            .catch(function () { return []; });
    }

    function mySettled() {
        return Promise.resolve([]);   /* a teacher's pay notice is on his home page */
        return post({ action: 'settleList', pass: String(role.pass || '') })
            .then(function (r) { return (r && r.ok && r.settled) || []; })
            .catch(function () { return []; });
    }

    /* administration reads the amount; support is told only that the renewal day has come */
    function payBlock(rows) {
        var box = document.createElement('div');
        box.className = 'bell-missing';
        var head = document.createElement('div');
        head.className = 'bell-missing-head';
        head.textContent = L('Payments today', 'دفعات اليوم');
        box.appendChild(head);
        rows.forEach(function (x) {
            var line = document.createElement('div');
            line.className = 'bell-missing-row';
            var who = document.createElement('div');
            who.className = 'bell-who';
            who.textContent = x.student || '—';
            var meta = document.createElement('div');
            meta.className = 'bell-meta';
            /* administration reads the money; support is told only that the day has come */
            meta.textContent = (role.role === 'admin') ? moneyText(x.amount) : L('Renewal due', 'موعد التجديد');
            line.appendChild(who);
            line.appendChild(meta);
            box.appendChild(line);
        });
        return box;
    }

    function settledBlock(rows) {
        var box = document.createElement('div');
        box.className = 'bell-missing';
        var head = document.createElement('div');
        head.className = 'bell-missing-head';
        head.textContent = L('Pay sent', 'الرواتب المرسلة');
        box.appendChild(head);
        rows.forEach(function (x) {
            var line = document.createElement('div');
            line.className = 'bell-missing-row';
            var who = document.createElement('div');
            who.className = 'bell-who';
            who.textContent = L('Pay for ' + monthName(x.month) + ' was sent', 'تم إرسال راتب شهر ' + monthName(x.month));
            var meta = document.createElement('div');
            meta.className = 'bell-meta';
            meta.textContent = dayFirst(String(x.paid_at || '').slice(0, 10));
            line.appendChild(who);
            line.appendChild(meta);
            box.appendChild(line);
        });
        return box;
    }

    /* ---------- open, close, and whether there is a bell at all ---------- */
    function collect() {
        var day = dayToReport();
        return Promise.all([
            paymentsToday(),
            mySettled(),
            isStaff ? missingOfDay(day) : Promise.resolve([])
        ]).then(function (all) {
            return { due: all[0], settled: all[1], missing: all[2], day: day };
        });
    }

    /* every block that has something in it, and whether any of them does */
    function render(state) {
        listEl.innerHTML = '';
        var any = false;
        if (state.due.length) { listEl.appendChild(payBlock(state.due)); any = true; }
        if (state.settled.length) { listEl.appendChild(settledBlock(state.settled)); any = true; }
        if (state.missing.length) { listEl.appendChild(missingBlock(state.day, state.missing)); any = true; }
        if (any) bellStyles();
        return any;
    }

    function open() {
        wrap.hidden = false;
        document.body.classList.add('bell-open');
        listEl.innerHTML = '<p class="bell-empty">' + L('Loading…', 'جارٍ التحميل…') + '</p>';
        collect().then(function (state) {
            if (!render(state)) { close(); btn.hidden = true; }
        });
    }
    function close() {
        wrap.hidden = true;
        document.body.classList.remove('bell-open');
    }

    /* on opening the page: the bell is there only when the finished day has a lesson with no report */
    function check() {
        return collect().then(function (state) {
            var any = !!(state.due.length || state.settled.length || state.missing.length);
            btn.hidden = !any;
            if (!any && !wrap.hidden) close();
            return state;
        });
    }

    btn.addEventListener('click', open);
    wrap.querySelector('#bell-close').addEventListener('click', close);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !wrap.hidden) close(); });

    if (window.WASL_LANG && WASL_LANG.onChange) {
        WASL_LANG.onChange(function () {
            paintLabels();
            check().then(function (state) { if (!wrap.hidden) render(state); });
        });
    }

    check();
})();
