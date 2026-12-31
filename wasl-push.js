/* Wasl reminders: a browser push through OneSignal, six hours before a lesson, to the student and
   to the teacher. This file is the phone's half - it asks for permission, registers the phone and
   binds it to the person signed in. The sending half lives in the sheet's script, which knows the
   lessons.

   Two gates, and both must be open before anything here runs:
   - the OneSignal app id, which exists once the account does;
   - verified: true, which says sign-in proves who the person is. Wasl signs people in by typing
     a name off the roster today, so this stays false and nothing is bound to anybody.

   With either gate shut nothing loads, nothing is asked, no button appears, and no reminder is
   ever claimed. */
(function () {
    var CFG = window.WASL_PUSH_CONFIG || {};
    var APP_ID = String(CFG.appId || '').trim();
    var VERIFIED = CFG.verified === true;
    var OWNER_KEY = 'wasl_push_owner_v1';

    function quiet() {
        return {
            ready: false,
            sdkReady: function () { return false; },
            whenReady: Promise.resolve(false),
            state: function () { return 'off'; },
            bind: function () { return Promise.resolve('off'); },
            forget: function () { return Promise.resolve(); }
        };
    }
    if (!APP_ID || !VERIFIED) { window.WASL_PUSH = quiet(); return; }

    var api = null;
    /* the switch waits on this: a tap in the first second, before the push service has loaded,
       used to do nothing at all and look like a broken switch */
    var readyResolve = null;
    var readyPromise = new Promise(function (res) { readyResolve = res; });
    function sdkReady() { return !!api; }
    /* The switch waits on readyPromise, and readyPromise used to be settled only from inside the
       push service's own init. If that script never arrived - a slow network, a blocked CDN, a
       cached page missing it - nothing settled it and the switch stayed dead forever with no word
       on screen. Ten seconds is long enough for the service on any working connection, and short
       enough that a person is still looking at the screen when it gives up. */
    var readyDone = false;
    function settleReady(v) {
        if (readyDone) return;
        readyDone = true;
        if (readyResolve) readyResolve(!!v);
    }
    setTimeout(function () { settleReady(sdkReady()); }, 10000);

    function session() {
        try {
            var s = window.WASL_SESSION && WASL_SESSION.read ? WASL_SESSION.read() : null;
            if (!s || !s.name) return null;
            return { name: String(s.name), token: String(s.token || '') };
        } catch (e) { return null; }
    }
    function readOwner() {
        try { return JSON.parse(localStorage.getItem(OWNER_KEY) || 'null'); } catch (e) { return null; }
    }
    function writeOwner(o) {
        try {
            if (o) localStorage.setItem(OWNER_KEY, JSON.stringify(o));
            else localStorage.removeItem(OWNER_KEY);
        } catch (e) {}
    }
    /* the bridge keeps one row per phone: this is how the phone says which one it is */
    function post(body) {
        var url = (window.WASL_CONFIG || {}).SCRIPT_URL;
        if (!url) return Promise.resolve({});
        return fetch(url, {
            method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); })['catch'](function () { return {}; });
    }
    function deviceLabel() {
        try {
            var ua = String(navigator.userAgent || '');
            var phone = /iPhone/.test(ua) ? 'iPhone' : (/iPad/.test(ua) ? 'iPad' : (/Android/.test(ua) ? 'Android' : 'Browser'));
            var m = ua.match(/(?:Version|Chrome|Firefox)\/(\d+)/);
            return phone + (m ? ' ' + m[1] : '');
        } catch (e) { return ''; }
    }
    function subId() {
        try { return String((api.User && api.User.PushSubscription && api.User.PushSubscription.id) || ''); } catch (e) { return ''; }
    }
    function optedIn() {
        try { return !!(api.User && api.User.PushSubscription && api.User.PushSubscription.optedIn); } catch (e) { return false; }
    }
    /* who the push service thinks this phone belongs to: '' when nobody, null when this SDK
       does not expose it (then there is nothing to check and login is simply called) */
    function externalId() {
        try {
            var u = api.User || {};
            if (!('externalId' in u)) return null;
            return String(u.externalId || '');
        } catch (e) { return null; }
    }
    /* the phone must end up under the signed-in person, not beside them: binding a name while
       the push service keeps the subscription on an anonymous identity leaves a push to that
       name with nobody to reach, which is exactly what happened on 26 Dec */
    function linkTo(name) {
        var tries = 0;
        function step() {
            var cur = externalId();
            /* this SDK does not say who the phone belongs to, so there is nothing to check and
               login has already been called once above */
            if (cur === null) return Promise.resolve(true);
            if (cur === name) return Promise.resolve(true);
            if (tries >= 12) return Promise.resolve(false);
            tries++;
            try { api.login(name); } catch (e) {}
            return new Promise(function (r) { setTimeout(r, 250); }).then(step);
        }
        return step();
    }

    /* "on" means one thing only: this phone holds a live subscription, confirmed by the push
       service, and that subscription belongs to the person signed in right now. Permission from
       the browser is not enough, and neither is a subscription that was bound to someone else. */
    function state() {
        if (!api) return 'waiting';
        var me = session();
        if (!me) return 'off';
        var o = readOwner();
        var id = subId();
        if (!id || !optedIn()) return 'off';
        /* The token is renewed on a session refresh, and comparing it made the same person look
           like a different person: the switch then read off and the phone was detached. The name
           and the subscription are what identify a phone's owner; the token is not. */
        if (!o || o.name !== me.name || o.subId !== id) return 'off';
        /* the bridge's own words, one to one: approved = on, off = the person turned it off,
           refused = administration refused this phone, anything else = waiting for approval.
           'off' is not a refusal and must never be read as one. */
        var st = String(o.state || (o.approved === true ? 'approved' : ''));
        if (st === 'refused' || st === 'rejected') return 'refused';
        if (st === 'off') return 'off';
        if (st === 'approved') return 'on';
        return 'pending';
    }

    /* a phone that belonged to someone else is detached: its subscription is opted out and the
       push service is told to forget this device's identity, so nothing of theirs keeps arriving */
    function detach() {
        writeOwner(null);
        if (!api) return Promise.resolve();
        var out = Promise.resolve();
        try { out = Promise.resolve(api.logout()); } catch (e) {}
        return out['catch'](function () {}).then(function () {
            try { return api.User.PushSubscription.optOut(); } catch (e) {}
        })['catch'](function () {});
    }

    function forget() { return detach(); }

    /* the switch inside the app: off means the phone stops receiving, not that a badge hides.
       The push service is told to stop sending to this device, and the bridge drops the row. */
    function turnOff() {
        var id = subId();
        var out = Promise.resolve();
        try { out = Promise.resolve(api.User.PushSubscription.optOut()); } catch (e) {}
        return out['catch'](function () {}).then(function () {
            return post({ action: 'deviceForget', sub: id });
        })['catch'](function () {}).then(function () {
            writeOwner(null);
            return 'off';
        });
    }

    /* the tap path: the prompt is asked for here, synchronously, then the rest follows */
    function turnOn() { return bind(askPermissionNow()); }

    function waitForSub(tries) {
        tries = tries || 0;
        return new Promise(function (resolve) {
            if (subId() && optedIn()) return resolve(subId());
            if (tries > 20) return resolve('');
            setTimeout(function () { resolve(waitForSub(tries + 1)); }, 250);
        });
    }

    /* iOS only shows the permission prompt while the tap is still being handled. Anything that
       waits first - a detach, a fetch, a promise chain - loses the gesture and the prompt never
       appears, so the request is started the moment the switch is tapped and carried in. */
    function askPermissionNow() {
        try {
            if (api && api.Notifications && api.Notifications.requestPermission) {
                return Promise.resolve(api.Notifications.requestPermission())['catch'](function () {});
            }
        } catch (e) {}
        return Promise.resolve(false);
    }

    function bind(asked) {
        var me = session();
        if (!api || !me) return Promise.resolve('off');
        var o = readOwner();
        /* the ask may already be running from the tap itself */
        var asking = asked || null;
        /* another person was on this phone: detach them before this one is bound */
        var first = (o && o.name !== me.name) ? detach() : Promise.resolve();
        return first.then(function () {
            return asking || askPermissionNow();
        }).then(function () {
            try { api.login(me.name); } catch (e) {}
            try { return api.User.PushSubscription.optIn(); } catch (e) {}
        }).then(function () {
            return waitForSub();
        }).then(function (id) {
            if (!id) return 'off';
            /* the subscription exists: now the name has to be on it, not beside it */
            return linkTo(me.name).then(function (linked) {
                if (!linked) return 'off';
                return post({ action: 'deviceRegister', sub: id, device: deviceLabel() }).then(function (j) {
                    var st = (j && j.state) || 'pending';
                    if (st === 'taken') return 'taken';
                    writeOwner({ name: me.name, token: me.token, subId: id, state: st, approved: st === 'approved' });
                    return st === 'approved' ? 'on' : st;
                });
            });
        })['catch'](function () { return 'off'; });
    }

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    var s = document.createElement('script');
    s.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    s.defer = true;
    document.head.appendChild(s);

    OneSignalDeferred.push(function (OneSignal) {
        api = OneSignal;
        return OneSignal.init({
            appId: APP_ID,
            /* her other app lives at the root of this same origin, so this one is kept inside
               our own folder: its own worker, its own scope, and no fallback to the root one */
            serviceWorkerParam: { scope: '/Wasl--Reports-System/' },
            serviceWorkerPath: '/Wasl--Reports-System/OneSignalSDKWorker.js',
            notifyButton: { enable: false },
            promptOptions: { slidedown: { enabled: false } }
        }).then(function () {
            /* opening the app is the moment a stale binding is noticed: if the person signed in
               is not the one this phone was registered to, the old one is detached at once */
            var me = session();
            var o = readOwner();
            /* only a different person detaches this phone, never a renewed token */
            if (o && me && o.name !== me.name) return detach();
            /* No session readable is not the same as "nobody is signed in here". A page that
               loads before the session is written - or any page at all - used to opt this phone
               out on the spot, which is how a phone that had just registered ended up
               unsubscribed twenty seconds later. Without a session, the subscription is left
               exactly as it is; the next sign-in binds it. */
            if (!me) return;
        }).then(function () {
            /* first open, whoever they are: the permission is asked for at once, so notifications
               are on by default instead of hidden behind a menu nobody opens */
            var me = session();
            if (!me || state() === 'on') return;
            var perm = 'default';
            try { perm = (window.Notification && Notification.permission) || 'default'; } catch (e) {}
            if (perm === 'default') return bind();
        })['catch'](function () {})
          .then(function () { settleReady(sdkReady()); });
    });

    /* opening the app is also how a waiting phone learns it was allowed */
    function refresh() {
        var me = session();
        var o = readOwner();
        var id = subId();
        if (!me || !o || o.subId !== id) return Promise.resolve(state());
        return post({ action: 'deviceState', sub: id }).then(function (j) {
            var st = (j && j.state) || 'none';
            o.state = st;
            o.approved = st === 'approved';
            writeOwner(o);
            return state();
        })['catch'](function () { return state(); });
    }

    window.WASL_PUSH = { ready: true, sdkReady: sdkReady, whenReady: readyPromise,
                         /* true when the push service never arrived: the switch can say so */
                         failed: function () { return !api; },
                         state: state, bind: bind, forget: forget, refresh: refresh,
                         turnOff: turnOff, turnOn: turnOn };
})();
