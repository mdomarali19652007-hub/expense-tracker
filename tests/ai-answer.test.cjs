/** The chat's answer cards: their figures must equal the saved records and the sentence they replace. */
const test = require('node:test');
const assert = require('node:assert/strict');

const { answerCard, matchesCard } = require('../.test-build/ai-answer.js');
const { runAiReadAction } = require('../.test-build/ai-actions.js');

const NOW = new Date(2026, 11, 27, 21, 40);
const at = (m, d, y = 2026) => new Date(y, m - 1, d, 12).toISOString();
const tx = (id, title, amount, category, date, type = 'expense') => ({ id, title, amount, category, type, date, method: 'cash', accountId: 'cash' });
const cat = (id, label, kind = 'expense') => ({ id, label, kind, icon: 'x', color: '#000' });
const transactions = [
  tx('a', 'Kacchi', 450, 'food', at(12, 27)), tx('b', 'Bus', 40, 'transport', at(12, 27)), tx('c', 'Lunch', 50, 'food', at(12, 27)),
  tx('d', 'Internet', 1500, 'bills', at(12, 20)), tx('e', 'Salary', 5000, 'salary', at(12, 5), 'income'), tx('f', 'Old shirt', 900, 'shopping', at(11, 3)),
];
const ctx = (over = {}) => ({
  categories: [cat('food', 'Food & Dining'), cat('transport', 'Transport'), cat('bills', 'Bills'), cat('shopping', 'Shopping'), cat('salary', 'Salary', 'income')],
  accounts: [{ id: 'cash', name: 'Cash', type: 'cash', openingBalance: 100 }], transactions, budgets: { food: 400, bills: 2000 }, monthlyBudget: 3000,
  rollover: null, goals: [], recurringRules: [], currency: 'BDT', decimals: 0, defaultAccount: {}, now: NOW, ...over,
});
const act = (type, over = {}) => ({ type, screen: null, period: 'month', query: '', account: null, category: null, amount: null, name: '', date: null, deadline: null, startDate: null, endDate: null, ...over });
const TODAY = { startDate: '2026-12-27', endDate: '2026-12-27' };
const plain = (s) => s.replace(/\.00/g, '');
const stats = (c) => Object.fromEntries(c.stats.map((s) => [s.label, plain(s.value)]));
const rows = (c) => c.rows.map((r) => `${r.label} ${plain(r.value)}`);

test('today: total, received, net, count and the biggest categories', () => {
  const c = answerCard(act('monthly_summary', TODAY), ctx());
  assert.equal(c.title, 'Today');
  assert.deepEqual([c.figure.label, plain(c.figure.value)], ['Spent', '৳540']);
  assert.deepEqual(stats(c), { Received: '৳0', Net: '-৳540', Expenses: '3' });
  assert.deepEqual(rows(c), ['Food & Dining ৳500', 'Transport ৳40']);
  assert.equal(c.rows[0].detail, '93%');
});

test('the card leads with income only when income was asked about', () => {
  const lead = (requestText) => plain(answerCard(act('monthly_summary'), ctx({ requestText })).figure.value);
  assert.equal(lead('How much did I earn this month?'), '৳5,000');
  assert.equal(lead('এই মাসে কত আয় করেছি?'), '৳5,000');
  assert.equal(lead('income and expenses this month'), '৳2,040');
  assert.equal(lead('এই মাসে কত খরচ করেছি?'), '৳2,040');
});

test('a Bangla question gets a Bangla card', () => {
  const c = answerCard(act('monthly_summary', TODAY), ctx({ requestText: 'আজ কত টাকা খরচ করেছি?' }));
  assert.deepEqual([c.title, c.figure.label, c.stats[0].label], ['আজ', 'খরচ', 'আয়']);
});

test('every figure on a card also appears in the sentence it replaces', () => {
  for (const [action, over] of [
    [act('monthly_summary', TODAY)], [act('monthly_summary', { period: 'week' })], [act('account_balance', { account: 'cash' })], [act('category_breakdown')],
    [act('category_summary', { category: 'food' })], [act('budget_status')], [act('budget_status'), { monthlyBudget: 0 }], [act('budget_status'), { monthlyBudget: 1000 }],
    [act('top_expenses')], [act('find_transactions', { query: 'bus' })], [act('financial_forecast')],
  ]) {
    const c = answerCard(action, ctx(over));
    const text = plain(runAiReadAction(action, ctx(over)));
    // These sentences named one category or none; the card lists more.
    const shown = c.rows.slice(0, { monthly_summary: 1, category_summary: 0 }[action.type] ?? 99);
    const figures = [action.type === 'category_breakdown' ? null : c.figure?.value, ...shown.map((r) => r.value)].filter(Boolean).map((v) => plain(v).replace('~', ''));
    for (const f of figures) assert.ok(text.includes(f), `${action.type}: ${f} is not in "${text}"`);
  }
});

test('a breakdown of one category shows only that category', () => {
  const c = answerCard(act('category_breakdown', { ...TODAY, category: 'food' }), ctx());
  assert.deepEqual([c.title, plain(c.figure.value), c.rows.length], ['Food & Dining', '৳500', 2]);
});

test('by category: the total is the sum of its rows', () => {
  const c = answerCard(act('category_breakdown'), ctx());
  assert.equal(plain(c.figure.value), '৳2,040');
  assert.deepEqual(rows(c), ['Bills ৳1,500', 'Food & Dining ৳500', 'Transport ৳40']);
});

test('budget: what is left, and over budget in red', () => {
  const ok = answerCard(act('budget_status'), ctx());
  assert.deepEqual([ok.figure.label, plain(ok.figure.value), ok.figure.tone], ['Left to spend', '৳960', undefined]);
  assert.equal(plain(ok.rows[0].detail), '৳100 over ৳400');
  const over = answerCard(act('budget_status'), ctx({ monthlyBudget: 2000 }));
  assert.deepEqual([over.figure.label, plain(over.figure.value), over.figure.tone], ['Over budget', '৳40', 'neg']);
});

test('day by day covers every day, and its days add up to the total', () => {
  const c = answerCard(act('daily_breakdown', { startDate: '2026-12-18', endDate: '2026-12-27' }), ctx());
  assert.equal(c.rows.length, 10);
  assert.equal(c.rows[0].label, 'Today');
  assert.equal(plain(c.figure.value), '৳2,040');
  assert.equal(stats(c)['Highest day'], 'Dec 20');
  assert.ok(c.rows.every((r) => r.share >= 0 && r.share <= 1));
});

test('lists link to their transactions and dates are readable', () => {
  const found = answerCard(act('find_transactions', { period: 'all', query: 'shirt' }), ctx());
  assert.deepEqual([found.rows[0].txId, found.rows[0].detail], ['f', 'Tue, Nov 3']);
  assert.equal(matchesCard(transactions.slice(0, 2), NOW).title, '2 matches');
  assert.equal(answerCard(act('monthly_summary', { startDate: '2026-12-14', endDate: '2026-12-20' }), ctx()).title, 'Dec 14 – Dec 20');
});

test('nothing to show falls back to a sentence, and an empty period never divides by zero', () => {
  const empty = ctx({ transactions: [], budgets: {} });
  for (const type of ['top_expenses', 'find_transactions', 'category_breakdown', 'goal_status', 'recurring_insights', 'none', 'set_monthly_budget']) assert.equal(answerCard(act(type), empty), null, type);
  for (const type of ['monthly_summary', 'budget_status', 'daily_breakdown', 'financial_forecast']) assert.doesNotMatch(JSON.stringify(answerCard(act(type), empty)), /NaN|Infinity/, type);
  assert.doesNotMatch(JSON.stringify(answerCard(act('category_summary', { category: 'food' }), empty)), /NaN|null/);
  const goal = answerCard(act('goal_status'), ctx({ goals: [{ id: 'g', name: 'Laptop', target: 20000, saved: 5000, icon: 'x', color: '#000' }] }));
  assert.equal(plain(goal.rows[0].detail), '25% of ৳20,000');
});

test('removing the monthly budget also drops the money carried into it', () => {
  const { carriedInto, startRollover, withBudget } = require('../.test-build/rollover.js');
  const november = startRollover(1000, new Date(2026, 10, 1));
  assert.equal(carriedInto(november, transactions, NOW), 100);
  const removed = withBudget(november, 0, NOW);
  assert.equal(carriedInto(removed, transactions, NOW), 0);
  assert.equal(carriedInto(removed, transactions, new Date(2027, 0, 5)), 0);
  assert.equal(carriedInto(withBudget(removed, 2000, NOW), transactions, NOW), 100);
});

test('a budget or limit of 0 is described as removing it', () => {
  const { describePendingAction } = require('../.test-build/ai-actions.js');
  assert.match(describePendingAction(act('set_monthly_budget', { amount: 0 })), /^Remove your monthly budget/);
  assert.match(describePendingAction(act('set_category_budget', { amount: 0, category: 'food' })), /^Remove the .+ limit/);
  assert.match(describePendingAction(act('set_monthly_budget', { amount: 500 })), /500/);
});

test('a tiny budget never makes limits smaller than the currency can show', () => {
  const { applySplit, sumOf } = require('../.test-build/limits.js');
  const { setCurrency } = require('../.test-build/format.js');
  const split = { food: 0.26, transport: 0.09, bills: 0.65 };
  const ids = Object.keys(split);
  setCurrency('BDT');
  for (const budget of [0, 1, 7, 50, 99, 100, 5000]) {
    const limits = applySplit(split, budget, ids);
    assert.ok(Object.values(limits).every(Number.isInteger), `${budget}: ${JSON.stringify(limits)}`);
    assert.ok(sumOf(limits) <= budget, `${budget}: ${JSON.stringify(limits)}`);
  }
  setCurrency('USD');
  assert.deepEqual(applySplit(split, 10, ids), { food: 2.6, transport: 0.9, bills: 6.5 });
  setCurrency('BDT');
});
