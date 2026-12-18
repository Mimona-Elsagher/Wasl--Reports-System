/* Wasl bell: what was added to the reports lately, newest first.
   Shown on the hub for Administration and Technical Support only.
   The time comes from the sheet's "وقت الإضافة" column, written by the bridge
   when a report is saved. Rows saved before that column existed have no time,
   and are shown as unknown rather than guessed. */
(function () {
    var CFG = window.WASL_CONFIG || {};
    var role = window.WASL_SESSION ? WASL_SESSION.read() : null;
    if (!role || (role.role !== 'admin' && role.role !== 'support')) return;
    if (!CFG.SCRIPT_URL) return;

    var row = document.querySelector('.top-row');
    if (!row) return;

    /* when this role last opened the bell; the red count is what came after it */
    var SEEN_KEY = 'wasl_bell_seen_' + String(role.role);
    var LIST_LIMIT = 50;

    function seenStamp() {
        try { return localStorage.getItem(SEEN_KEY) || ''; } catch (e) { return ''; }
    }
    function markSeen(stamp) {
        if (!stamp) return;
        try { localStorage.setItem(SEEN_KEY, stamp); } catch (e) {}
    }

    function isAr() {
        return (window.WASL_LANG ? WASL_LANG.get() : 'en') === 'ar';
    }
    function L(en, ar) { return isAr() ? ar : en; }

    /* ---------- the button ---------- */
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bell-pill';
    btn.id = 'hub-bell';
    btn.innerHTML = '<span class="bell-ico">🔔</span><span class="bell-count" id="bell-count" hidden></span>';
    btn.setAttribute('aria-label', L('Notifications', 'التنبيهات'));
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
        '  <div class="bell-foot" id="bell-foot" hidden></div>' +
        '</div>';
    document.body.appendChild(wrap);

    var listEl = wrap.querySelector('#bell-list');
    var footEl = wrap.querySelector('#bell-foot');
    var titleEl = wrap.querySelector('#bell-title');

    function paintLabels() {
        btn.setAttribute('aria-label', L('Notifications', 'التنبيهات'));
        titleEl.textContent = L('Notifications', 'التنبيهات');
    }
    paintLabels();

    /* ---------- time helpers ---------- */
    function pad(n) { return ('0' + n).slice(-2); }
    function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

    /* the sheet writes "yyyy-MM-dd HH:mm:ss" in the sheet's own timezone */
    function parseStamp(s) {
        var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
        if (!m) return null;
        return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    }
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
    function whenText(stamp) {
        var d = parseStamp(stamp);
        if (!d) return '';
        var now = new Date();
        var today = dayKey(now);
        var yesterday = dayKey(new Date(now.getTime() - 86400000));
        var k = dayKey(d);
        if (k === today) return L('added today at ', 'أُضيف اليوم ') + clock(d);
        if (k === yesterday) return L('added yesterday at ', 'أُضيف أمس ') + clock(d);
        return L('added ', 'أُضيف ') + shortDate(d) + L(' at ', ' الساعة ') + clock(d);
    }

    /* ---------- data ---------- */
    function post(body) {
        return fetch(CFG.SCRIPT_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); });
    }

    /* how many were added after the last time this role opened the bell */
    var countEl = document.getElementById('bell-count');
    function newestStamp(items) {
        var best = '';
        items.forEach(function (i) {
            if (i.addedAt && i.addedAt > best) best = i.addedAt;
        });
        return best;
    }
    function paintCount(items) {
        var seen = seenStamp();
        var n = 0;
        items.forEach(function (i) {
            if (!i.addedAt) return;
            if (!seen || i.addedAt > seen) n++;
        });
        if (!n) { countEl.hidden = true; countEl.textContent = ''; return; }
        countEl.hidden = false;
        countEl.textContent = n > 50 ? '50+' : String(n);
    }
    function refreshCount() {
        load().then(function (data) { paintCount(data.items || []); }).catch(function () {});
    }
    function getJSON(q) {
        var url = CFG.SCRIPT_URL + (CFG.SCRIPT_URL.indexOf('?') > -1 ? '&' : '?') + q + '&t=' + Date.now();
        return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); });
    }

    /* the old bridge has no "recent" action: fall back to the rows themselves,
       newest report first, and say the time is unknown */
    function fallback() {
        return Promise.all([
            getJSON('action=find&kind=daily').catch(function () { return null; }),
            getJSON('action=find&kind=monthly').catch(function () { return null; })
        ]).then(function (res) {
            var items = [];
            [['daily', res[0]], ['monthly', res[1]]].forEach(function (pair) {
                var kind = pair[0], data = pair[1];
                var rows = (data && data.reports) || [];
                rows.forEach(function (r) {
                    items.push({
                        kind: kind, row: r.row, date: r.date,
                        teacher: r.teacher, student: r.student, addedAt: ''
                    });
                });
            });
            items.sort(function (a, b) {
                if (a.date !== b.date) return a.date < b.date ? 1 : -1;
                return b.row - a.row;
            });
            return { items: items.slice(0, LIST_LIMIT), timesKnown: false };
        });
    }

    function load() {
        return post({ action: 'recent', pass: String(role.pass || ''), limit: LIST_LIMIT })
            .then(function (r) {
                if (r && r.ok && r.items) {
                    return {
                        items: r.items,
                        timesKnown: r.items.some(function (i) { return !!i.addedAt; })
                    };
                }
                return fallback();
            })
            .catch(fallback);
    }

    /* ---------- render ---------- */
    function kindLabel(k) { return k === 'monthly' ? L('Monthly report', 'تقرير شهري') : L('Daily report', 'تقرير يومي'); }

    function render(data) {
        var items = (data.items || []).filter(function (i) { return i.teacher || i.student || i.date; });
        listEl.innerHTML = '';
        if (!items.length) {
            var e = document.createElement('p');
            e.className = 'bell-empty';
            e.textContent = L('Nothing has been added lately.', 'لا يوجد إضافات حديثة.');
            listEl.appendChild(e);
            footEl.hidden = true;
            return;
        }
        var unknownSeen = false;
        items.forEach(function (it) {
            var when = whenText(it.addedAt);
            if (!when) unknownSeen = true;
            var el = document.createElement('button');
            el.type = 'button';
            el.className = 'bell-item';
            var who = document.createElement('div');
            who.className = 'bell-who';
            who.textContent = it.teacher || it.student || '—';
            var meta = document.createElement('div');
            meta.className = 'bell-meta';
            var parts = [kindLabel(it.kind)];
            if (it.date) parts.push(it.date);
            if (it.student && it.student !== it.teacher) parts.push(it.student);
            meta.textContent = parts.join(' · ');
            var time = document.createElement('div');
            time.className = 'bell-when' + (when ? '' : ' unknown');
            var line = when || L('time not recorded', 'الوقت غير مسجّل');
            if (it.by) line += ' · ' + L('by ', 'بواسطة ') + it.by;
            time.textContent = line;
            el.appendChild(who);
            el.appendChild(meta);
            el.appendChild(time);
            el.setAttribute('aria-label', (it.teacher || '') + ' ' + (it.date || ''));
            (function (item) {
                el.addEventListener('click', function () { openReport(item); });
            })(it);
            listEl.appendChild(el);
        });
        footEl.hidden = !unknownSeen;
        footEl.textContent = L(
            'Times show for reports added from now on; older ones were saved before the sheet kept a time.',
            'يظهر الوقت للتقارير التي تُضاف من الآن؛ أما الأقدم فقد سُجّل قبل أن يحفظ الجدول الوقت.'
        );
    }

    /* the report opens on its own page, in the same viewer the saved list uses */
    function openReport(it) {
        var page = it.kind === 'monthly' ? 'monthly-report.html' : 'daily-report.html';
        var q = '?open=1'
            + '&row=' + encodeURIComponent(it.row || '')
            + '&date=' + encodeURIComponent(it.date || '')
            + '&teacher=' + encodeURIComponent(it.teacher || '')
            + '&student=' + encodeURIComponent(it.student || '');
        location.href = page + q;
    }

    function open() {
        wrap.hidden = false;
        document.body.classList.add('bell-open');
        listEl.innerHTML = '<p class="bell-empty">' + L('Loading…', 'بيتم التحميل…') + '</p>';
        footEl.hidden = true;
        load().then(function (data) {
            render(data);
            /* opening clears the count; the entries themselves stay in the list */
            markSeen(newestStamp(data.items || []));
            countEl.hidden = true;
            countEl.textContent = '';
        }).catch(function () {
            listEl.innerHTML = '<p class="bell-empty">' + L('Could not load the list.', 'تعذّر تحميل القائمة.') + '</p>';
        });
    }
    function close() {
        wrap.hidden = true;
        document.body.classList.remove('bell-open');
    }

    btn.addEventListener('click', open);
    wrap.querySelector('#bell-close').addEventListener('click', close);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !wrap.hidden) close(); });

    if (window.WASL_LANG) {
        WASL_LANG.onChange(function () { paintLabels(); if (!wrap.hidden) open(); else refreshCount(); });
    }

    refreshCount();
})();
