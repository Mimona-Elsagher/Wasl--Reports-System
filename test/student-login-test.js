/* A student signs in with his full name and the one password in Settings B6, the same one the
   teachers start with. node test/student-login-test.js */
const { fixture } = require('./_head.js');
let fails = 0;
function ok(n, c, x) { if (!c) { fails++; console.log('FAIL  ' + n + (x ? '  ' + x : '')); } else console.log('PASS  ' + n + (x ? '  ' + x : '')); }
const { ctx } = fixture();
function call(body) {
  const res = ctx.doPost({ postData: { contents: JSON.stringify(body) } });
  const txt = res && res.getContent ? res.getContent() : String(res);
  try { return JSON.parse(txt); } catch (e) { return { raw: txt }; }
}
const admin = call({ action: 'login', role: 'admin', name: 'Mimona Elsagher', pass: 'adminpass1' }).token;
call({ action: 'teacherStartPassSet', token: admin, newPass: 'start1234' });

let r = call({ action: 'login', role: 'student', name: 'Haroun Alqirsh', pass: 'start1234' });
ok('the shared password signs a student in', r.ok === true && r.name === 'Haroun Alqirsh', JSON.stringify(r).slice(0, 120));
ok('and he gets his own token', !!(r.token && r.token.length > 10));

r = call({ action: 'login', role: 'student', name: 'Haroun Alqirsh', pass: 'wrong' });
ok('a wrong password is refused', r.ok === false && r.error === 'wrong-password', JSON.stringify(r).slice(0, 100));

r = call({ action: 'login', role: 'student', name: 'Haroun Alqirsh' });
ok('no password at all is refused', r.ok === false && r.error === 'wrong-password', JSON.stringify(r).slice(0, 100));

r = call({ action: 'login', role: 'student', name: 'Nobody Here', pass: 'start1234' });
ok('a name that is not in the list is refused', r.ok === false && r.error === 'unknown-name', JSON.stringify(r).slice(0, 100));

/* with no starting password set, nobody is let in on an empty one */
const { ctx: ctx2 } = fixture();
const res2 = ctx2.doPost({ postData: { contents: JSON.stringify({ action: 'login', role: 'student', name: 'Haroun Alqirsh', pass: '' }) } });
const j2 = JSON.parse(res2.getContent());
ok('an unset starting password lets nobody in', j2.ok === false && j2.error === 'no-start-password', JSON.stringify(j2).slice(0, 100));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
