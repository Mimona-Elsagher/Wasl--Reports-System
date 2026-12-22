/* Wasl push settings. Two values, and both must be set before a single reminder can be sent:
   - appId: the id from the OneSignal dashboard, once that account exists;
   - verified: true only when signing in proves who the person is. Wasl signs people in by
     typing a name off the roster, so this stays false: a phone bound by name would deliver one
     person's lessons to whoever typed that name. */
window.WASL_PUSH_CONFIG = {
    appId: '',
    verified: false
};
