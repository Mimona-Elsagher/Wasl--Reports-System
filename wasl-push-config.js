/* Wasl push settings. Two values, and both must be set before a single reminder can be sent:
   - appId: the Wasl Academy app in OneSignal, kept in this folder's own scope so it never
     fights her other app on the same origin;
   - verified: true because signing in now proves who the person is - an academy address and
     the shared password for a student, a name and a personal password for a teacher. A phone
     is bound to the person who signed in, not to a name somebody typed.
   Sending is still switched off in the bridge until a test notification has been seen on a
   real phone. */
window.WASL_PUSH_CONFIG = {
    appId: '363cab41-bb9a-4062-9b25-1780ae1aa851',
    verified: true
};
