const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync('/workspace/wasl/bridge/Code.gs', 'utf8');
const cache = {}, props = {};
const ctx = {
  Utilities: { getUuid: () => 'x' },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
  Logger: { log() {} }, console
};
vm.createContext(ctx); vm.runInContext(code, ctx);
const STAFF = [
  { row: 2, role: 'admin', name: 'Head', active: true },
  { row: 3, role: 'support', name: 'Sup1', active: true },
  { row: 4, role: 'supervision', name: 'Vis1', active: true }
];
vm.runInContext('readStaff = function () { return ' + JSON.stringify(STAFF) + '; };', ctx);
vm.runInContext('staffTab = function () { return { getRange: function(){ return { setValues: function(){} }; }, appendRow: function(){} }; };', ctx);
vm.runInContext('LockService = { getScriptLock: function(){ return { waitLock: function(){}, releaseLock: function(){} }; } };', ctx);
function tryIt(label, fn) { try { fn(); console.log(label, '-> allowed'); } catch (e) { console.log(label, '-> refused:', e.message); } }
tryIt('support adds admin row   ', () => ctx.staffSave({ __role: 'support', role: 'admin', name: 'X' }));
tryIt('support adds support row ', () => ctx.staffSave({ __role: 'support', role: 'support', name: 'X' }));
tryIt('admin adds admin row     ', () => ctx.staffSave({ __role: 'admin', role: 'admin', name: 'X' }));
tryIt('supervision adds admin   ', () => ctx.staffSave({ __role: 'supervision', role: 'admin', name: 'X' }));
tryIt('teacher writes staff      ', () => ctx.staffSave({ __role: 'teacher', role: 'support', name: 'X' }));
tryIt('support adds a student   ', () => ctx.requireNameEditor({ __role: 'support' }));
tryIt('teacher adds a student   ', () => ctx.requireNameEditor({ __role: 'teacher' }));
const all = ctx.publicStaff ? 'n/a' : '';
console.log('staffList for support hides admin ->', JSON.stringify(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'staffList', token: '' }) } }).getContent().slice(0, 120)));
