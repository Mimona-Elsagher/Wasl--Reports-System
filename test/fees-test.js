/* The monthly amount, the payment day of a month that is too short, and the two receipts.
   node test/fees-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const code = fs.readFileSync(__dirname + '/../bridge/Code.gs', 'utf8');
const { makeSheet, boot } = (function () {
  /* the shared sheet emulator, taken from _head.js without its own fixtures */
  const src = fs.readFileSync(__dirname + '/_head.js', 'utf8');
  const sandbox = { module: {}, require, console, __dirname };
  vm.createContext(sandbox);
  vm.runInContext(src.replace(/module\.exports=.*;\s*$/, 'module.exports={makeSheet,boot};'), sandbox);
  return sandbox.module.exports;
})();

let fails = 0;
function ok(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  ' + extra : ''));
  if (!cond) fails++;
}
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }

function fixture() {
  const settings = makeSheet('Settings', [
    ['Setting', 'Value'], ['Delete password', 'delpass1'],
    ['Admin password', 'adminpass1'], ['Support & supervision password', 'supportpass1']
  ]);
  const staff = makeSheet('Staff', [['الدور', 'الاسم', 'مفعّل', 'أضيف في'],
    ['admin', 'Mimona Elsagher', 'نعم', '2026-12-01'], ['support', 'Rabab', 'نعم', '2026-12-01']]);
  const teacher = makeSheet('Teacher', [['الاسم'], ['Menna Nour']]);
  const student = makeSheet('Student', [
    ['الاسم', 'المنطقة', 'العمر', 'اللغة', 'بدأ من', 'رابط الزوم', 'المنطقة كما كُتبت'],
    ['Haroun Alqirsh', 'Africa/Cairo', '9', 'عربي', '2026-01-31', '', ''],
    ['Salem KSA', 'Asia/Riyadh', '11', 'عربي', '2026-01-01', '', ''],
    ['Late Start', 'Africa/Cairo', '10', 'عربي', '2026-02-30', '', '']
  ]);
  const daily = makeSheet('Daily', [['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id']]);
  const monthly = makeSheet('Monthly', [['التاريخ', 'المعلم', 'الطالب', 'التقرير', 'وقت الإضافة', 'بواسطة', 'lesson_id']]);
  const ctx = boot({ Settings: settings, Staff: staff, Teacher: teacher, Student: student, Daily: daily, Monthly: monthly });
  return ctx;
}

const A = { __role: 'admin', __staff: 'Mimona Elsagher' };
const S = { __role: 'support', __staff: 'Rabab' };

/* --- the day she pays, in a month too short --- */
{
  const c = fixture();
  ok('starting on the 31st pays the 28th of February', c.payDayIn('2026-01-31', 2026, 2) === '2026-02-28', c.payDayIn('2026-01-31', 2026, 2));
  ok('and the 31st again in March, not the 28th', c.payDayIn('2026-01-31', 2026, 3) === '2026-03-31', c.payDayIn('2026-01-31', 2026, 3));
  ok('the 30th of April is the last day, so it stays', c.payDayIn('2026-01-30', 2026, 4) === '2026-04-30', c.payDayIn('2026-01-30', 2026, 4));
  ok('starting on the 29th pays the 28th in a short February', c.payDayIn('2026-01-29', 2026, 2) === '2026-02-28', c.payDayIn('2026-01-29', 2026, 2));
  ok('a plain day never moves', c.payDayIn('2026-01-01', 2026, 2) === '2026-02-01', c.payDayIn('2026-01-01', 2026, 2));
  ok('a leap February keeps the 29th', c.payDayIn('2026-01-29', 2028, 2) === '2028-02-29', c.payDayIn('2026-01-29', 2028, 2));
}

/* --- setting an amount, and reading it back --- */
{
  const c = fixture();
  ok('administration sets a student amount', c.feeSet(Object.assign({}, A, { student: 'Haroun Alqirsh', monthly_usd: '40', from_date: '2026-12-01' })).ok === true);
  ok('support sets one too, as with teacher rates', c.feeSet(Object.assign({}, S, { student: 'Salem KSA', monthly_usd: '55', from_date: '2026-12-01' })).ok === true);
  const fees = c.feeList(A).fees;
  ok('both amounts are there', fees.length === 2 && fees.filter(f => f.monthly_usd === 40).length === 1, JSON.stringify(fees));
  ok('a raised amount does not rewrite the earlier one',
     c.feeSet(Object.assign({}, A, { student: 'Haroun Alqirsh', monthly_usd: '50', from_date: '2027-01-01' })).ok === true &&
     c.feeOn(c.feeList(A).fees, 'Haroun Alqirsh', '2026-12-31').monthly_usd === 40 &&
     c.feeOn(c.feeList(A).fees, 'Haroun Alqirsh', '2027-01-01').monthly_usd === 50);
  ok('an empty amount is refused',
     err(() => c.feeSet(Object.assign({}, A, { student: 'Haroun Alqirsh', monthly_usd: '', from_date: '2026-12-01' }))) === 'bad amount');
  ok('a teacher cannot read the students money', err(() => c.feeList({ __role: 'teacher', __staff: 'Menna Nour' })) === 'not-admin');
}

/* --- who pays today --- */
{
  const c = fixture();
  c.feeSet(Object.assign({}, A, { student: 'Haroun Alqirsh', monthly_usd: '40', from_date: '2026-12-01' }));
  const feb = c.feesDue(Object.assign({}, A, { date: '2026-02-28' })).due;
  ok('on the 28th of February the 31st-starter is due', feb.filter(d => d.student === 'Haroun Alqirsh').length === 1, JSON.stringify(feb));
  ok('and so is the one who started on the 1st, on the 1st', c.feesDue(Object.assign({}, A, { date: '2026-02-01' })).due.filter(d => d.student === 'Salem KSA').length === 1);
  ok('nobody else is named on a quiet day', c.feesDue(Object.assign({}, A, { date: '2026-02-10' })).due.length === 0);
  ok('a student with no amount is still named on the day, with no amount',
     c.feesDue(Object.assign({}, A, { date: '2026-03-31' })).due.filter(d => d.student === 'Haroun Alqirsh')[0].amount === '');
  ok('a student with no start date is never named',
     c.feesDue(Object.assign({}, A, { date: '2026-12-01' })).due.filter(d => d.student === 'Late Start').length === 0);
}

/* --- the receipts --- */
{
  const c = fixture();
  c.feeSet(Object.assign({}, A, { student: 'Haroun Alqirsh', monthly_usd: '40', from_date: '2026-12-01' }));
  const st = c.receipt(Object.assign({}, A, { who: 'student', name: 'Haroun Alqirsh', month: '2026-02' }));
  ok('the student receipt is the payment, for that month', st.ok === true && st.amount === 40 && st.month === '2026-02', JSON.stringify(st));
  ok('it carries the payment day of that month', st.due_date === '2026-02-28', st.due_date);
  ok('and no attendance counts at all',
     st.done === undefined && st.absent === undefined && st.lessons === undefined && st.apologies === undefined, JSON.stringify(st));
  const tr = c.receipt(Object.assign({}, A, { who: 'teacher', name: 'Menna Nour', month: '2026-02' }));
  ok('the teacher receipt comes back with the pay fields',
     tr.ok === true && tr.amount === 0 && tr.lessons === 0 && tr.deductions === 0, JSON.stringify(tr));
  ok('a month must be named', err(() => c.receipt(Object.assign({}, A, { who: 'student', name: 'Haroun Alqirsh', month: '' }))) === 'missing month');
  ok('a name that is not a student is refused',
     err(() => c.receipt(Object.assign({}, A, { who: 'student', name: 'Nobody Here', month: '2026-02' }))) === 'no such student');
  ok('a teacher cannot build a receipt', err(() => c.receipt({ __role: 'teacher', __staff: 'Menna Nour', who: 'teacher', name: 'Menna Nour', month: '2026-02' })) === 'not-admin');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
