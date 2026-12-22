/* Wasl time: every lesson is stored as an absolute instant (UTC) and shown on the clock the
   reader is meant to read it on.

   Two rules, and nothing else moves the clock:
   - the staff side (teacher, technical support, administration, supervision) always reads Egypt
     time, Africa/Cairo, whatever zone the phone itself is set to. They are all in Egypt.
   - a student reads the place administration stored for them, whatever zone the phone is in.

   A lesson that has no stored instant keeps its own day and time as the schedule wrote them: an
   old row is never shifted by arithmetic that was never applied to it. */
(function () {
    var STAFF_ZONE = 'Africa/Cairo';
    var VIEW = '';          /* the zone the app reads on, when it is not the phone's own */
    var decided = false;

    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function deviceZone() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
    }

    function isStaff(role) {
        return role === 'teacher' || role === 'admin' || role === 'support' || role === 'supervision';
    }

    /* decided once, from the session that is signed in */
    function decide() {
        if (decided) return;
        decided = true;
        try {
            var s = window.WASL_SESSION && window.WASL_SESSION.read ? window.WASL_SESSION.read() : null;
            if (s && isStaff(s.role)) VIEW = STAFF_ZONE;
        } catch (e) {}
    }

    function zone() { decide(); return VIEW || deviceZone(); }
    function setZone(z) { VIEW = String(z || ''); decided = true; }
    function setStaffZone() { VIEW = STAFF_ZONE; decided = true; }

    /* the numbers a clock in that zone shows for one instant */
    function partsIn(d, z) {
        if (!d || isNaN(d.getTime())) return null;
        var use = z || zone();
        try {
            var fmt = new Intl.DateTimeFormat('en-GB', {
                timeZone: use, year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', hour12: false
            });
            var p = {};
            fmt.formatToParts(d).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
            var h = Number(p.hour); if (h === 24) h = 0;
            return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: h, mi: Number(p.minute) };
        } catch (e) {
            return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() };
        }
    }

    /* how far that zone is from UTC at one instant */
    function offsetMs(z, ms) {
        var p = partsIn(new Date(ms), z);
        if (!p) return 0;
        return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - ms;
    }

    /* a wall clock on a day, in a zone, as an instant: 2027-01-15 16:00 Cairo */
    function at(day, hhmm, z) {
        var p = String(day || '').split('-'), t = String(hhmm || '').split(':');
        if (p.length !== 3 || t.length < 2) return null;
        var guess = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]), Number(t[0]), Number(t[1]));
        if (isNaN(guess)) return null;
        var use = z || zone();
        var off = offsetMs(use, guess);
        off = offsetMs(use, guess - off);   /* once more, for the hour a change of clock moves */
        return new Date(guess - off);
    }

    function instant(lesson) {
        if (!lesson) return null;
        var iso = lesson.start_utc;
        if (!iso) return null;
        var d = new Date(iso);
        return isNaN(d.getTime()) ? null : d;
    }

    function dayKey(d) {
        var p = partsIn(d, zone());
        return p ? p.y + '-' + pad(p.m) + '-' + pad(p.d) : '';
    }

    function dayOf(lesson) {
        var d = instant(lesson);
        if (!d) return String((lesson && lesson.date) || '');
        return dayKey(d);
    }

    function timeOf(lesson) {
        var d = instant(lesson);
        if (!d) return String((lesson && lesson.time) || '');
        var p = partsIn(d, zone());
        return p ? pad(p.h) + ':' + pad(p.mi) : '';
    }

    /* a short time for a card: 4:00 pm in English, ٤:٠٠ م style in Arabic.
       A lesson with no stored instant keeps the schedule's own clock, only written short. */
    function pretty(lesson, isAr) {
        var d = instant(lesson);
        if (!d) return shortOf(String((lesson && lesson.time) || ''), isAr);
        var p = partsIn(d, zone());
        return p ? shortClock(p.h, p.mi, isAr) : shortOf(String((lesson && lesson.time) || ''), isAr);
    }

    /* 19:00 -> 7:00 pm, with no zone arithmetic */
    function shortOf(hhmm, isAr) {
        var m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/);
        if (!m) return String(hhmm || '');
        return shortClock(Number(m[1]), Number(m[2]), isAr);
    }

    function shortClock(h, mi, isAr) {
        var ap = isAr ? (h < 12 ? 'ص' : 'م') : (h < 12 ? 'am' : 'pm');
        var h12 = h % 12; if (h12 === 0) h12 = 12;
        return h12 + ':' + pad(mi) + ' ' + ap;
    }

    /* the clock of one instant on one zone, for a schedule that has no instant of its own */
    function clockIn(d, z, isAr) {
        var p = partsIn(d, z);
        return p ? shortClock(p.h, p.mi, isAr) : '';
    }

    function dateOf(lesson) {
        var d = instant(lesson);
        if (!d) {
            /* the schedule's own day, written the way the pages write a day */
            var p2 = String((lesson && lesson.date) || '').split('-');
            return p2.length === 3 ? p2[2] + '/' + p2[1] + '/' + p2[0] : String((lesson && lesson.date) || '');
        }
        var p = partsIn(d, zone());
        return p ? pad(p.d) + '/' + pad(p.m) + '/' + p.y : '';
    }

    /* where a lesson sits in a list: the instant it starts at. A lesson stored as an instant and
       one written on the office clock fall into one order that way, read on whatever clock the
       reader reads. A lesson with no stored instant keeps the day and time the schedule wrote,
       which are the office's, so that wall clock is turned into an instant there. Sorting by the
       written day and time strings put the earliest lesson of a student's day last, because his
       day is read in his place and the strings were the office's. */
    function orderMs(lesson) {
        var d = instant(lesson);
        if (d) return d.getTime();
        var day = String((lesson && lesson.date) || '');
        var t = String((lesson && lesson.time) || '');
        if (!day) return 0;
        var at0 = at(day, /^\d{1,2}:\d{2}/.test(t) ? t : '00:00', STAFF_ZONE);
        return at0 ? at0.getTime() : 0;
    }

    function todayKey() { return dayKey(new Date()); }

    window.WASL_TIME = {
        STAFF_ZONE: STAFF_ZONE,
        deviceZone: deviceZone,
        zone: zone,
        setZone: setZone,
        setStaffZone: setStaffZone,
        partsIn: partsIn,
        at: at,
        clockIn: clockIn,
        dayKey: dayKey,
        todayKey: todayKey,
        instant: instant,
        dayOf: dayOf,
        timeOf: timeOf,
        pretty: pretty,
        dateOf: dateOf,
        orderMs: orderMs
    };
})();
