/* Wasl zones: the places a student can be in, as a list she picks from, never a typed zone name.
   Each entry is a label she recognizes and the zone the phone/computer uses for it. */
(function () {
    var ZONES = [
        { id: 'Africa/Cairo', en: 'Egypt', ar: 'مصر' },
        { id: 'Asia/Riyadh', en: 'Saudi Arabia (KSA)', ar: 'السعودية' },
        { id: 'Asia/Dubai', en: 'UAE', ar: 'الإمارات' },
        { id: 'Asia/Qatar', en: 'Qatar', ar: 'قطر' },
        { id: 'Asia/Kuwait', en: 'Kuwait', ar: 'الكويت' },
        { id: 'Asia/Bahrain', en: 'Bahrain', ar: 'البحرين' },
        { id: 'Asia/Muscat', en: 'Oman', ar: 'عمان' },
        { id: 'Asia/Amman', en: 'Jordan', ar: 'الأردن' },
        { id: 'Asia/Beirut', en: 'Lebanon', ar: 'لبنان' },
        { id: 'Africa/Khartoum', en: 'Sudan', ar: 'السودان' },
        { id: 'Africa/Tripoli', en: 'Libya', ar: 'ليبيا' },
        { id: 'Africa/Tunis', en: 'Tunisia', ar: 'تونس' },
        { id: 'Africa/Casablanca', en: 'Morocco', ar: 'المغرب' },
        { id: 'Europe/Istanbul', en: 'Turkey', ar: 'تركيا' },
        { id: 'Europe/London', en: 'United Kingdom', ar: 'بريطانيا' },
        { id: 'Europe/Berlin', en: 'Germany', ar: 'ألمانيا' },
        { id: 'Europe/Paris', en: 'France', ar: 'فرنسا' },
        { id: 'America/New_York', en: 'New York', ar: 'نيويورك' },
        { id: 'America/Chicago', en: 'Texas / Central (CST)', ar: 'تكساس / التوقيت المركزي' },
        { id: 'America/Denver', en: 'Denver / Mountain', ar: 'دنفر' },
        { id: 'America/Los_Angeles', en: 'California', ar: 'كاليفورنيا' },
        { id: 'America/Toronto', en: 'Canada (Toronto)', ar: 'كندا (تورونتو)' },
        { id: 'Australia/Sydney', en: 'Australia (Sydney)', ar: 'أستراليا (سيدني)' },
        { id: 'Asia/Karachi', en: 'Pakistan', ar: 'باكستان' },
        { id: 'Asia/Kolkata', en: 'India', ar: 'الهند' },
        { id: 'Asia/Jakarta', en: 'Indonesia', ar: 'إندونيسيا' },
        { id: 'Asia/Kuala_Lumpur', en: 'Malaysia', ar: 'ماليزيا' },
        { id: 'UTC', en: 'UTC (no local time)', ar: 'توقيت عالمي' }
    ];
    var DEFAULT = 'Africa/Cairo';

    function label(id, isAr) {
        for (var i = 0; i < ZONES.length; i++) if (ZONES[i].id === id) return isAr ? ZONES[i].ar : ZONES[i].en;
        return id || (isAr ? 'مصر' : 'Egypt');
    }

    /* the time that person's own clock shows for a lesson */
    function localTime(lesson, zone, isAr) {
        var d = lesson && lesson.start_utc ? new Date(lesson.start_utc) : null;
        if (!d || isNaN(d.getTime())) return '';
        try {
            return d.toLocaleTimeString(isAr ? 'ar-EG' : 'en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false });
        } catch (e) {
            return '';
        }
    }


    /* ---- reading what she types: a zone, a country, a state, an abbreviation ---- */
    function tidy(t) {
        return String(t || '')
            .replace(/[\u064B-\u0652\u0670\u0640]/g, '')   /* Arabic diacritics */
            .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
            .replace(/[\u200f\u200e]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    /* one answer per place; a place that spans several zones answers with a short pick */
    var PLACES = [
        { keys: ['مصر', 'egypt', 'cairo', 'القاهره', 'القاهرة'], zone: 'Africa/Cairo' },
        { keys: ['السعوديه', 'السعودية', 'saudi', 'ksa', 'saudi arabia', 'الرياض', 'riyadh', 'جده', 'jeddah'], zone: 'Asia/Riyadh' },
        { keys: ['الامارات', 'الإمارات', 'uae', 'emirates', 'دبي', 'dubai', 'ابوظبي', 'abu dhabi'], zone: 'Asia/Dubai' },
        { keys: ['قطر', 'qatar', 'الدوحه', 'doha'], zone: 'Asia/Qatar' },
        { keys: ['الكويت', 'kuwait'], zone: 'Asia/Kuwait' },
        { keys: ['البحرين', 'bahrain'], zone: 'Asia/Bahrain' },
        { keys: ['عمان', 'oman', 'مسقط', 'muscat'], zone: 'Asia/Muscat' },
        { keys: ['الاردن', 'الأردن', 'jordan', 'عمان الاردن'], zone: 'Asia/Amman' },
        { keys: ['لبنان', 'lebanon', 'بيروت', 'beirut'], zone: 'Asia/Beirut' },
        { keys: ['السودان', 'sudan', 'الخرطوم', 'khartoum'], zone: 'Africa/Khartoum' },
        { keys: ['ليبيا', 'libya', 'طرابلس'], zone: 'Africa/Tripoli' },
        { keys: ['تونس', 'tunisia'], zone: 'Africa/Tunis' },
        { keys: ['المغرب', 'morocco', 'الدار البيضاء'], zone: 'Africa/Casablanca' },
        { keys: ['تركيا', 'turkey', 'turkiye', 'اسطنبول', 'istanbul'], zone: 'Europe/Istanbul' },
        { keys: ['بريطانيا', 'uk', 'united kingdom', 'england', 'london', 'لندن'], zone: 'Europe/London' },
        { keys: ['المانيا', 'ألمانيا', 'germany', 'berlin'], zone: 'Europe/Berlin' },
        { keys: ['فرنسا', 'france', 'paris', 'باريس'], zone: 'Europe/Paris' },
        { keys: ['باكستان', 'pakistan'], zone: 'Asia/Karachi' },
        { keys: ['الهند', 'india'], zone: 'Asia/Kolkata' },
        { keys: ['ماليزيا', 'malaysia'], zone: 'Asia/Kuala_Lumpur' },
        { keys: ['اندونيسيا', 'إندونيسيا', 'indonesia'], zone: 'Asia/Jakarta' },
        { keys: ['نيويورك', 'new york', 'est', 'edt', 'eastern'], zone: 'America/New_York' },
        { keys: ['تكساس', 'texas', 'cst', 'cdt', 'central', 'شيكاغو', 'chicago'], zone: 'America/Chicago' },
        { keys: ['دنفر', 'denver', 'mst', 'mdt', 'mountain'], zone: 'America/Denver' },
        { keys: ['كاليفورنيا', 'california', 'pst', 'pdt', 'los angeles', 'لوس انجلوس'], zone: 'America/Los_Angeles' },
        { keys: ['فلوريدا', 'florida', 'miami', 'ميامي'], zone: 'America/New_York' },
        { keys: ['واشنطن', 'washington', 'seattle', 'سياتل'], zone: 'America/Los_Angeles' },
        { keys: ['اريزونا', 'arizona', 'phoenix'], zone: 'America/Phoenix' },
        { keys: ['الاسكا', 'alaska'], zone: 'America/Anchorage' },
        { keys: ['هاواي', 'hawaii'], zone: 'Pacific/Honolulu' },
        { keys: ['اونتاريو', 'ontario', 'تورونتو', 'toronto', 'كيبيك', 'quebec', 'مونتريال', 'montreal'], zone: 'America/Toronto' },
        { keys: ['كولومبيا البريطانيه', 'british columbia', 'vancouver', 'فانكوفر'], zone: 'America/Vancouver' },
        { keys: ['البرتا', 'alberta', 'calgary', 'كالجاري', 'edmonton'], zone: 'America/Edmonton' },
        { keys: ['مانيتوبا', 'manitoba', 'winnipeg'], zone: 'America/Winnipeg' },
        { keys: ['ساسكاتشوان', 'saskatchewan', 'regina'], zone: 'America/Regina' },
        { keys: ['نوفا سكوشا', 'nova scotia', 'halifax'], zone: 'America/Halifax' },
        { keys: ['نيوفاوندلاند', 'newfoundland', 'st johns'], zone: 'America/St_Johns' },
        { keys: ['سيدني', 'sydney'], zone: 'Australia/Sydney' },
        { keys: ['ملبورن', 'melbourne'], zone: 'Australia/Melbourne' },
        { keys: ['بيرث', 'perth'], zone: 'Australia/Perth' },
        { keys: ['بريزبن', 'brisbane'], zone: 'Australia/Brisbane' },
        { keys: ['اديلايد', 'adelaide'], zone: 'Australia/Adelaide' },
        { keys: ['eet'], zone: 'Africa/Cairo' },
        { keys: ['gst'], zone: 'Asia/Dubai' },
        { keys: ['ast'], zone: 'Asia/Riyadh' },
        { keys: ['utc', 'gmt', 'توقيت عالمي'], zone: 'UTC' }
    ];

    /* a country that spans several zones: she gets a short pick, never a guess */
    var SPREAD = [
        { keys: ['امريكا', 'أمريكا', 'usa', 'us', 'united states', 'america'], options: [
            { zone: 'America/New_York', en: 'East coast (New York)', ar: 'الساحل الشرقي (نيويورك)' },
            { zone: 'America/Chicago', en: 'Central (Texas, Chicago)', ar: 'المركزي (تكساس، شيكاغو)' },
            { zone: 'America/Denver', en: 'Mountain (Denver)', ar: 'الجبلي (دنفر)' },
            { zone: 'America/Los_Angeles', en: 'West coast (California)', ar: 'الساحل الغربي (كاليفورنيا)' },
            { zone: 'America/Anchorage', en: 'Alaska', ar: 'الاسكا' },
            { zone: 'Pacific/Honolulu', en: 'Hawaii', ar: 'هاواي' }
        ] },
        { keys: ['كندا', 'canada'], options: [
            { zone: 'America/Toronto', en: 'Ontario / Quebec (Toronto)', ar: 'أونتاريو / كيبيك (تورونتو)' },
            { zone: 'America/Vancouver', en: 'British Columbia (Vancouver)', ar: 'كولومبيا البريطانية (فانكوفر)' },
            { zone: 'America/Edmonton', en: 'Alberta (Calgary, Edmonton)', ar: 'ألبرتا (كالجاري، إدمنتون)' },
            { zone: 'America/Winnipeg', en: 'Manitoba (Winnipeg)', ar: 'مانيتوبا (وينيبيغ)' },
            { zone: 'America/Regina', en: 'Saskatchewan (Regina)', ar: 'ساسكاتشوان (رجينا)' },
            { zone: 'America/Halifax', en: 'Nova Scotia (Halifax)', ar: 'نوفا سكوشا (هاليفاكس)' },
            { zone: 'America/St_Johns', en: "Newfoundland (St John's)", ar: 'نيوفاوندلاند (سانت جونز)' }
        ] },
        { keys: ['استراليا', 'أستراليا', 'australia'], options: [
            { zone: 'Australia/Sydney', en: 'Sydney / Melbourne', ar: 'سيدني / ملبورن' },
            { zone: 'Australia/Brisbane', en: 'Brisbane', ar: 'بريزبن' },
            { zone: 'Australia/Adelaide', en: 'Adelaide', ar: 'أديلايد' },
            { zone: 'Australia/Perth', en: 'Perth', ar: 'بيرث' }
        ] }
    ];

    /* resolves what she typed, or says why it cannot */
    function resolve(text) {
        var t = tidy(text);
        if (!t) return { status: 'empty' };
        /* an exact zone name wins */
        for (var z = 0; z < ZONES.length; z++) if (tidy(ZONES[z].id) === t) return { status: 'ok', zone: ZONES[z].id };
        for (var s = 0; s < SPREAD.length; s++) {
            if (SPREAD[s].keys.indexOf(t) > -1) return { status: 'choice', options: SPREAD[s].options };
        }
        var hits = [];
        for (var i = 0; i < PLACES.length; i++) {
            if (PLACES[i].keys.indexOf(t) > -1 && hits.indexOf(PLACES[i].zone) < 0) hits.push(PLACES[i].zone);
        }
        if (hits.length === 1) return { status: 'ok', zone: hits[0] };
        if (hits.length > 1) {
            return { status: 'choice', options: hits.map(function (id) { return { zone: id, en: label(id, false), ar: label(id, true) }; }) };
        }
        /* a partial word still counts: "كاليفور" or "saudi arab" */
        for (var k = 0; k < PLACES.length; k++) {
            for (var j = 0; j < PLACES[k].keys.length; j++) {
                if (PLACES[k].keys[j].length > 2 && (t.indexOf(PLACES[k].keys[j]) > -1 || PLACES[k].keys[j].indexOf(t) > -1)) {
                    if (hits.indexOf(PLACES[k].zone) < 0) hits.push(PLACES[k].zone);
                }
            }
        }
        if (hits.length === 1) return { status: 'ok', zone: hits[0] };
        if (hits.length > 1) {
            return { status: 'choice', options: hits.map(function (id) { return { zone: id, en: label(id, false), ar: label(id, true) }; }) };
        }
        return { status: 'unknown' };
    }

    window.WASL_ZONES = { list: ZONES, DEFAULT: DEFAULT, label: label, localTime: localTime, resolve: resolve, tidy: tidy };
})();
