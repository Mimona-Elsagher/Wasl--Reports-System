/* Wasl theme: every open starts light. The toggle is on the home screen,
   and the choice only lives for this visit (session), never across opens. */
(function () {
    var KEY = 'wasl_theme_v1';
    try {
        if (sessionStorage.getItem(KEY) === 'dark') document.documentElement.classList.add('wasl-dark');
    } catch (e) {}
    window.WaslTheme = {
        isDark: function () {
            return document.documentElement.classList.contains('wasl-dark');
        },
        set: function (on) {
            document.documentElement.classList.toggle('wasl-dark', !!on);
            try { sessionStorage.setItem(KEY, on ? 'dark' : 'light'); } catch (e) {}
        },
        toggle: function () {
            this.set(!this.isDark());
            return this.isDark();
        }
    };
})();
