/* runs inside the rendered page: opens the teacher edit panel, saves a change, reports what it saw */
(function () {
  function txt(el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; }
  function vis(el) { return !!el && el.offsetParent !== null; }
  function rows() {
    return [].map.call(document.querySelectorAll('.item'), function (e) { return e.textContent.replace(/\s+/g, ' ').trim(); });
  }
  function finish(out) {
    /* a screenshot run only wants the page as a person sees it */
    if (!/dump=1/.test(location.search)) return;
    var d = document.createElement('div');
    d.id = 'probe';
    d.textContent = JSON.stringify(out);
    document.body.appendChild(d);
  }
  setTimeout(function () {
    var out = {};
    if (document.getElementById('total-amount')) {
      out.page = 'money';
      out.msg = txt(document.getElementById('msg'));
      out.total = txt(document.getElementById('total-amount'));
      out.sub = txt(document.getElementById('total-sub'));
      out.lines = [].map.call(document.querySelectorAll('#lines .line'), function (e) { return e.textContent.replace(/\s+/g, ' ').trim(); });
      out.rates = [].map.call(document.querySelectorAll('#rates .rate'), function (e) { return e.textContent.replace(/\s+/g, ' ').trim(); });
      return finish(out);
    }
    out.page = 'names';
    out.kind = /kind=teachers/.test(location.search) ? 'teachers' : 'students';
    out.langRowVisible = vis(document.getElementById('lang-row'));
    out.rateBoxVisible = vis(document.getElementById('new-rates'));
    out.ageRowVisible = vis(document.getElementById('age-row'));
    out.globes = document.querySelectorAll('[data-zone]').length;
    out.editButtons = document.querySelectorAll('[data-tedit]').length;
    out.oldEditButtons = document.querySelectorAll('[data-edit]').length;
    out.rows = rows();
    var edit = document.querySelector('[data-tedit="0"]');
    if (!edit) return finish(out);
    edit.click();
    out.editOpen = vis(document.getElementById('ed-0'));
    out.fields = ['nm-0', 'ez-0', 'ra-0', 're-0', 'rf-0'].filter(function (id) { return !!document.getElementById(id); });
    out.labels = [].map.call(document.querySelectorAll('#ed-0 label.fld'), function (e) { return e.textContent.trim(); });
    out.prefilled = {
      name: (document.getElementById('nm-0') || {}).value,
      country: (document.getElementById('ez-0') || {}).value,
      ar: (document.getElementById('ra-0') || {}).value,
      en: (document.getElementById('re-0') || {}).value,
      from: (document.getElementById('rf-0') || {}).value
    };
    if (/probe=open/.test(location.search)) return finish(out);
    if ((document.getElementById('nm-0') || {}).value !== undefined) document.getElementById('nm-0').value = 'Menna Nour Ali';
    if (!/mode=rename/.test(location.search)) {
      if (document.getElementById('ra-0')) document.getElementById('ra-0').value = '130';
      if (document.getElementById('rf-0')) document.getElementById('rf-0').value = '2026-12-20';
    }
    var save = document.querySelector('[data-tsave="0"]');
    if (save) save.click();
    setTimeout(function () {
      out.afterSaveMsg = txt(document.getElementById('add-msg'));
      out.rowsAfter = rows();
      finish(out);
    }, 1500);
  }, 2200);
})();
