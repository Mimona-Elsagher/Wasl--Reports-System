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

    /* An earlier build kept the day on the device. Those leftovers are cleared wherever this page
       opens, so no phone still holds a lesson list from before, whoever used it last. */
    try {
        for (var lk = localStorage.length - 1; lk >= 0; lk--) {
            var key = localStorage.key(lk);
            if (key && key.indexOf('wasl_hub_day_') === 0) localStorage.removeItem(key);
        }
    } catch (e) {}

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

    /* the days a schedule runs on, by the same numbers the schedules page writes */
    var DAY_NAMES = [
        { n: 6, en: 'Sat', ar: 'السبت' }, { n: 0, en: 'Sun', ar: 'الأحد' },
        { n: 1, en: 'Mon', ar: 'الاثنين' }, { n: 2, en: 'Tue', ar: 'الثلاثاء' },
        { n: 3, en: 'Wed', ar: 'الأربعاء' }, { n: 4, en: 'Thu', ar: 'الخميس' },
        { n: 5, en: 'Fri', ar: 'الجمعة' }
    ];
    function dayName(k) {
        for (var i = 0; i < DAY_NAMES.length; i++) {
            if (String(DAY_NAMES[i].n) === String(k)) return L(DAY_NAMES[i].en, DAY_NAMES[i].ar);
        }
        return '';
    }
    function daysText(csv) {
        return String(csv || '').split(',').filter(Boolean).map(dayName).join(' · ');
    }

    /* the day a student pays, at the top of her menu: the amount she set in accounting, and
       a student with no amount named too, so a missing number is seen on the day it matters */
    function paintDueCard() {
        var menu = document.getElementById('hub-menu');
        if (!menu || (role.role !== 'admin' && role.role !== 'support')) return;
        post({ action: 'feesDue', __role: role.role, __staff: role.name || '' })
            .then(function (j) {
                if (!j || !j.ok || !j.due || !j.due.length) return;
                var old = document.getElementById('due-card');
                if (old && old.parentNode) old.parentNode.removeChild(old);
                var card = document.createElement('div');
                card.id = 'due-card';
                card.className = 'due-card';
                var head = document.createElement('div');
                head.className = 'due-head';
                head.textContent = L('Payments today', 'دفعات اليوم');
                card.appendChild(head);
                j.due.forEach(function (d) {
                    var row = document.createElement('div');
                    row.className = 'due-row';
                    var who = document.createElement('span');
                    who.className = 'due-who';
                    who.textContent = String(d.student || '');
                    var amt = document.createElement('span');
                    var has = d.amount !== '' && d.amount !== null && d.amount !== undefined;
                    amt.className = 'due-amt' + (has ? '' : ' miss');
                    amt.textContent = has ? (d.amount + ' $') : L('not set', 'غير محدد');
                    row.appendChild(who);
                    row.appendChild(amt);
                    card.appendChild(row);
                });
                menu.insertBefore(card, menu.firstChild);
            })
            .catch(function () {});
    }

    function renderMenu() {
        var menu = document.getElementById('hub-menu');
        menu.innerHTML = '';
        paintDueCard();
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

        /* supervision has no schedules box of its own, so its lessons list stays here;
           for the office the lessons live inside the schedules box */
        if (role.role === 'supervision') {
            var les = document.createElement('a');
            les.className = 'menu-btn';
            les.href = 'supervision.html';
            les.textContent = L('Schedules', 'الجداول');
            menu.appendChild(les);
        }
        /* Accounting opens its own page for the office, with the teachers' page and students
           side by side. A teacher's own pay page stays one tap away. */
        if (role.role === 'admin' || role.role === 'support') {
            var cash = document.createElement('a');
            cash.className = 'menu-btn';
            cash.id = 'hub-cash';
            cash.href = 'accounting.html';
            cash.textContent = L('Accounting', 'قسم المحاسبة');
            menu.appendChild(cash);
        } else if (role.role === 'teacher') {
            var pay = document.createElement('a');
            pay.className = 'menu-btn';
            pay.href = 'money.html';
            pay.textContent = L('Accounting', 'قسم المحاسبة');
            menu.appendChild(pay);
        }

        /* a teacher's own log of every lesson and how it went */
        if (role.role === 'teacher') {
            var log = document.createElement('a');
            log.className = 'menu-btn';
            log.href = 'teacher-log.html';
            log.textContent = L('Sessions & Schedules', 'الجداول والحصص');
            menu.appendChild(log);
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

        /* her own switch, beside the language pill: on or off, and nothing else in that row
           changes - the bell stays exactly the bell she knows */
        if ((role.role === 'student' || role.role === 'teacher') && window.WASL_PUSH && WASL_PUSH.ready) {
            var bar = document.querySelector('.top-row');
            if (bar) bar.appendChild(pushSwitch());
        }

        /* a student's own schedule: its own page, the same way the two reports open */
        if (role.role === 'student') {
            var mine = document.createElement('a');
            mine.className = 'menu-btn';
            mine.id = 'hub-schedule';
            mine.href = 'student-schedule.html';
            mine.textContent = L('My schedule', 'جدولي');
            menu.appendChild(mine);
        }
    }

    /* ---------- today's lessons, on top of the menu, for a teacher or a student ---------- */
    /* A call to the bridge. A failure keeps its cause: nothing came back at all, or something
       came back that is not the bridge's reply (an error page), or the bridge refused. */
    function post(body) {
        var U = (window.WASL_CONFIG || {}).SCRIPT_URL;
        return fetch(U, { method: 'POST', body: JSON.stringify(body) }).then(function (r) {
            return r.text().then(function (txt) {
                var j = null;
                try { j = JSON.parse(txt); } catch (e) { j = null; }
                if (!j || typeof j !== 'object') {
                    var bad = new Error('bad-reply');
                    bad.cause = 'bad-reply';
                    bad.status = r.status;
                    throw bad;
                }
                return j;
            });
        }, function () {
            var down = new Error('no-answer');
            down.cause = 'no-answer';
            throw down;
        });
    }
    function two(n) { return (n < 10 ? '0' : '') + n; }
    function dayKey(d) { return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
    /* the time and the day always come from the device looking at them, never from a stored string */
    function T() { return window.WASL_TIME; }
    function prettyDate(key) {
        var p = String(key || '').split('-');
        if (p.length !== 3) return String(key || '');
        return L(p[1] + '/' + p[2] + '/' + p[0], p[2] + '/' + p[1] + '/' + p[0]);
    }
    function prettyTime(t) {
        var p = String(t || '').split(':');
        if (p.length < 2) return String(t || '');
        var h = Number(p[0]), m = p[1];
        var ap = L(h < 12 ? 'am' : 'pm', h < 12 ? 'ص' : 'م');
        var h12 = h % 12; if (h12 === 0) h12 = 12;
        return h12 + ':' + m + ' ' + ap;
    }
    function lessonTime(les) {
        return T() ? T().pretty(les, lang() === 'ar') : prettyTime(les.time);
    }
    function lessonDay(les) {
        return T() ? T().dayOf(les) : String(les.date || '');
    }
    function lessonWhen(les) {
        return prettyDate(lessonDay(les)) + ' · ' + lessonTime(les);
    }
    /* A list of lessons runs earliest first by the instant each one starts at, never by the
       strings written in the sheet: a student's day is read on his own clock, so the office's
       time strings put his first lesson last. */
    function lessonOrderMs(les) {
        if (T() && T().orderMs) return T().orderMs(les);
        return lessonStartMs(les);
    }
    /* the same five state icons administration and support see, drawn here for the teacher */
    var STATUS_ICONS = {
        done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/></svg>',
        absent: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9.5" cy="8" r="3.4"/><path d="M3.5 19.2c0-3 2.7-5.3 6-5.3 1 0 2 .22 2.8.62"/><path d="M15.4 15.2l4.6 4.6M20 15.2l-4.6 4.6"/></svg>',
        apologized: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.4c0 3.5-3.4 6.3-7.5 6.3-.9 0-1.8-.13-2.6-.36L6 20.1v-3.2c-1.6-1.15-2.5-2.8-2.5-4.6 0-3.5 3.4-6.3 7.5-6.3s9.5 2 9.5 5.4z"/><path d="M12.4 13.4l-1 .9-1-.9c-1-.9-1.5-1.6-1.2-2.3.3-.7 1.4-.8 1.8-.1.4-.7 1.5-.8 1.8-.1.3.7-.2 1.4-1.4 2.5z"/></svg>',
        'teacher-absent': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9.5" cy="8" r="3.4"/><path d="M3.5 19.2c0-3 2.7-5.3 6-5.3 1 0 2 .22 2.8.62"/><path d="M15.4 15.2l4.6 4.6M20 15.2l-4.6 4.6"/></svg>',
        'teacher-apology': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.4c0 3.5-3.4 6.3-7.5 6.3-.9 0-1.8-.13-2.6-.36L6 20.1v-3.2c-1.6-1.15-2.5-2.8-2.5-4.6 0-3.5 3.4-6.3 7.5-6.3s9.5 2 9.5 5.4z"/><path d="M12.4 13.4l-1 .9-1-.9c-1-.9-1.5-1.6-1.2-2.3.3-.7 1.4-.8 1.8-.1.4-.7 1.5-.8 1.8-.1.3.7-.2 1.4-1.4 2.5z"/></svg>',
        scheduled: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.2V12l3.2 2"/></svg>'
    };

    function statusWord(st) {
        if (st === 'done') return L('Done', 'تم');
        if (st === 'apologized') return L('Apologized', 'اعتذر');
        if (st === 'absent') return L('Absent', 'غياب');
        return L('Not marked yet', 'لم يُسجَّل بعد');
    }

    var todayBox = document.getElementById('hub-today');
    var todayLessons = null;
    /* true only after a failed load that was already tried twice: the dashboard then says
       nothing at all about the day, because it does not know what the day holds */
    var todayFailed = false;

    /* a failure is said on the page: an alert is a browser dialog her phone swallows */
    function hubMsg(text) {
        if (!todayBox || !todayBox.parentNode) return;
        var el = document.getElementById('hub-msg');
        if (!el) {
            el = document.createElement('p');
            el.id = 'hub-msg';
            el.className = 'msg err';
            el.style.fontSize = '12.5px';
            el.style.fontWeight = '700';
            el.style.color = '#c0392b';
            todayBox.parentNode.insertBefore(el, todayBox);
        }
        el.textContent = text || '';
        el.style.display = text ? '' : 'none';
    }

    /* the missing reports, on the home page above the lessons, so nobody has to open anything.
       The bell on the teacher page shows the same list; this card is the one she sees first. */
    /* A lesson's day ends at midnight. Until then it sits in today's list, where the teacher can
       mark it and write its report; after that it belongs to his notifications. */
    function dayIsOver(x) {
        var today = T() ? T().todayKey() : dayKey(new Date());
        return lessonDay(x) < today;
    }
    /* The notifications are cleared weekly: once a full week has passed since the lesson's day, its
       line is gone from the list whether or not he dealt with it. The lesson itself is untouched:
       it is still in the records and still counted; only the reminder expires. */
    var NOTIFICATION_DAYS = 7;
    function stillInTheWeek(x) {
        var today = T() ? T().todayKey() : dayKey(new Date());
        var d = lessonDay(x);
        if (!d) return false;
        var days = (new Date(today + 'T00:00:00').getTime() - new Date(d + 'T00:00:00').getTime()) / 86400000;
        if (isNaN(days)) return false;
        return days <= NOTIFICATION_DAYS;
    }
    /* When a lesson's own time has gone by it is waiting: unmarked, or done with no report. That is
       when its notification starts, not at midnight. It also stays in Today's lessons until the day
       ends, so for a few hours it is in both places on purpose; after midnight it leaves today's
       list and only the notification remains. */
    function lessonStartMs(x) {
        if (x && x.start_utc) {
            var u = Date.parse(x.start_utc);
            if (!isNaN(u)) return u;
        }
        var d = String((x && x.date) || ''), t = String((x && x.time) || '');
        if (!d || !t) return 0;
        var ms = new Date(d + 'T' + (t.length === 5 ? t + ':00' : t)).getTime();
        return isNaN(ms) ? 0 : ms;
    }
    function timeHasPassed(x) {
        var start = lessonStartMs(x);
        if (start) return Date.now() >= start;
        return dayIsOver(x);   /* a lesson with no time at all waits for its day to end */
    }
    /* what a lesson asks of him: mark it, or write the report of a lesson that is done. Either
       stays in the notifications until he has done it, or until its week is up, whichever first. */
    function waitingOnTeacher(x) {
        if (!x) return false;
        if (!x.status) return true;
        if (x.status === 'done' && !x.has_report) return true;
        return false;
    }

    /* A lesson that has run its course: its end is behind us. The student's card then says how it
       went in one word, on a faint tint, instead of offering the room. */
    function lessonEnded(les) {
        var start = lessonStartMs(les);
        if (!start) return false;
        return Date.now() > (start + Number(les.length || 0) * 60000);
    }
    /* How a finished lesson reads: colour only, no words. «تمّت» is green; any other record is
       red; a lesson nobody has recorded yet is faded and colourless until it is recorded. */
    function endedTone(les) {
        var st = String(les.status || '');
        if (st === 'done') return 'ok';
        if (st) return 'no';
        return 'faded';
    }

    /* A lesson's room opens five minutes before it starts and stays open until it ends. Each
       card opens the link stored for its own person: a teacher's card the teacher's, a
       student's card the student's. No link, no button. */
    var JOIN_EARLY_MS = 5 * 60 * 1000;
    function roomOpen(les) {
        var start = lessonStartMs(les);
        if (!start) return false;
        var len = Number(les.length || 0) * 60000;
        var now = Date.now();
        return now >= (start - JOIN_EARLY_MS) && now <= (start + len);
    }
    function roomOf(les) {
        if (role.role === 'student') return String(les.student_zoom || '');
        if (role.role === 'teacher') return String(les.teacher_zoom || '');
        /* the office watches a lesson in the room it is taught in */
        return String(les.teacher_zoom || '');
    }

    /* the notifications, on the home page above the lessons. Every line here is something the
       teacher still has to do about a day that has ended, and every line is tappable: an unmarked
       lesson opens its marks, a missing report opens the report. It stays until he has done it. */
    /* A student's notifications are the reports that have just arrived: a teacher saved one for
       their lesson, and the note says so for twelve hours and no longer. The report itself stays
       where it always was, so the note only has to point at it. */
    var STUDENT_NOTIF_HOURS = 12;
    function studentNotifs() {
        if (role.role !== 'student' || !todayLessons) return [];
        var now = Date.now();
        return todayLessons.filter(function (x) {
            var ms = Number(x.report_ms || 0);
            return ms > 0 && (now - ms) < STUDENT_NOTIF_HOURS * 3600 * 1000;
        }).sort(function (a, b) { return Number(b.report_ms) - Number(a.report_ms); });
    }

    /* the renewal reminder the office sent him: one line, in the language his record says */
    var studentNotices = [];
    function loadStudentNotices() {
        if (role.role !== 'student') return Promise.resolve();
        return post({ action: 'noticeList' }).then(function (j) {
            studentNotices = (j && j.ok && j.notices) || [];
        }).catch(function () { studentNotices = []; });
    }
    function noticeText(n) {
        var ar = String(n.lang || '') !== 'en';
        if (n.kind === 'renewal') {
            /* her own wording, exactly as she wrote it, line breaks and all */
            return ar
                ? 'السلام عليكم\nعساكم بخير 🌹\n\nتذكير بتجديد الإشتراك بإذن الله\nوكل شهر وانتوا بخير وسعداء بوجودكم معنا ضمن عائلة أكاديمية وَصْل🥰'
                : "Alsalam Alaikum \nHope you're well insha'Allah🌹\n\nA reminder to renew your subscription\nWishing you a blessed month, and we are happy to have you with us in the Wasl Academy family 🥰";
        }
        return ar ? 'تنبيه' : 'Notice';
    }

    function paintStudentNotifs() {
        var items = studentNotifs();
        var notes = studentNotices || [];
        if (!items.length && !notes.length) { paintBellCount(0); return; }
        var box = document.createElement('div');
        box.id = 'hub-missing';
        box.className = 'missing-card';
        var h = document.createElement('h2');
        h.textContent = L('Notifications', 'التنبيهات');
        box.appendChild(h);
        notes.forEach(function (n) {
            var note = document.createElement('div');
            /* the renewal reminder is a letter from the academy, not a warning: its own block,
               its own colour, and it goes the moment the month is marked paid */
            note.className = (n.kind === 'renewal') ? 'renew-note' : 'notif-read';
            note.textContent = noticeText(n);
            if (n.kind === 'renewal') note.style.whiteSpace = 'pre-line';
            box.appendChild(note);
        });
        items.forEach(function (les) {
            var a = document.createElement('a');
            a.className = 'lesson-link';
            a.href = 'daily-report.html?lesson=' + encodeURIComponent(les.lesson_id);
            a.textContent = L('New report · ' + prettyDate(lessonDay(les)),
                              'تقرير جديد · ' + prettyDate(lessonDay(les)));
            box.appendChild(a);
        });
        todayBox.parentNode.insertBefore(box, todayBox);
        paintBellCount(items.length + notes.length);
        var tabNow = 'dash';
        try { tabNow = localStorage.getItem(TAB_KEY) || 'dash'; } catch (e) {}
        if (tabNow === 'menu' || !notifOpen) box.style.display = 'none';
    }

        /* a pay notice lives 24 hours: the stamp is Cairo wall clock, so both ends are compared on
       that same clock and the phone's own zone never moves the line */
    function cairoStampNow() {
        try {
            var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit',
                day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
            var m = p.match(/(\d{2})\/(\d{2})\/(\d{4}),?\s*(\d{2}):(\d{2}):(\d{2})/);
            if (m) return m[3] + '-' + m[2] + '-' + m[1] + ' ' + m[4] + ':' + m[5] + ':' + m[6];
        } catch (e) {}
        var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' '
            + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
    }
    function stampMs(v) {
        var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
        if (!m) return null;
        return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    }
    function payStillFresh(x) {
        var at = stampMs(x && x.paid_at), now = stampMs(cairoStampNow());
        if (at === null || now === null) return true;
        var age = now - at;
        return age >= 0 && age <= 24 * 60 * 60 * 1000;
    }

    /* the months whose pay was sent, read once and kept for the card */
    var settledNotices = [];
    function monthLabel(key) {
        var ar = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
        var en = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        var m = Number(String(key || '').slice(5, 7));
        var y = String(key || '').slice(0, 4);
        if (!(m >= 1 && m <= 12)) return String(key || '');
        return (isArRole() ? ar[m - 1] : en[m - 1]) + ' ' + y;
    }
    function isArRole() { return !!(window.WASL_LANG && WASL_LANG.get() === 'ar'); }
    function loadSettledNotices() {
        if (role.role !== 'teacher') return Promise.resolve();
        return post({ action: 'settleList' }).then(function (j) {
            settledNotices = (j && j.ok && j.settled) || [];
        }).catch(function () { settledNotices = []; });
    }

    /* The phone's own notifications: its own switch, next to the language pill and separate from
       the bell that opens her notifications. A toggle, so nobody mistakes it for a second bell:
       on fills it and slides the knob across, off empties it and slides back. Turning it off
       really stops the sender reaching this phone. */
    /* our own word for a blocked phone: the browser asks once and then stays silent, so the
       only way she learns the permission is still refused is if we say it here, plainly, with
       where to allow it. It never pretends to be a browser prompt. */
    function pushNote(text) {
        var old = document.getElementById('hub-push-note');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        if (!text) return;
        var el = document.createElement('div');
        el.id = 'hub-push-note';
        el.className = 'push-note';
        el.setAttribute('role', 'status');
        el.textContent = text;
        var row = document.querySelector('.top-row');
        if (row && row.parentNode) row.parentNode.insertBefore(el, row.nextSibling);
    }
    /* Where the person actually has to go to allow this. A blocked site cannot ask again, so a
       generic "site settings" sends her hunting; the line names the phone's own path instead.
       Three cases, one or two short lines each. */
    function platform() {
        var ua = '', plat = '', touch = 0;
        try { ua = String((navigator && navigator.userAgent) || ''); } catch (e) {}
        try { plat = String((navigator && navigator.platform) || ''); } catch (e) {}
        try { touch = Number((navigator && navigator.maxTouchPoints) || 0); } catch (e) {}
        var ios = /iPhone|iPad|iPod/.test(ua) || (plat === 'MacIntel' && touch > 1);
        var home = false;
        try { home = !!window.navigator.standalone; } catch (e) {}
        try { if (!home && window.matchMedia) home = matchMedia('(display-mode: standalone)').matches; } catch (e) {}
        if (ios) return home ? 'ios-home' : 'ios-tab';
        if (/Android/.test(ua)) return 'android';
        return 'other';
    }
    /* what the browser itself says, read fresh at the moment of the tap */
    function permission() {
        try { return (window.Notification && Notification.permission) || 'default'; } catch (e) { return 'default'; }
    }
    function blockedText() {
        var p = platform();
        if (p === 'ios-tab') {
            /* first, because in a Safari tab nothing else can work at all */
            return L('Add Wasl\u00a0System to your Home Screen, open it from the icon, then turn notifications on',
                     '\u0623\u0636\u064a\u0641\u064a Wasl\u00a0System \u0625\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0629 \u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629\u060c \u0648\u0627\u0641\u062a\u062d\u064a\u0647 \u0645\u0646 \u0627\u0644\u0623\u064a\u0642\u0648\u0646\u0629\u060c \u062b\u0645 \u0634\u063a\u0651\u0644\u064a \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a');
        }
        if (p === 'ios-home') {
            return L('Notifications are off - Settings \u203a Notifications \u203a Wasl\u00a0System, turn it on',
                     '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0645\u062d\u0638\u0648\u0631\u0629 \u00b7 \u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a \u203a \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u203a Wasl\u00a0System\u060c \u0648\u0634\u063a\u0651\u0644\u064a\u0647\u0627');
        }
        if (p === 'android') {
            return L('Notifications are off - Settings \u203a Apps \u203a browser \u203a Notifications, then allow the site',
                     '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0645\u062d\u0638\u0648\u0631\u0629 \u00b7 \u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a \u203a \u0627\u0644\u062a\u0637\u0628\u064a\u0642\u0627\u062a \u203a \u0627\u0644\u0645\u062a\u0635\u0641\u062d \u203a \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a\u060c \u062b\u0645 \u0627\u0633\u0645\u062d\u064a \u0644\u0644\u0645\u0648\u0642\u0639');
        }
        return L("Notifications are blocked - allow them in this site's settings in the browser",
                 '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0645\u062d\u0638\u0648\u0631\u0629 \u00b7 \u0627\u0633\u0645\u062d\u064a \u0628\u0647\u0627 \u0645\u0646 \u0625\u0639\u062f\u0627\u062f\u0627\u062a \u0627\u0644\u0645\u0648\u0642\u0639 \u0641\u064a \u0627\u0644\u0645\u062a\u0635\u0641\u062d');
    }

    function pushSwitch() {
        var box = document.createElement('div');
        box.className = 'push-box';
        box.id = 'hub-push-box';
        /* the switch alone said nothing about what it switches: a bell and the word sit beside
           it, in the same control, so the top row still reads at a glance */
        var mark = document.createElement('span');
        mark.className = 'push-bell-icon';
        mark.setAttribute('aria-hidden', 'true');
        mark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8.6a6 6 0 1 0-12 0c0 5-2 6.4-2 6.4h16s-2-1.4-2-6.4"/><path d="M13.7 18.4a2 2 0 0 1-3.4 0"/></svg>';
        var name = document.createElement('span');
        name.className = 'push-name';
        name.id = 'hub-push-name';
        name.textContent = L('Notifications', '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'hub-push';
        btn.className = 'push-toggle';
        /* A phone whose subscription is live but whose row still waits for administration shows
           ON: the notifications really are arriving. Showing it off said the opposite of the
           truth, and the person tapping it had nothing left to do. */
        var say = function (st) {
            var on = st === 'on' || st === 'pending';
            var words = on
                ? L('Notifications on', '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0645\u0641\u0639\u0651\u0644\u0629')
                : L('Notifications off', '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0645\u062a\u0648\u0642\u0641\u0629');
            btn.setAttribute('data-on', on ? '1' : '0');
            btn.setAttribute('aria-label', words);
            btn.setAttribute('title', words);
            btn.setAttribute('role', 'switch');
            btn.setAttribute('aria-checked', on ? 'true' : 'false');
            btn.innerHTML = '<span class="push-knob"></span>';
        };
        /* the two states a person can be left in, each in two words */
        var noteFor = function (st) {
            if (st === 'pending') return L('Waiting for approval', '\u0628\u0627\u0646\u062a\u0638\u0627\u0631 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629');
            if (st === 'refused') return L('This phone was refused', '\u0627\u0644\u062c\u0647\u0627\u0632 \u0645\u0631\u0641\u0648\u0636');
            return '';
        };
        say(window.WASL_PUSH ? WASL_PUSH.state() : 'off');
        /* until the push service has finished loading, the switch says so and does not take a
           tap: a tap that silently does nothing reads as a broken switch */
        function waiting(on) {
            btn.disabled = !!on;
            btn.setAttribute('data-wait', on ? '1' : '0');
            if (on) {
                var w = L('Starting', '\u062c\u0627\u0631\u064d \u0627\u0644\u062a\u062c\u0647\u064a\u0632');
                btn.setAttribute('aria-label', w);
                btn.setAttribute('title', w);
            }
        }
        var readyNow = !window.WASL_PUSH || !WASL_PUSH.whenReady || !!(WASL_PUSH.sdkReady && WASL_PUSH.sdkReady());
        waiting(!readyNow);
        if (readyNow && window.WASL_PUSH) pushNote(noteFor(WASL_PUSH.state()));
        /* the push service never arriving used to leave the switch disabled for good, which
           reads as a switch that cannot be tapped. It gives up after ten seconds and says why. */
        var serviceDown = function () {
            return !!(window.WASL_PUSH && WASL_PUSH.failed && WASL_PUSH.failed());
        };
        if (!readyNow) {
            Promise.resolve(WASL_PUSH.whenReady).then(function () {
                waiting(false);
                say(WASL_PUSH.state());
                if (serviceDown()) pushNote(L('Notifications did not load. Reload the page.',
                                              '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0644\u0645 \u062a\u064f\u062d\u0645\u0651\u0644. \u0623\u0639\u062f \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0635\u0641\u062d\u0629.'));
            }, function () { waiting(false); say(WASL_PUSH.state()); });
        }
        btn.addEventListener('click', function () {
            if (!window.WASL_PUSH) return;
            /* nothing to switch when the service is not there: say so instead of flipping back */
            if (serviceDown()) {
                pushNote(L('Notifications did not load. Reload the page.',
                           '\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0644\u0645 \u062a\u064f\u062d\u0645\u0651\u0644. \u0623\u0639\u062f \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0635\u0641\u062d\u0629.'));
                return;
            }
            /* what the shape shows is what the tap must act on: a phone shown on - including a
               live subscription still waiting for approval - turns off when tapped */
            var wasSt = WASL_PUSH.state();
            var was = wasSt === 'on' || wasSt === 'pending';
            /* the shape moves under her finger, then the truth corrects it: a switch that waits
               three seconds for a promise reads as a switch that did not take the tap */
            say(was ? 'off' : 'on');
            pushNote('');
            btn.disabled = true;
            var act = was ? WASL_PUSH.turnOff() : WASL_PUSH.turnOn();
            Promise.resolve(act)['catch'](function () { return 'off'; }).then(function () {
                btn.disabled = false;
                var now = WASL_PUSH.state();
                say(now);
                var said = noteFor(now);
                if (said) { pushNote(said); return; }
                if (was && now === 'on') { pushNote(L('Could not turn it off. Try again.', '\u062a\u0639\u0630\u0651\u0631 \u0627\u0644\u0625\u064a\u0642\u0627\u0641. \u062d\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062e\u0631\u0649.')); return; }
                if (!was && now !== 'on') {
                    pushNote(permission() !== 'granted' ? blockedText()
                        : L('Could not turn it on. Try again.', '\u062a\u0639\u0630\u0651\u0631 \u0627\u0644\u062a\u0641\u0639\u064a\u0644. \u062d\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062e\u0631\u0649.'));
                    return;
                }
                pushNote('');
            });
        });
        box.appendChild(mark);
        box.appendChild(name);
        box.appendChild(btn);
        return box;
    }

    function paintMissing() {
        var old = document.getElementById('hub-missing');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        if (!todayBox || !todayBox.parentNode) return;
        if (role.role === 'student') { paintStudentNotifs(); return; }
        if (!todayLessons || role.role !== 'teacher') return;
        var waiting = todayLessons.filter(function (x) { return timeHasPassed(x) && stillInTheWeek(x) && waitingOnTeacher(x); })
            .sort(function (a, b) { return lessonOrderMs(a) - lessonOrderMs(b); });
        /* the pay notice sits in the same card as his lesson reminders, in the same channel, and
           it clears itself: a day after the money was sent it is no longer news */
        var payNotices = (settledNotices || []).filter(payStillFresh);
        if (!waiting.length && !payNotices.length) { paintBellCount(0); return; }
        var box = document.createElement('div');
        box.id = 'hub-missing';
        box.className = 'missing-card';
        var h = document.createElement('h2');
        h.textContent = L('Notifications', 'التنبيهات');
        box.appendChild(h);
        waiting.forEach(function (les) {
            var when = prettyDate(lessonDay(les));
            /* Its day has gone, so the line is a note and nothing more: what it is and which
               lesson, in two words. No explanation, no instruction, nothing to tap. */
            if (dayIsOver(les)) {
                var past = document.createElement('div');
                past.className = 'notif-read';
                past.textContent = les.status === 'done'
                    ? L('Report missing: ' + les.student + ' · ' + when,
                        'ناقص تقرير: ' + les.student + ' · ' + when)
                    : L('Not recorded: ' + les.student + ' · ' + when,
                        'لم يتم التسجيل: ' + les.student + ' · ' + when);
                box.appendChild(past);
                return;
            }
            if (les.status === 'done') {
                /* the report is the thing to do: the line opens it */
                var a = document.createElement('a');
                a.className = 'lesson-link';
                a.href = 'daily-report.html?lesson=' + encodeURIComponent(les.lesson_id);
                a.textContent = L('Report missing: ' + les.student + ' · ' + when,
                                  'ناقص تقرير: ' + les.student + ' · ' + when);
                box.appendChild(a);
                return;
            }
            /* not marked: the line opens the marks themselves, in place */
            var row = document.createElement('div');
            row.className = 'notif-unmarked';
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'lesson-link notif-open';
            var line1 = document.createElement('span');
            line1.textContent = L('Not recorded: ' + les.student + ' · ' + when,
                                   'لم يتم التسجيل: ' + les.student + ' · ' + when);
            var line2 = document.createElement('span');
            line2.className = 'notif-hint';
            line2.textContent = L('tap to mark it', 'اضغط للتسجيل');
            b.appendChild(line1);
            b.appendChild(line2);
            var acts = markButtons(les);
            acts.style.display = 'none';
            b.addEventListener('click', function () {
                acts.style.display = acts.style.display === 'none' ? '' : 'none';
            });
            row.appendChild(b);
            row.appendChild(acts);
            box.appendChild(row);
        });
        payNotices.forEach(function (x) {
            /* its own look, so it is never lost among the lines asking for a report */
            var pay = document.createElement('div');
            pay.className = 'pay-note';
            var coin = document.createElement('span');
            coin.className = 'pay-coin';
            coin.textContent = '\uD83D\uDCB0';
            var txt = document.createElement('span');
            txt.textContent = L('Pay sent for ' + monthLabel(x.month), 'تم إرسال راتب شهر ' + monthLabel(x.month));
            pay.appendChild(coin);
            pay.appendChild(txt);
            box.appendChild(pay);
        });
        todayBox.parentNode.insertBefore(box, todayBox);
        paintBellCount(waiting.length + payNotices.length);
        var tabNow = 'dash';
        try { tabNow = localStorage.getItem(TAB_KEY) || 'dash'; } catch (e) {}
        if (tabNow === 'menu' || !notifOpen) box.style.display = 'none';
    }

    /* the marks of one lesson: the three the student's side decides, then the two the teacher's
       side does. The same buttons on today's card and inside a notification, so a lesson is marked
       the same way wherever it is met. */
    function markButtons(les) {
        var acts = document.createElement('div');
        acts.className = 'lesson-acts';
        if (les.status) return acts;
        /* the three the student's side decides, then the two the teacher's side does */
        [ [['done', L('Done', 'تم')], ['absent', L('Absent', 'غياب')], ['apologized', L('Apologized', 'اعتذر')]],
          [['teacher-absent', L('Teacher absence', 'غياب من المعلم')],
           ['teacher-apology', L('Teacher apology', 'اعتذار من المعلم')]] ].forEach(function (row) {
            var line = document.createElement('div');
            line.className = 'acts-row';
            row.forEach(function (pair) {
                var wrap = document.createElement('div');
                wrap.className = 'act';
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = pair[0];
                btn.innerHTML = STATUS_ICONS[pair[0]] || '';
                btn.setAttribute('aria-label', pair[1]);
                btn.title = pair[1];
                btn.addEventListener('click', function () { mark(les, pair[0]); });
                var cap = document.createElement('span');
                cap.className = 'cap';
                cap.textContent = pair[1];
                wrap.appendChild(btn);
                wrap.appendChild(cap);
                line.appendChild(wrap);
            });
            acts.appendChild(line);
        });
        return acts;
    }

    /* The bell opens the notifications and closes them again: one control, two states. The card is
       drawn as usual and stays closed until it is asked for; the count on the bell is always there. */
    var notifOpen = false;
    function showNotifications(open) {
        notifOpen = !!open;
        var card = document.getElementById('hub-missing');
        if (card) card.style.display = notifOpen ? '' : 'none';
    }

    /* the bell on the teacher's dashboard is a shortcut to that same card, with its count */
    function paintBellCount(n) {
        var btn = document.getElementById('teacher-bell');
        var badge = document.getElementById('teacher-bell-count');
        if (!btn) return;
        btn.style.display = (role.role === 'teacher' || role.role === 'student') ? '' : 'none';
        if (!badge) return;
        badge.textContent = n ? String(n) : '';
        badge.className = 'teacher-bell-count' + (n ? ' on' : '');
    }

    function paintToday() {
        if (!todayBox) return;
        /* administration, support and supervision have no day of their own here: their screen is
           the menu, and nothing on it is waiting for lessons that were never asked for */
        if (isStaffRole) { todayBox.innerHTML = ''; return; }
        paintMissing();
        todayBox.innerHTML = '';
        /* a load that failed twice leaves the cause on the page and nothing else: an empty day
           is a fact, and a page that did not load has not learned it */
        if (todayFailed) return;
        if (!todayLessons) {
            /* the page is up before the day is: the box says it is on its way rather than
               showing nothing at all while the bridge answers */
            var wait = document.createElement('div');
            wait.className = 'empty';
            wait.textContent = L('Loading…', 'جارٍ التحميل…');
            todayBox.appendChild(wait);
            return;
        }
        var today = T() ? T().todayKey() : dayKey(new Date());
        /* today's lessons are today's alone: at 00:00 yesterday's leave this list, whatever
           their status or report. The missing reports live on their own card above. */
        var needsReport = function (x) { return x.status === 'done' && !x.has_report; };
        /* today's lessons run earliest first, then by time, the same rule as the sessions page
           and the teacher log */
        var mine = todayLessons.filter(function (x) { return lessonDay(x) === today; })
            .sort(function (a, b) { return lessonOrderMs(a) - lessonOrderMs(b); });
        var ahead = todayLessons.filter(function (x) { return lessonDay(x) > today; })
            .sort(function (a, b) { return lessonOrderMs(a) - lessonOrderMs(b); });

        var h = document.createElement('h2');
        h.textContent = L("Today's lessons", 'دروس النهاردة');
        todayBox.appendChild(h);

        if (!mine.length) {
            var e = document.createElement('div');
            e.className = 'empty';
            e.textContent = ahead.length
                ? L('No lesson today. Next: ' + prettyDate(lessonDay(ahead[0])) + ' at ' + lessonTime(ahead[0]),
                    'لا يوجد درس النهاردة. الجاي: ' + prettyDate(lessonDay(ahead[0])) + ' الساعة ' + lessonTime(ahead[0]))
                : L('No lesson today.', 'لا يوجد درس النهاردة.');
            todayBox.appendChild(e);
            return;
        }

        mine.forEach(function (les) {
            var card = document.createElement('div');
            card.className = 'lesson-card';
            /* the block's own content, so a compact button can sit beside it in the same row */
            var body = document.createElement('div');
            body.className = 'card-body';

            /* A student's card leads with the time: it is the thing they came to see. The time
               sits in a box of its own, the length under it, then the teacher's name. */
            if (role.role === 'student') {
                var box = document.createElement('div');
                box.className = 'time-box';
                var big = document.createElement('div');
                big.className = 'time-big';
                big.textContent = lessonTime(les);
                var zl = document.createElement('div');
                zl.className = 'time-zone';
                zl.textContent = zoneName();
                var dur = document.createElement('div');
                dur.className = 'time-dur';
                /* a lesson with no length written down says nothing, never "undefined" */
                var mins = Number(les.length);
                dur.textContent = (mins > 0) ? (mins + ' ' + L('min', 'دقيقة')) : '';
                var tch = document.createElement('div');
                tch.className = 'time-tchr';
                tch.textContent = les.teacher || '';
                box.appendChild(big);
                if (zl.textContent) box.appendChild(zl);
                if (dur.textContent) box.appendChild(dur);
                box.appendChild(tch);
                body.appendChild(box);
            } else {
                var when = document.createElement('div');
                when.className = 'when';
                var itsDay = lessonDay(les);
                var mins2 = Number(les.length);
                when.textContent = (itsDay === today ? '' : prettyDate(itsDay) + ' · ')
                    + lessonTime(les) + ((mins2 > 0) ? (' · ' + mins2 + ' ' + L('min', 'دقيقة')) : '');
                body.appendChild(when);
            }

            /* the missing report is the teacher's business: a student's card never carries it */
            if (role.role !== 'student' && needsReport(les)) {
                var miss = document.createElement('div');
                miss.className = 'trial-tag';
                miss.textContent = L('Report missing', 'ناقص تقرير');
                body.appendChild(miss);
            }

            if (les.trial && role.role !== 'student') {
                var tag = document.createElement('div');
                tag.className = 'trial-tag';
                tag.textContent = L('Trial lesson, not paid', 'حصة تجريبية، لا تُحتسب');
                card.insertBefore(tag, card.firstChild);
            }

            if (role.role !== 'student') {
                var who2 = document.createElement('div');
                who2.className = 'who2';
                who2.textContent = les.student;
                body.appendChild(who2);
            }

            /* a student sees the lesson, never how it went */
            if (role.role !== 'student') {
                var st = document.createElement('div');
                var k = STATUS_ICONS[les.status] ? les.status : 'scheduled';
                st.className = 'state-ico ' + k;
                st.innerHTML = STATUS_ICONS[k] + '<span>' + statusWord(les.status) + '</span>';
                body.appendChild(st);
            }

            if (role.role === 'teacher') {
                /* a recorded lesson shows its state icon above and no buttons at all: the choice is
                   made, so the other four disappear instead of sitting there dimmed */
                body.appendChild(markButtons(les));
            }
            /* the report belongs to a lesson that was actually attended and has none yet: an absent
               or apologised lesson needs no report, so it gets neither the button nor the badge */
            if (role.role === 'teacher' && needsReport(les)) {
                var a = document.createElement('a');
                a.href = 'daily-report.html?lesson=' + encodeURIComponent(les.lesson_id);
                a.className = 'lesson-link';
                a.textContent = L('Write the report', 'اكتب التقرير');
                body.appendChild(a);
            }
            /* a student's finished lesson: the block is tinted, and that is the whole change */
            var ended = role.role === 'student' && lessonEnded(les);
            var tone = ended ? endedTone(les) : '';
            if (tone) card.className = 'lesson-card ended ' + tone;

            /* the room, while it is open and this person has one: a small round button at the
               side of the block, in line with it. It sits on the right in both languages. */
            var room = ended ? '' : roomOf(les);
            if (room && roomOpen(les)) {
                var join = document.createElement('a');
                join.className = 'join-side';
                join.href = room;
                join.target = '_blank';
                join.rel = 'noopener';
                join.textContent = L('Join', 'انضم');
                card.className = 'lesson-card has-join';
                if (lang() === 'ar') { card.appendChild(join); card.appendChild(body); }
                else { card.appendChild(body); card.appendChild(join); }
            } else {
                card.appendChild(body);
            }
            todayBox.appendChild(card);
        });
    }

    /* a student's schedule: the lessons ahead of him, with their times, nothing else */

    /* what the bridge said, in the page's language: a refusal names its cause rather than a shrug */
    function markReason(j) {
        var e = String((j && j.error) || '');
        var who = String((j && j.recorded_by) || '');
        if (e === 'mark-final') {
            return L('This lesson is already recorded by ' + who + '.', 'هذه الحصة مسجّلة بالفعل من ' + who + '.');
        }
        if (e === 'day-passed') {
            return L('This lesson is too old to record: its notification has expired.',
                     'الحصة أقدم من أن تُسجَّل: انتهت مدة تنبيهها.');
        }
        if (e === 'too-early') return L('This lesson has not started yet.', 'الحصة لم تبدأ بعد.');
        if (e === 'not-your-lesson') return L('This lesson is not yours to record.', 'هذه الحصة ليست لك.');
        if (e === 'only-admin-clears') return L('Only administration can undo a mark.', 'الإدارة وحدها تلغي التسجيل.');
        if (e === 'locked') {
            return L('Administration recorded this lesson, so it cannot be changed here.',
                     'سجّلتها الإدارة، فلا يمكن تغييرها من هنا.');
        }
        return '';
    }

    function mark(les, status) {
        /* no browser dialog: her phone swallows it, and marking is a daily tap. The tap is
           final for a teacher, but administration can still correct it from the lessons panel */
        var send = function () {
            return post({ action: 'lessonMark', lesson_id: les.lesson_id, status: status });
        };
        /* one silent second try before anything is said: a dropped answer is not a failed save,
           and the second answer is the one that counts */
        var attempt = send()['catch'](function () {
            return new Promise(function (done) {
                setTimeout(function () { done(send()); }, 1500);
            })['catch'](function () { return null; });
        });
        attempt.then(function (j) {
            if (j && j.ok) {
                les.status = status;
                hubMsg('');
                paintToday();
                /* «تم» is a lesson that happened, and its report is the next thing to write:
                   the teacher goes straight there. The page opens the report that already exists
                   if there is one, so a second visit is an edit, never a blank sheet. */
                if (status === 'done' && role.role === 'teacher') {
                    location.href = 'daily-report.html?lesson=' + encodeURIComponent(les.lesson_id);
                }
                return;
            }
            var why = markReason(j);
            hubMsg(why || L('Could not save, try again.', 'تعذّر الحفظ، حاول مرة أخرى.'));
            /* already recorded: show what the sheet really says instead of the stale card */
            if (j && j.error === 'mark-final') loadToday();
        });
    }

    /* Nothing about the day is kept on the device. The lessons belong to the person signed in, and
       a phone can be handed to somebody else: the screen only ever shows what this session's own
       answer brought back. The frame and the loading line are what makes the page feel quick. */
    /* The student's own place is the clock on their screens: the phone's zone does not move it.
       Administration sets that place; the student never does. */
    /* the place as administration typed it, for the line beside the time */
    var zoneLabelText = '';
    function applyStudentZone(lessons) {
        if (role.role !== 'student' || !window.WASL_TIME) return;
        for (var i = 0; i < (lessons || []).length; i++) {
            if (lessons[i] && lessons[i].student_zone) {
                WASL_TIME.setZone(lessons[i].student_zone);
                if (lessons[i].student_zone_label) zoneLabelText = String(lessons[i].student_zone_label);
                return;
            }
        }
    }
    /* a student with nothing in the window still needs their place: one small ask says it */
    function loadStudentZone() {
        if (role.role !== 'student' || !window.WASL_TIME) return;
        post({ action: 'zoneList' }).then(function (j) {
            var me = j && j.me;
            var lab = j && j.me_label ? String(j.me_label) : '';
            if (!me) return;
            if (WASL_TIME.zone() === me && lab === zoneLabelText) return;
            WASL_TIME.setZone(me);
            if (lab) zoneLabelText = lab;
            paintToday();
        })['catch'](function () {});
    }
    /* which clock the time on the card is on */
    function zoneName() {
        var z = window.WASL_TIME ? WASL_TIME.zone() : '';
        if (!z) return '';
        /* her own words win: EST reads EST, مصر reads مصر */
        var name = zoneLabelText || (window.WASL_ZONES ? WASL_ZONES.label(z, lang() === 'ar') : z);
        return lang() === 'ar' ? ('بتوقيت ' + name) : (name + ' time');
    }

    function loadToday(attempt) {
        if (!todayBox || isStaffRole) return;
        var t = new Date();
        /* a teacher's notifications live a full week, so the window reaches back far enough to hold
           them: eight days covers today's lessons and the seven days of notifications before it.
           Everyone else needs yesterday at the earliest. */
        var back = role.role === 'teacher' ? 8 : 1;
        var from = dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - back));
        var to = dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + (role.role === 'student' ? 60 : 14)));
        post({ action: 'lessonList', from: from, to: to }).then(function (j) {
            if (!j || !j.ok) { failedToday(j, attempt); return; }
            todayFailed = false;
            todayLessons = j.lessons || [];
            applyStudentZone(todayLessons);
            paintToday();
        })['catch'](function (e) { failedToday(e, attempt); });
    }

    /* A failed call asks once more by itself, the way the accounts page does, so a request that
       dropped mid-flight never reaches her. Only after the second failure is the cause said, and
       then the page says nothing about the day: no "no lesson today" beside a failure. */
    function failedToday(why, attempt) {
        var code = String((why && (why.error || why.cause)) || '');
        /* the session is over: sign in again rather than blame the lessons */
        if (code === 'unauthorized') {
            try { if (window.WASL_SESSION) WASL_SESSION.clear(); } catch (e) {}
            location.href = 'index.html';
            return;
        }
        if (!attempt) {
            setTimeout(function () { loadToday(1); }, 1500);
            return;
        }
        todayFailed = true;
        todayLessons = null;
        paintToday();
        hubMsg(loadFailText(code));
    }

    function loadFailText(code) {
        var why = String(code || '');
        var plain = L("Today's lessons could not be loaded. Pull down to refresh the page, and if it stays empty tell administration.",
                      'تعذّر تحميل دروس النهاردة. اسحبي لتحديث الصفحة، ولو فضلت فاضية بلّغي الإدارة.');
        if (why === 'no-answer') {
            return plain + ' ' + L('(the request did not reach the server)', '(لم يصل الطلب إلى الخادم)');
        }
        if (why === 'bad-reply') {
            return plain + ' ' + L('(the server answered with an error page)', '(ردّ الخادم بصفحة خطأ)');
        }
        if (why) return plain + ' (' + why + ')';
        return plain;
    }

    /* ---------- the two options: the dashboard, and the menu with the four pages ---------- */
    var TAB_KEY = 'wasl_hub_tab_' + (role.role || '');

    function applyTab(tab) {
        var want = tab === 'menu' ? 'menu' : 'dash';
        var menu = document.getElementById('hub-menu');
        if (menu) menu.style.display = want === 'menu' ? '' : 'none';
        var todayEl = document.getElementById('hub-today');
        if (todayEl) todayEl.style.display = want === 'menu' ? 'none' : '';
        var missEl = document.getElementById('hub-missing');
        if (missEl) missEl.style.display = want === 'menu' ? 'none' : '';
        var tabs = document.querySelectorAll('.hub-tab');
        for (var i = 0; i < tabs.length; i++) {
            var on = tabs[i].getAttribute('data-tab') === want;
            tabs[i].className = 'hub-tab' + (on ? ' on' : '');
        }
        try { localStorage.setItem(TAB_KEY, want); } catch (e) {}
    }

    function paintTabs() {
        var bar = document.getElementById('hub-tabs');
        /* the split is the teacher's and the student's. Administration and support keep the home
           they always had: every item on it, nothing behind a menu */
        if (role.role !== 'teacher' && role.role !== 'student') {
            if (bar) bar.style.display = 'none';
            var m0 = document.getElementById('hub-menu');
            if (m0) m0.style.display = '';
            return;
        }
        if (bar) bar.style.display = '';
        var d = document.getElementById('tab-dash');
        var m = document.getElementById('tab-menu');
        if (d) d.textContent = L('Dashboard', 'لوحة اليوم');
        if (m) m.textContent = L('Menu', 'القائمة');
        var tabs = document.querySelectorAll('.hub-tab');
        for (var i = 0; i < tabs.length; i++) {
            tabs[i].addEventListener('click', function () { applyTab(this.getAttribute('data-tab')); });
        }
        /* the page opens on the dashboard every time: a tab left open last visit is not a
           reason to open on the menu, and a link may still say which tab it wants */
        var start = 'dash';
        if (location.hash === '#menu') start = 'menu';
        applyTab(start);
    }

    paintWho();
    renderMenu();
    paintTabs();
    /* the frame of the day is on the screen before the bridge is asked for it */
    paintToday();
    loadToday();
    loadStudentZone();
    /* the pay notice is read with the rest, and the card is painted again with it */
    loadSettledNotices().then(function () { paintMissing(); });
    loadStudentNotices().then(function () { paintMissing(); });

    var bellBtn = document.getElementById('teacher-bell');
    if (bellBtn) {
        bellBtn.addEventListener('click', function () {
            applyTab('dash');
            showNotifications(!notifOpen);
            var card = document.getElementById('hub-missing');
            if (notifOpen && card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }

    var pill = document.getElementById('lang-btn');
    if (pill) {
        pill.addEventListener('click', function () {
            if (window.WASL_LANG) WASL_LANG.toggle();
            paintWho();
            renderMenu();
            paintToday();
            paintTabs();
        });
    }

    /* one clear way out: a teacher/student changes their name, staff sign out */
    var out = document.getElementById('switch-name');
    out.setAttribute('data-en', isStaffRole ? 'Sign out' : 'Change name');
    out.setAttribute('data-ar', isStaffRole ? 'تسجيل الخروج' : 'تغيير الاسم');
    if (window.WASL_LANG) WASL_LANG.apply(WASL_LANG.get());
    out.addEventListener('click', function () {
        try { if (window.WASL_PUSH && WASL_PUSH.forget) WASL_PUSH.forget(); } catch (e) {}
        if (window.WASL_SESSION) WASL_SESSION.clear();
        else { try { sessionStorage.removeItem(KEY); } catch (e) {} }
        location.href = 'index.html';
    });
})();
