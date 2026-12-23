/* Every call to the bridge carries the signed-in person's token.
   A refusal (the token expired) sends the person back to the sign-in page.
   The bridge address is read when a call is made: wasl-config.js loads after this file. */
(function () {
    if (!window.fetch) return;
    var orig = window.fetch;

    function bridge() {
        try { return ((window.WASL_CONFIG || {}).SCRIPT_URL) || ''; } catch (e) { return ''; }
    }
    function tok() {
        try { return (window.WASL_SESSION && WASL_SESSION.token && WASL_SESSION.token()) || ''; } catch (e) { return ''; }
    }
    /* the accounting door's own token, once support has typed the accounting password on this
       phone: every money call carries it, and the bridge refuses the money without it */
    function accTok() {
        try {
            var v = JSON.parse(sessionStorage.getItem('wasl_acc') || 'null');
            if (v && v.token && Number(v.exp) > new Date().getTime()) return v.token;
        } catch (e) {}
        return '';
    }
    function onIndex() {
        return /index\.html$/.test(location.pathname) || /\/$/.test(location.pathname);
    }
    function kick() {
        try { if (window.WASL_PUSH && WASL_PUSH.forget) WASL_PUSH.forget(); } catch (e) {}
        try { if (window.WASL_SESSION) WASL_SESSION.clear(); } catch (e) {}
        if (!onIndex()) location.href = 'index.html';
    }

    window.fetch = function (input, init) {
        var U = bridge();
        var url = typeof input === 'string' ? input : ((input && input.url) || '');
        var t = tok();
        if (U && url.indexOf(U) === 0) {
            var method = (init && init.method) ? String(init.method).toUpperCase() : 'GET';
            if (method === 'POST') {
                if (t && init && typeof init.body === 'string') {
                    try {
                        var b = JSON.parse(init.body);
                        if (b && typeof b === 'object' && !b.token) {
                            b.token = t;
                            var a = accTok();
                            if (a && !b.acc) b.acc = a;
                            var copy = {};
                            for (var k in init) { if (Object.prototype.hasOwnProperty.call(init, k)) copy[k] = init[k]; }
                            copy.body = JSON.stringify(b);
                            init = copy;
                        }
                    } catch (e) {}
                }
            } else if (t && url.indexOf('token=') < 0) {
                input = url + (url.indexOf('?') > -1 ? '&' : '?') + 'token=' + encodeURIComponent(t);
            }
        }
        return orig.call(window, input, init).then(function (res) {
            if (res && res.ok && res.clone) {
                res.clone().json().then(function (j) {
                    if (j && j.error === 'unauthorized') kick();
                    /* the accounting door closed under this phone: it asks for the password again */
                    if (j && j.error === 'accounting-locked' && !/accounting\.html$/.test(location.pathname)) {
                        location.href = 'accounting.html';
                    }
                })['catch'](function () {});
            }
            return res;
        });
    };
})();
