/** Usual expenses, the line shown after saving, the logging streak, and the badges built on it. */
const test = require('node:test');
const assert = require('node:assert/strict');

const { usualExpenses, savedLine, parseDays, markDay, unmarkDay, streak } = require('../.test-build/habits.js');
const { badgesFor } = require('../.test-build/badges.js');

const NOW = new Date(2026, 11, 28, 15, 0);
const at = (daysAgo, hour = 12) => new Date(2026, 11, 28 - daysAgo, hour).toISOString();
let n = 0;
const tx = (title, amount, category, daysAgo, over = {}) => ({ id: `tx-${n++}`, title, amount, category, type: 'expense', date: at(daysAgo), method: 'cash', accountId: 'cash', ...over });
const key = (daysAgo) => { const d = new Date(at(daysAgo)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const plain = (s) => s && s.replace(/\.00/g, '');

test('usuals: repeated expenses, most frequent first, using the newest details', () => {
  const txs = [
    tx('bus', 40, 'transport', 1, { accountId: 'bkash' }), tx('Lunch', 250, 'food', 1), tx('Bus ', 40, 'transport', 2),
    tx('Bus', 40, 'transport', 3), tx('Lunch', 250, 'food', 4), tx('Shoes', 3000, 'shopping', 5),
  ];
  const u = usualExpenses(txs, NOW);
  assert.deepEqual(u.map((x) => [x.title, x.amount]), [['bus', 40], ['Lunch', 250]]);
  assert.equal(u[0].accountId, 'bkash');
});

test('usuals: leaves out income, automatic repeats, old habits and one-offs, and keeps to the limit', () => {
  const twice = (title, amount, over, days = [1, 2]) => days.map((d) => tx(title, amount, 'food', d, typeof over === 'function' ? over(d) : over));
  const txs = [
    ...twice('Pay', 900, { type: 'income' }), ...twice('Netflix', 500, (d) => ({ id: `rec-rule-1-${d}` })), ...twice('Old', 10, {}, [70, 80]),
    ...twice('Tea', 20), ...twice('Tea', 30, {}, [1]), ...twice('A', 1), ...twice('B', 2), ...twice('C', 3), ...twice('D', 4),
  ];
  const u = usualExpenses(txs, NOW);
  assert.equal(u.length, 4);
  assert.ok(u.every((x) => ['Tea', 'A', 'B', 'C', 'D'].includes(x.title) && x.amount !== 30));
  assert.deepEqual(usualExpenses([], NOW), []);
});

test('saved line: category limit first, then the month, then the day', () => {
  const a = tx('Lunch', 300, 'food', 0);
  const txs = [a, tx('Dinner', 500, 'food', 3), tx('Bus', 100, 'transport', 0), tx('Last month', 999, 'food', 40)];
  assert.equal(plain(savedLine(a, txs, { limit: 2000, budget: 5000, label: 'Food', now: NOW })), '৳1,200 left for Food this month');
  assert.equal(plain(savedLine(a, txs, { limit: 700, budget: 5000, label: 'Food', now: NOW })), 'Food is ৳100 over its limit');
  assert.equal(plain(savedLine(a, txs, { limit: 800, budget: 5000, label: 'Food', now: NOW })), 'Food has reached its limit');
  assert.equal(plain(savedLine(a, txs, { limit: 0, budget: 5000, label: 'Food', now: NOW })), '৳4,100 left in your budget this month');
  assert.equal(plain(savedLine(a, txs, { limit: 0, budget: 600, label: 'Food', now: NOW })), 'You’re ৳300 over this month’s budget');
  assert.equal(plain(savedLine(a, txs, { limit: 0, budget: 0, label: 'Food', now: NOW })), '৳400 spent today');
});

test('saved line: income shows the month, and other months say nothing', () => {
  const pay = tx('Salary', 5000, 'salary', 1, { type: 'income' });
  assert.equal(plain(savedLine(pay, [pay], { limit: 0, budget: 0, label: 'Salary', now: NOW })), '৳5,000 received this month');
  const old = tx('Lunch', 300, 'food', 40);
  assert.equal(savedLine(old, [old], { limit: 2000, budget: 5000, label: 'Food', now: NOW }), null);
  const yesterday = tx('Lunch', 300, 'food', 1);
  assert.equal(savedLine(yesterday, [yesterday], { limit: 0, budget: 0, label: 'Food', now: NOW }), null);
});

test('no-spend days: saved as text, ignoring anything damaged', () => {
  assert.deepEqual(parseDays(''), []);
  assert.deepEqual(parseDays('2026-12-27,oops,2026-12-27,2026-13-45,2026-12-26'), ['2026-12-26', '2026-12-27']);
  const saved = markDay('2026-12-26', NOW);
  assert.equal(saved, '2026-12-26,2026-12-28');
  assert.equal(markDay(saved, NOW), saved);
  assert.equal(unmarkDay(saved, NOW), '2026-12-26');
});

test('streak: counts logged days, and today is still open until it ends', () => {
  const s = streak([tx('a', 1, 'food', 1), tx('b', 1, 'food', 1), tx('c', 1, 'food', 2)], '', NOW);
  assert.equal(s.days, 2);
  assert.equal(s.today, 'open');
  assert.deepEqual(s.week, [false, false, false, false, true, true, false]);
  assert.equal(streak([tx('a', 1, 'food', 0)], '', NOW).today, 'logged');
});

test('streak: up to two missed days pause it, three start a new one', () => {
  assert.equal(streak([tx('a', 1, 'food', 0), tx('b', 1, 'food', 3), tx('c', 1, 'food', 4)], '', NOW).days, 3);
  assert.equal(streak([tx('a', 1, 'food', 0), tx('b', 1, 'food', 4)], '', NOW).days, 1);
  assert.equal(streak([tx('a', 1, 'food', 3)], '', NOW).days, 1);
  assert.equal(streak([tx('a', 1, 'food', 4)], '', NOW).days, 0);
});

test('streak: a no-spend day counts until something is spent; automatic, moved and future money does not', () => {
  const marked = [key(0), key(1)].join(',');
  assert.deepEqual([streak([], marked, NOW).days, streak([], marked, NOW).today], [2, 'nospend']);
  assert.equal(streak([tx('a', 1, 'food', 0)], marked, NOW).today, 'logged');
  const none = [tx('Rent', 1, 'bills', 0, { id: 'rec-r1-2026-12-28' }), tx('Move', 1, 'transfer', 0, { type: 'transfer' }), tx('Later', 1, 'food', -2)];
  assert.deepEqual([streak(none, '', NOW).days, streak(none, '', NOW).today], [0, 'open']);
});

test('badges: a forgotten day is not a no-spend day, and one old entry is not a week of tracking', () => {
  const earned = (txs, days) => Object.fromEntries(badgesFor(txs, {}, days, NOW).map((b) => [b.key, b.earned]));
  const gappy = [tx('a', 1, 'food', 0), tx('b', 1, 'food', 9)];
  assert.deepEqual([earned(gappy, '').week, earned(gappy, '').nospend], [false, false]);
  assert.equal(earned(gappy, key(3)).nospend, true);
  assert.equal(earned(gappy, key(0)).nospend, false, 'today is not over');
  assert.equal(earned(gappy, key(9)).nospend, false, 'money was spent that day');
  assert.equal(earned([0, 1, 2, 5, 6, 9, 12].map((d) => tx('x', 1, 'food', d)), '').week, true);
});
