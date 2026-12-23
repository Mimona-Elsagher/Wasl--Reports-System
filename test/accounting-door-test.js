/* The accounting door: support holds the money screens only after the accounting password is
   typed on that phone; administration never needs it. node test/accounting-door-test.js */
const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync(__dirname + '/../bridge/Code.gs', 'utf8');
const cache = {}, props = {};

const ctx = {
  Utilities: { getUuid: (() => { let n = 0; return () => 'abcd1234-efgh-5678-ijkl-' + String(++n).padStart(12, '0'); })() },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
  Logger: { log() {} },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  SpreadsheetApp: { openById: () => ({ getSheetByName: () => null, insertSheet: () => ({}) }) },
  console
};
vm.createContext(ctx);
vm.runInContext(code, ctx);

/* the Settings tab's B5, as the bridge reads it */
let SET = 'acc-secret';
ctx.cellPass = () => SET;

let fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); }
  else console.log('PASS  ' + name + (extra ? '  ' + extra : ''));
}
function codeOf(fn) {
  try { return String(fn()); } catch (e) { return String(e && e.message || e); }
}

/* 1. the password itself */
const support = { __role: 'support', __staff: 'Aziza Elnelly' };
let out = codeOf(() => ctx.accountUnlock({ __role: 'support', __staff: 'Aziza', pass: 'wrong' }));
ok('a wrong password is refused', out === 'wrong-password', out);

const made = ctx.accountUnlock({ __role: 'support', __staff: 'Aziza', pass: 'acc-secret' });
ok('the right password opens it and hands back a token', !!(made && made.ok && made.token), JSON.stringify({ ok: made.ok, exp: !!made.exp }));
ok('the door token is its own role, not a second sign-in', ctx.readToken(made.token).role === 'accounting', ctx.readToken(made.token).role);

SET = '';
out = codeOf(() => ctx.accountUnlock({ __role: 'support', pass: '' }));
ok('an empty Settings cell says so instead of opening', out === 'no-password', out);
SET = 'acc-secret';

/* 2. the money calls */
ok('administration walks through without the door token', ctx.requireMoney({ __role: 'admin' }) === 'admin');
out = codeOf(() => ctx.requireMoney({ __role: 'support', __staff: 'Aziza' }));
ok('support without the door token is refused', out === 'accounting-locked', out);
out = codeOf(() => ctx.requireMoney({ __role: 'support', acc: made.token }));
ok('support with the door token gets in', out === 'support', out);
const plain = ctx.saveToken('Aziza', 'support');
out = codeOf(() => ctx.requireMoney({ __role: 'support', acc: plain.token }));
ok('a plain support token does not count as the door', out === 'accounting-locked', out);
out = codeOf(() => ctx.requireMoney({ __role: 'supervision', acc: made.token }));
ok('supervision never reaches the money', out === 'not-admin', out);

/* 3. a teacher keeps his own pay page without the door */
ok('a teacher never reaches the money screens through this door',
   codeOf(() => ctx.requireMoney({ __role: 'teacher' })) === 'not-admin');

/* 4. the same door through the real dispatcher, with a support session token */
const stok = ctx.saveToken('Aziza', 'support').token;
const viaPost = o => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }).getContent());
out = viaPost({ action: 'accountUnlock', token: stok, pass: 'acc-secret' });
ok('the dispatcher hands the door to a signed-in support phone', !!(out.ok && out.token), JSON.stringify({ ok: out.ok, error: out.error }));
out = viaPost({ action: 'accountUnlock', token: stok, pass: 'nope' });
ok('and refuses a wrong password through the dispatcher', out.error === 'wrong-password', out.error);

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
