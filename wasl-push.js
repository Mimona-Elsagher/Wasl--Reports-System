/* Wasl reminders: a browser push through OneSignal, six hours before a lesson, to the student and
   to the teacher. This file is the phone's half: it asks for permission and registers the phone.
   The sending half lives in the sheet's script, which knows the lessons.

   With no app id nothing here runs: no script, no prompt, no button that does nothing. */
(function () {
    var CFG = window.WASL_PUSH_CONFIG || {};
    var APP_ID = String(CFG.appId || '').trim();
    if (!APP_ID) { window.WASL_PUSH = { ready: false, state: function () { return 'off'; }, optIn: function () { return Promise.resolve('off'); } }; return; }

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    var s = document.createElement('script');
    s.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    s.defer = true;
    document.head.appendChild(s);

    var api = null;
    OneSignalDeferred.push(function (OneSignal) {
        api = OneSignal;
        return OneSignal.init({
            appId: APP_ID,
            serviceWorkerPath: 'OneSignalSDKWorker.js',
            allowLocalhostAsSecureOrigin: false,
            notifyButton: { enable: false },
            promptOptions: { slidedown: { enabled: false } }
        });
    });

    function state() {
        if (!api) return 'waiting';
        try { if (api.Notifications && api.Notifications.permission) return 'on'; } catch (e) {}
        try { return api.User && api.User.PushSubscription && api.User.PushSubscription.optedIn ? 'on' : 'off'; } catch (e) {}
        return 'off';
    }

    function optIn() {
        if (!api) return Promise.resolve('waiting');
        var go = api.Notifications && api.Notifications.requestPermission
            ? api.Notifications.requestPermission()
            : Promise.resolve(false);
        return go.then(function () {
            try {
                if (api.User && api.User.PushSubscription) return api.User.PushSubscription.optIn().then(state);
            } catch (e) {}
            return state();
        })['catch'](function () { return state(); });
    }

    window.WASL_PUSH = { ready: true, state: state, optIn: optIn };
})();
