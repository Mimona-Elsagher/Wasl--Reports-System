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
vm.createContext(ctx);
vm.runInContext(code, ctx);
const TEACHERS = ['Hana Ali', 'Ahmed Hassan', 'Mahmoud Hany', 'Sara Hanna', 'Yousef Kamal'];
const STUDENTS = ['Haroun Alqirsh', 'Heba Sabry', 'Ali Hatem'];
vm.runInContext('readNames = function (kind) { return kind === "student" ? ' + JSON.stringify(STUDENTS) + ' : ' + JSON.stringify(TEACHERS) + '; }', ctx);
const ask = (role, prefix) => ctx.suggestNames({ role, prefix }).names;

console.log('empty prefix      ->', JSON.stringify(ask('teacher', '')), '| student empty ->', JSON.stringify(ask('student', '')));
console.log('teacher "ha"      ->', JSON.stringify(ask('teacher', 'ha')));
console.log('teacher "HA"      ->', JSON.stringify(ask('teacher', 'HA')));
console.log('student 1 char "h"->', JSON.stringify(ask('student', 'h')));
console.log('student 2 "ha"    ->', JSON.stringify(ask('student', 'ha')));
console.log('student "a" (mid) ->', JSON.stringify(ask('student', 'a')));
console.log('unknown role      ->', JSON.stringify(ask('admin', 'ha')));
const many = Array.from({ length: 15 }, (_, i) => 'Zed ' + i);
vm.runInContext('readNames = function () { return ' + JSON.stringify(many) + '; }', ctx);
console.log('cap               ->', ask('teacher', 'z').length);
const payload = JSON.stringify(ctx.suggestNames({ role: 'teacher', prefix: 'ha' }));
console.log('payload keys      ->', Object.keys(JSON.parse(payload)).join(','));
console.log('no pass/report    ->', !/pass|report|token/i.test(payload));
