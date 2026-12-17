const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync('/workspace/wasl/bridge/Code.gs', 'utf8');
const cache = {}, props = {};
const ctx = {
  Utilities: { getUuid: () => 'abcd1234-efgh-5678-ijkl-9012-mnop-3456qrst' },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
  Logger: { log() {} },
  console
};
vm.createContext(ctx);
vm.runInContext(code, ctx);
const body = r => JSON.parse(r.getContent());

console.log('VERSION', vm.runInContext('VERSION', ctx));
console.log('1 unauth GET find  ->', JSON.stringify(body(ctx.doGet({ parameter: { action: 'find', kind: 'daily' } }))));
console.log('2 bogus token      ->', JSON.stringify(body(ctx.doGet({ parameter: { action: 'find', kind: 'daily', token: 'nope' } }))));
console.log('3 unauth POST find ->', JSON.stringify(body(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'findAll' }) } }))));
const made = ctx.saveToken('Menna', 'admin');
const b2 = { action: 'findAll', token: made.token };
const who = ctx.requireToken(b2, null);
console.log('4 good token       -> name=' + who.name + ' role=' + who.role + ' body.__role=' + b2.__role);
const old = ctx.saveToken('Old', 'admin');
const k = 'wasl_tok_' + old.token;
const p = JSON.parse(cache[k]); p.exp = Date.now() - 1000; cache[k] = JSON.stringify(p);
console.log('5 expired token    ->', JSON.stringify(body(ctx.doGet({ parameter: { action: 'find', token: old.token } }))));
console.log('6 ping (open)      ->', JSON.stringify(body(ctx.doGet({ parameter: { action: 'ping' } }))));
