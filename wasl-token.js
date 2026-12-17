/* Every call to the bridge carries the signed-in person's token.
   A refusal (the token expired) sends the person back to the sign-in page. */
(function () {
    var CFG = window.WASL_CONFIG || {};
    var URL0 = CFG.SCRIPT_URL || '';
    if (!URL0 || !window.fetch) return;
    var orig = window.fetch;

    function tok() {
        try { return (window.WASL_SESSION && WASL_SESSION.token && WASL_SESSION.token()) || ''; } catch (e) { return ''; }
    }
    function onIndex() {
        return /index\.html$/.test(location.pathname) || /\/$/.test(location.pathname);
    }
    function kick() {
        try { if (window.WASL_SESSION) WASL_SESSION.clear(); } catch (e) {}
        if (!onIndex()) location.href = 'index.html';
    }

    window.fetch = function (input, init) {
        var url = typeof input === 'string' ? input : ((input && input.url) || '');
        var t = tok();
        if (t && url.indexOf(URL0) === 0) {
            var method = (init && init.method) ? String(init.method).toUpperCase() : 'GET';
            if (method === 'POST') {
                if (init && typeof init.body === 'string') {
                    try {
                        var b = JSON.parse(init.body);
                        if (b && typeof b === 'object' && !b.token) {
                            b.token = t;
                            var copy = {};
                            for (var k in init) { if (Object.prototype.hasOwnProperty.call(init, k)) copy[k] = init[k]; }
                            copy.body = JSON.stringify(b);
                            init = copy;
                        }
                    } catch (e) {}
                }
            } else if (url.indexOf('token=') < 0) {
                input = url + (url.indexOf('?') > -1 ? '&' : '?') + 'token=' + encodeURIComponent(t);
            }
        }
        return orig.call(window, input, init).then(function (res) {
            if (res && res.ok && res.clone) {
                res.clone().json().then(function (j) {
                    if (j && j.error === 'unauthorized') kick();
                })['catch'](function () {});
            }
            return res;
        });
    };
})();
