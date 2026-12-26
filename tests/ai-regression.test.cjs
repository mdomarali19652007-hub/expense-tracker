const test = require('node:test');
const assert = require('node:assert/strict');

const { AiError, toReply, readyToSave } = require('../.test-build/ai-entry.js');
const {
  findActionMatches,
  requiresOlderHistory,
  runAiReadAction,
} = require('../.test-build/ai-actions.js');
const {
  aiActivityRetentionCutoff,
  sanitizeAiActivityInput,
} = require('../.test-build/ai-activity-policy.js');
const { claimOnce } = require('../.test-build/claim-once.js');

const now = new Date(2026, 11, 26, 18, 0, 0);
const categories = [
  { id: 'food', label: 'Food & Dining', kind: 'expense', icon: 'fast-food-outline', color: '#FFCF5C' },
  { id: 'transport', label: 'Transport', kind: 'expense', icon: 'car-outline', color: '#BBA8FF' },
  { id: 'shopping', label: 'Shopping', kind: 'expense', icon: 'bag-handle-outline', color: '#FFA3C0' },
  { id: 'bills', label: 'Bills', kind: 'expense', icon: 'flash-outline', color: '#86DCAB' },
  { id: 'education', label: 'Education', kind: 'expense', icon: 'school-outline', color: '#A9C1FF' },
  { id: 'fun', label: 'Entertainment', kind: 'expense', icon: 'film-outline', color: '#86CBFF' },
  { id: 'health', label: 'Health', kind: 'expense', icon: 'heart-outline', color: '#FFAA7A' },
  { id: 'other', label: 'Other', kind: 'expense', icon: 'ellipsis-horizontal-circle-outline', color: '#C9CCD3' },
  { id: 'salary', label: 'Salary', kind: 'income', icon: 'briefcase-outline', color: '#9BE7C4' },
  { id: 'freelance', label: 'Freelance', kind: 'income', icon: 'laptop-outline', color: '#C9F07A' },
  { id: 'allowance', label: 'Allowance', kind: 'income', icon: 'gift-outline', color: '#FFD89B' },
  { id: 'other_income', label: 'Other income', kind: 'income', icon: 'add-circle-outline', color: '#B8E6D0' },
];
const accounts = [
  { id: 'cash', name: 'Cash', type: 'cash', openingBalance: 1000, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'bank', name: 'Bank', type: 'bank', openingBalance: 500, createdAt: '2026-01-01T00:00:00.000Z' },
];
const context = (overrides = {}) => ({
  categories,
  accounts,
  transactions: [],
  budgets: { food: 5000, transport: 2000 },
  monthlyBudget: 10000,
  rollover: null,
  goals: [],
  currency: 'BDT',
  decimals: 2,
  defaultAccount: { expense: 'cash', income: 'bank' },
  now,
  ...overrides,
});
const emptyAction = (overrides = {}) => ({
  type: 'none',
  screen: null,
  period: 'month',
  query: '',
  account: null,
  category: null,
  amount: null,
  name: '',
  date: null,
  deadline: null,
  ...overrides,
});
const rawReply = ({ entries = [], action = emptyAction(), reply = 'Okay.', memories = [] } = {}) => ({
  reply, entries, action, memories,
});
const entry = (overrides = {}) => ({
  type: 'expense',
  title: 'Lunch',
  amount: 250,
  category: 'food',
  date: '2026-12-24',
  account: 'cash',
  to_account: null,
  repeat: 'none',
  note: null,
  ...overrides,
});
const tx = (overrides = {}) => ({
  id: 'tx-1',
  title: 'Lunch',
  amount: 250,
  category: 'food',
  type: 'expense',
  date: new Date(2026, 11, 24, 12).toISOString(),
  method: 'cash',
  accountId: 'cash',
  ...overrides,
});

test('parses a valid expense into an editable entry', () => {
  const result = toReply(rawReply({ entries: [entry()] }), context());
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].tx.title, 'Lunch');
  assert.equal(result.entries[0].tx.amount, 250);
  assert.equal(result.entries[0].tx.accountId, 'cash');
  assert.equal(result.entries[0].tx.category, 'food');
});

test('rounds amounts to the currency decimal precision', () => {
  const result = toReply(rawReply({ entries: [entry({ amount: 250.567 })] }), context({ decimals: 2 }));
  assert.equal(result.entries[0].tx.amount, 250.57);
});

test('uses whole-unit precision for currencies with zero decimals', () => {
  const result = toReply(rawReply({ entries: [entry({ amount: 251.6 })] }), context({ decimals: 0 }));
  assert.equal(result.entries[0].tx.amount, 252);
});

test('uses the category label when an entry title is blank', () => {
  const result = toReply(rawReply({ entries: [entry({ title: '   ' })] }), context());
  assert.equal(result.entries[0].tx.title, 'Food & Dining');
});

test('asks for an amount when it is zero', () => {
  const result = toReply(rawReply({ entries: [entry({ amount: 0 })] }), context());
  assert.equal(result.entries.length, 0);
  assert.match(result.text, /How much/i);
});

test('asks for an amount when it is negative', () => {
  const result = toReply(rawReply({ entries: [entry({ amount: -10 })] }), context());
  assert.equal(result.entries.length, 0);
  assert.match(result.text, /How much/i);
});

test('rejects an impossible calendar date', () => {
  assert.throws(
    () => toReply(rawReply({ entries: [entry({ date: '2026-02-30' })] }), context()),
    AiError,
  );
});

test('asks before adding an entry dated in the future', () => {
  const result = toReply(rawReply({ entries: [entry({ date: '2026-12-27' })] }), context());
  assert.equal(result.entries.length, 0);
  assert.match(result.text, /future|When was it paid/i);
});

test('routes an unknown expense category to Other', () => {
  const result = toReply(rawReply({ entries: [entry({ category: 'not-a-real-category' })] }), context());
  assert.equal(result.entries[0].tx.category, 'other');
});

test('uses the local default expense account when no account is named', () => {
  const result = toReply(rawReply({ entries: [entry({ account: null })] }), context());
  assert.equal(result.entries[0].tx.accountId, 'cash');
});

test('uses the local default income account when no account is named', () => {
  const result = toReply(rawReply({ entries: [entry({
    type: 'income', title: 'Salary', category: 'salary', account: null,
  })] }), context());
  assert.equal(result.entries[0].tx.accountId, 'bank');
  assert.equal(result.entries[0].tx.type, 'income');
});

test('returns multiple separate money movements without merging them', () => {
  const result = toReply(rawReply({
    entries: [entry({ title: 'Lunch', amount: 250 }), entry({ title: 'Bus', amount: 40, category: 'transport' })],
  }), context());
  assert.equal(result.entries.length, 2);
  assert.deepEqual(result.entries.map((item) => item.tx.amount), [250, 40]);
});

test('filters duplicate and sensitive memory suggestions', () => {
  const result = toReply(rawReply({
    memories: ['Prefers concise answers', 'Prefers concise answers', 'Salary arrives monthly', 'Likes dark mode'],
  }), context());
  assert.deepEqual(result.memories, ['Prefers concise answers', 'Likes dark mode']);
});

test('rejects a response with neither entries nor reply text', () => {
  assert.throws(() => toReply(rawReply({ reply: '', entries: [] }), context()), AiError);
});

test('unknown structured action types are downgraded to no action', () => {
  const result = toReply(rawReply({ action: emptyAction({ type: 'run_arbitrary_sql' }) }), context());
  assert.equal(result.action.type, 'none');
});

test('asks for a destination screen when navigate has no valid screen', () => {
  const result = toReply(rawReply({ action: emptyAction({ type: 'navigate', screen: 'root-shell' }) }), context());
  assert.equal(result.action.type, 'none');
  assert.match(result.text, /Which part/i);
});

test('asks for a valid expense category before setting a category budget', () => {
  const result = toReply(rawReply({
    action: emptyAction({ type: 'set_category_budget', amount: 500, category: 'unknown' }),
  }), context());
  assert.equal(result.action.type, 'none');
  assert.match(result.text, /account or category/i);
});

test('asks for an account when an account-balance request has none', () => {
  const result = toReply(rawReply({
    action: emptyAction({ type: 'account_balance', account: null }),
  }), context());
  assert.equal(result.action.type, 'none');
});

test('asks for a goal name before preparing a goal', () => {
  const result = toReply(rawReply({
    action: emptyAction({ type: 'create_goal', name: '', amount: 5000 }),
  }), context());
  assert.equal(result.action.type, 'none');
  assert.match(result.text, /name/i);
});

test('asks for a search phrase before finding transactions', () => {
  const result = toReply(rawReply({
    action: emptyAction({ type: 'find_transactions', query: '' }),
  }), context());
  assert.equal(result.action.type, 'none');
  assert.match(result.text, /transaction/i);
});

test('does not combine transaction entries with a separate financial action', () => {
  const result = toReply(rawReply({
    entries: [entry()],
    action: emptyAction({ type: 'set_monthly_budget', amount: 10000 }),
  }), context());
  assert.equal(result.entries.length, 0);
  assert.match(result.text, /at a time/i);
});

test('keeps a transfer with a missing source as a blocked draft', () => {
  const result = toReply(rawReply({
    entries: [entry({ type: 'transfer', category: null, account: null, to_account: 'bank' })],
  }), context());
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].tx.accountId, undefined);
  assert.equal(result.entries[0].tx.toAccountId, 'bank');
  assert.equal(readyToSave(result.entries[0], context()), null);
  assert.match(result.text, /funded the transfer/i);
});

test('blocks transfers where source and destination are the same account', () => {
  const result = toReply(rawReply({
    entries: [entry({ type: 'transfer', category: null, account: 'cash', to_account: 'cash' })],
  }), context());
  assert.equal(result.entries.length, 1);
  assert.equal(readyToSave(result.entries[0], context()), null);
  assert.match(result.text, /two different accounts/i);
});

test('allows a transfer between two different accounts', () => {
  const result = toReply(rawReply({
    entries: [entry({ type: 'transfer', category: null, account: 'cash', to_account: 'bank' })],
  }), context());
  assert.equal(result.entries.length, 1);
  assert.equal(readyToSave(result.entries[0], context()).tx.toAccountId, 'bank');
});

test('cannot repeat a transfer', () => {
  const result = toReply(rawReply({
    entries: [entry({ type: 'transfer', category: null, account: 'cash', to_account: 'bank', repeat: 'monthly' })],
  }), context());
  assert.equal(result.entries[0].repeat, null);
  assert.match(result.text, /Transfers can’t repeat/i);
});

test('account-balance reads always require older-history permission', () => {
  assert.equal(requiresOlderHistory(emptyAction({ type: 'account_balance', account: 'cash' }), now), true);
});

test('all-time transaction summaries require older-history permission', () => {
  assert.equal(requiresOlderHistory(emptyAction({ type: 'monthly_summary', period: 'all' }), now), true);
});

test('current-month summaries do not require older-history permission', () => {
  assert.equal(requiresOlderHistory(emptyAction({ type: 'monthly_summary', period: 'month' }), now), false);
});

test('an explicit date older than 90 days requires permission', () => {
  assert.equal(requiresOlderHistory(emptyAction({ type: 'find_transactions', date: '2026-09-01' }), now), true);
});

test('an explicit recent date does not require older-history permission', () => {
  assert.equal(requiresOlderHistory(emptyAction({ type: 'find_transactions', date: '2026-12-20' }), now), false);
});

test('date searches match only the explicitly requested local calendar date', () => {
  const records = [
    tx({ id: 'on-date', date: new Date(2026, 11, 20, 12).toISOString() }),
    tx({ id: 'day-before', date: new Date(2026, 11, 19, 12).toISOString() }),
    tx({ id: 'day-after', date: new Date(2026, 11, 21, 12).toISOString() }),
  ];
  const matches = findActionMatches(
    emptyAction({ type: 'find_transactions', query: 'Lunch', date: '2026-12-20' }),
    context({ transactions: records }),
  );
  assert.deepEqual(matches.map((item) => item.id), ['on-date']);
});

test('delete matching searches the full local history, not just the selected week', () => {
  const older = tx({ id: 'old', title: 'Old electricity bill', date: new Date(2026, 0, 10, 12).toISOString() });
  const matches = findActionMatches(
    emptyAction({ type: 'delete_transaction', period: 'week', query: 'electricity bill' }),
    context({ transactions: [older] }),
  );
  assert.deepEqual(matches.map((item) => item.id), ['old']);
});

test('transaction matching applies both category and account filters', () => {
  const records = [
    tx({ id: 'cash-food', accountId: 'cash', category: 'food' }),
    tx({ id: 'bank-food', accountId: 'bank', category: 'food' }),
    tx({ id: 'cash-bills', accountId: 'cash', category: 'bills' }),
  ];
  const matches = findActionMatches(
    emptyAction({ type: 'find_transactions', query: 'Lunch', category: 'food', account: 'cash' }),
    context({ transactions: records }),
  );
  assert.deepEqual(matches.map((item) => item.id), ['cash-food']);
});

test('monthly summary uses local transaction totals', () => {
  const records = [
    tx({ id: 'expense-1', amount: 500, date: new Date(2026, 11, 10, 12).toISOString() }),
    tx({ id: 'expense-2', amount: 200, date: new Date(2026, 11, 20, 12).toISOString() }),
    tx({ id: 'income-1', type: 'income', category: 'salary', amount: 1000, date: new Date(2026, 11, 21, 12).toISOString() }),
  ];
  const result = runAiReadAction(emptyAction({ type: 'monthly_summary', period: 'month' }), context({ transactions: records }));
  assert.match(result, /700/);
  assert.match(result, /1,000|1000/);
  assert.match(result, /Net/);
});

test('top-expense result sorts the largest expense first', () => {
  const records = [
    tx({ id: 'small', title: 'Snack', amount: 50 }),
    tx({ id: 'large', title: 'Laptop', amount: 30000 }),
    tx({ id: 'medium', title: 'Dinner', amount: 900 }),
  ];
  const result = runAiReadAction(emptyAction({ type: 'top_expenses', period: 'all' }), context({ transactions: records }));
  assert.ok(result.indexOf('Laptop') < result.indexOf('Dinner'));
  assert.ok(result.indexOf('Dinner') < result.indexOf('Snack'));
});

test('goal status handles an empty goal list safely', () => {
  const result = runAiReadAction(emptyAction({ type: 'goal_status' }), context({ goals: [] }));
  assert.match(result, /haven.t created a savings goal/i);
});

test('account-balance read includes opening balance and local transactions', () => {
  const records = [
    tx({ amount: 300 }),
    tx({ id: 'payday', type: 'income', category: 'salary', amount: 100 }),
    tx({ id: 'transfer-out', type: 'transfer', category: 'transfer', amount: 200, accountId: 'cash', toAccountId: 'bank' }),
  ];
  const result = runAiReadAction(emptyAction({ type: 'account_balance', account: 'cash' }), context({ transactions: records }));
  assert.match(result, /600/);
});

test('activity metadata allowlist strips prompts and arbitrary extra fields', () => {
  const safe = sanitizeAiActivityInput({
    category: 'action',
    operation: 'delete_transaction',
    status: 'approved',
    provider: 'Local',
    prompt: 'Delete lunch from yesterday',
    response: 'Deleted lunch',
    amount: 250,
    merchant: 'Example Shop',
    receiptBase64: 'secret-image',
  });
  assert.deepEqual(safe, {
    category: 'action',
    operation: 'delete_transaction',
    status: 'approved',
    provider: 'Local',
  });
  assert.equal(Object.hasOwn(safe, 'prompt'), false);
  assert.equal(Object.hasOwn(safe, 'amount'), false);
});

test('activity log rejects an unknown provider', () => {
  assert.throws(() => sanitizeAiActivityInput({
    category: 'request', operation: 'assistant_request', status: 'started', provider: 'PaidAPI',
  }), /Invalid AI activity event/);
});

test('activity log rejects an unknown operation', () => {
  assert.throws(() => sanitizeAiActivityInput({
    category: 'action', operation: 'run_shell', status: 'completed', provider: 'Local',
  }), /Invalid AI activity event/);
});

test('activity log rejects malformed input', () => {
  assert.throws(() => sanitizeAiActivityInput(null), /Invalid AI activity event/);
});

test('retention cutoff is exactly 30 calendar days before the supplied date', () => {
  assert.equal(
    aiActivityRetentionCutoff(30, new Date('2026-12-26T12:00:00.000Z')),
    '2026-11-26T12:00:00.000Z',
  );
});

test('retention zero means keep indefinitely', () => {
  assert.equal(aiActivityRetentionCutoff(0, new Date('2026-12-26T12:00:00.000Z')), null);
});

test('unsupported retention periods do not create a cleanup cutoff', () => {
  assert.equal(aiActivityRetentionCutoff(45, new Date('2026-12-26T12:00:00.000Z')), null);
});

test('one-shot approval guard rejects a duplicate key but accepts another operation', () => {
  const claimed = new Set();
  assert.equal(claimOnce(claimed, 'approval-1'), true);
  assert.equal(claimOnce(claimed, 'approval-1'), false);
  assert.equal(claimOnce(claimed, 'approval-2'), true);
  assert.deepEqual([...claimed], ['approval-1', 'approval-2']);
});

test('retryable AI errors are distinguishable from invalid-key errors', () => {
  const retryable = new AiError('Temporary provider failure.', false, true);
  const invalidKey = new AiError('Invalid key.', true);
  assert.equal(retryable.retryable, true);
  assert.equal(retryable.badKey, false);
  assert.equal(invalidKey.retryable, false);
  assert.equal(invalidKey.badKey, true);
});

for (const [categoryId, categoryLabel] of [
  ['food', 'Food & Dining'],
  ['transport', 'Transport'],
  ['shopping', 'Shopping'],
  ['bills', 'Bills'],
  ['education', 'Education'],
  ['fun', 'Entertainment'],
  ['health', 'Health'],
]) {
  test('maps built-in category ' + categoryId + ' to its own id', () => {
    const parsed = toReply(rawReply({ entries: [entry({ category: categoryId })] }), context());
    assert.equal(parsed.entries[0].tx.category, categoryId);
    assert.equal(parsed.entries[0].tx.amount, 250);
    assert.equal(typeof categoryLabel, 'string');
  });
}
