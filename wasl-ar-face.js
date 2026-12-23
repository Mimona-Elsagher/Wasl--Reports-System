/* The Arabic face of a time or a date field.
   A phone's own time and date pickers print themselves in the phone's language, which is not
   always Arabic, so on an Arabic page every time and date field also carries the value written
   the way the page writes it: ٢١/١٢/٢٠٢٦ for a date, ٥:٠٠ م for a time. The field itself keeps
   working exactly as before; the written value sits under it and follows every change. */
(function () {
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  function digits(s) {
    return String(s == null ? '' : s).replace(/[0-9]/g, function (d) { return AR_DIGITS.charAt(Number(d)); });
  }
  function isArabic() {
    if (document.documentElement.getAttribute('lang') === 'ar') return true;
    if (document.documentElement.getAttribute('dir') === 'rtl') return true;
    try {
      if (window.WASL_LANG && typeof window.WASL_LANG.get === 'function') return window.WASL_LANG.get() === 'ar';
    } catch (e) {}
    return false;
  }
  /* 17:00 -> ٥:٠٠ م, 00:30 -> ١٢:٣٠ ص */
  function clock(hhmm) {
    var m = String(hhmm == null ? '' : hhmm).match(/^(\d{1,2}):(\d{2})/);
    if (!m) return '';
    var h = Number(m[1]), mi = m[2];
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return digits(String(h12)) + ':' + digits(mi) + ' ' + suffix;
  }
  /* 2026-12-21 -> ٢١/١٢/٢٠٢٦ */
  function day(iso) {
    var m = String(iso == null ? '' : iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    return digits(m[3]) + '/' + digits(m[2]) + '/' + digits(m[1]);
  }
  function written(el, value) {
    if (el.getAttribute('type') === 'time') return clock(value);
    return day(value);
  }
  /* the field and its written value sit one under the other, and the pair takes the place the
     field had in its row, so a day's row keeps its shape */
  function faceOf(el) {
    /* a date or time field drawn by wasl-dateface.js is already its own box: leave it alone */
    try { if (el.closest && el.closest('.dateface')) return null; } catch (e) {}
    var parent = el.parentNode;
    if (parent && parent.className && String(parent.className).indexOf('ar-face-wrap') > -1) {
      var found = parent.querySelector('.ar-face');
      if (found) return found;
    }
    var row = parent && parent.className ? String(parent.className) : '';
    var w = document.createElement('span');
    w.className = 'ar-face-wrap';
    /* the wrapper takes the width the field had, not its own shrink-to-fit width: an inline
       wrapper inside a row collapses the date box to a sliver on a phone */
    w.style.cssText = 'display:flex;width:100%;flex-direction:column;gap:2px;align-items:stretch;min-width:0;';
    if (row.indexOf('dtime') > -1) w.style.flex = '0 0 118px';
    parent.insertBefore(w, el);
    w.appendChild(el);
    el.style.width = '100%';
    el.style.flex = '0 0 auto';
    var span = document.createElement('span');
    span.className = 'ar-face';
    span.setAttribute('dir', 'rtl');
    span.style.cssText = 'display:block;font-size:12px;font-weight:700;color:#7a6a52;white-space:nowrap;text-align:center;';
    w.appendChild(span);
    return span;
  }
  function paint(el) {
    if (!el || !el.getAttribute) return;
    var type = el.getAttribute('type');
    if (type !== 'time' && type !== 'date') return;
    if (!isArabic()) return;
    /* a day's own row keeps the phone's time field as it is: the row has one line and the
       phone writes that field in the phone's language already */
    if (el.closest && el.closest('.day-times')) return;
    var text = written(el, el.value);
    var span = faceOf(el);
    if (!span) return;   /* a field drawn by wasl-dateface.js writes its own face */
    if (span.textContent !== text) span.textContent = text;
    span.style.display = text ? 'block' : 'none';
  }
  function paintAll(root) {
    var scope = root && root.querySelectorAll ? root : document;
    [].forEach.call(scope.querySelectorAll('input[type="time"],input[type="date"]'), paint);
    if (root && root.getAttribute && (root.getAttribute('type') === 'time' || root.getAttribute('type') === 'date')) paint(root);
  }
  function start() {
    /* the page decides its language while it loads, so the written values are painted now and
       again for the first few seconds; nothing is added at all on an English page */
    paintAll(document);
    var rounds = 0;
    var tick = setInterval(function () {
      paintAll(document);
      if (++rounds > 20) clearInterval(tick);
    }, 500);
    /* a value she picks, and a row the page draws later, both get their written face */
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (el && el.getAttribute && (el.getAttribute('type') === 'time' || el.getAttribute('type') === 'date')) paint(el);
    }, true);
    document.addEventListener('input', function (e) {
      var el = e.target;
      if (el && el.getAttribute && (el.getAttribute('type') === 'time' || el.getAttribute('type') === 'date')) paint(el);
    }, true);
    try {
      var seen = new WeakSet();
      var watch = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var added = records[i].addedNodes || [];
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (!node || node.nodeType !== 1) continue;
            if (node.className && String(node.className).indexOf('ar-face') > -1) continue;
            if (seen.has(node)) continue;
            seen.add(node);
            paintAll(node);
          }
        }
      });
      watch.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.WASL_AR_FACE = { clock: clock, day: day, digits: digits, paintAll: function () { paintAll(document); } };
})();
