/* ===== Wasl Academy: teacher and student lists backed by a Google Sheet =====
   - Reads names from the sheet (through the Apps Script bridge when it is set,
     otherwise straight from the sheet's public read endpoint).
   - Adds names from the app back into the sheet.
   - Keeps a local copy so the dropdowns still work offline.
   The gear button lives in the page header; the dialog is built here. */
(function () {
  'use strict';

  var CFG = window.WASL_CONFIG || {};
  var CACHE_KEY = 'wasl_names_v1';
  var FIELD_IDS = { teacher: ['teacher-name'], student: ['student-name'] };
  var state = { teacher: [], student: [] };
  var busy = false;
  var builtLang = null;

  /* ---------------- who is using the app ---------------- */
  /* The role is chosen on the home page and kept for this browser session only.
     teacher and student get no admin affordances at all; support and supervision
     get them without any further password because the role password is the
     credential the bridge checks on every call. */
  var ROLE = (function () {
    try {
      var r = window.WASL_SESSION ? WASL_SESSION.read()
            : JSON.parse(sessionStorage.getItem('wasl_role_v1') || 'null');
      if (r && r.role) return { role: String(r.role), pass: String(r.pass || ''), name: String(r.name || '') };
    } catch (e) {}
    return { role: 'guest', pass: '', name: '' };
  })();

  function isStaff() { return ROLE.role === 'admin' || ROLE.role === 'support' || ROLE.role === 'supervision'; }
  function isAdmin() { return ROLE.role === 'admin'; }
  function canUseAdminViews() { return isStaff(); }
  function canEdit() { return ROLE.role !== 'student'; }
  /* deleting a report is administration's and support's, as it always was; a teacher is never
     offered it, and the bridge refuses him as well */
  function canDeleteReports() { return isStaff(); }
  function canManageNames() { return isStaff(); }
  function rolePass() { return ROLE.pass; }
  function roleName() { return String(ROLE.name || '').trim(); }
  /* a student or a teacher is locked to the one name typed at the door */
  function isSelfOnly() { return ROLE.role === 'student' || ROLE.role === 'teacher'; }

  function isAr() {
    /* the shared switch first: a label on the page may still be in the old language when this
       is asked, and reading it made the saved-reports label stay English */
    if (window.WASL_LANG && window.WASL_LANG.get) return window.WASL_LANG.get() === 'ar';
    var lbl = document.getElementById('lbl-teacher') || document.getElementById('lbl-student');
    if (lbl && lbl.textContent) return /[\u0600-\u06FF]/.test(lbl.textContent);
    return (document.documentElement.lang || '').toLowerCase().indexOf('ar') === 0;
  }
  function T(ar, en) { return isAr() ? ar : en; }

  /* ---------------- local cache ---------------- */
  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function writeCache(obj) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(obj)); } catch (e) {}
  }

  /* ---------------- reading ---------------- */
  function sheetTab(kind) {
    return kind === 'teacher' ? (CFG.TEACHER_TAB || 'Teacher') : (CFG.STUDENT_TAB || 'Student');
  }

  function parseGviz(text) {
    var a = text.indexOf('{');
    var b = text.lastIndexOf('}');
    if (a < 0 || b < 0) return [];
    var json = JSON.parse(text.slice(a, b + 1));
    var rows = (json.table && json.table.rows) || [];
    var out = [];
    rows.forEach(function (r) {
      if (!r || !r.c) return;
      for (var i = 0; i < r.c.length; i++) {
        var cell = r.c[i];
        if (cell && cell.v !== null && cell.v !== undefined && String(cell.v).trim() !== '') {
          out.push(String(cell.v));
          return;
        }
      }
    });
    return out;
  }

  function fromSheet(kind) {
    if (!CFG.SHEET_ID) return Promise.reject(new Error('no-sheet'));
    var url = 'https://docs.google.com/spreadsheets/d/' + CFG.SHEET_ID +
      '/gviz/tq?tqx=out:json&headers=1&sheet=' + encodeURIComponent(sheetTab(kind));
    return fetch(url, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('sheet ' + r.status); return r.text(); })
      .then(parseGviz);
  }

  function fromScript(kind) {
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    var url = CFG.SCRIPT_URL + (CFG.SCRIPT_URL.indexOf('?') > -1 ? '&' : '?') +
      'action=list&kind=' + encodeURIComponent(kind);
    return fetch(url, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('script ' + r.status); return r.json(); })
      .then(function (j) { return (j && j.names) || []; });
  }

  function clean(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (n) {
      n = String(n === null || n === undefined ? '' : n).trim();
      if (!n) return;
      var k = n.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      out.push(n);
    });
    out.sort(function (x, y) { return String(x).localeCompare(String(y), 'ar'); });
    return out;
  }

  function load(kind) {
    /* a teacher's and a student's pickers carry only their own names, and those come from the
       bridge alone: the sheet's own feed would hand them the whole list, and a list cached on
       this phone may belong to another role, so neither is used for them */
    var selfOnly = isSelfOnly();
    var primary = CFG.SCRIPT_URL ? fromScript(kind) : fromSheet(kind);
    return primary
      .catch(function () {
        if (selfOnly) return Promise.reject(new Error('unavailable'));
        return CFG.SCRIPT_URL ? fromSheet(kind) : Promise.reject(new Error('unavailable'));
      })
      .then(function (list) { return clean(list); })
      .then(function (list) {
        state[kind] = list;
        if (!selfOnly) {
          var c = readCache(); c[kind] = list; c.at = Date.now(); writeCache(c);
        }
        fillFields(kind, list);
        return list;
      })
      .catch(function () {
        if (selfOnly) { state[kind] = []; fillFields(kind, []); return []; }
        var c = readCache();
        state[kind] = clean(c[kind] || []);
        fillFields(kind, state[kind]);
        return state[kind];
      });
  }

  function loadAll() { return Promise.all([load('teacher'), load('student')]); }

  /* the students this teacher actually teaches: their schedules and their lessons */
  function loadMyStudents() {
    if (ROLE.role !== 'teacher' || !CFG.SCRIPT_URL) return Promise.resolve([]);
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'myStudents' })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var list = clean((j && j.students) || []);
        if (!list.length) return list;
        state.student = list;
        fillFields('student', list);
        return list;
      })
      .catch(function () { return []; });
  }

  /* ---------------- dropdowns ---------------- */
  function fields(kind) {
    var found = [];
    (FIELD_IDS[kind] || []).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) found.push(el);
    });
    var tagged = document.querySelectorAll('[data-wasl="' + kind + '"]');
    for (var i = 0; i < tagged.length; i++) {
      if (found.indexOf(tagged[i]) < 0) found.push(tagged[i]);
    }
    return found;
  }

  function fillFields(kind, list) {
    fields(kind).forEach(function (input) {
      var dd = ensureDropdown(kind, input);
      dd.list = list.slice();
      if (openDD === dd) { renderList(dd); ensureVisible(dd); }
    });
  }

  /* --- a real dropdown: chevron on the field, panel right under it --- */
  var openDD = null;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var CHEV_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" '
    + 'stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

  function ensureDropdown(kind, input) {
    if (input.__waslDD) return input.__waslDD;

    input.removeAttribute('list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    var wrap = document.createElement('div');
    wrap.className = 'wasl-dd';
    if (input.parentNode) {
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
    }

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wasl-dd-btn';
    btn.tabIndex = -1;
    btn.innerHTML = CHEV_SVG;
    btn.setAttribute('aria-label', T('افتح القائمة', 'Open the list'));
    wrap.appendChild(btn);

    var panel = document.createElement('div');
    panel.className = 'wasl-dd-panel';
    panel.setAttribute('role', 'listbox');
    wrap.appendChild(panel);

    var dd = { kind: kind, input: input, wrap: wrap, btn: btn, panel: panel,
               list: [], items: [], idx: -1 };
    input.__waslDD = dd;

    /* a teacher's student field opens on their own linked students, no typing;
       a student sees nothing to pick; staff see the whole list */
    if (dd.kind === 'student' && ROLE.role === 'teacher') {
      input.setAttribute('readonly', 'readonly');
    }
    function mayOpen() {
      if (dd.kind === 'student' && !isStaff() && ROLE.role !== 'teacher' && !String(dd.input.value || '').trim()) return false;
      return true;
    }
    dd.mayOpen = mayOpen;
    input.addEventListener('focus', function () { if (mayOpen()) openFor(dd); });
    input.addEventListener('click', function () { if (mayOpen()) openFor(dd); });
    input.addEventListener('input', function () {
      if (!mayOpen()) { if (openDD === dd) closeDropdown(dd); return; }
      if (openDD === dd) { renderList(dd); ensureVisible(dd); } else { openFor(dd); }
    });
    input.addEventListener('keydown', function (e) { onKey(dd, e); });

    btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (openDD === dd) { closeDropdown(dd); } else if (mayOpen()) { openFor(dd); input.focus(); }
    });

    panel.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      // The page may have just moved the field up; the tap that moved it must not pick a name.
      if (Date.now() - lastAdjustAt < 400) return;
      var t = e.target;
      while (t && t !== panel && !t.getAttribute('data-name')) t = t.parentNode;
      if (t && t !== panel) pick(dd, t.getAttribute('data-name'));
    });

    return dd;
  }

  function openFor(dd) {
    if (openDD === dd) { renderList(dd); ensureVisible(dd); return; }
    if (openDD) closeDropdown(openDD);
    openDD = dd;
    renderList(dd);
    dd.panel.classList.add('open');
    dd.wrap.classList.add('open');
    dd.input.setAttribute('aria-expanded', 'true');
    ensureVisible(dd);
  }

  function closeDropdown(dd) {
    if (!dd) return;
    dd.panel.classList.remove('open');
    dd.wrap.classList.remove('open');
    dd.input.setAttribute('aria-expanded', 'false');
    dd.idx = -1;
    if (openDD === dd) openDD = null;
  }

  function renderList(dd) {
    var q = dd.noFilter ? '' : String(dd.input.value || '').trim().toLowerCase();
    var list = dd.list || [];
    var shown = q ? list.filter(function (n) {
      return String(n).toLowerCase().indexOf(q) > -1;
    }) : list;
    var html = '';
    if (!shown.length) {
      html = '<div class="wasl-dd-empty">' + (list.length
        ? T('لا يوجد اسم مطابق في القائمة. الاسم الذي كتبته سيُسجَّل كما هو.',
            'No match in the list. The name you typed is used as it is.')
        : T('لا توجد أسماء في القائمة بعد. اكتب الاسم هنا، أو أضفه من زر الإعدادات.',
            'No names on the list yet. Type the name here, or add it from the gear.')) + '</div>';
    } else {
      for (var i = 0; i < shown.length; i++) {
        html += '<div class="wasl-dd-row">'
          + '<button type="button" class="wasl-dd-item" role="option" data-name="' + esc(shown[i]) + '">'
          + esc(shown[i]) + '</button>'
          + (canManageNames()
              ? '<button type="button" class="wasl-dd-del" data-delname="' + esc(shown[i]) + '" aria-label="'
                + T('حذف الاسم من القائمة', 'Delete this name from the list') + '">✕</button>'
              : '')
          + '</div>';
      }
    }
    dd.panel.innerHTML = html;
    dd.items = [].slice.call(dd.panel.querySelectorAll('.wasl-dd-item'));
    dd.idx = -1;
    var bins = dd.panel.querySelectorAll('.wasl-dd-del');
    for (var d = 0; d < bins.length; d++) {
      bins[d].addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var name = this.getAttribute('data-delname');
        var kind = dd.kind;
        if (kind) askDeleteName(kind, name);
      });
    }
  }

  /* ---------------- delete a name from the Teacher / Student tab ---------------- */
  function askDeleteName(kind, name) {
    var who = kind === 'student' ? T('الطالب', 'student') : T('المعلم', 'teacher');
    var listName = kind === 'student' ? T('قائمة الطلاب', 'Students list') : T('قائمة المعلمين', 'Teachers list');
    confirmSheet(T('حذف الاسم؟', 'Delete this name?'),
      T('سيُحذف "' + name + '" من ' + listName + ' في الجدول. التقارير المحفوظة لن تتأثر.',
        '"' + name + '" will be removed from the ' + who + ' list in the sheet. Saved reports are not touched.'),
      T('حذف', 'Delete'), T('إلغاء', 'Cancel'),
      function () {
        /* a name is removed with one confirm: the signed-in staff password covers it */
        doDeleteName(kind, name, rolePass());
      }, { password: false });
  }

  function doDeleteName(kind, name, pass) {
    bridgeDeleteName(kind, name, pass)
      .then(function () {
        toast(T('اتشال الاسم ✅', 'Name deleted ✅'));
        closeDropdownIfOpen();
        loadAll();
        renderCard();
      })
      .catch(function (err) {
        deleteError(err, T('ماتشالش، الاسم بعد موجود', 'Did not delete, the name is still there'));
      });
  }

  function closeDropdownIfOpen() {
    try { if (openDD) closeDropdown(openDD); } catch (e) {}
  }

  function confirmSheet(title, message, yesLabel, noLabel, onYes, opts) {
    opts = opts || {};
    var ov = document.getElementById('wasl-confirm');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'wasl-confirm';
      ov.innerHTML = '<div id="wasl-confirm-card" role="dialog" aria-modal="true">'
        + '<h3 id="wasl-confirm-title"></h3><p id="wasl-confirm-msg"></p>'
        + '<input type="password" id="wasl-confirm-pass" autocomplete="off" '
        + 'style="width:100%;margin:0 0 12px;padding:11px 12px;border-radius:12px;border:1px solid #e2d6bd;'
        + 'font-family:inherit;font-size:16px">'
        + '<div class="wasl-row" style="display:flex;gap:8px">'
        + '<button type="button" class="wasl-btn" id="wasl-confirm-no" style="flex:1"></button>'
        + '<button type="button" class="wasl-btn primary" id="wasl-confirm-yes" style="flex:1;background:#c0392b;border-color:#c0392b"></button>'
        + '</div></div>';
      document.body.appendChild(ov);
    }
    document.getElementById('wasl-confirm-title').textContent = title;
    document.getElementById('wasl-confirm-msg').textContent = message;
    document.getElementById('wasl-confirm-yes').textContent = yesLabel;
    document.getElementById('wasl-confirm-no').textContent = noLabel;
    var pass = document.getElementById('wasl-confirm-pass');
    pass.value = '';
    pass.placeholder = T('كلمة سر الحذف', 'Delete password');
    pass.style.display = opts.password ? 'block' : 'none';
    ov.classList.add('open');
    if (opts.password) setTimeout(function () { try { pass.focus(); } catch (e) {} }, 60);
    document.getElementById('wasl-confirm-no').onclick = function () { ov.classList.remove('open'); };
    ov.onclick = function (e) { if (e.target === ov) ov.classList.remove('open'); };
    document.getElementById('wasl-confirm-yes').onclick = function () {
      var typed = pass.value;
      ov.classList.remove('open');
      onYes(typed);
    };
  }

  function deleteError(err, fallback) {
    var m = err && err.message;
    if (m === 'no-password') {
      toast(T('حدّد كلمة سر الحذف في تبويب Settings في الجدول أولًا',
              'Set the delete password in the sheet\'s Settings tab first'));
    } else if (m === 'wrong-password') {
      toast(T('كلمة السر غير صحيحة، لم يتم الحذف', 'Wrong password. Nothing was deleted.'));
    } else if (m === 'needs-delete-password') {
      toast(T('حذف التقارير محتاج كلمة سر الحذف المنفصلة', 'Deleting a report needs the separate delete password'));
    } else if (m === 'needs-update' || (m && String(m).indexOf('missing kind') > -1)) {
      toast(T('الربط في الجدول ما زال بالنسخة القديمة', 'The sheet bridge needs its one-time update'));
    } else {
      toast(fallback || T('لم يتم، حاول مرة أخرى', 'Did not work, try again'));
    }
  }

  function bridgeDeleteName(kind, name, pass) {
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'deleteName', kind: kind, name: name, pass: pass, role: ROLE.role })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        return j;
      });
  }

  var lastAdjustAt = 0;

  /* The list is part of the page, in normal flow directly under the field: the
     browser lays it out below the input, so it cannot end up above the field or
     drift away from it when the page scrolls or the keyboard opens. There is no
     positioning code and no above/below decision anywhere. */
  var lastAdjustAt = 0;

  function ensureVisible(dd) {
    var vv = window.visualViewport;
    var visBottom = vv ? vv.offsetTop + vv.height
                       : (window.innerHeight || document.documentElement.clientHeight);
    var r = dd.panel.getBoundingClientRect();
    var over = r.bottom - visBottom + 12;
    if (over > 0) {
      lastAdjustAt = Date.now();
      try { window.scrollBy(0, over); } catch (e) {}
    }
  }

  function pick(dd, name) {
    if (name === null || name === undefined) return;
    dd.input.value = name;
    try {
      dd.input.dispatchEvent(new Event('input', { bubbles: true }));
      dd.input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) {}
    if (dd.onPick) { try { dd.onPick(name); } catch (e) {} }
    closeDropdown(dd);
    dd.input.blur();
  }

  function onKey(dd, e) {
    var k = e.key;
    if (k === 'Escape' || k === 'Tab') { closeDropdown(dd); return; }
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      if (openDD !== dd) openFor(dd);
      if (!dd.items.length) return;
      dd.idx = k === 'ArrowDown'
        ? (dd.idx + 1) % dd.items.length
        : (dd.idx <= 0 ? dd.items.length - 1 : dd.idx - 1);
      for (var i = 0; i < dd.items.length; i++) {
        dd.items[i].classList.toggle('active', i === dd.idx);
      }
      var it = dd.items[dd.idx];
      if (it && it.scrollIntoView) it.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (k === 'Enter' && openDD === dd && dd.idx >= 0 && dd.items[dd.idx]) {
      e.preventDefault();
      pick(dd, dd.items[dd.idx].getAttribute('data-name'));
    }
  }

  /* ---------------- month + year dropdowns (monthly report) ---------------- */
  var MONTHS = {
    en: ['January', 'February', 'March', 'April', 'May', 'June',
         'July', 'August', 'September', 'October', 'November', 'December'],
    ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
         'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
  };

  function monthNames() { return isAr() ? MONTHS.ar : MONTHS.en; }

  function yearList() {
    var now = new Date().getFullYear();
    var out = [];
    for (var y = now - 4; y <= now + 2; y++) out.push(String(y));
    return out;
  }

  function attachSelect(input, list, onPick, extraClass, maxH) {
    var dd = ensureDropdown('select', input);
    dd.list = list.slice();
    dd.onPick = onPick || null;
    dd.noFilter = true;
    dd.kind = /teacher/.test(String(input.id || '')) ? 'teacher'
            : (/student/.test(String(input.id || '')) ? 'student' : '');
    dd.maxH = maxH || 240;
    dd.panel.style.maxHeight = dd.maxH + 'px';
    if (extraClass) dd.wrap.classList.add(extraClass);
    return dd;
  }

  function setupMonthYear() {
    var m = document.getElementById('report-month');
    if (!m || m.__waslMY) return;
    m.__waslMY = true;
    m.setAttribute('readonly', 'readonly');

    var md = attachSelect(m, monthNames(), function (name) {
      var i = MONTHS.ar.indexOf(name);
      if (i < 0) i = MONTHS.en.indexOf(name);
      m.__monthIdx = i >= 0 ? i : null;
    }, 'wasl-dd-month', 300);

    var row = document.createElement('div');
    row.className = 'wasl-my-row';
    if (md.wrap.parentNode) {
      md.wrap.parentNode.insertBefore(row, md.wrap);
      row.appendChild(md.wrap);
    }

    var y = document.createElement('input');
    y.type = 'text';
    y.id = 'report-year';
    y.className = 'w-full p-2 rounded-xl input-box text-sm font-medium';
    y.setAttribute('readonly', 'readonly');
    y.setAttribute('autocomplete', 'off');
    row.appendChild(y);

    attachSelect(y, yearList(), null, 'wasl-dd-year', 220);
    y.value = String(new Date().getFullYear());
    y.__waslMY = true;

    syncMonthLang();
    window.addEventListener('load', syncMonthLang);
    setTimeout(syncMonthLang, 600);
  }

  function syncMonthLang() {
    var m = document.getElementById('report-month');
    if (m) {
      if (m.__waslDD) m.__waslDD.list = monthNames();
      if (m.__monthIdx !== null && m.__monthIdx !== undefined) {
        m.value = monthNames()[m.__monthIdx];
      }
      m.setAttribute('placeholder', T('الشهر', 'Month'));
    }
    var y = document.getElementById('report-year');
    if (y) y.setAttribute('placeholder', T('السنة', 'Year'));
  }

  function watchLanguage() {
    var btn = document.getElementById('lang-btn');
    if (!btn || btn.__waslLang) return;
    btn.__waslLang = true;
    btn.addEventListener('click', function () {
      setTimeout(syncMonthLang, 0);
      setTimeout(function () { if (openDD) { renderList(openDD); ensureVisible(openDD); } }, 0);
    });
  }

  document.addEventListener('click', function (e) {
    if (!openDD) return;
    // Right after the page moved the field into view, the click that arrived is that same tap.
    if (Date.now() - lastAdjustAt < 400) return;
    var t = e.target;
    if (openDD.wrap.contains(t) || openDD.panel.contains(t)) return;
    closeDropdown(openDD);
  }, true);

  /* ---------------- writing ---------------- */
  function add(kind, name) {
    name = String(name || '').trim().replace(/\s+/g, ' ');
    if (!name) return Promise.reject(new Error('empty'));
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'add', kind: kind, name: name, pass: gearPass || rolePass(), role: ROLE.role })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        if (j.duplicate) throw new Error('duplicate-name');
        return j;
      });
  }

  function sheetUrl() {
    return CFG.SHEET_ID ? 'https://docs.google.com/spreadsheets/d/' + CFG.SHEET_ID + '/edit' : '';
  }

  /* ---------------- styles ---------------- */
  function injectStyle() {
    if (document.getElementById('wasl-style')) return;
    var css = ''
      + '.wasl-gear-float{position:fixed;top:14px;inset-inline-start:14px;width:42px;height:42px;'
      + 'border-radius:50%;background:#fff;border:1.5px solid #b4975a;color:#8e733f;display:flex;'
      + 'align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(142,115,63,.22);'
      + 'z-index:70;cursor:pointer;padding:0}'
      + '.wasl-gear-float svg{width:21px;height:21px;display:block}'
      + '#wasl-overlay{position:fixed;inset:0;background:rgba(61,44,29,.45);display:none;'
      + 'align-items:center;justify-content:center;padding:18px;z-index:80}'
      + '#wasl-overlay.open{display:flex}'
      + '#wasl-card{background:#fff;border-radius:22px;width:100%;max-width:400px;padding:20px 18px 14px;'
      + 'box-shadow:0 22px 50px rgba(61,44,29,.32);font-family:Tajawal,Inter,sans-serif;color:#3d2c1d;'
      + 'max-height:88vh;overflow:auto}'
      + '#wasl-card h3{margin:0 0 2px;font-size:17px;font-weight:800;text-align:center}'
      + '#wasl-card p.wasl-sub{margin:0 0 16px;font-size:12px;color:#8e733f;text-align:center;font-weight:500}'
      + '.wasl-row{display:flex;gap:8px;margin-bottom:6px}'
      + '.wasl-row input{flex:1;min-width:0;padding:10px 12px;border-radius:12px;border:1px solid #e2d6bd;'
      + 'font-family:inherit;font-size:14px;background:#fcfaf7;color:#3d2c1d}'
      + '.wasl-row input:focus{outline:none;border-color:#b4975a}'
      + '.wasl-btn{border:none;border-radius:12px;padding:10px 16px;font-family:inherit;font-size:14px;'
      + 'font-weight:700;cursor:pointer;white-space:nowrap}'
      + '.wasl-btn.primary{background:linear-gradient(135deg,#b4975a 0%,#8e733f 100%);color:#fff}'
      + '.wasl-btn:disabled{opacity:.6}'
      + '.wasl-label{font-size:12px;font-weight:700;color:#8e733f;margin:10px 0 5px}'
      + '.wasl-sep{height:1px;background:#f0e7d6;margin:14px 0 0}'
      + '.wasl-note{font-size:11.5px;color:#8e733f;text-align:center;margin:12px 0 0;line-height:1.7}'
      + '.wasl-note a{color:#8e733f;font-weight:700}'
      + '.wasl-close{width:100%;margin-top:10px;background:none;border:none;color:#8e733f;font-family:inherit;'
      + 'font-size:13px;font-weight:700;cursor:pointer;padding:8px}'
      /* --- name dropdown (chevron + panel under the field) --- */
      + '.wasl-dd{position:relative;display:block}'
      + '.wasl-dd > input{padding-right:2.2rem !important}'
      + '.wasl-dd-btn{position:absolute;top:50%;right:5px;transform:translateY(-50%);width:26px;height:26px;'
      + 'display:flex;align-items:center;justify-content:center;border:none;background:none;padding:0;'
      + 'color:#8e733f;cursor:pointer;border-radius:8px;z-index:2}'
      + '.wasl-dd-btn svg{width:18px;height:18px;display:block;transition:transform .18s}'
      + '.wasl-dd.open .wasl-dd-btn svg{transform:rotate(180deg)}'
      + '.wasl-dd-panel{display:none;position:relative;z-index:5;background:#fff;border:1px solid #e2d6bd;'
      + 'border-radius:14px;box-shadow:0 8px 18px rgba(61,44,29,.14);padding:5px;margin-top:6px;max-height:240px;'
      + 'overflow-y:auto;-webkit-overflow-scrolling:touch;font-family:Tajawal,Inter,sans-serif;color:#3d2c1d}'
      + '.wasl-dd-panel.open{display:block}'
      + '.wasl-dd-item{display:block;width:100%;text-align:start;padding:10px 12px;border:none;background:none;'
      + 'border-radius:10px;font-family:inherit;font-size:14px;font-weight:500;color:#3d2c1d;cursor:pointer}'
      + '.wasl-dd-item:hover,.wasl-dd-item.active{background:#f4ecdc}'
      + '.wasl-dd-empty{padding:12px;font-size:12.5px;color:#8e733f;line-height:1.7;text-align:start}'
      + '.wasl-dd-row{display:flex;align-items:center;gap:6px}'
      + '.wasl-dd-row .wasl-dd-item{flex:1 1 auto;min-width:0}'
      + '.wasl-dd-del{flex:0 0 auto;border:1px solid #edc9c0;background:#fdf1ee;color:#b0453a;border-radius:9px;'
      + 'width:30px;height:30px;line-height:1;font-size:13px;font-weight:800;cursor:pointer;padding:0}'
      + '.wasl-names{margin:6px 0 0;display:flex;flex-direction:column;gap:6px}'
      + '.wasl-name-row{display:flex;align-items:center;gap:6px;background:#fcfaf7;border:1px solid #efe4cf;'
      + 'border-radius:10px;padding:6px 8px;font-size:13px;font-weight:600;color:#3d2c1d}'
      + '.wasl-name-row span{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + '#wasl-confirm{position:fixed;inset:0;background:rgba(61,44,29,.45);display:none;align-items:center;'
      + 'justify-content:center;padding:16px;z-index:95}'
      + '#wasl-confirm.open{display:flex}'
      + '#wasl-confirm-card{background:#fff;border-radius:20px;width:100%;max-width:360px;padding:18px 16px 14px;'
      + 'font-family:Tajawal,Inter,sans-serif;color:#3d2c1d;box-shadow:0 22px 50px rgba(61,44,29,.32)}'
      + '#wasl-confirm-card h3{margin:0 0 6px;font-size:16px;font-weight:800}'
      + '#wasl-confirm-card p{margin:0 0 14px;font-size:13.5px;line-height:1.7;color:#6b5946}'
      + '.wasl-dd > input[readonly]{cursor:pointer}'
      + '.wasl-my-row{display:flex;gap:8px;align-items:stretch}'
      + '.wasl-my-row > .wasl-dd{flex:1 1 auto;min-width:0}'
      + '.wasl-my-row > .wasl-dd.wasl-dd-year{flex:0 0 108px}'
      /* --- iPhone zooms the whole page when a field smaller than 16px gets focus.
             Keep every field at 16px on phone and tablet widths so it never zooms. --- */
      /* --- saved reports: top bar, filters, list, report card --- */
      + '.wasl-end-actions{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}'
      + '.wasl-end-row{display:flex;gap:8px}'
      + '.wasl-end-row .wasl-saved-btn{flex:1 1 0}'
      + '.wasl-saved-btn.plain{background:#f7f2e8;border-color:#e2d6bd;color:#3d2c1d}'
      + '.wasl-saved-bar{display:flex;gap:8px;margin:0 0 12px}'
      + '.wasl-saved-top{display:flex;width:100%;margin:0 0 10px}'
      + '.wasl-saved-btn{flex:1 1 0;display:flex;align-items:center;justify-content:center;gap:6px;'
      + 'padding:11px 10px;border-radius:14px;border:1.5px solid #b4975a;background:#fff;color:#8e733f;'
      + 'font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;line-height:1.2}'
      + '.wasl-saved-btn.primary{background:linear-gradient(135deg,#b4975a 0%,#8e733f 100%);color:#fff;border-color:#8e733f}'
      + '.wasl-saved-btn:disabled{opacity:.6}'
      + '#wasl-reports-overlay{position:fixed;inset:0;background:rgba(61,44,29,.45);display:none;'
      + 'align-items:center;justify-content:center;padding:14px;z-index:85}'
      + '#wasl-reports-overlay.open{display:flex}'
      + '#wasl-reports-card{background:#fff;border-radius:22px;width:100%;max-width:440px;max-height:88vh;'
      + 'display:flex;flex-direction:column;box-shadow:0 22px 50px rgba(61,44,29,.32);'
      + 'font-family:Tajawal,Inter,sans-serif;color:#3d2c1d;overflow:hidden}'
      + '.wr-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 6px}'
      + '.wr-head h3{margin:0;font-size:16px;font-weight:800}'
      + '.wr-x{border:none;background:none;font-size:19px;line-height:1;color:#8e733f;cursor:pointer;padding:4px 8px}'
      + '.wr-filters{padding:0 16px 10px;display:grid;grid-template-columns:1fr 1fr;gap:8px}'
      + '.wr-names{grid-column:1 / -1;display:grid;grid-template-columns:1fr 1fr;gap:8px}'
      + '.wr-filters .wr-date{grid-column:1 / -1}'
      + '.wr-dates{grid-column:1 / -1;display:grid;grid-template-columns:1.1fr 1.3fr 1fr;gap:8px}'
      + '.wr-dates select{width:100%;padding:10px 8px;border-radius:12px;border:1px solid #e2d6bd;'
      + 'background:#fff;font-family:inherit;font-size:16px;color:#3d2c1d;appearance:auto}'
      + '.wr-filters input{width:100%;padding:10px 12px;border-radius:12px;border:1px solid #e2d6bd;'
      + 'font-family:inherit;font-size:16px;background:#fcfaf7;color:#3d2c1d;box-sizing:border-box}'
      + '.wr-filters .wasl-dd{min-width:0}'
      + '.wr-body{flex:1 1 auto;overflow-y:auto;padding:0 16px 16px}'
      + '.wr-item{display:flex;flex-wrap:wrap;align-items:center;gap:4px;background:#fff;border:1px solid #efe4cf;'
      + 'border-radius:14px;padding:6px 8px 8px 12px;margin-bottom:8px}'
      + '.wr-item-main{flex:1 1 100%;min-width:0;text-align:start;border:none;background:none;padding:6px 0 2px;'
      + 'font-family:inherit;cursor:pointer}'
      + '.wr-item-acts{flex:1 1 100%;display:flex;justify-content:flex-end;gap:6px}'
      + '.wr-item-act{flex:0 0 auto;border:1px solid #e2d6bd;background:#f7f2e8;border-radius:11px;'
      + 'padding:7px 11px;font-size:15px;line-height:1;cursor:pointer}'
      + '.wr-item-act:disabled{opacity:.55}'
      + '.wasl-share-menu{position:fixed;z-index:96;background:#fffdf8;border:1px solid #e2d6bd;border-radius:14px;'
      + 'box-shadow:0 14px 30px rgba(61,44,29,.22);padding:6px;display:flex;flex-direction:column;gap:4px;min-width:170px}'
      + '.wasl-share-menu button{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;'
      + 'border-radius:10px;padding:10px 12px;font-family:inherit;font-size:13px;font-weight:700;color:#3d2c1d;'
      + 'text-align:inherit;cursor:pointer}'
      + '.wasl-share-menu button:active{background:#f7f2e8}'
      + '.wasl-share-menu .wasl-share-back{color:#8e733f;font-weight:600}'
      + '.wasl-share-mask{position:fixed;inset:0;z-index:95;background:rgba(61,44,29,.06)}'
      + '.wr-item-del{border-color:#edc9c0;background:#fdf1ee}'
      + '.wr-item:active{background:#faf5ea}'
      + '.wr-item-top{display:flex;justify-content:space-between;gap:8px;font-size:14px;font-weight:800;color:#3d2c1d;min-width:0}'
      + '.wr-item-top span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + '.wr-item-top .wr-date{font-weight:700;color:#8e733f;font-size:12.5px;white-space:nowrap}'
      + '.wr-item-sub{font-size:12px;color:#8e733f;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + 'body.wasl-student{justify-content:flex-start !important}'
      + 'body.wasl-student #wasl-saved-section{margin-top:14px}'
      + '.wr-msg{font-size:13px;color:#8e733f;line-height:1.9;text-align:center;padding:18px 4px}'
      + '.wr-count{font-size:12px;font-weight:700;color:#8e733f;margin:0 0 8px;text-align:end}'
      + '#wasl-saved-section{width:100%;box-sizing:border-box;margin:14px 0 0;background:#fcfaf7;border:1px solid #efe4cf;border-radius:18px;padding:14px 14px 6px;font-family:Tajawal,Inter,sans-serif;color:#3d2c1d}'
      + '#wasl-saved-page{display:none;width:100%;box-sizing:border-box;font-family:Tajawal,Inter,sans-serif;color:#3d2c1d}'
      + 'body.wasl-saved-view #wasl-saved-page{display:block}'
      + 'body.wasl-saved-view .page-container{display:none !important}'
      + '#wasl-saved-page .wasl-sv-badge{background:#fdf8ee;border:1px solid #f2e6cd;border-radius:16px;padding:8px;text-align:center;margin:0 0 10px}'
      + '#wasl-saved-page .wasl-sv-badge span{font-size:11px;font-weight:800;color:#8e733f;letter-spacing:.08em;text-transform:uppercase}'
      + '#wasl-saved-page #wasl-saved-section{margin:0;background:#fff;border:1px solid #efe4cf;border-radius:18px;padding:12px 12px 8px}'
      + '#wasl-saved-page .wasl-sv-nav{display:flex;gap:8px;margin:12px 0 0}'
      + '#wasl-saved-page .wasl-sv-btn{flex:1 1 0;display:flex;align-items:center;justify-content:center;gap:6px;padding:11px 10px;border-radius:14px;border:1.5px solid #e2d6bd;background:#f7f2e8;color:#3d2c1d;font-family:inherit;font-size:13px;font-weight:800;text-decoration:none;cursor:pointer}'
      + '.wr-inline-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px}'
      + '.wr-inline-head h3{margin:0;font-size:16px;font-weight:800}'
      + '.wr-filter-btn{border:1.5px solid #b4975a;background:#fff;color:#8e733f;border-radius:999px;'
      + 'padding:7px 14px;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer}'
      + '.wr-filter-btn.on{background:linear-gradient(135deg,#b4975a 0%,#8e733f 100%);color:#fff;border-color:#8e733f}'
      + '#wr-filters{display:none;padding:0 0 10px}'
      + '#wr-filters.open{display:grid}'
      + '#wasl-saved-section .wr-body{padding:0}'
      + '.wr-admin{display:none;gap:8px;padding:0 0 10px}'
      + '#wr-filters.open ~ .wr-admin{display:flex}'
      + '.wr-admin-btn{flex:1 1 0;border:1.5px solid #e2d6bd;background:#f7f2e8;color:#8e733f;border-radius:12px;'
      + 'padding:9px 8px;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer}'
      + '.wr-pick-g{margin:0 0 10px}'
      + '.wr-pick-h{font-size:12.5px;font-weight:800;color:#8e733f;margin:0 0 6px}'
      + '.wr-pick-r{display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid #efe4cf;'
      + 'border-radius:11px;margin-bottom:6px;background:#fff;font-size:13px;font-weight:700;color:#3d2c1d}'
      + '.wr-pick-r input{width:18px;height:18px;accent-color:#8e733f;flex:0 0 auto}'
      + '.wr-ms{margin:0 0 10px;background:#fff;border:1px solid #efe4cf;border-radius:14px;padding:10px}'
      + '.wr-ms-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 6px}'
      + '.wr-ms-title{font-size:12.5px;font-weight:800;color:#8e733f}'
      + '.wr-ms-count{font-size:11.5px;font-weight:800;color:#8e733f;background:#f7f2e8;border:1px solid #e2d6bd;border-radius:999px;padding:2px 8px}'
      + '.wr-ms-toggle{width:100%;text-align:start;padding:10px 12px;border:1px solid #e2d6bd;border-radius:12px;background:#fcfaf7;color:#3d2c1d;font-family:inherit;font-size:13.5px;font-weight:700;cursor:pointer}'
      + '.wr-ms-panel{display:none;margin:8px 0 0;border:1px solid #efe4cf;border-radius:12px;padding:8px;background:#fff}'
      + '.wr-ms.open .wr-ms-panel{display:block}'
      + '.wr-ms-search{width:100%;padding:9px 11px;border:1px solid #e2d6bd;border-radius:11px;font-family:inherit;font-size:16px;margin:0 0 8px;box-sizing:border-box;background:#fcfaf7;color:#3d2c1d}'
      + '.wr-ms-list{max-height:190px;overflow-y:auto}'
      + '.wr-ms-item{display:flex;align-items:center;gap:8px;width:100%;text-align:start;padding:8px 10px;border:1px solid transparent;border-radius:10px;background:none;font-family:inherit;font-size:13px;font-weight:700;color:#3d2c1d;cursor:pointer}'
      + '.wr-ms-item.on{background:#f6efe0;border-color:#e2d6bd}'
      + '.wr-ms-tick{width:16px;flex:0 0 auto;color:#8e733f;font-weight:800}'
      + '.wr-ms-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}'
      + '.wr-ms-chip{display:inline-flex;align-items:center;gap:6px;background:#f7f2e8;border:1px solid #e2d6bd;border-radius:999px;padding:4px 6px 4px 10px;font-size:12px;font-weight:800;color:#3d2c1d}'
      + '.wr-ms-chip button{border:none;background:#e9dcc4;border-radius:999px;width:18px;height:18px;line-height:1;font-size:11px;color:#3d2c1d;cursor:pointer}'
      + '#wasl-saved-section.wr-multi-on .wr-inline-head,#wasl-saved-section.wr-multi-on #wr-filters,#wasl-saved-section.wr-multi-on .wr-admin{display:none !important}'
      + '.wr-meta{font-size:12.5px;color:#8e733f;margin:0 0 8px;font-weight:700}'
      + '.wr-text{white-space:pre-wrap;font-family:inherit;font-size:13.5px;line-height:1.8;background:#fcfaf7;'
      + 'border:1px solid #efe4cf;border-radius:14px;padding:12px;margin:0 0 10px;max-height:46vh;overflow:auto}'
      /* the saved page scrolls as a whole, so the report shows in full there:
         no inner scroll box, no cut last line under the buttons */
      + '#wasl-saved-page .wr-text{max-height:none;overflow:visible}'
      + '#wasl-saved-page .wr-actions{margin:0 0 2px}'
      + 'body.wasl-deeplink .page-container,html.wasl-deeplink .page-container{display:none !important}'
      + 'body.wasl-deeplink #wasl-saved-page,html.wasl-deeplink #wasl-saved-page{visibility:hidden}'
      + 'body.wasl-deeplink #wr-loading,html.wasl-deeplink #wr-loading{display:none !important}'
      + '.wr-loading{display:flex;align-items:center;justify-content:center;gap:8px;font-size:13px;'
      + 'color:#8e733f;font-weight:700;padding:18px 4px}'
      + '.wr-loading i{width:14px;height:14px;border-radius:50%;border:2px solid #e2d6bd;'
      + 'border-top-color:#8e733f;animation:wr-spin .7s linear infinite;display:inline-block}'
      + '@keyframes wr-spin{to{transform:rotate(360deg)}}'
      + 'textarea.wr-edit{width:100%;min-height:200px;font-family:inherit;font-size:16px;line-height:1.7;'
      + 'border:1px solid #e2d6bd;border-radius:14px;padding:12px;box-sizing:border-box;background:#fff;'
      + 'color:#3d2c1d;margin-bottom:10px}'
      + '.wr-actions{display:flex;gap:8px;flex-wrap:wrap}'
      + '.wr-btn{flex:1 1 90px;padding:11px 12px;border-radius:12px;border:1.5px solid #b4975a;background:#fff;'
      + 'color:#8e733f;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer}'
      + '.wr-btn.primary{background:linear-gradient(135deg,#b4975a 0%,#8e733f 100%);color:#fff;border-color:#8e733f}'
      + '.wr-btn.plain{border-color:#e2d6bd;color:#3d2c1d;background:#f7f2e8}'
      + '.wr-btn:disabled{opacity:.6}'
      + '.wr-btn.danger{background:#c0392b;border-color:#c0392b;color:#fff}'
      /* --- wide screens: use the width instead of a narrow phone column --- */
      + '@media (min-width:1024px){'
      + '.max-w-xl{max-width:56rem !important}'
      + '.app-shell{max-width:56rem !important}'
      + '#subjects-checkboxes{grid-template-columns:repeat(3,minmax(0,1fr)) !important}'
      + '#wasl-reports-card{max-width:600px}'
      + '.wr-filters{grid-template-columns:1fr 1fr 1fr}'
      + '.wr-filters .wr-date{grid-column:auto}'
      + '}'
      + '@media (max-width:820px){'
      + 'input.input-box,textarea.input-box,.wasl-dd > input,.wasl-row input{'
      + 'font-size:16px !important;line-height:1.45}'
      + '}';
    var st = document.createElement('style');
    st.id = 'wasl-style';
    st.textContent = css;
    document.head.appendChild(st);

    /* Layout rules live in their own sheet so a browser that rejects one of them
       cannot take the rest of the styling down with it. */
    if (!document.getElementById('wasl-layout')) {
      var lay = document.createElement('style');
      lay.id = 'wasl-layout';
      lay.textContent =
          '.app-shell{min-height:calc(100dvh - 24px) !important}'
        + '.app-inner{flex:1 1 auto}'
        + '#page-1,#page-2,#page-3,#page-4{flex:1 1 auto !important}'
        + '.page-container.active{flex:1 1 auto;display:flex;flex-direction:column}'
        + '#page-1 > *:last-child,#page-2 > *:last-child,#page-3 > *:last-child,#page-4 > *:last-child{margin-top:auto}'
        /* the page body spreads its own sections over the free height, so the free
           space never pools in one empty band above the page's action button */
        + '.page-scroll{flex:1 1 auto !important;display:flex !important;flex-direction:column !important}'
        /* pages with three or more sections spread them over the free height, so
           the space never pools in one empty band above the action button */
        + '.page-scroll.wasl-spread{justify-content:space-between !important;row-gap:12px !important}'
        + '.page-scroll.wasl-spread > *{margin-top:0 !important}'
        + '.page-scroll.wasl-spread > *:last-child{margin-top:0 !important}'
        /* a block that holds the subjects grid grows instead of leaving a gap */
        + '.wasl-grow{flex:1 1 auto !important;display:flex !important;flex-direction:column !important}'
        + '.wasl-grow #subjects-checkboxes{flex:1 1 auto !important;grid-auto-rows:1fr !important}'
        /* a block of subject cards grows its cards and their text boxes */
        + '.wasl-grow-cards{flex:1 1 auto !important;display:flex !important;flex-direction:column !important;row-gap:10px !important}'
        + '.wasl-grow-cards > div{flex:1 1 auto !important;display:flex !important;flex-direction:column !important;'
        + 'min-height:120px !important;margin-top:0 !important}'
        + '.wasl-grow-cards > div textarea{flex:1 1 auto !important;min-height:60px !important}';
      document.head.appendChild(lay);
    }
  }

  /* ---------------- dialog ---------------- */
  var gearPass = null; // the password typed to open Settings, kept in memory only
  var GEAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
    + 'stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/>'
    + '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 '
    + '1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 '
    + '1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 '
    + '1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 '
    + '1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 '
    + '19.4 9c.14.5.53.9 1.04 1.05H21a2 2 0 1 1 0 4h-.09c-.51.15-.9.55-1.04 1.05z"/></svg>';

  function buildDialog() {
    if (document.getElementById('wasl-overlay')) return;

    var gear = document.getElementById('wasl-gear');
    if (!gear) {
      gear = document.createElement('button');
      gear.id = 'wasl-gear';
      gear.type = 'button';
      gear.className = 'wasl-gear-float';
      gear.setAttribute('aria-label', T('أسماء المعلمين والطلاب', 'Teachers and students'));
      gear.innerHTML = GEAR_SVG;
      document.body.appendChild(gear);
    }
    gear.style.display = canManageNames() ? '' : 'none';

    var overlay = document.createElement('div');
    overlay.id = 'wasl-overlay';
    overlay.innerHTML = '<div id="wasl-card" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(overlay);

    gear.addEventListener('click', openDialog);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeDialog(); });
    renderCard();
  }

  function renderCard() {
    var card = document.getElementById('wasl-card');
    if (!card) return;
    builtLang = isAr() ? 'ar' : 'en';
    card.innerHTML = ''
      + '<h3>' + T('أسماء المعلمين والطلاب', 'Teachers &amp; Students') + '</h3>'
      + '<p class="wasl-sub">' + T('مربوطة بجدول Google', 'Connected to your Google Sheet') + '</p>'
      + '<p class="wasl-label">' + T('إضافة معلم/ة', 'Add a teacher') + '</p>'
      + '<div class="wasl-row">'
      + '<input type="text" id="wasl-add-teacher" autocomplete="off" placeholder="'
      + T('اسم المعلم/ة', "Teacher's name") + '">'
      + '<button type="button" class="wasl-btn primary" data-wasl-add="teacher">'
      + T('إضافة', 'Add') + '</button>'
      + '</div>'
      + '<div class="wasl-names" id="wasl-names-teacher"></div>'
      + '<div class="wasl-sep"></div>'
      + '<p class="wasl-label">' + T('إضافة طالب/ة', 'Add a student') + '</p>'
      + '<div class="wasl-row">'
      + '<input type="text" id="wasl-add-student" autocomplete="off" placeholder="'
      + T('اسم الطالب/ة', "Student's name") + '">'
      + '<button type="button" class="wasl-btn primary" data-wasl-add="student">'
      + T('إضافة', 'Add') + '</button>'
      + '</div>'
      + '<div class="wasl-names" id="wasl-names-student"></div>'
      + '<p class="wasl-note" id="wasl-note"></p>'
      + '<button type="button" class="wasl-close" id="wasl-close">' + T('إغلاق', 'Close') + '</button>';

    document.getElementById('wasl-close').addEventListener('click', closeDialog);

    var btns = card.querySelectorAll('[data-wasl-add]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        submitAdd(this.getAttribute('data-wasl-add'), this);
      });
    }
    var inputs = card.querySelectorAll('.wasl-row input');
    for (var j = 0; j < inputs.length; j++) {
      inputs[j].addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var btn = this.parentNode.querySelector('[data-wasl-add]');
          submitAdd(btn.getAttribute('data-wasl-add'), btn);
        }
      });
    }
    setNote();
    fillNameLists();
    if (typeof loadAll === 'function') loadAll().then(fillNameLists);
  }

  /* The panel only adds names. The name rows (and their X delete buttons) live in the
     dropdowns outside Settings, where a delete asks for the password first. */
  function fillNameLists() {
    ['teacher', 'student'].forEach(function (kind) {
      var host = document.getElementById('wasl-names-' + kind);
      if (!host) return;
      var n = (state[kind] || []).length;
      var label = kind === 'student' ? T('قائمة الطلاب', 'Students list') : T('قائمة المعلمين', 'Teachers list');
      var counted = isAr()
        ? (n === 1 ? 'اسم واحد' : n + ' أسماء')
        : (n + (n === 1 ? ' name' : ' names'));
      host.innerHTML = '<p class="wasl-note">' + (n
        ? label + ': ' + counted
        : T('لا يوجد أسماء في القائمة بعد.', 'No names on the list yet.')) + '</p>';
    });
  }

  function setNote() {
    var note = document.getElementById('wasl-note');
    if (!note) return;
    var link = sheetUrl();
    if (CFG.SCRIPT_URL) {
      note.innerHTML = T('أي اسم تضيفه هنا يُكتب في الجدول فورًا.',
        'Anything you add here is written into the sheet.');
    } else if (link) {
      note.innerHTML = T(
        'القوائم لم تُوصل بالجدول بعد. بمجرد انتهاء خطوة الربط ستظهر الأسماء هنا وحدها. '
        + 'إلى ذلك الحين <a href="' + link + '" target="_blank" rel="noopener">افتح الجدول</a> '
        + 'وأضف الأسماء في تبويب Teacher أو Student.',
        'The lists are not connected to the sheet yet. Once the one-time connection is finished the names '
        + 'show up here on their own. For now <a href="' + link + '" target="_blank" rel="noopener">open the sheet</a> '
        + 'and add names in the Teacher or Student tab.');
    } else {
      note.innerHTML = '';
    }
  }

  function bridgeCheckPass(pass) {
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    pass = String(pass === null || pass === undefined ? '' : pass).trim();
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'checkPass', pass: pass })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        return j;
      });
  }

  /* Settings opens only after the sheet confirms the password */
  function openDialog() {
    if (!canManageNames()) {
      toast(T('الإعدادات غير متاحة لهذا الدور', 'Settings is not available for this role'));
      return;
    }
    gearPass = gearPass || rolePass();
    if (gearPass) { openDialogNow(); return; }
    confirmSheet(T('فتح الإعدادات', 'Open Settings'),
      T('اكتب كلمة سر الحذف لكي تفتح الإعدادات.',
        'Enter the delete password to open Settings.'),
      T('فتح', 'Open'), T('إلغاء', 'Cancel'),
      function (pass) {
        if (!pass) { toast(T('كلمة السر مطلوبة', 'The password is needed')); return; }
        bridgeCheckPass(pass)
          .then(function () { gearPass = String(pass || '').trim(); openDialogNow(); })
          .catch(function (err) {
            deleteError(err, T('لم تُفتح الإعدادات، كلمة السر غير صحيحة', 'Settings stayed closed. Wrong password.'));
          });
      }, { password: true });
  }

  function openDialogNow() {
    var lang = isAr() ? 'ar' : 'en';
    if (lang !== builtLang) renderCard();
    document.getElementById('wasl-overlay').classList.add('open');
    loadAll();
  }

  function closeDialog() {
    var o = document.getElementById('wasl-overlay');
    if (o) o.classList.remove('open');
  }

  function submitAdd(kind, btn) {
    var input = document.getElementById('wasl-add-' + kind);
    var name = input ? input.value.trim() : '';
    if (!name) { toast(T('اكتب الاسم الأول', 'Type the name first')); return; }
    if (busy) return;
    busy = true;
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '...';

    add(kind, name)
      .then(function () {
        if (input) input.value = '';
        toast(T('تمت الإضافة ✅', 'Added ✅'));
        return load(kind);
      })
      .catch(function (err) {
        if (err && err.message === 'no-script') {
          toast(T('الإضافة من هنا غير مُفعّلة بعد', 'Adding from here is not on yet'));
          var link = sheetUrl();
          if (link) window.open(link, '_blank', 'noopener');
        } else if (err && err.message === 'duplicate-name') {
          toast(T('هذا الاسم موجود بالفعل. أضف ما يميّزه.', 'That name already exists. Add something to tell them apart.'));
        } else {
          toast(T('ماحصلتش الإضافة، جرّب مرة أخرى', 'Could not add, try again'));
        }
      })
      .then(function () {
        busy = false;
        btn.disabled = false;
        btn.textContent = label;
      });
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:#3d2c1d;'
      + 'color:#fff;padding:11px 18px;border-radius:14px;font-family:Tajawal,Inter,sans-serif;font-size:13px;'
      + 'font-weight:700;z-index:90;box-shadow:0 10px 24px rgba(61,44,29,.3);max-width:88vw;text-align:center';
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; }, 1800);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2400);
  }

  /* ================= saved reports (Daily / Monthly tabs in the sheet) ================= */
  var KIND = document.getElementById('report-target') ? 'monthly' : 'daily';
  var savedList = [];
  var findDone = 0;   /* how many searches have finished: the link opener waits for one */
  var savedItem = null;
  var findTimer = null;

  function T2(ar, en) { return T(ar, en); }

  function txt(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }

  function reportDate() {
    if (KIND === 'monthly') {
      var m = document.getElementById('report-month');
      var y = document.getElementById('report-year');
      var idx = m ? m.__monthIdx : null;
      var yr = y ? String(y.value || '').trim() : '';
      if (!m || !m.value || !yr || idx === null || idx === undefined) return '';
      return yr + '-' + ('0' + (idx + 1)).slice(-2);
    }
    return txt('report-date');
  }

  function buildSavedBar() {
    if (document.getElementById('wasl-end-actions')) return;
    var copyBtn = document.getElementById('btn-copy');
    if (!copyBtn || !copyBtn.parentNode) return;

    var box = document.createElement('div');
    box.id = 'wasl-end-actions';
    box.className = 'wasl-end-actions';
    box.innerHTML = '<button type="button" id="wasl-share-save" class="wasl-saved-btn primary">'
      + '<span class="wasl-saved-ico">📤</span><span class="wasl-share-save-txt"></span></button>';
    copyBtn.parentNode.insertBefore(box, copyBtn);
    if (ROLE.role === 'student') box.style.display = 'none';
    copyBtn.style.display = 'none';
    var pdfBtn = document.getElementById('btn-pdf');
    if (pdfBtn) pdfBtn.style.display = 'none';

    document.getElementById('wasl-share-save').addEventListener('click', function () { saveThen(this, 'share'); });

    var openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.id = 'wasl-saved-open';
    openBtn.className = 'wasl-saved-btn plain wasl-saved-top';
    openBtn.innerHTML = '<span class="wasl-saved-ico">📁</span><span class="wasl-open-txt"></span>';
    openBtn.addEventListener('click', openSaved);
    var label = document.getElementById('lbl-teacher');
    var host = label && label.parentNode ? label.parentNode : null;
    if (host) host.insertBefore(openBtn, host.firstChild);
    else if (copyBtn.parentNode) copyBtn.parentNode.insertBefore(openBtn, copyBtn);

    refreshSavedLabels();
  }

  function refreshSavedLabels() {
    var a = document.querySelector('#wasl-share-save .wasl-share-save-txt');
    if (a) a.textContent = T2('حفظ ومشاركة', 'Save & share');
    var c = document.querySelector('#wasl-saved-open .wasl-open-txt');
    if (c) c.textContent = T2('التقارير المحفوظة', 'Saved reports');
    var t = document.getElementById('wasl-sv-title');
    if (t) t.textContent = T2('التقارير المحفوظة', 'Saved reports');
    var bk = document.getElementById('wasl-sv-back');
    if (bk) bk.textContent = T2('⬅️ رجوع للتقرير', '⬅️ Back to the report');
    var hm = document.querySelector('#wasl-saved-page .wasl-sv-home');
    if (hm) hm.textContent = T2('⬅️ رجوع للقائمة', '⬅️ Back to list');
    var d = document.getElementById('wr-title');
    if (d) d.textContent = T2('التقارير المحفوظة', 'Saved reports');
  }

  function shareReport() {
    var text = typeof window.compileReportText === 'function' ? window.compileReportText() : '';
    if (!text) return;
    if (navigator.share) {
      navigator.share({ title: T2('تقرير وصل', 'Wasl report'), text: text })
        .catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (copyText(text)) toast(T2('تم النسخ ✅', 'Copied ✅'));
        });
      return;
    }
    if (copyText(text)) toast(T2('تم النسخ ✅', 'Copied ✅'));
  }

  /* ---------------- open a saved report back in the form ---------------- */
  var editingRow = 0;
  var editingKeys = null;

  function setVal(id, v) {
    var el = document.getElementById(id);
    if (el) el.value = v === null || v === undefined ? '' : String(v);
  }

  function afterColon(s) {
    var i = String(s).indexOf(':');
    return i > -1 ? String(s).slice(i + 1).trim() : '';
  }

  function subjectLists() {
    try { if (typeof allSubjects !== 'undefined' && allSubjects) return allSubjects; } catch (e) {}
    return null;
  }

  function canonSubject(label) {
    var name = String(label || '').replace(/^📖\s*/, '').replace(/:\s*$/, '').trim();
    var lists = subjectLists();
    if (!lists) return name;
    var en = lists.en || [], ar = lists.ar || [];
    var i = en.indexOf(name);
    if (i > -1) return en[i];
    i = ar.indexOf(name);
    if (i > -1) return en[i];
    return name;
  }

  function parseReport(text) {
    var lines = String(text || '').split(/\r?\n/);
    var out = { teacher: '', student: '', date: '', subjects: [], notes: {}, hw: '', links: '',
                note: '', plan: '', target: '', stars: [], badge: '' };
    var secs = [], cur = null, i, L;
    for (i = 0; i < lines.length; i++) {
      L = lines[i];
      if (/^👨‍🏫/.test(L)) { out.teacher = afterColon(L); continue; }
      if (/^👦/.test(L)) { out.student = afterColon(L); continue; }
      if (/^📅/.test(L)) { out.date = afterColon(L); continue; }
      if (/^📖/.test(L)) { cur = { type: 'subject', label: L, body: [] }; secs.push(cur); continue; }
      if (/^📝/.test(L)) { cur = { type: 'hw', label: L, body: [] }; secs.push(cur); continue; }
      if (/^🔗/.test(L)) { cur = { type: 'links', label: L, body: [] }; secs.push(cur); continue; }
      if (/^🌟/.test(L)) { cur = { type: 'note', label: L, body: [] }; secs.push(cur); continue; }
      if (/^🎯/.test(L)) { cur = { type: 'goal', label: L, body: [] }; secs.push(cur); continue; }
      if (/^(📄|🖼️|📚|📋)/.test(L)) { cur = null; continue; }
      if (/:\s*[★☆]/.test(L)) { out.stars.push(L); cur = null; continue; }
      if (/🏅/.test(L)) { out.badge = L; continue; }
      if (cur) cur.body.push(L);
    }
    for (i = 0; i < secs.length; i++) {
      var s = secs[i];
      var body = s.body.join('\n').replace(/^\s+|\s+$/g, '');
      if (s.type === 'subject') {
        var nm = canonSubject(s.label);
        if (!nm) continue;
        out.subjects.push(nm);
        out.notes[nm] = body;
      } else if (s.type === 'hw') {
        out.hw = body;
      } else if (s.type === 'links') {
        out.links = body;
      } else if (s.type === 'note') {
        out.note = body;
      } else if (s.type === 'goal') {
        var t = body.match(/(?:^|\n)\s*(?:•\s*)?(?:Target|الهدف)\s*:\s*([\s\S]*?)(?:\n\s*•\s*(?:Plan|الخطة)|$)/i);
        var p = body.match(/(?:^|\n)\s*(?:•\s*)?(?:Plan|الخطة)\s*:\s*([\s\S]*)$/i);
        if (t || p) {
          out.target = t ? t[1].trim() : '';
          out.plan = p ? p[1].trim() : '';
        } else {
          out.plan = body;
        }
      }
    }
    var ratings = [];
    for (i = 0; i < out.stars.length; i++) {
      var line = out.stars[i];
      var n = (line.match(/★/g) || []).length;
      if (/attendance|commitment|الحضور|الالتزام/i.test(line)) out.attendance = n;
      else if (/interaction|performance|التفاعل|الأداء/i.test(line)) out.performance = n;
      else ratings.push(n);
    }
    if (out.attendance === undefined && ratings.length) out.attendance = ratings.shift();
    if (out.performance === undefined && ratings.length) out.performance = ratings.shift();
    if (out.badge) {
      var b = afterColon(out.badge).replace(/🏅/g, '').trim();
      out.badge = (/^(no badge|بدون شارة|بدون)$/i.test(b)) ? '' : canonSubject(b);
    }
    return out;
  }

  function fillForm(item) {
    var p = parseReport(item.report);
    var ok = true;
    try {
      setVal('teacher-name', p.teacher || item.teacher);
      setVal('student-name', p.student || item.student);
      if (KIND === 'daily') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(item.date || '')) setVal('report-date', item.date);
        activeSubjects = p.subjects.slice();
        subjectNotes = {};
        p.subjects.forEach(function (s) { subjectNotes[s] = p.notes[s] || ''; });
        if (typeof renderCheckboxes === 'function') renderCheckboxes();
        if (typeof renderLessonReview === 'function') renderLessonReview();
        setVal('report-hw', p.hw);
        setVal('report-links', p.links);
        setVal('report-note', p.note);
        setVal('report-plan', p.plan);
      } else {
        var mm = /^(\d{4})-(\d{2})$/.exec(item.date || '');
        if (mm) {
          var idx = Number(mm[2]) - 1;
          var mi = document.getElementById('report-month');
          var yi = document.getElementById('report-year');
          if (mi) { mi.__monthIdx = idx; mi.value = monthNames()[idx] || ''; }
          if (yi) yi.value = mm[1];
        }
        activeAccomplishments = p.subjects.slice();
        accomplishmentNotes = {};
        p.subjects.forEach(function (s) { accomplishmentNotes[s] = p.notes[s] || ''; });
        if (typeof renderCheckboxes === 'function') renderCheckboxes();
        if (typeof renderAccomplishments === 'function') renderAccomplishments();
        setVal('report-target', p.target);
        setVal('report-plan', p.plan);
        setVal('report-note', p.note);
        attendanceRating = p.attendance || 0;
        performanceRating = p.performance || 0;
        selectedBadge = p.badge || '';
        if (typeof renderStarRow === 'function') {
          renderStarRow('attendance-stars', attendanceRating, 'attendance');
          renderStarRow('performance-stars', performanceRating, 'performance');
        }
        if (typeof renderBadgeSelector === 'function') renderBadgeSelector();
        if (typeof renderBadgePreview === 'function') renderBadgePreview();
      }
    } catch (e) { ok = false; }
    editingRow = item.row || 0;
    editingKeys = { date: item.date, teacher: item.teacher, student: item.student };
    closeSaved();
    /* the list steps aside: the form is the view again, on its first step */
    document.body.classList.remove('wasl-saved-view');
    if (window.WASL_VIEW) WASL_VIEW.replace('step:1');
    try { if (typeof goToPage === 'function') goToPage(1); } catch (e) {}
    toast(ok ? T2('فُتح التقرير في النموذج. عدّل ما تريد ثم اضغط حفظ.',
                  'The report is back in the form. Change anything, then save.')
             : T2('لم أتمكن من ملء كل الخانات، لكن التقرير محفوظ كما هو.',
                  'Could not fill every field; the saved report is unchanged.'));
  }

  function bridgeUrl(action, params) {
    var q = 'action=' + action;
    for (var k in params) if (params.hasOwnProperty(k)) q += '&' + k + '=' + encodeURIComponent(params[k] || '');
    return CFG.SCRIPT_URL + (CFG.SCRIPT_URL.indexOf('?') > -1 ? '&' : '?') + q + '&t=' + Date.now();
  }

  function bridgeFind(q) {
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    return fetch(bridgeUrl('find', { kind: KIND, student: q.student, teacher: q.teacher, date: q.date,
                                     exactStudent: q.exactStudent ? 'true' : '',
                                     exactTeacher: q.exactTeacher ? 'true' : '' }),
      { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('script ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        if (!j.reports) throw new Error('needs-update');
        return j.reports;
      });
  }

  /* opened from a lesson card: the date, the teacher and the student are already known,
     and the saved report remembers which lesson it belongs to */
  var lessonId = (function () {
    try {
      var m = String(location.search || '').match(/[?&]lesson=([^&]+)/);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  })();

  function openFromLesson() {
    if (!lessonId || !CFG.SCRIPT_URL) return;
    fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'lessonGet', lesson_id: lessonId })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var x = (j && j.lesson) || null;
        if (!x) return;
        setVal('teacher-name', x.teacher);
        setVal('student-name', x.student);
        setVal('report-date', x.date);
        if (typeof refreshDatePicker === 'function') { try { refreshDatePicker(); } catch (e) {} }
      })
      .catch(function () {});
  }

  function bridgeSave(payload) {
    if (lessonId && !payload.lesson_id) payload.lesson_id = lessonId;
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    payload.action = 'save';
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        return j;
      });
  }

  function copyText(s) {
    var ta = document.createElement('textarea');
    ta.value = s;
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (!ok && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(s).catch(function () {});
    }
    return ok;
  }

  function sharePdf() {
    var fn = KIND === 'monthly' ? window.generatePDFReport : window.downloadPDFReport;
    if (typeof fn === 'function') {
      try { fn(); return; } catch (e) {}
    }
    shareReport();
  }

  /* after a save the same two choices the share icon offers, right at the button */
  function shareChoice(btn) {
    closeShareMenu();
    var mask = document.createElement('div');
    mask.id = 'wasl-share-mask';
    mask.className = 'wasl-share-mask';
    mask.addEventListener('click', closeShareMenu);
    document.body.appendChild(mask);

    var menu = document.createElement('div');
    menu.className = 'wasl-share-menu';
    menu.innerHTML = '<button type="button" data-share-text><span>💬</span><span>'
      + T2('مشاركة كنص', 'Share as text') + '</span></button>'
      + '<button type="button" data-share-pdf><span>📄</span><span>'
      + T2('مشاركة كـ PDF', 'Share as PDF') + '</span></button>';
    document.body.appendChild(menu);
    shareMenuEl = menu;

    var r = btn && btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: 20, top: 100, bottom: 120, right: 60 };
    var w = menu.offsetWidth || 180, h = menu.offsetHeight || 96;
    var left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';

    menu.querySelector('[data-share-text]').addEventListener('click', function () {
      closeShareMenu();
      shareReport();
    });
    menu.querySelector('[data-share-pdf]').addEventListener('click', function () {
      closeShareMenu();
      sharePdf();
    });
  }

  function saveThen(btn, mode) {
    var teacher = txt('teacher-name');
    var student = txt('student-name');
    var date = reportDate();
    var text = typeof window.compileReportText === 'function' ? window.compileReportText() : '';
    if (!teacher || !student || !date) {
      toast(T2('اكتب اسم المعلم والطالب والتاريخ الأول', 'Add the teacher, student and date first'));
      return;
    }
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    bridgeSave({ kind: KIND, date: date, teacher: teacher, student: student, report: text,
                 row: editingRow || 0, original: editingKeys || null })
      .then(function (j) {
        if (j && j.row) { editingRow = j.row; editingKeys = { date: date, teacher: teacher, student: student }; }
        toast(j.updated ? T2('تم تحديث التقرير المحفوظ ✅', 'Saved report updated ✅')
                        : T2('تم حفظ التقرير ✅', 'Report saved ✅'));
        if (mode === 'share') shareChoice(btn);
        else if (copyText(text)) toast(T2('تم النسخ ✅', 'Copied ✅'));
      })
      .catch(function (err) { savedError(err); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  function savedError(err, fallback) {
    var m = err && err.message;
    if (m === 'needs-update' || (m && String(m).indexOf('missing kind') > -1)) {
      toast(T2('الربط في الجدول ما زال بالنسخة القديمة', 'The sheet bridge needs its one-time update'));
    } else if (m === 'no-script') {
      toast(T2('الربط بالجدول غير مُهيّأ', 'The sheet bridge is not set up'));
    } else {
      toast(fallback || T2('لم يتم، حاول مرة أخرى', 'Did not work, try again'));
    }
  }

  function buildSavedDialog() {
    if (document.getElementById('wasl-saved-page')) return;
    var page = document.createElement('div');
    page.id = 'wasl-saved-page';
    page.innerHTML = '<div class="wasl-sv-badge"><span id="wasl-sv-title"></span></div>'
      + '<section id="wasl-saved-section">'
      + '<div class="wr-inline-head"><h3 id="wr-title"></h3>'
      + '<button type="button" class="wr-filter-btn" id="wr-filter-toggle"></button></div>'
      + '<div class="wr-filters" id="wr-filters">'
      + '<div class="wr-names">'
      + '<input type="text" id="wr-student" autocomplete="off" placeholder="' + T2('الطالب', 'Student') + '">'
      + '<input type="text" id="wr-teacher" autocomplete="off" placeholder="' + T2('المعلم', 'Teacher') + '">'
      + '</div>'
      + (KIND === 'monthly'
          ? '<input type="month" id="wr-date" class="wr-date">'
          : '<div class="wr-dates">'
            + '<select id="wr-year"></select><select id="wr-month"></select><select id="wr-day"></select>'
            + '</div>')
      + '</div>'
      + '<div class="wr-admin">'
      + '<button type="button" class="wr-admin-btn" id="wr-all">' + T2('كل التقارير', 'All reports') + '</button>'
      + '<button type="button" class="wr-admin-btn" id="wr-multi">' + T2('أكتر من اسم', 'Several names') + '</button>'
      + '</div>'
      + '<p class="wr-loading" id="wr-loading" style="display:none"><i></i><span id="wr-loading-txt"></span></p>'
      + '<div class="wr-body" id="wr-body"></div>'
      + '</section>'
      + '<div class="wasl-sv-nav">'
      + '<button type="button" id="wasl-sv-back" class="wasl-sv-btn"></button>'
      + '<a href="hub.html" class="wasl-sv-btn wasl-sv-home"></a>'
      + '</div>';
    /* its own page next to the report pages, never inside the report form */
    var page1 = document.getElementById('page-1');
    var host = (page1 && page1.parentNode) ? page1.parentNode : document.body;
    host.appendChild(page);
    var backBtn = document.getElementById('wasl-sv-back');
    if (backBtn) {
      backBtn.addEventListener('click', closeSavedView);
      /* a student has no report form behind this page, so there is nothing to go back to */
      if (ROLE.role === 'student') backBtn.style.display = 'none';
    }

    var fBtn = document.getElementById('wr-filter-toggle');
    function paintFilter() {
      var box = document.getElementById('wr-filters');
      var open = box && box.classList.contains('open');
      if (fBtn) {
        fBtn.textContent = open ? T2('إخفاء الفلتر', 'Hide filter') : T2('فلتر', 'Filter');
        fBtn.classList.toggle('on', !!open);
      }
    }
    if (fBtn) fBtn.addEventListener('click', function () {
      var box = document.getElementById('wr-filters');
      box.classList.toggle('open');
      paintFilter();
      if (box.classList.contains('open')) { runFind(); return; }
      /* a closed filter is no filter: the list goes back to everything in the role's scope */
      ['wr-student', 'wr-teacher', 'wr-date', 'wr-year', 'wr-month', 'wr-day'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.value = '';
      });
      runFind();
    });
    paintFilter();

    var si = document.getElementById('wr-student');
    var ti = document.getElementById('wr-teacher');
    var reload = function () { clearTimeout(findTimer); findTimer = setTimeout(runFind, 350); };
    si.addEventListener('input', reload);
    ti.addEventListener('input', reload);
    var d = document.getElementById('wr-date');
    if (d) d.addEventListener('change', runFind);
    ['wr-year', 'wr-month', 'wr-day'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', function () { fillDateOptions(lastDailyList, true); runFind(); });
    });
    applyRoleFilters();
    var allBtn = document.getElementById('wr-all');
    var multiBtn = document.getElementById('wr-multi');
    if (!canUseAdminViews()) {
      if (allBtn) allBtn.style.display = 'none';
      if (multiBtn) multiBtn.style.display = 'none';
    } else {
      if (allBtn) allBtn.addEventListener('click', function () { askAdminPass(showAll); });
      if (multiBtn) multiBtn.addEventListener('click', renderMultiPicker);
    }
    if (KIND === 'daily') fillDateOptions([], true);
    refreshSavedLabels();
    syncSavedVisibility();
  }

  /* the saved reports are their own page: the report form is put away while it is open.
     It is one history entry of its own, so Back closes it and returns to the form. */
  function showSavedView() {
    if (!document.body.classList.contains('wasl-saved-view')) {
      document.body.classList.add('wasl-saved-view');
    }
    /* the page's own language lands after boot: paint the bottom nav once it is on screen */
    refreshSavedLabels();
    setTimeout(refreshSavedLabels, 400);
    var shell = document.querySelector('.app-shell') || document.body;
    if (shell && shell.scrollIntoView) { try { shell.scrollIntoView({ block: 'start' }); } catch (e) {} }
    if (window.scrollTo) { try { window.scrollTo(0, 0); } catch (e) {} }
  }

  function hideSavedView() {
    try {
      closeShareMenu();
      document.body.classList.remove('wasl-saved-view');
      if (openDD) closeDropdown(openDD);
      var shell = document.querySelector('.app-shell') || document.body;
      if (shell && shell.scrollIntoView) { try { shell.scrollIntoView({ block: 'start' }); } catch (e) {} }
    } catch (e) {}
  }

  function openSavedView(asBase) {
    if (window.WASL_VIEW) {
      if (asBase) { hideSavedView(); WASL_VIEW.replace('saved'); return; }
      WASL_VIEW.open('saved');
      return;
    }
    showSavedView();
  }

  function closeSavedView() {
    if (window.WASL_VIEW && WASL_VIEW.current() === 'saved') { WASL_VIEW.close(); return; }
    hideSavedView();
  }

  function syncSavedVisibility() {
    if (!document.body.classList.contains('wasl-saved-view')) return;
    var page = document.getElementById('wasl-saved-page');
    if (!page) document.body.classList.remove('wasl-saved-view');
  }

  /* no name filters for a student; a teacher keeps only the student filter */
  function applyRoleFilters() {
    if (!isSelfOnly()) return;
    var namesBox = document.querySelector('#wasl-saved-section .wr-names');
    if (ROLE.role === 'student') {
      if (namesBox) namesBox.style.display = 'none';
      return;
    }
    var teacherEl = document.getElementById('wr-teacher');
    if (teacherEl) {
      var tw = teacherEl.closest ? teacherEl.closest('.wasl-dd') : null;
      (tw || teacherEl).style.display = 'none';
    }
    if (namesBox) namesBox.style.gridTemplateColumns = '1fr';
    /* a teacher types a letter first to see students; staff open the whole list on tap */
    var sIn = document.getElementById('wr-student');
    if (sIn && sIn.__waslDD) sIn.__waslDD.noFilter = ROLE.role !== 'teacher';
    /* the teacher's own name is their identity: it is already known, so it is filled and locked */
    var formTeacher = document.getElementById('teacher-name');
    if (formTeacher && roleName()) {
      if (!String(formTeacher.value || '').trim()) formTeacher.value = roleName();
      formTeacher.setAttribute('readonly', 'readonly');
    }
  }

  function openSaved() {
    buildSavedDialog();
    savedItem = null;
    openSavedView();
    runFind();
    loadAll().then(function () {
      var si = document.getElementById('wr-student');
      var ti = document.getElementById('wr-teacher');
      if (si) attachSelect(si, state.student || [], null, 'wr-dd', 200);
      if (ti) attachSelect(ti, state.teacher || [], null, 'wr-dd', 200);
      applyRoleFilters();
      /* no deep-link call here: it re-entered this function and looped */
    });
  }

  function closeSaved() {
    var f = document.getElementById('wr-filters');
    if (f) f.classList.remove('open');
    if (openDD) closeDropdown(openDD);
  }

  var lastDailyList = [];

  function dateParts(it) {
    var p = String((it && it.date) || '').split('-');
    return { y: p[0] || '', m: p[1] || '', d: p[2] || '' };
  }

  function dailyPick() {
    return { year: txt('wr-year'), month: txt('wr-month'), day: txt('wr-day') };
  }

  function fillDateOptions(list, keep) {
    if (KIND !== 'daily') return;
    list = list || [];
    /* every month and every year stays listed, whether or not a report exists for it */
    var nowY = new Date().getFullYear();
    var minY = nowY - 5, maxY = nowY;
    for (var i = 0; i < list.length; i++) {
      var y = Number(dateParts(list[i]).y);
      if (y) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
    var ys = [];
    for (var yy = maxY; yy >= minY; yy--) ys.push(String(yy));
    var ms = [];
    for (var mm = 1; mm <= 12; mm++) ms.push(('0' + mm).slice(-2));
    var yEl = document.getElementById('wr-year');
    var mEl = document.getElementById('wr-month');
    var dEl = document.getElementById('wr-day');
    if (!yEl || !mEl || !dEl) return;

    var yCur = yEl.value, mCur = mEl.value, dCur = dEl.value;
    yEl.innerHTML = '<option value="">' + T2('السنة', 'Year') + '</option>'
      + ys.map(function (y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
    mEl.innerHTML = '<option value="">' + T2('الشهر', 'Month') + '</option>'
      + ms.map(function (m) { return '<option value="' + m + '">' + monthName(m) + '</option>'; }).join('');
    if (!dEl.options.length || !keep) {
      var days = '';
      for (var d = 1; d <= 31; d++) days += '<option value="' + d + '">' + d + '</option>';
      dEl.innerHTML = '<option value="">' + T2('اليوم', 'Day') + '</option>' + days;
    }
    if (ys.indexOf(yCur) > -1) yEl.value = yCur;
    if (ms.indexOf(mCur) > -1) mEl.value = mCur;
    dEl.value = dCur;
  }

  function monthName(m) {
    var names = isAr()
      ? ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
      : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var i = Number(m) - 1;
    return names[i] || m;
  }

  /* the saved list stays empty until a student or a teacher is chosen;
     the date fields only narrow that person's reports and never show reports on their own */
  var REQUIRE_NAME = true;
  var multiActive = false;
  var pickerOpen = false;
  var countPrefix = null;
  /* true while a search is in flight: the loading line stays until the answer lands.
     Every search gets a number, so an older answer can never clear a newer search. */
  var searching = false;
  var searchSeq = 0;

  /* the loading line has its own place on the page, above the list, so a re-render
     of the list can never take it away or paint over it */
  function setLoading(on) {
    var el = document.getElementById('wr-loading');
    if (!el) return;
    var txt = document.getElementById('wr-loading-txt');
    if (txt) txt.textContent = T2('بنجيب التقارير...', 'Loading the reports\u2026');
    el.style.display = on ? 'flex' : 'none';
  }

  function askAdminPass(onOk) {
    if (canUseAdminViews()) { onOk(rolePass()); return; }
    confirmSheet(T2('كلمة السر', 'Password'),
      T2('العرض هذا محتاج كلمة سر الحذف.', 'This view needs the delete password.'),
      T2('عرض', 'Show'), T2('إلغاء', 'Cancel'),
      function (pass) {
        if (!pass) { toast(T2('كلمة السر مطلوبة', 'The password is needed')); return; }
        onOk(pass);
      }, { password: true });
  }

  function adminError(err) {
    var m = err && err.message;
    if (m === 'no-password') return T2('حدّد كلمة سر الحذف في تبويب Settings في الجدول أولًا',
      'Set the delete password in the sheet\'s Settings tab first');
    if (m === 'wrong-password') return T2('كلمة السر غير صحيحة، لم يظهر شيء.', 'Wrong password. Nothing was shown.');
    if (m === 'needs-update' || m === 'missing kind' || m === 'unknown action') {
      return T2('الربط في الجدول ما زال بالنسخة القديمة. الصق الكود الجديد وأنشئ نسخة نشر جديدة.',
        'The sheet bridge needs its one-time update. Paste the new Code.gs and publish a new version.');
    }
    return T2('لم يتم، حاول مرة أخرى', 'Did not work, try again');
  }

  function bridgeAdmin(action, extra) {
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    var body = { action: action, kind: KIND, role: ROLE.role };
    for (var k in (extra || {})) body[k] = extra[k];
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        return j;
      });
  }

  function showAll(pass) {
    var body = document.getElementById('wr-body');
    if (!body) return;
    searching = true;
    var seqAll = ++searchSeq;
    body.innerHTML = '';
    setLoading(true);
    bridgeAdmin('findAll', { pass: pass })
      .then(function (j) {
        if (seqAll !== searchSeq) return;
        savedList = j.reports || [];
        countPrefix = T2('كل التقارير', 'All reports');
        multiActive = true;
        searching = false;
        setLoading(false);
        renderResults();
      })
      .catch(function (err) { if (seqAll !== searchSeq) return; searching = false; setLoading(false); body.innerHTML = '<p class="wr-msg">' + adminError(err) + '</p>'; });
  }

  function showMany(students, teachers, pass) {
    var body = document.getElementById('wr-body');
    if (!body) return;
    searching = true;
    var seqMany = ++searchSeq;
    body.innerHTML = '';
    setLoading(true);
    bridgeAdmin('findMany', { students: students, teachers: teachers, pass: pass })
      .then(function (j) {
        if (seqMany !== searchSeq) return;
        savedList = j.reports || [];
        countPrefix = T2('الأسماء المختارة', 'Selected names');
        multiActive = true;
        pickerOpen = false;
        var sc = document.getElementById('wasl-saved-section');
        if (sc) sc.classList.remove('wr-multi-on');
        searching = false;
        setLoading(false);
        renderResults();
      })
      .catch(function (err) { if (seqMany !== searchSeq) return; searching = false; setLoading(false); body.innerHTML = '<p class="wr-msg">' + adminError(err) + '</p>'; });
  }

  function renderMultiPicker() {
    var body = document.getElementById('wr-body');
    if (!body) return;
    if (!(state.student || []).length && !(state.teacher || []).length && !renderMultiPicker.retried) {
      renderMultiPicker.retried = true;
      loadAll().then(function () { renderMultiPicker.retried = false; renderMultiPicker(); });
      return;
    }
    multiActive = true;
    pickerOpen = true;
    countPrefix = null;
    savedList = [];
    var sec = document.getElementById('wasl-saved-section');
    if (sec) sec.classList.add('wr-multi-on');
    var picked = { student: [], teacher: [] };

    function block(kind, label) {
      return '<div class="wr-ms" data-ms="' + kind + '">'
        + '<div class="wr-ms-head"><span class="wr-ms-title">' + label + '</span>'
        + '<span class="wr-ms-count" data-count="' + kind + '"></span></div>'
        + '<button type="button" class="wr-ms-toggle" data-toggle="' + kind + '">'
        + T2('اختر من القائمة', 'Choose from the list') + ' ▾</button>'
        + '<div class="wr-ms-panel">'
        + '<input type="text" class="wr-ms-search" data-search="' + kind + '" autocomplete="off" placeholder="'
        + T2('بحث', 'Search') + '">'
        + '<div class="wr-ms-list" data-list="' + kind + '"></div>'
        + '</div>'
        + '<div class="wr-ms-chips" data-chips="' + kind + '"></div>'
        + '</div>';
    }

    body.innerHTML = '<p class="wr-count">' + T2('اختر الأسماء', 'Choose names') + '</p>'
      + block('student', T2('الطلاب', 'Students'))
      + block('teacher', T2('المعلمين', 'Teachers'))
      + '<div class="wr-actions" style="margin-top:10px">'
      + '<button type="button" class="wr-btn primary" id="wr-pick-go">' + T2('عرض', 'Show') + '</button>'
      + '<button type="button" class="wr-btn plain" id="wr-pick-back">' + T2('رجوع', 'Back') + '</button>'
      + '</div>';

    function paint(kind) {
      var list = state[kind] || [];
      var search = body.querySelector('[data-search="' + kind + '"]');
      var q = search ? String(search.value || '').trim().toLowerCase() : '';
      var shown = q ? list.filter(function (n) { return String(n).toLowerCase().indexOf(q) > -1; }) : list;
      var box = body.querySelector('[data-list="' + kind + '"]');
      if (box) {
        if (!list.length) {
          box.innerHTML = '<p class="wr-msg">' + T2('لا يوجد أسماء في القائمة.', 'No names on the list.') + '</p>';
        } else if (!shown.length) {
          box.innerHTML = '<p class="wr-msg">' + T2('لا يوجد اسم مطابق.', 'No matching name.') + '</p>';
        } else {
          box.innerHTML = shown.map(function (n) {
            var on = picked[kind].indexOf(n) > -1;
            return '<button type="button" class="wr-ms-item' + (on ? ' on' : '') + '" data-pick="' + kind
              + '" data-name="' + esc(n) + '"><span class="wr-ms-tick">' + (on ? '✔' : '') + '</span>'
              + esc(n) + '</button>';
          }).join('');
        }
      }
      var chips = body.querySelector('[data-chips="' + kind + '"]');
      if (chips) {
        chips.innerHTML = picked[kind].map(function (n) {
          return '<span class="wr-ms-chip">' + esc(n)
            + '<button type="button" data-unpick="' + kind + '" data-name="' + esc(n) + '" aria-label="'
            + T2('شيل الاسم', 'Remove this name') + '">✕</button></span>';
        }).join('');
      }
      var c = body.querySelector('[data-count="' + kind + '"]');
      if (c) {
        var n = picked[kind].length;
        c.textContent = n ? (isAr() ? n + ' مختار' : n + ' selected') : '';
        c.style.display = n ? '' : 'none';
      }
    }

    paint('student');
    paint('teacher');

    body.addEventListener('click', function (e) {
      var t = e.target;
      var tog = t.closest ? t.closest('[data-toggle]') : null;
      if (tog) {
        var k = tog.getAttribute('data-toggle');
        var wrap = body.querySelector('[data-ms="' + k + '"]');
        if (wrap) wrap.classList.toggle('open');
        return;
      }
      var un = t.closest ? t.closest('[data-unpick]') : null;
      if (un) {
        var ku = un.getAttribute('data-unpick'), nu = un.getAttribute('data-name');
        picked[ku] = picked[ku].filter(function (x) { return x !== nu; });
        paint(ku);
        return;
      }
      var it = t.closest ? t.closest('[data-pick]') : null;
      if (it) {
        var ki = it.getAttribute('data-pick'), ni = it.getAttribute('data-name');
        var at = picked[ki].indexOf(ni);
        if (at > -1) picked[ki].splice(at, 1); else picked[ki].push(ni);
        paint(ki);
      }
    });
    body.addEventListener('input', function (e) {
      var s = e.target;
      if (s && s.getAttribute && s.getAttribute('data-search')) paint(s.getAttribute('data-search'));
    });

    document.getElementById('wr-pick-back').addEventListener('click', function () {
      multiActive = false;
      countPrefix = null;
      runFind();
    });
    document.getElementById('wr-pick-go').addEventListener('click', function () {
      var students = picked.student.slice(), teachers = picked.teacher.slice();
      if (!students.length && !teachers.length) {
        toast(T2('اختر اسم واحد على الأقل', 'Choose at least one name'));
        return;
      }
      askAdminPass(function (pass) { showMany(students, teachers, pass); });
    });
  }

  function emptyPrompt(body) {
    body.innerHTML = '<p class="wr-msg">'
      + T2('اختر الطالب أو المعلم الأول لكي تظهر التقارير.',
           'Choose a student or a teacher to see reports.') + '</p>';
  }

  function runFind() {
    var body = document.getElementById('wr-body');
    if (!body) return;
    multiActive = false;
    pickerOpen = false;
    var secEl = document.getElementById('wasl-saved-section');
    if (secEl) secEl.classList.remove('wr-multi-on');
    countPrefix = null;
    applyRoleFilters();
    var daily = KIND === 'daily';
    var pick = daily ? dailyPick() : null;
    var student = txt('wr-student');
    var teacher = txt('wr-teacher');
    var exactStudent = false, exactTeacher = false;
    if (ROLE.role === 'student') {
      student = roleName();
      teacher = '';
      exactStudent = true;
    } else if (ROLE.role === 'teacher') {
      teacher = roleName();
      exactTeacher = true;
      /* a teacher narrows their own reports by student on both pages */

    }
    var dateArg = daily
      ? [pick.year, pick.month, pick.day].filter(function (x) { return !!x; }).join('-')
      : txt('wr-date');
    searching = true;
    var seq = ++searchSeq;
    body.innerHTML = '';
    setLoading(true);
    bridgeFind({
      student: student,
      teacher: teacher,
      exactStudent: exactStudent,
      exactTeacher: exactTeacher,
      date: dateArg
    })
      .then(function (list) {
        if (seq !== searchSeq) return;
        list = list || [];
        if (daily) {
          lastDailyList = list;
          list = list.filter(function (it) {
            var p = dateParts(it);
            if (pick.month && p.m !== pick.month) return false;
            if (pick.day && String(Number(p.d)) !== String(Number(pick.day))) return false;
            return true;
          });
          fillDateOptions(lastDailyList, true);
        }
        savedList = list;
        searching = false;
        setLoading(false);
        renderResults();
        findDone++;
      })
      .catch(function (err) {
        if (seq !== searchSeq) return;
        var m = err && err.message;
        var msg = m === 'needs-update'
          ? T2('الربط في الجدول ما زال على النسخة القديمة. الصق الكود الجديد في Apps Script وأنشئ نسخة نشر جديدة، وبعد ذلك يعمل الحفظ والبحث.',
               'The sheet bridge is still on the old version. Paste the new Code.gs in Apps Script and publish a new version; saving and search start working after that.')
          : (m === 'unauthorized' ? T2('انتهت الجلسة، سجّل الدخول مرة أخرى.', 'Your session expired, sign in again.')
             : (m === 'no-script' ? T2('الربط بالجدول غير مُهيّأ.', 'The sheet bridge is not set up.')
                               : T2('لم يتم البحث، حاول مرة أخرى.', 'Could not search, try again.')));
        searching = false;
        setLoading(false);
        body.innerHTML = '<p class="wr-msg">' + msg + '</p>';
        findDone++;
      });
  }

  function snippet(s) {
    var one = String(s || '').replace(/\s+/g, ' ').trim();
    return one.length > 90 ? one.slice(0, 90) + '…' : one;
  }

  function matchCount(n) {
    if (countPrefix) return countPrefix + ': ' + n;
    if (isAr()) return 'تقارير مطابقة: ' + n;
    return n + (n === 1 ? ' matching report' : ' matching reports');
  }

  function renderResults() {
    var body = document.getElementById('wr-body');
    if (!body) return;
    if (pickerOpen) return;
    if (searching) return;
    if (!savedList.length) {
      var own = ROLE.role === 'teacher' || ROLE.role === 'student';
      var filtered = own
        ? !!(txt('wr-student') || txt('wr-date') || txt('wr-year') || txt('wr-month') || txt('wr-day'))
        : !!(txt('wr-student') || txt('wr-teacher') || txt('wr-date') ||
             txt('wr-year') || txt('wr-month') || txt('wr-day'));
      var msg;
      if (filtered) {
        msg = T2('لا يوجد تقارير مطابقة للفلتر. جرّب فلتر أقل أو اقفلي الفلتر.',
                 'No reports match this filter. Try fewer filters or close it.');
      } else if (own) {
        msg = T2('لا يوجد تقارير محفوظة ليك بعد.', 'You have no saved reports yet.');
      } else {
        msg = T2('لا يوجد تقارير محفوظة بعد.', 'No saved reports yet.');
      }
      body.innerHTML = '<p class="wr-msg">' + msg + '</p>';
      return;
    }
    /* newest first, everywhere: newest date on top, then the newest saved of that date */
    savedList.sort(function (a, b) {
      var da = String(a.date || ''), db = String(b.date || '');
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return da < db ? 1 : -1;
      }
      return (b.row || 0) - (a.row || 0);
    });
    var html = '<p class="wr-count">' + matchCount(savedList.length) + '</p>';
    for (var i = 0; i < savedList.length; i++) {
      var it = savedList[i];
      html += '<div class="wr-item">'
        + '<button type="button" class="wr-item-main" data-i="' + i + '">'
        + '<div class="wr-item-top"><span>' + esc(it.student || '—') + '</span>'
        + '<span class="wr-date">' + esc(it.date || '') + '</span></div>'
        + '<div class="wr-item-sub">' + esc(it.teacher || '') + ' · ' + esc(snippet(it.report)) + '</div>'
        + '</button>'
        + '<div class="wr-item-acts">'
        + '<button type="button" class="wr-item-act wr-item-copy" data-copy="' + i + '" aria-label="'
        + T2('نسخ نص التقرير', 'Copy report text') + '">📋</button>'
        + '<button type="button" class="wr-item-act wr-item-share" data-share="' + i + '" aria-label="'
        + T2('مشاركة التقرير كملف', 'Share report as a PDF') + '">📤</button>'
        + (canEdit()
            ? '<button type="button" class="wr-item-act wr-item-edit" data-edit="' + i + '" aria-label="'
              + T2('فتح في النموذج للتعديل', 'Open in the form to edit') + '">✏️</button>'
            : '')
        + (canDeleteReports()
            ? '<button type="button" class="wr-item-act wr-item-del" data-del="' + i + '" aria-label="'
              + T2('حذف التقرير', 'Delete report') + '">🗑️</button>'
            : '')
        + '</div>'
        + '</div>';
    }
    body.innerHTML = html;
    var items = body.querySelectorAll('.wr-item-main');
    for (var j = 0; j < items.length; j++) {
      items[j].addEventListener('click', function () {
        var idx = Number(this.getAttribute('data-i'));
        savedItem = savedList[idx] || null;
        if (savedItem) renderItem();
      });
    }
    var pens = body.querySelectorAll('.wr-item-edit');
    for (var k = 0; k < pens.length; k++) {
      pens[k].addEventListener('click', function () {
        var idx = Number(this.getAttribute('data-edit'));
        var it = savedList[idx];
        if (it) fillForm(it);
      });
    }
    var bins = body.querySelectorAll('.wr-item-del');
    for (var b = 0; b < bins.length; b++) {
      bins[b].addEventListener('click', function () {
        var idx = Number(this.getAttribute('data-del'));
        var it = savedList[idx];
        if (it) renderConfirmDelete(it);
      });
    }
    var cps = body.querySelectorAll('.wr-item-copy');
    for (var c = 0; c < cps.length; c++) {
      cps[c].addEventListener('click', function () {
        var it = savedList[Number(this.getAttribute('data-copy'))];
        if (!it) return;
        if (copyText(it.report || '')) toast(T2('تم النسخ ✅', 'Copied ✅'));
        else toast(T2('ماتنسخش، جرّب مرة أخرى', 'Could not copy, try again'));
      });
    }
    var shs = body.querySelectorAll('.wr-item-share');
    for (var s = 0; s < shs.length; s++) {
      shs[s].addEventListener('click', function () {
        var it = savedList[Number(this.getAttribute('data-share'))];
        if (it) shareMenu(it, this);
      });
    }
  }

  /* ---------------- share / copy one saved report ---------------- */
  var shareMenuEl = null;
  function closeShareMenu() {
    if (shareMenuEl && shareMenuEl.parentNode) shareMenuEl.parentNode.removeChild(shareMenuEl);
    shareMenuEl = null;
    var m = document.getElementById('wasl-share-mask');
    if (m && m.parentNode) m.parentNode.removeChild(m);
  }

  /* the share icon asks first: the report as a message, or as a PDF file */
  function shareMenu(it, btn) {
    closeShareMenu();
    var mask = document.createElement('div');
    mask.id = 'wasl-share-mask';
    mask.className = 'wasl-share-mask';
    mask.addEventListener('click', closeShareMenu);
    document.body.appendChild(mask);

    var menu = document.createElement('div');
    menu.className = 'wasl-share-menu';
    menu.innerHTML = '<button type="button" data-share-text><span>💬</span><span>'
      + T2('مشاركة كنص', 'Share as text') + '</span></button>'
      + '<button type="button" data-share-pdf><span>📄</span><span>'
      + T2('مشاركة كـ PDF', 'Share as PDF') + '</span></button>';
    document.body.appendChild(menu);
    shareMenuEl = menu;

    var r = btn && btn.getBoundingClientRect ? btn.getBoundingClientRect() : { left: 20, top: 100, bottom: 120, right: 60 };
    var w = menu.offsetWidth || 180, h = menu.offsetHeight || 96;
    var left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';

    menu.querySelector('[data-share-text]').addEventListener('click', function () {
      closeShareMenu();
      shareRowText(it);
    });
    menu.querySelector('[data-share-pdf]').addEventListener('click', function () {
      closeShareMenu();
      shareRowPdf(it, btn);
    });
  }

  function rowPdfContainer(it) {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;left:-12000px;top:0;width:794px;background:#ffffff;'
      + 'padding:48px 56px;box-sizing:border-box;color:#221c14;'
      + 'font-family:Tajawal,Inter,"Segoe UI",Arial,sans-serif;';
    wrap.innerHTML = '<div style="border-bottom:2px solid #b4975a;padding-bottom:12px;margin-bottom:18px;">'
      + '<div style="font-size:22px;font-weight:800;color:#8e733f;">'
      + T2('أكاديمية وصل', 'Wasl Academy') + '</div>'
      + '<div style="font-size:13px;color:#5d4a33;margin-top:6px;">'
      + esc(it.student || '') + ' · ' + esc(it.teacher || '') + ' · ' + esc(it.date || '') + '</div></div>'
      + '<div style="white-space:pre-wrap;font-size:14px;line-height:1.75;">'
      + esc(it.report || '') + '</div>';
    return wrap;
  }

  function shareRowText(it) {
    var text = it.report || '';
    if (navigator.share) {
      navigator.share({ title: T2('تقرير وصل', 'Wasl report'), text: text })
        .catch(function () { if (copyText(text)) toast(T2('تم النسخ ✅', 'Copied ✅')); });
      return;
    }
    if (copyText(text)) toast(T2('تم النسخ ✅', 'Copied ✅'));
  }

  function shareRowPdf(it, btn) {
    var hasPdf = window.html2canvas && window.jspdf && window.jspdf.jsPDF;
    if (!hasPdf) { shareRowText(it); return; }
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    var wrap = rowPdfContainer(it);
    document.body.appendChild(wrap);
    window.html2canvas(wrap, { scale: 2, useCORS: true, backgroundColor: '#ffffff' })
      .then(function (canvas) {
        var pdf = new window.jspdf.jsPDF('p', 'pt', 'a4');
        var pw = pdf.internal.pageSize.getWidth();
        var ph = pdf.internal.pageSize.getHeight();
        var iw = pw;
        var ih = (canvas.height * iw) / canvas.width;
        var img = canvas.toDataURL('image/jpeg', 0.86);
        var left = ih;
        var pos = 0;
        pdf.addImage(img, 'JPEG', 0, pos, iw, ih);
        left -= ph;
        while (left > 0) {
          pos = left - ih;
          pdf.addPage();
          pdf.addImage(img, 'JPEG', 0, pos, iw, ih);
          left -= ph;
        }
        var blob = pdf.output('blob');
        var name = ('Wasl_' + (it.student || 'Report') + '_' + (it.date || '')).replace(/\s+/g, '_') + '.pdf';
        var file = new File([blob], name, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: T2('تقرير وصل', 'Wasl report'),
            text: (it.student || '') + ' · ' + (it.teacher || '') + ' · ' + (it.date || '') });
        }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast(T2('تم تجهيز الملف 📥', 'Report file ready 📥'));
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        shareRowText(it);
      })
      .then(function () {
        if (wrap.parentNode) document.body.removeChild(wrap);
        if (btn) btn.disabled = false;
      });
  }

  /* ---------------- delete one saved report ---------------- */
  function renderConfirmDelete(it) {
    var detail = (it.student || '—') + ' · ' + (it.teacher || '') + ' · ' + (it.date || '');
    confirmSheet(T2('حذف التقرير؟', 'Delete this report?'),
      T2('سيُحذف تقرير ' + detail + ' من الجدول نهائي.', 'The report ' + detail + ' will be removed from the sheet.'),
      T2('حذف', 'Delete'), T2('إلغاء', 'Cancel'),
      function () {
        if (isAdmin()) { doDelete(it, rolePass()); return; }
        askDeletePassword(it);
      }, { password: false });
  }

  function askDeletePassword(it) {
    confirmSheet(T2('كلمة سر حذف التقارير', 'Report delete password'),
      T2('حذف التقرير محتاج كلمة سر الحذف المنفصلة.', 'Deleting a report needs the separate delete password.'),
      T2('حذف', 'Delete'), T2('إلغاء', 'Cancel'),
      function (pass) {
        if (!pass) { toast(T2('كلمة السر مطلوبة', 'The password is needed')); return; }
        doDelete(it, pass);
      }, { password: true });
  }

  function doDelete(it, pass) {
    bridgeDelete(it, pass)
          .then(function () {
            toast(T2('اتحذف التقرير ✅', 'Report deleted ✅'));
            savedItem = null;
            runFind();
          })
          .catch(function (err) {
            deleteError(err, T2('ماتحذفش، التقرير بعد موجود', 'Did not delete, the report is still there'));
          });
  }

  function bridgeDelete(it, pass) {
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'delete', kind: KIND, row: it.row, date: it.date,
                             teacher: it.teacher, student: it.student, pass: pass, role: ROLE.role })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        return j;
      });
  }

  function renderItem() {
    var body = document.getElementById('wr-body');
    if (!body || !savedItem) return;
    body.innerHTML = '<p class="wr-meta">' + esc(savedItem.student || '') + ' · ' + esc(savedItem.teacher || '')
      + ' · ' + esc(savedItem.date || '') + '</p>'
      + '<div class="wr-text" id="wr-text"></div>'
      + '<div class="wr-actions">'
      + '<button type="button" class="wr-btn primary" id="wr-share">' + T2('مشاركة', 'Share') + '</button>'
      + '<button type="button" class="wr-btn" id="wr-edit">' + T2('تعديل', 'Edit') + '</button>'
      + '<button type="button" class="wr-btn plain" id="wr-back">' + T2('رجوع', 'Back') + '</button>'
      + '</div>';
    document.getElementById('wr-text').textContent = savedItem.report || '';
    /* the same share choice the saved list offers: as a message, or as a PDF file */
    document.getElementById('wr-share').addEventListener('click', function () {
      shareMenu(savedItem, this);
    });
    document.getElementById('wr-edit').addEventListener('click', renderEdit);
    document.getElementById('wr-back').addEventListener('click', function () { savedItem = null; renderResults(); });
  }

  function renderEdit() {
    var body = document.getElementById('wr-body');
    if (!body || !savedItem) return;
    body.innerHTML = '<p class="wr-meta">' + esc(savedItem.student || '') + ' · ' + esc(savedItem.teacher || '')
      + ' · ' + esc(savedItem.date || '') + '</p>'
      + '<textarea class="wr-edit" id="wr-edit-text"></textarea>'
      + '<div class="wr-actions">'
      + '<button type="button" class="wr-btn primary" id="wr-save">' + T2('حفظ التعديل', 'Save changes') + '</button>'
      + '<button type="button" class="wr-btn plain" id="wr-cancel">' + T2('إلغاء', 'Cancel') + '</button>'
      + '</div>';
    var ta = document.getElementById('wr-edit-text');
    ta.value = savedItem.report || '';
    document.getElementById('wr-cancel').addEventListener('click', renderItem);
    document.getElementById('wr-save').addEventListener('click', function () {
      var btn = this;
      if (btn.disabled) return;
      btn.disabled = true;
      var item = savedItem;
      bridgeSave({
        kind: KIND,
        row: item.row,
        original: { date: item.date, teacher: item.teacher, student: item.student },
        date: item.date,
        teacher: item.teacher,
        student: item.student,
        report: ta.value
      })
        .then(function () {
          toast(T2('تم تحديث التقرير ✅', 'Report updated ✅'));
          savedItem = null;
          runFind();
        })
        .catch(function (err) { savedError(err); btn.disabled = false; });
    });
  }

  function watchReset() {
    var orig = window.resetForm;
    if (typeof orig !== 'function' || orig.__waslWrapped) return;
    var wrapped = function () {
      editingRow = 0;
      editingKeys = null;
      return orig.apply(this, arguments);
    };
    wrapped.__waslWrapped = true;
    window.resetForm = wrapped;
  }

  function watchSavedLanguage() {
    var orig = window.toggleLanguage;
    if (typeof orig !== 'function' || orig.__waslWrapped) return;
    var wrapped = function () {
      orig.apply(this, arguments);
      setTimeout(function () {
        refreshSavedLabels();
        var si = document.getElementById('wr-student');
        var ti = document.getElementById('wr-teacher');
        if (si) si.setAttribute('placeholder', T2('الطالب', 'Student'));
        if (ti) ti.setAttribute('placeholder', T2('المعلم', 'Teacher'));
        if (document.getElementById('wr-body')) {
          if (savedItem) renderItem(); else renderResults();
        }
      }, 0);
    };
    wrapped.__waslWrapped = true;
    window.toggleLanguage = wrapped;
  }

  /* ---------------- boot ---------------- */
  function markSpreadPages() {
    var list = document.querySelectorAll('.page-scroll');
    for (var i = 0; i < list.length; i++) {
      if (list[i].children.length >= 3) list[i].classList.add('wasl-spread');
      else list[i].classList.remove('wasl-spread');
      var last = list[i].lastElementChild;
      if (last && last.querySelector) {
        if (last.querySelector('#subjects-checkboxes')) last.classList.add('wasl-grow');
        else if (last.querySelector('textarea')) last.classList.add('wasl-grow-cards');
      }
    }
  }

  /* ---------- opening one report straight from a link (the bell) ---------- */
  /* ?open=1&row=..&date=..&teacher=..&student=..  opens that report in the same
     viewer the saved list uses. If the row is gone from the sheet, say so. */
  function linkParam(q, k) {
    var m = q.match(new RegExp('[?&]' + k + '=([^&]*)'));
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
  }
  function sameName(a, b) {
    return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  }
  /* One notification link, one search, one report. It runs once: the old version
     called itself back through openSaved, which is what made the report open and
     close over and over while the page kept searching. */
  var deepLinkDone = false;

  function isDeepLink() {
    return /[?&]open=1/.test(location.search || '');
  }

  function maybeOpenFromLink() {
    if (deepLinkDone) return;
    var q = location.search || '';
    if (!/[?&]open=1/.test(q)) return;
    deepLinkDone = true;
    var want = {
      row: Number(linkParam(q, 'row') || 0),
      date: linkParam(q, 'date'),
      teacher: linkParam(q, 'teacher'),
      student: linkParam(q, 'student')
    };
    /* nothing paints until the report is found: the body carries the class that
       keeps the form hidden, and the saved page stays invisible until the report is in */
    document.body.classList.add('wasl-deeplink');
    buildSavedDialog();
    savedItem = null;
    openSavedView();
    var start = findDone;
    runFind();
    var tries = 0;
    (function look() {
      tries++;
      if (findDone === start && tries < 40) { setTimeout(look, 400); return; }
      var hit = null, i;
      for (i = 0; i < savedList.length; i++) {
        var it = savedList[i];
        if (want.row && Number(it.row) === want.row &&
            (!want.date || String(it.date || '') === want.date) &&
            (!want.student || sameName(it.student, want.student))) { hit = it; break; }
      }
      if (!hit) {
        for (i = 0; i < savedList.length; i++) {
          var c = savedList[i];
          if (String(c.date || '') === want.date &&
              sameName(c.teacher, want.teacher) && sameName(c.student, want.student)) { hit = c; break; }
        }
      }
      reveal();
      if (hit) { savedItem = hit; renderItem(); return; }
      var body = document.getElementById('wr-body');
      if (!body) return;
      body.innerHTML = '<p class="wr-msg">'
        + T2('هذا التقرير غير موجود في الجدول الآن، ربما حُذف.', 'That report is not in the sheet any more. It may have been deleted.')
        + '</p><div class="wr-actions"><button type="button" class="wr-btn plain" id="wr-gone-back">'
        + T2('رجوع للقائمة', 'Back to list') + '</button></div>';
      var b = document.getElementById('wr-gone-back');
      if (b) b.addEventListener('click', function () { savedItem = null; renderResults(); });
    })();
  }

  /* the link is spent once it is followed: a reload or a Back must not replay it */
  function reveal() {
    document.body.classList.remove('wasl-deeplink');
    try { document.documentElement.className = document.documentElement.className.replace(/\s*wasl-deeplink/g, ''); } catch (e) {}
    try {
      var q = location.search || '';
      if (/[?&]open=1/.test(q)) {
        var keep = q.replace(/([?&])open=1(&|$)/, '$1')
                    .replace(/([?&])t=\d+/g, '$1')
                    .replace(/[?&]+$/, '').replace(/^[?&]/, '');
        var url = location.pathname + '?' + (keep ? keep + '&' : '') + 't=' + Date.now() + (location.hash || '');
        history.replaceState({ waslView: 'saved' }, '', url);
      }
    } catch (e) {}
  }

  function boot() {
    injectStyle();
    buildDialog();
    loadMyStudents();
    openFromLesson();
    setupMonthYear();
    watchLanguage();
    buildSavedBar();
    buildSavedDialog();
    watchSavedLanguage();
    watchReset();
    markSpreadPages();
    if (ROLE.role === 'student') document.body.classList.add('wasl-student');
    /* a notification link starts its one search straight away, so the report lands
       as early as the sheet allows; an ordinary open searches once as it always did */
    if (isDeepLink()) maybeOpenFromLink();
    else runFind();
    /* the saved list is its own view: Back steps out of it, it never leaves the page */
    if (window.WASL_VIEW) {
      WASL_VIEW.on(function (name) {
        if (name === 'saved') showSavedView();
        else hideSavedView();
      });
    }
    if (ROLE.role === 'student') openSavedView(true);
    loadAll().then(function () {
      var si = document.getElementById('wr-student');
      var ti = document.getElementById('wr-teacher');
      if (si) attachSelect(si, state.student || [], null, 'wr-dd', 200);
      if (ti) attachSelect(ti, state.teacher || [], null, 'wr-dd', 200);
      applyRoleFilters();
      maybeOpenFromLink();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.WaslNames = { load: load, loadAll: loadAll, add: add, names: state };
  window.WaslSaved = { parse: parseReport, fill: fillForm, open: openSaved, find: runFind };
})();
