/**
 * Realistic chat messages, checked against the on-device message sorter.
 * Anything that adds, changes or removes money must reach the AI (null here), because the phone
 * only answers questions about totals it fully understands.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const { resolveLocalAiRequest } = require('../.test-build/ai-intent.js');
const { requiresOlderHistory, runAiReadAction } = require('../.test-build/ai-actions.js');
const { settleWaitingCards, systemPrompt, toReply } = require('../.test-build/ai-entry.js');

const NOW = new Date(2026, 11, 27, 21, 40); // Sunday
const cat = (id, label, kind) => ({ id, label, kind, icon: 'x', color: '#000' });
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const tx = (id, title, amount, category, date, type = 'expense') => ({ id, title, amount, category, type, date, method: 'cash', accountId: 'cash' });

const ctx = (over = {}) => ({
  categories: [cat('food', 'Food & Dining', 'expense'), cat('transport', 'Transport', 'expense'), cat('bills', 'Bills', 'expense'), cat('cat-1', 'Education', 'expense'), cat('other', 'Other', 'expense'), cat('salary', 'Salary', 'income'), cat('other_income', 'Other', 'income')],
  accounts: [{ id: 'cash', name: 'Cash', type: 'cash', openingBalance: 0 }, { id: 'nagad', name: 'Nagad', type: 'mobile_wallet', openingBalance: 0 }],
  transactions: [], budgets: {}, monthlyBudget: 35000, rollover: null, goals: [], recurringRules: [],
  currency: 'BDT', decimals: 0, defaultAccount: {}, now: NOW, ...over,
});
const user = (text, id = 'u') => ({ id, from: 'user', text });
const ask = (text, over) => resolveLocalAiRequest([user(text)], ctx(over));
const show = (r) => (r ? `${r.action.type} ${r.text}` : 'AI');

function mustReachAi(messages, before = []) {
  const wrong = messages.map((m) => [m, resolveLocalAiRequest([...before, user(m)], ctx())]).filter(([, r]) => r);
  assert.deepEqual(wrong.map(([m, r]) => `${m} -> ${show(r)}`), []);
}

// Every way of wording an entry, with every kind of date people add to it.
const WHEN = ['', ' today', ' yesterday', ' this morning', ' on Friday', ' last Monday', ' on 25 December', ' on 2026-12-20', ' last week', ' this month'];
const ENTRIES = [
  'Lunch 250', 'Spent 250 on lunch', 'I spent 250 on lunch', 'Paid 100 for bus', 'I paid 1500 for internet', 'Bought a shirt for 900',
  'Got my salary, 45k', 'Received 5000 from Karim', 'Kacchi 200', 'Bus 60 and dinner 300', 'Spent 300 on food', 'Transport 80',
  'Transfer 500 from Nagad to Cash', 'Moved 500 to cash', 'Add an expense of 120 for tea', 'Add 500 food expense', 'Add income 2000',
  'Spent 80 on 2 coffees', 'Expense: rickshaw 40', 'Income 3000 from tuition', 'Total bill was 750', 'My food cost 420', 'Spent ৳95 on snacks', '500 tk groceries',
];

test('240 ways of describing a new entry all reach the AI', () => {
  const all = ENTRIES.flatMap((e) => WHEN.map((w) => e + w));
  assert.equal(all.length, 240);
  mustReachAi(all);
});

test('changes, deletions, budgets and other requests reach the AI', () => {
  mustReachAi([
    "Delete yesterday's bus expense", 'Delete the Kacchi expense', 'Remove the last transaction', 'Undo that expense', 'Change yesterday’s lunch to 300',
    'Set my food budget to 5000', 'Set monthly budget to 30000, I spend too much', 'Set food limit to 4000 this month', 'Rent 8000 per month from today',
    'What is my cash balance?', 'How much money is in Nagad?', 'How much budget is left this month?', 'Am I over budget this month?', 'How are my goals going?',
    'Will I overspend this month?', 'Find my recurring expenses', 'Save 20000 for a laptop by June', 'Open budgets', 'Did I pay the internet bill this month?',
    'Paid for transport yesterday', 'I spent on food today',
  ]);
});

test('advice and general questions reach the AI', () => {
  mustReachAi(['How can I spend less?', 'How can I spend less this month?', 'Why did I spend so much today?', 'Should I spend 500 on dinner today?', 'What should I spend on food?', 'Is my spending normal?', 'Compare this month with last month', 'What is my average daily spending?', 'How much is a bus to Dhaka?', 'How much is 250 plus 40?']);
});

test('a question about something Tally cannot match is never answered with the overall total', () => {
  mustReachAi(['How much did I spend on coffee?', 'How much did I spend on Kacchi this month?', 'How much did the Kacchi cost?', 'How much did I spend at Shwapno yesterday?', 'How much did I spend from Nagad today?', 'How much did I pay Karim last month?', 'Show expenses above 500 this month']);
});

test('time periods the phone does not know reach the AI instead of becoming this month', () => {
  mustReachAi(['How much did I spend last weekend?', 'How much did I spend this quarter?', 'How much did I spend since Eid?', 'How much did I spend on Monday and Tuesday?', 'How much did I spend today and yesterday?', 'How much did I spend in the last 3 years?']);
});

test('Bangla and Banglish messages reach the AI', () => {
  mustReachAi(['ajke rickshaw 60 taka ar cha 20', 'gotokal bazar 1200 taka', 'আজ দুপুরের খাবার ২৫০ টাকা', 'আজ ১০০ টাকা খরচ করেছি', 'আজ টাকা খরচ করেছি', 'ajke bazare koto khoroch korbo?', 'beton peyechi 45000', 'food e 300 taka spent today']);
});

const PERIODS = [
  ['today', '2026-12-27', '2026-12-27'], ['yesterday', '2026-12-26', '2026-12-26'], ['the day before yesterday', '2026-12-25', '2026-12-25'], ['3 days ago', '2026-12-24', '2026-12-24'],
  ['on Friday', '2026-12-25', '2026-12-25'], ['last Sunday', '2026-12-20', '2026-12-20'], ['on 25 December', '2026-12-25', '2026-12-25'], ['on December 5, 2026', '2026-12-05', '2026-12-05'],
  ['last week', '2026-12-14', '2026-12-20'], ['last month', '2026-11-01', '2026-11-30'], ['this year', '2026-01-01', '2026-12-27'], ['last year', '2025-01-01', '2025-12-31'],
  ['in November', '2026-11-01', '2026-11-30'], ['in May', '2026-05-01', '2026-05-31'], ['in February 2025', '2025-02-01', '2025-02-28'], ['in 2025', '2025-01-01', '2025-12-31'],
  ['in the last 30 days', '2026-11-28', '2026-12-27'], ['in the past 2 weeks', '2026-12-14', '2026-12-27'], ['in the last 3 months', '2026-09-28', '2026-12-27'], ['from December 1 to December 10', '2026-12-01', '2026-12-10'],
];

test('every time period is read correctly for five kinds of question', () => {
  for (const [when, startDate, endDate] of PERIODS) {
    for (const [question, type] of [
      [`How much did I spend ${when}?`, 'monthly_summary'], [`What was my total income ${when}?`, 'monthly_summary'], [`how much have i spent ${when}`, 'monthly_summary'],
      [`Show my transactions ${when}`, 'find_transactions'], [`Break down my spending by category ${when}`, 'category_breakdown'],
    ]) {
      const r = ask(question);
      assert.ok(r, question);
      assert.deepEqual([r.action.type, r.action.startDate, r.action.endDate], [type, startDate, endDate], question);
    }
  }
});

test('the month is the most recent one when it has not started yet this year', () => {
  const r = resolveLocalAiRequest([user('How much did I spend in November?')], ctx({ now: new Date(2026, 2, 10) }));
  assert.deepEqual([r.action.startDate, r.action.endDate], ['2025-11-01', '2025-11-30']);
});

test('current periods and category questions stay on the phone', () => {
  for (const [q, type, period, category] of [
    ['How much did I spend this month?', 'monthly_summary', 'month', null], ['How much did I spend?', 'monthly_summary', 'month', null], ['Total income this month', 'monthly_summary', 'month', null],
    ['How much did I spend this week?', 'monthly_summary', 'week', null], ['What did I spend on food this month?', 'category_summary', 'month', 'food'], ['How much on transport this week?', 'category_summary', 'week', 'transport'],
    ['How much did I spend on education?', 'category_summary', 'month', 'cat-1'], ['Food & Dining this month', 'category_summary', 'month', 'food'], ['Break down this week by day', 'daily_breakdown', 'week', null],
    ['Which day did I spend the most?', 'daily_breakdown', 'week', null], ['What are my biggest expenses this month?', 'top_expenses', 'month', null], ['Show my top food expenses this month', 'top_expenses', 'month', 'food'],
  ]) {
    const r = ask(q);
    assert.ok(r, q);
    assert.deepEqual([r.action.type, r.action.period, r.action.category], [type, period, category], q);
  }
});

test('after a question about one day, later messages are not swallowed by it', () => {
  const day = ask('How much did I spend today?');
  const before = [user('How much did I spend today?', 'q'), { id: 'a', from: 'ai', text: 'x', localOnly: true, localAction: day.action }];
  mustReachAi(['Got my salary, 45k', 'Lunch 250 and a bus for 40', 'ajke rickshaw 60 taka ar cha 20', 'Netflix 1,100 every month', 'What is my cash balance?', 'Spent 250 on that', 'Thanks', 'What can you do?', 'Set my food budget to 5000'], before);
  const again = resolveLocalAiRequest([...before, user('How much did I spend?')], ctx());
  assert.deepEqual([again.action.type, again.action.startDate, again.action.period], ['monthly_summary', null, 'month']);
});

test('short follow-ups keep the kind of answer and change only what was asked', () => {
  const first = { ...ask('How much did I spend this month?').action };
  const before = [user('q', 'q'), { id: 'a', from: 'ai', text: 'x', localOnly: true, localAction: first }];
  const next = (t) => resolveLocalAiRequest([...before, user(t)], ctx())?.action;
  assert.deepEqual([next('And yesterday?').type, next('And yesterday?').startDate], ['monthly_summary', '2026-12-26']);
  assert.deepEqual([next('What about food?').type, next('What about food?').category, next('What about food?').period], ['category_summary', 'food', 'month']);
  assert.deepEqual([next('What about last month?').type, next('What about last month?').startDate], ['monthly_summary', '2026-11-01']);
});

test('answers add up from the saved rows for each period', () => {
  const transactions = [tx('1', 'Kacchi', 200, 'food', at(2026, 12, 27)), tx('2', 'Bus', 100, 'transport', at(2026, 12, 16)), tx('3', 'Net', 1000, 'bills', at(2026, 11, 30, 23)), tx('4', 'Old', 7, 'food', at(2025, 6, 1))];
  const answer = (q) => { const r = ask(q, { transactions }); return runAiReadAction(r.action, ctx({ transactions })); };
  assert.match(answer('How much did I spend today?'), /spent ৳200 /);
  assert.match(answer('How much did I spend last week?'), /spent ৳100 /);
  assert.match(answer('How much did I spend in November?'), /spent ৳1,000 /);
  assert.match(answer('How much did I spend this year?'), /spent ৳1,300 /);
  assert.match(answer('How much did I spend in 2025?'), /spent ৳7 /);
});

test('a card waiting for approval is never described as already added', () => {
  const entry = { type: 'expense', title: 'Lunch', amount: 250, category: 'food', date: '2026-12-27', account: null, to_account: null, repeat: 'none', note: null };
  const action = { type: 'none', screen: null, period: 'month', query: '', account: null, category: null, amount: null, name: '', date: null, deadline: null, start_date: null, end_date: null };
  const say = (reply, entries = [entry]) => toReply({ reply, entries, action, memories: [] }, ctx()).text;
  for (const claim of ['Got it! Two expenses added.', 'I’ve saved your lunch.', 'Salary added.', 'Recorded! Nice lunch.']) assert.doesNotMatch(say(claim), /\b(added|saved|recorded)\b/i, claim);
  assert.equal(say('Lunch, ready for your OK.'), 'Lunch, ready for your OK.');
  assert.equal(say('That was added earlier.', []), 'That was added earlier.');
});

const item = (title, amount, date = at(2026, 12, 27)) => ({ repeat: null, tx: { title, amount, category: 'food', type: 'expense', date, method: 'cash', accountId: 'cash' } });
const waiting = (id, ...entries) => ({ id, from: 'ai', text: 'x', card: { entries, status: 'waiting', ids: [] } });
const settle = (cards, text, entries, corrects) => {
  const r = settleWaitingCards([...cards, user(text)], entries, corrects);
  return { cards: r.chat.filter((m) => m.card).map((m) => m.card.status), entries: r.entries.map((e) => `${e.tx.title} ${e.tx.amount}`) };
};

test('new entries join the ones still waiting, so the newest card shows everything', () => {
  const old = waiting('a', item('Bus', 100), item('Shirt', 900));
  assert.deepEqual(settle([old], 'ajke rickshaw 60 taka ar cha 20', [item('Rickshaw', 60), item('Cha', 20)], false), { cards: ['replaced'], entries: ['Bus 100', 'Shirt 900', 'Rickshaw 60', 'Cha 20'] });
  // Even if the AI wrongly calls it a correction.
  assert.deepEqual(settle([old], 'rickshaw 60', [item('Rickshaw', 60)], true), { cards: ['replaced'], entries: ['Bus 100', 'Shirt 900', 'Rickshaw 60'] });
  assert.deepEqual(settle([waiting('a', item('Lunch', 250))], 'another lunch 250', [item('Lunch', 250)], false), { cards: ['replaced'], entries: ['Lunch 250', 'Lunch 250'] });
});

test('a correction changes its entry and keeps the ones the AI left out', () => {
  const a = waiting('a', item('Bus', 100), item('Shirt', 900));
  assert.deepEqual(settle([a], 'make the bus 120', [item('Bus', 120), item('Shirt', 900)], true), { cards: ['replaced'], entries: ['Bus 120', 'Shirt 900'] });
  assert.deepEqual(settle([a], 'make the bus 120', [item('Bus', 120)], true), { cards: ['replaced'], entries: ['Shirt 900', 'Bus 120'] });
  assert.deepEqual(settle([a], 'remove the shirt', [item('Bus', 100)], true), { cards: ['replaced'], entries: ['Bus 100'] });
});

test('when the AI repeats the waiting entries with new ones, nothing is shown twice', () => {
  const a = waiting('a', item('Bus', 100));
  assert.deepEqual(settle([a], 'and tea 20', [item('Bus', 100), item('Tea', 20)], false), { cards: ['replaced'], entries: ['Bus 100', 'Tea 20'] });
});

test('the reply language follows the latest message, not earlier ones', () => {
  assert.match(systemPrompt(ctx({ requestText: 'Set my food budget to 5000' })), /latest message uses Latin letters/);
  assert.match(systemPrompt(ctx({ requestText: 'আজ কত টাকা খরচ করেছি?' })), /latest message is in Bangla script/);
});

test('a change waiting for confirmation is never described as done, in English or Bangla', () => {
  const action = { type: 'set_category_budget', screen: null, period: 'month', query: '', account: null, category: 'food', amount: 5000, name: '', date: null, deadline: null, start_date: null, end_date: null };
  const say = (reply, requestText) => toReply({ reply, entries: [], action, memories: [] }, ctx({ requestText })).text;
  assert.equal(say('খাদ্য বাজেট ৫০০০ টাকায় সেট করা হল, দয়া করে নিশ্চিত করুন।', 'Set my food budget to 5000'), 'Here’s the change. Check it, then confirm.');
  assert.equal(say('Your food budget has been updated.', 'Set my food budget to 5000'), 'Here’s the change. Check it, then confirm.');
  assert.equal(say('খাদ্য বাজেট সেট করা হয়েছে।', 'খাবারের বাজেট ৫০০০ করো'), 'পরিবর্তনটা দেখে নিশ্চিত করুন।');
  assert.equal(say('Food budget of 5,000, ready for your OK.', 'Set my food budget to 5000'), 'Food budget of 5,000, ready for your OK.');
});

const read = (over = {}) => ({ type: 'monthly_summary', screen: null, period: 'all', query: '', account: null, category: null, amount: null, name: '', date: null, deadline: null, start_date: null, end_date: null, ...over });
const readReply = (reply, requestText, over) => toReply({ reply, entries: [], action: read(over), memories: [] }, ctx({ requestText }));

test('the AI can never state a total itself: only the app calculates them', () => {
  assert.equal(readReply('আজ আপনার মোট খরচ 80 টাকা।', 'আজ কত টাকা খরচ করেছি?').text, 'আপনার রেকর্ড দেখে বলছি।');
  assert.equal(readReply('আজ আপনার মোট খরচ ৮০ টাকা।', 'আজ কত টাকা খরচ করেছি?').text, 'আপনার রেকর্ড দেখে বলছি।');
  assert.equal(readReply('You have 2,000 in Cash.', 'What is my cash balance?', { type: 'account_balance', account: 'cash' }).text, 'Let me check your records.');
  assert.equal(readReply('Here is your spending.', 'How are we doing this month?').text, 'Here is your spending.');
});

test('today and yesterday in Bangla or Banglish mean that one day, without asking for all history', () => {
  for (const [said, day] of [['আজ কত টাকা খরচ করেছি?', '2026-12-27'], ['ajke koto khoroch holo?', '2026-12-27'], ['গতকাল কত খরচ হয়েছে?', '2026-12-26'], ['gotokal koto khoroch korechi', '2026-12-26']]) {
    const { action } = readReply('ঠিক আছে', said);
    assert.deepEqual([action.startDate, action.endDate, requiresOlderHistory(action, NOW)], [day, day, false], said);
  }
  for (const said of ['আজ পর্যন্ত মোট কত খরচ?', 'আজকাল কত খরচ হচ্ছে?', 'ajke ar gotokal koto khoroch?', 'মোট কত খরচ?']) assert.equal(readReply('ঠিক আছে', said).action.startDate, null, said);
  assert.equal(readReply('ঠিক আছে', 'আজ', { start_date: '2026-12-01', end_date: '2026-12-27' }).action.startDate, '2026-12-01');
});

test('dates given with an all-time period only need the days they name', () => {
  assert.equal(requiresOlderHistory({ type: 'monthly_summary', period: 'all', date: null, startDate: '2026-12-27', endDate: '2026-12-27' }, NOW), false);
  assert.equal(requiresOlderHistory({ type: 'monthly_summary', period: 'all', date: null, startDate: null, endDate: null }, NOW), true);
  assert.equal(requiresOlderHistory({ type: 'monthly_summary', period: 'all', date: null, startDate: '2025-01-01', endDate: '2025-01-31' }, NOW), true);
});

test('the assistant knows the update screen and can open it', () => {
  const action = { type: 'navigate', screen: 'update', period: 'month', query: '', account: null, category: null, amount: null, name: '', date: null, deadline: null, start_date: null, end_date: null };
  assert.equal(toReply({ reply: 'Opening updates.', entries: [], action, memories: [] }, ctx()).action.screen, 'update');
  assert.match(systemPrompt(ctx()), /Check for updates/);
  mustReachAi(['Where is the update page?', 'Check for updates', 'Is there a new version?']);
});

test('reported from a phone: lunch, then bus, are approved together', () => {
  assert.deepEqual(settle([waiting('a', item('Lunch', 250))], 'Bus 40', [item('Bus', 40)], false), { cards: ['replaced'], entries: ['Lunch 250', 'Bus 40'] });
});

test('reported from a phone: Bangla and Banglish spending questions are answered from saved records', () => {
  for (const [q, startDate, period] of [
    ['আজ কত টাকা খরচ করেছি?', '2026-12-27', 'week'], ['আজকে মোট কত খরচ হয়েছে', '2026-12-27', 'week'], ['গতকাল কত খরচ করেছি?', '2026-12-26', 'week'], ['এই মাসে কত টাকা খরচ হলো?', null, 'month'], ['গত মাসে কত খরচ করেছি?', '2026-11-01', 'month'], ['এই মাসে কত আয় করেছি?', null, 'month'],
    ['ajke koto taka khoroch korechi?', '2026-12-27', 'week'], ['gotokal koto khoroch korsi', '2026-12-26', 'week'], ['ei mashe koto khoroch holo?', null, 'month'], ['goto shoptahe koto khoroch holo?', '2026-12-14', 'month'],
  ]) {
    const r = ask(q);
    assert.ok(r, q);
    assert.deepEqual([r.action.type, r.action.startDate, r.action.period], ['monthly_summary', startDate, period], q);
  }
  const transactions = [tx('1', 'Kacchi', 450, 'food', at(2026, 12, 27))];
  const q = 'আজ কত টাকা খরচ করেছি?';
  assert.match(runAiReadAction(ask(q, { transactions }).action, ctx({ transactions, requestText: q })), /^আজ আপনি মোট ৳450 খরচ করেছেন/);
});

test('reported from a phone: a total the AI works out from the chat is never shown', () => {
  const none = { type: 'none', screen: null, period: 'month', query: '', account: null, category: null, amount: null, name: '', date: null, deadline: null, start_date: null, end_date: null };
  const say = (reply, requestText) => toReply({ reply, entries: [], action: none, memories: [] }, ctx({ requestText })).text;
  assert.doesNotMatch(say('আপনার আজকের নিশ্চিত খরচ এখনো শূন্য, তবে ২৫০ টাকা লাঞ্চ ও ৪০ টাকা বাসের জন্য অপেক্ষমাণ রেকর্ড আছে, মোট ২৯০ টাকা।', 'আজ বাজারে কত টাকা খরচ করেছি?'), /২৯০|শূন্য/);
  assert.doesNotMatch(say('You spent 290 at Shwapno.', 'How much did I spend at Shwapno?'), /290/);
  assert.match(say('Aim for about 20% of your income.', 'How much should I spend on food?'), /20%/);
  assert.match(say('Groceries often take 30% of a budget.', 'Any tips?'), /30%/);
});
