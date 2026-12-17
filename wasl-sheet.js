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

  function isAr() {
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
    var primary = CFG.SCRIPT_URL ? fromScript(kind) : fromSheet(kind);
    return primary
      .catch(function () {
        return CFG.SCRIPT_URL ? fromSheet(kind) : Promise.reject(new Error('unavailable'));
      })
      .then(function (list) { return clean(list); })
      .then(function (list) {
        state[kind] = list;
        var c = readCache(); c[kind] = list; c.at = Date.now(); writeCache(c);
        fillFields(kind, list);
        return list;
      })
      .catch(function () {
        var c = readCache();
        state[kind] = clean(c[kind] || []);
        fillFields(kind, state[kind]);
        return state[kind];
      });
  }

  function loadAll() { return Promise.all([load('teacher'), load('student')]); }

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
      if (openDD === dd) { renderList(dd); place(dd); }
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
    btn.setAttribute('aria-label', T('افتحي القائمة', 'Open the list'));
    wrap.appendChild(btn);

    var panel = document.createElement('div');
    panel.className = 'wasl-dd-panel';
    panel.setAttribute('role', 'listbox');
    document.body.appendChild(panel);

    var dd = { kind: kind, input: input, wrap: wrap, btn: btn, panel: panel,
               list: [], items: [], idx: -1 };
    input.__waslDD = dd;

    input.addEventListener('focus', function () { openFor(dd); });
    input.addEventListener('click', function () { openFor(dd); });
    input.addEventListener('input', function () {
      if (openDD === dd) { renderList(dd); place(dd); } else { openFor(dd); }
    });
    input.addEventListener('keydown', function (e) { onKey(dd, e); });

    btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (openDD === dd) { closeDropdown(dd); } else { openFor(dd); input.focus(); }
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
    if (openDD === dd) { renderList(dd); place(dd); return; }
    if (openDD) closeDropdown(openDD);
    openDD = dd;
    renderList(dd);
    dd.panel.classList.add('open');
    dd.wrap.classList.add('open');
    dd.input.setAttribute('aria-expanded', 'true');
    place(dd);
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
        ? T('مفيش اسم مطابق في القائمة. الاسم اللي كتبتيه هيتسجل زي ما هو.',
            'No match in the list. The name you typed is used as it is.')
        : T('مفيش أسماء في القائمة لسه. اكتبي الاسم هنا، أو ضيفيه من زرار الإعدادات.',
            'No names on the list yet. Type the name here, or add it from the gear.')) + '</div>';
    } else {
      for (var i = 0; i < shown.length; i++) {
        html += '<button type="button" class="wasl-dd-item" role="option" data-name="' + esc(shown[i]) + '">'
          + esc(shown[i]) + '</button>';
      }
    }
    dd.panel.innerHTML = html;
    dd.items = [].slice.call(dd.panel.querySelectorAll('.wasl-dd-item'));
    dd.idx = -1;
  }

  var lastAdjustAt = 0;

  /* The panel ALWAYS opens below the field. There is no flip and no above-case
     anywhere in this file: `top` is the only position ever set, so nothing can
     decide to place the list over the field. When the field sits too close to
     the bottom of what she can see (keyboard up), the page scrolls the field up
     so the list below it is on screen. */
  function place(dd) {
    var gap = 6;
    var maxH = dd.maxH || 240;
    var vv = window.visualViewport;
    var visTop = vv ? vv.offsetTop : 0;
    var visBottom = vv ? vv.offsetTop + vv.height
                       : (window.innerHeight || document.documentElement.clientHeight);
    var r = dd.input.getBoundingClientRect();
    var wanted = Math.min(maxH, Math.max(96, dd.panel.scrollHeight || maxH));
    var room = visBottom - (r.bottom + gap);

    if (room < wanted && Date.now() - lastAdjustAt > 300) {
      lastAdjustAt = Date.now();
      try { window.scrollBy(0, wanted - room); } catch (e) {}
      r = dd.input.getBoundingClientRect();
      if (r.top < visTop + 8) {
        lastAdjustAt = Date.now();
        try { window.scrollBy(0, r.top - visTop - 8); } catch (e) {}
        r = dd.input.getBoundingClientRect();
      }
      room = visBottom - (r.bottom + gap);
    }

    dd.panel.style.left = Math.round(r.left) + 'px';
    dd.panel.style.width = Math.round(r.width) + 'px';
    dd.panel.style.top = Math.round(r.bottom + gap) + 'px';
    dd.panel.style.maxHeight = Math.min(maxH, Math.max(96, room)) + 'px';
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
    dd.maxH = maxH || 240;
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
      setTimeout(function () { if (openDD) { renderList(openDD); place(openDD); } }, 0);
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
  window.addEventListener('scroll', function () { if (openDD) place(openDD); }, true);
  window.addEventListener('resize', function () { if (openDD) place(openDD); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () { if (openDD) place(openDD); });
  }

  /* ---------------- writing ---------------- */
  function add(kind, name) {
    name = String(name || '').trim().replace(/\s+/g, ' ');
    if (!name) return Promise.reject(new Error('empty'));
    if (!CFG.SCRIPT_URL) return Promise.reject(new Error('no-script'));
    return fetch(CFG.SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'add', kind: kind, name: name })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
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
      + '.wasl-dd-panel{position:fixed;display:none;z-index:200;background:#fff;border:1px solid #e2d6bd;'
      + 'border-radius:14px;box-shadow:0 14px 34px rgba(61,44,29,.22);padding:5px;max-height:240px;'
      + 'overflow-y:auto;-webkit-overflow-scrolling:touch;font-family:Tajawal,Inter,sans-serif;color:#3d2c1d}'
      + '.wasl-dd-panel.open{display:block}'
      + '.wasl-dd-item{display:block;width:100%;text-align:start;padding:10px 12px;border:none;background:none;'
      + 'border-radius:10px;font-family:inherit;font-size:14px;font-weight:500;color:#3d2c1d;cursor:pointer}'
      + '.wasl-dd-item:hover,.wasl-dd-item.active{background:#f4ecdc}'
      + '.wasl-dd-empty{padding:12px;font-size:12.5px;color:#8e733f;line-height:1.7;text-align:start}'
      + '.wasl-dd > input[readonly]{cursor:pointer}'
      + '.wasl-my-row{display:flex;gap:8px;align-items:stretch}'
      + '.wasl-my-row > .wasl-dd{flex:1 1 auto;min-width:0}'
      + '.wasl-my-row > .wasl-dd.wasl-dd-year{flex:0 0 108px}'
      /* --- iPhone zooms the whole page when a field smaller than 16px gets focus.
             Keep every field at 16px on phone and tablet widths so it never zooms. --- */
      + '@media (max-width:820px){'
      + 'input.input-box,textarea.input-box,.wasl-dd > input,.wasl-row input{'
      + 'font-size:16px !important;line-height:1.45}'
      + '}';
    var st = document.createElement('style');
    st.id = 'wasl-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  /* ---------------- dialog ---------------- */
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
      + '<p class="wasl-sub">' + T('مربوطة بجوجل شيت', 'Connected to your Google Sheet') + '</p>'
      + '<p class="wasl-label">' + T('إضافة معلم/ة', 'Add a teacher') + '</p>'
      + '<div class="wasl-row">'
      + '<input type="text" id="wasl-add-teacher" autocomplete="off" placeholder="'
      + T('اسم المعلم/ة', "Teacher's name") + '">'
      + '<button type="button" class="wasl-btn primary" data-wasl-add="teacher">'
      + T('إضافة', 'Add') + '</button>'
      + '</div>'
      + '<div class="wasl-sep"></div>'
      + '<p class="wasl-label">' + T('إضافة طالب/ة', 'Add a student') + '</p>'
      + '<div class="wasl-row">'
      + '<input type="text" id="wasl-add-student" autocomplete="off" placeholder="'
      + T('اسم الطالب/ة', "Student's name") + '">'
      + '<button type="button" class="wasl-btn primary" data-wasl-add="student">'
      + T('إضافة', 'Add') + '</button>'
      + '</div>'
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
  }

  function setNote() {
    var note = document.getElementById('wasl-note');
    if (!note) return;
    var link = sheetUrl();
    if (CFG.SCRIPT_URL) {
      note.innerHTML = T('أي اسم تضيفيه هنا بيتكتب في الشيت على طول.',
        'Anything you add here is written into the sheet.');
    } else if (link) {
      note.innerHTML = T(
        'القوائم لسه مش متوصّلة بالشيت. أول ما خطوة الربط تخلص هيظهر الأسماء هنا لوحدها. '
        + 'لحد ساعتها <a href="' + link + '" target="_blank" rel="noopener">افتحي الشيت</a> '
        + 'وأضيفي الأسماء في تاب Teacher أو Student.',
        'The lists are not connected to the sheet yet. Once the one-time connection is finished the names '
        + 'show up here on their own. For now <a href="' + link + '" target="_blank" rel="noopener">open the sheet</a> '
        + 'and add names in the Teacher or Student tab.');
    } else {
      note.innerHTML = '';
    }
  }

  function openDialog() {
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
    if (!name) { toast(T('اكتبي الاسم الأول', 'Type the name first')); return; }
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
          toast(T('الإضافة من هنا لسه مش متفعّلة', 'Adding from here is not on yet'));
          var link = sheetUrl();
          if (link) window.open(link, '_blank', 'noopener');
        } else {
          toast(T('ماحصلتش الإضافة، جرّبي تاني', 'Could not add, try again'));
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

  /* ---------------- boot ---------------- */
  function boot() {
    injectStyle();
    buildDialog();
    setupMonthYear();
    watchLanguage();
    loadAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.WaslNames = { load: load, loadAll: loadAll, add: add, names: state };
})();
