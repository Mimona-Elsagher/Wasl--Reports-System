/* The accounting door.
   Her rule: support does get the money side, but the accounting section never opens on its
   own for support. It opens only after the accounting manager's password is typed on that
   phone. Administration walks straight through: the section is already theirs.
   The password itself is never in this file; the bridge holds it in the Settings tab, cell B5. */
(function () {
    var KEY = 'wasl_acc';

    function session() {
        try { return (window.WASL_SESSION && WASL_SESSION.read()) || null; } catch (e) { return null; }
    }
    function read() {
        try {
            var v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
            if (v && v.token && v.exp && Number(v.exp) > new Date().getTime()) return v;
        } catch (e) {}
        return null;
    }
    function save(token, exp) {
        try { sessionStorage.setItem(KEY, JSON.stringify({ token: String(token || ''), exp: Number(exp || 0) })); } catch (e) {}
    }
    function clear() {
        try { sessionStorage.removeItem(KEY); } catch (e) {}
    }
    function token() { var v = read(); return v ? v.token : ''; }
    /* support holds the money screens only while the door is open; administration always does */
    function locked() {
        var s = session();
        if (!s || !s.role) return false;
        if (s.role !== 'support') return false;
        return !read();
    }

    function isAr() { return !!(window.WASL_LANG && WASL_LANG.get() === 'ar'); }
    function L(en, ar) { return isAr() ? ar : en; }

    function bridge() {
        try { return ((window.WASL_CONFIG || {}).SCRIPT_URL) || ''; } catch (e) { return ''; }
    }
    function sessionToken() {
        try { return (window.WASL_SESSION && WASL_SESSION.token && WASL_SESSION.token()) || ''; } catch (e) { return ''; }
    }

    /* the words a refusal turns into, in the page's own language */
    function say(code) {
        if (code === 'wrong-password') return L('Wrong password', '\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631 \u063a\u064a\u0631 \u0635\u062d\u064a\u062d\u0629');
        if (code === 'no-password') return L('No accounting password set yet', '\u0644\u0627 \u062a\u0648\u062c\u062f \u0643\u0644\u0645\u0629 \u0645\u0631\u0648\u0631 \u0644\u0644\u062d\u0633\u0627\u0628\u0627\u062a \u0628\u0639\u062f');
        if (code === 'unauthorized') return L('Sign in again', '\u0633\u062c\u0644 \u0627\u0644\u062f\u062e\u0648\u0644 \u0645\u0646 \u062c\u062f\u064a\u062f');
        return L('Could not open it', '\u062a\u0639\u0630\u0631 \u0641\u062a\u062d\u0647\u0627');
    }

    /* the door itself: a password card in place of the section, nothing else on the page */
    function gate() {
        if (!locked()) return false;

        var ar = isAr();
        document.documentElement.lang = ar ? 'ar' : 'en';
        document.documentElement.dir = ar ? 'rtl' : 'ltr';
        document.title = 'Wasl Academy \u00b7 ' + L('Accounting', '\u0642\u0633\u0645 \u0627\u0644\u0645\u062d\u0627\u0633\u0628\u0629');

        var wrap = document.createElement('div');
        wrap.id = 'acc-door';
        wrap.setAttribute('style', 'position:fixed;inset:0;z-index:99;display:flex;align-items:flex-start;justify-content:center;' +
            'background:linear-gradient(160deg,#fcfaf7 0%,#f3ead9 100%);padding:72px 16px 16px;box-sizing:border-box;overflow:auto;' +
            'font-family:' + (ar ? "'Tajawal','Inter',sans-serif" : "'Inter','Tajawal',sans-serif") + ';color:#3d2c1d;');
        wrap.innerHTML =
            '<div style="width:100%;max-width:430px;background:#fff;border-radius:28px;border:1px solid rgba(180,151,90,.25);' +
            'box-shadow:0 20px 45px rgba(142,115,63,.18);padding:24px 22px 22px;text-align:center">' +
            '<img src="logo-224.jpg" alt="Wasl Academy" width="84" height="84" style="border-radius:18px;display:block;margin:0 auto 12px">' +
            '<div style="font-size:20px;font-weight:800;letter-spacing:.2px">' + L('Accounting', '\u0642\u0633\u0645 \u0627\u0644\u0645\u062d\u0627\u0633\u0628\u0629') + '</div>' +
            '<div style="font-size:13px;color:#8a7a63;margin:6px 0 18px">' + L('Password', '\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631') + '</div>' +
            '<input id="acc-pass" type="password" inputmode="text" autocomplete="current-password" ' +
            'style="width:100%;box-sizing:border-box;padding:14px 16px;border-radius:16px;border:1px solid #e2d6bf;' +
            'background:#fcfaf7;font:inherit;font-size:17px;text-align:center;color:#3d2c1d;outline:none">' +
            '<div id="acc-msg" style="min-height:20px;font-size:13px;color:#a8402f;margin:8px 0 2px"></div>' +
            '<button id="acc-go" type="button" style="width:100%;margin-top:6px;padding:15px 16px;border:0;border-radius:16px;' +
            'background:linear-gradient(180deg,#c8a86a,#b4975a);color:#fff;font:inherit;font-size:17px;font-weight:700;cursor:pointer">' +
            L('Open', '\u062f\u062e\u0648\u0644') + '</button>' +
            '<button id="acc-back" type="button" style="width:100%;margin-top:10px;padding:13px 16px;border-radius:16px;' +
            'border:1px solid rgba(180,151,90,.45);background:#fff;color:#8e733f;font:inherit;font-size:15px;font-weight:700;cursor:pointer">' +
            L('Back', '\u0631\u062c\u0648\u0639') + '</button>' +
            '</div>';

        document.body.innerHTML = '';
        document.body.appendChild(wrap);

        var field = wrap.querySelector('#acc-pass');
        var msg = wrap.querySelector('#acc-msg');
        var go = wrap.querySelector('#acc-go');
        var busy = false;

        function send() {
            if (busy) return;
            var typed = String(field.value || '');
            if (!typed) { msg.textContent = L('Type the password', '\u0627\u0643\u062a\u0628 \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631'); return; }
            busy = true;
            go.disabled = true;
            msg.textContent = '';
            fetch(bridge(), {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'accountUnlock', pass: typed, token: sessionToken() })
            }).then(function (r) { return r.json(); }).then(function (j) {
                if (j && j.ok && j.token) { save(j.token, j.exp); location.reload(); return; }
                busy = false;
                go.disabled = false;
                msg.textContent = say(j && j.error);
                field.value = '';
                field.focus();
            })['catch'](function () {
                busy = false;
                go.disabled = false;
                msg.textContent = say('');
            });
        }

        go.addEventListener('click', send);
        field.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
        wrap.querySelector('#acc-back').addEventListener('click', function () { location.href = 'hub.html'; });
        setTimeout(function () { try { field.focus(); } catch (e) {} }, 60);
        return true;
    }

    window.WASL_ACC = { token: token, locked: locked, gate: gate, clear: clear };
})();
