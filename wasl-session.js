/* Wasl session: the sign-in is kept on this device for 30 days, then the password is asked again. */
(function () {
    var KEY = 'wasl_role_v1';
    var DAYS = 30;
    var LIFE = DAYS * 24 * 60 * 60 * 1000;

    function rawGet() {
        var v = null;
        try { v = localStorage.getItem(KEY); } catch (e) {}
        if (v) return v;
        /* carry over a session that was saved in the old per-tab storage */
        try {
            v = sessionStorage.getItem(KEY);
            if (v) { localStorage.setItem(KEY, v); sessionStorage.removeItem(KEY); }
        } catch (e) {}
        return v;
    }

    function clear() {
        try { localStorage.removeItem(KEY); } catch (e) {}
        try { sessionStorage.removeItem(KEY); } catch (e) {}
    }

    function read() {
        var raw = rawGet();
        if (!raw) return null;
        var v = null;
        try { v = JSON.parse(raw); } catch (e) { v = null; }
        if (!v || !v.role) { clear(); return null; }
        if (!v.exp) {
            v.exp = Date.now() + LIFE;
            try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
        }
        if (Date.now() > v.exp) { clear(); return null; }
        return v;
    }

    function save(role, pass, name, token, tokenExp) {
        var v = {
            role: String(role || ''),
            pass: String(pass || ''),
            name: String(name || ''),
            token: String(token || ''),
            tokenExp: Number(tokenExp || 0),
            exp: Date.now() + LIFE
        };
        try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
        try { sessionStorage.removeItem(KEY); } catch (e) {}
        return v;
    }

    function daysLeft() {
        var v = read();
        return v ? Math.max(0, Math.ceil((v.exp - Date.now()) / 86400000)) : 0;
    }

    function token() {
        var v = read();
        if (!v || !v.token) return '';
        if (v.tokenExp && Date.now() > Number(v.tokenExp)) return '';
        return v.token;
    }

    function setToken(tok, exp) {
        var v = read();
        if (!v) return;
        v.token = String(tok || '');
        v.tokenExp = Number(exp || 0);
        try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
    }

    window.WASL_SESSION = { read: read, save: save, clear: clear, daysLeft: daysLeft, DAYS: DAYS, token: token, setToken: setToken };
})();
