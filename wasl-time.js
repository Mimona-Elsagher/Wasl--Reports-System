/* Wasl time: every lesson is stored as an absolute instant (UTC) and shown in the time zone
   of the device looking at it. A lesson at 16:00 Cairo reads 16:00 on a phone in Cairo and
   14:00 on a laptop in London, and Egypt's daylight saving is followed on its own. */
(function () {
    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function deviceZone() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
    }

    /* the day key of an instant as the viewer's device sees it */
    function dayKey(d) {
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    function instant(lesson) {
        if (!lesson) return null;
        var iso = lesson.start_utc;
        if (iso) {
            var d = new Date(iso);
            if (!isNaN(d.getTime())) return d;
        }
        /* a lesson from before the app kept the instant: read its wall clock as the device's own */
        var key = String(lesson.date || '') + 'T' + String(lesson.time || '00:00') + ':00';
        var d2 = new Date(key);
        return isNaN(d2.getTime()) ? null : d2;
    }

    function dayOf(lesson) {
        var d = instant(lesson);
        return d ? dayKey(d) : String((lesson && lesson.date) || '');
    }

    function timeOf(lesson) {
        var d = instant(lesson);
        if (!d) return String((lesson && lesson.time) || '');
        return pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    /* a short time for a card: 4:00 pm in English, ٤:٠٠ م style in Arabic */
    function pretty(lesson, isAr) {
        var d = instant(lesson);
        if (!d) return String((lesson && lesson.time) || '');
        var h = d.getHours(), m = pad(d.getMinutes());
        var ap = isAr ? (h < 12 ? 'ص' : 'م') : (h < 12 ? 'am' : 'pm');
        var h12 = h % 12; if (h12 === 0) h12 = 12;
        return h12 + ':' + m + ' ' + ap;
    }

    function dateOf(lesson) {
        var d = instant(lesson);
        if (!d) return String((lesson && lesson.date) || '');
        return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
    }

    /* today, in the device's own zone */
    function todayKey() { return dayKey(new Date()); }

    window.WASL_TIME = {
        deviceZone: deviceZone,
        dayKey: dayKey,
        todayKey: todayKey,
        instant: instant,
        dayOf: dayOf,
        timeOf: timeOf,
        pretty: pretty,
        dateOf: dateOf
    };
})();
