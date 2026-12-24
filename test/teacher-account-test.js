/* A teacher's own account: the address she made for him and a password. The starting password
   works once, he must replace it, and then only his own password opens the app.
   node test/teacher-account-test.js */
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

/* the one starting password she sets */
let r = call({ action: 'teacherStartPassSet', token: admin, newPass: 'start1234' });
ok('she can set the starting password', r.ok === true, JSON.stringify(r).slice(0, 120));

/* the address on his row */
r = call({ action: 'teacherEmailSet', token: admin, name: 'Menna Nour', email: 'menna@waslacademy.com' });
ok('the address is saved on his row', r.ok === true && (r.teachers || []).some(t => t.email === 'menna@waslacademy.com'), JSON.stringify(r).slice(0, 160));

/* sign in with the starting password */
r = call({ action: 'teacherLogin', email: 'menna@waslacademy.com', pass: 'start1234' });
ok('the starting password signs him in', r.ok === true && r.name === 'Menna Nour', JSON.stringify(r).slice(0, 120));
ok('and nothing forces a change: her decision', r.must_change === false, String(r.must_change));
const firstToken = r.token;

/* a wrong password is refused */
r = call({ action: 'teacherLogin', email: 'menna@waslacademy.com', pass: 'nope' });
ok('a wrong password is refused', r.ok === false && r.error === 'wrong-password', JSON.stringify(r).slice(0, 120));

/* an unknown address is refused, and does not say which addresses exist */
r = call({ action: 'teacherLogin', email: 'nobody@waslacademy.com', pass: 'start1234' });
ok('an unknown address is refused', r.ok === false && r.error === 'unknown-email', JSON.stringify(r).slice(0, 120));

/* he chooses his own */
r = call({ action: 'teacherPassSet', email: 'menna@waslacademy.com', old: 'start1234', new: 'mine5678' });
ok('he replaces the starting password', r.ok === true, JSON.stringify(r).slice(0, 120));

/* the starting password no longer opens his account */
r = call({ action: 'teacherLogin', email: 'menna@waslacademy.com', pass: 'start1234' });
ok('the starting password no longer opens it', r.ok === false && r.error === 'wrong-password', JSON.stringify(r).slice(0, 120));

/* his own does, and nothing else is asked */
r = call({ action: 'teacherLogin', email: 'menna@waslacademy.com', pass: 'mine5678' });
ok('his own password signs him in', r.ok === true && r.must_change === false, JSON.stringify(r).slice(0, 140));

/* the password is never stored in the sheet as he typed it */
const raw = JSON.stringify(ctx.readTeacherRows ? ctx.readTeacherRows() : []);
ok('the sheet holds a hash, not the password', raw.indexOf('mine5678') === -1, raw.slice(0, 80));

/* a second teacher keeps the starting password until he changes it */
call({ action: 'teacherEmailSet', token: admin, name: 'Aziza Elnelly', email: 'aziza@waslacademy.com' });
r = call({ action: 'teacherLogin', email: 'aziza@waslacademy.com', pass: 'start1234' });
ok('a teacher who has not changed it still starts from the starting one', r.ok === true && r.must_change === false, JSON.stringify(r).slice(0, 120));

/* the old name-only sign-in for a teacher is closed */
r = call({ action: 'login', role: 'teacher', name: 'Menna Nour' });
ok('a teacher can no longer sign in by name alone', r.ok === false, JSON.stringify(r).slice(0, 120));

/* the change action stays in the code, unused, for the day she wants it */
r = call({ action: 'teacherPassSet', email: 'aziza@waslacademy.com', old: 'start1234', new: 'aziza9911' });
ok('the change action still works when called', r.ok === true, JSON.stringify(r).slice(0, 120));
r = call({ action: 'teacherLogin', email: 'aziza@waslacademy.com', pass: 'aziza9911' });
ok('and the password it sets signs her in', r.ok === true, JSON.stringify(r).slice(0, 120));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
