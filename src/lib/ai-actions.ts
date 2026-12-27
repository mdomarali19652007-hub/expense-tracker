import { categoryOf } from './categories';
import type { AiAction, AiContext } from './ai-entry';
import { accountBalance, between, periodRange, startOfDay, sum, type Tx } from './stats';
import { money } from './format';
import { carriedInto } from './rollover';
import { detectRecurringCandidates, estimateGoals, forecastMonth } from './financial-intelligence';
import { isDateInActionScope, periodDates } from './ai-intent';
const OLDER_HISTORY_DAYS = 90;
/** Ask before a local read can search beyond the recent window. */
export function requiresOlderHistory(action: AiAction, now = new Date()) {
  if (['account_balance', 'delete_transaction'].includes(action.type)) return true;
  if (['monthly_summary', 'top_expenses', 'find_transactions', 'daily_breakdown', 'category_breakdown', 'category_summary'].includes(action.type)
    && action.period === 'all' && !action.date && !action.startDate) return true;
  for (const value of [action.date, action.startDate].filter((date): date is string => !!date)) {
    const date = new Date(value + 'T00:00:00');
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - OLDER_HISTORY_DAYS);
    if (Number.isFinite(date.getTime()) && date < cutoff) return true;
  }
  return false;
}


export function periodTransactions(ctx: AiContext, period: AiAction['period']) {
  if (period === 'all') return ctx.transactions;
  const { start, end } = periodRange(period, ctx.now);
  return between(ctx.transactions, start, end);
}

function localDateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dateKey(value: string) {
  return localDateKey(new Date(value));
}

function periodLabel(period: AiAction['period']) {
  return period === 'week' ? 'the last 7 days' : period === 'all' ? 'all time' : 'this month';
}

function actionScopeLabel(action: AiAction) {
  if (action.startDate && action.startDate === action.endDate) return action.startDate;
  if (action.startDate && action.endDate) return `${action.startDate} through ${action.endDate}`;
  if (action.date) return action.date;
  return periodLabel(action.period);
}

function banglaScope(action: AiAction, now: Date) {
  const start = action.startDate ?? action.date;
  const end = action.endDate ?? start;
  if (!start) return action.period === 'week' ? 'গত ৭ দিনে' : action.period === 'all' ? 'সব মিলিয়ে' : 'এই মাসে';
  if (start !== end) return `${start} থেকে ${end} পর্যন্ত`;
  if (start === localDateKey(now)) return 'আজ';
  return start === localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) ? 'গতকাল' : `${start} তারিখে`;
}

export function findActionMatches(action: AiAction, ctx: AiContext): Tx[] {
  // A date query and destructive matching must search the whole local history.
  // Otherwise a default month filter could hide an older duplicate and select the wrong row.
  let records = action.type === 'delete_transaction' || action.date || action.startDate
    ? ctx.transactions
    : periodTransactions(ctx, action.period);
  if (action.date) {
    records = records.filter((tx) => dateKey(tx.date) === action.date);
  } else if (action.startDate && action.endDate) {
    records = records.filter((tx) => isDateInActionScope(action, tx.date, ctx.now));
  }
  if (action.category) records = records.filter((tx) => tx.category === action.category);
  if (action.account) records = records.filter((tx) => tx.accountId === action.account || tx.toAccountId === action.account);
  const terms = action.query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  if (terms.length) {
    records = records.filter((tx) => {
      const category = categoryOf(tx.category).label;
      const fromAccount = ctx.accounts.find((account) => account.id === tx.accountId)?.name ?? '';
      const toAccount = ctx.accounts.find((account) => account.id === tx.toAccountId)?.name ?? '';
      const haystack = `${tx.title} ${tx.note ?? ''} ${category} ${tx.type} ${tx.amount} ${dateKey(tx.date)} ${fromAccount} ${toAccount}`.toLocaleLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }
  return records.sort((a, b) => b.date.localeCompare(a.date));
}

export type DailyFinancialTotal = { date: string; income: number; expenses: number; net: number };

/** Calculate a calendar-day row for every day in the requested inclusive range. */
export function dailyTotals(action: AiAction, ctx: AiContext): DailyFinancialTotal[] | null {
  let records = action.startDate || action.date
    ? ctx.transactions.filter((tx) => isDateInActionScope(action, tx.date, ctx.now))
    : periodTransactions(ctx, action.period);
  if (action.category) {
    records = records.filter((tx) => tx.type === 'expense' && tx.category === action.category);
  }
  const dates = periodDates(action, ctx.now);
  let start: Date;
  let end: Date;
  if (dates) {
    start = dates.start;
    end = dates.end;
  } else {
    const transactionDays = records.map((tx) => startOfDay(new Date(tx.date))).filter((date) => Number.isFinite(date.getTime()));
    if (!transactionDays.length) return [];
    start = new Date(Math.min(...transactionDays.map((date) => date.getTime())));
    end = new Date(Math.max(...transactionDays.map((date) => date.getTime())));
    end.setDate(end.getDate() + 1);
  }
  const dayCount = Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
    - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000);
  if (!Number.isFinite(dayCount) || dayCount < 1 || dayCount > 366) return null;
  const result: DailyFinancialTotal[] = [];
  for (let index = 0; index < dayCount; index += 1) {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    const key = localDateKey(date);
    const dayRecords = records.filter((tx) => dateKey(tx.date) === key);
    const expenses = dayRecords.filter((tx) => tx.type === 'expense').reduce((total, tx) => total + tx.amount, 0);
    const income = action.category
      ? 0
      : dayRecords.filter((tx) => tx.type === 'income').reduce((total, tx) => total + tx.amount, 0);
    result.push({ date: key, expenses, income, net: income - expenses });
  }
  return result;
}

export function runAiReadAction(action: AiAction, ctx: AiContext): string {
  let records = periodTransactions(ctx, action.period);
  if (action.startDate || action.date) {
    records = ctx.transactions.filter((tx) => isDateInActionScope(action, tx.date, ctx.now));
  }
  switch (action.type) {
    case 'monthly_summary': {
      if (action.category) records = records.filter((tx) => tx.type !== 'transfer' && tx.category === action.category);
      const expenses = sum(records, 'expense');
      const income = sum(records, 'income');
      const count = records.filter((tx) => tx.type === 'expense').length;
      const top = Object.entries(records.reduce<Record<string, number>>((out, tx) => {
        if (tx.type === 'expense') out[tx.category] = (out[tx.category] ?? 0) + tx.amount;
        return out;
      }, {})).sort((a, b) => b[1] - a[1])[0];
      const topLine = top ? ` Your biggest category was ${categoryOf(top[0]).label} (${money(top[1])}).` : '';
      if (/[\u0980-\u09FF]/.test(ctx.requestText ?? '')) {
        const most = top ? ` সবচেয়ে বেশি ${categoryOf(top[0]).label}: ${money(top[1])}।` : '';
        return `${banglaScope(action, ctx.now)} আপনি মোট ${money(expenses)} খরচ করেছেন (${count}টি), আর পেয়েছেন ${money(income)}।${most}`;
      }
      return `For ${actionScopeLabel(action)}, you spent ${money(expenses)} and received ${money(income)}. Net: ${money(income - expenses)} across ${count} expenses.${topLine}`;
    }
    case 'top_expenses': {
      let list = records.filter((tx) => tx.type === 'expense');
      if (action.category) list = list.filter((tx) => tx.category === action.category);
      list.sort((a, b) => b.amount - a.amount);
      if (!list.length) return `I couldn't find any expenses for ${actionScopeLabel(action)}.`;
      return `Your biggest expenses for ${actionScopeLabel(action)}:\n${list.slice(0, 5).map((tx, i) => `${i + 1}. ${tx.title} — ${money(tx.amount)} (${new Date(tx.date).toLocaleDateString()})`).join('\n')}`;
    }
    case 'account_balance': {
      const account = ctx.accounts.find((item) => item.id === action.account);
      if (!account) return 'I could not find that account. Open Accounts to check its name.';
      return `${account.name} has ${money(accountBalance(account, ctx.transactions))} available, including its opening balance and all recorded transactions.`;
    }
    case 'budget_status': {
      const month = periodTransactions(ctx, 'month');
      const spent = sum(month, 'expense');
      const effectiveBudget = ctx.monthlyBudget + carriedInto(ctx.rollover, ctx.transactions, ctx.now);
      const remaining = effectiveBudget - spent;
      if (effectiveBudget <= 0) return `You've spent ${money(spent)} this month. You haven't set an overall monthly budget yet.`;
      const limited = Object.entries(ctx.budgets).filter(([, amount]) => amount > 0).map(([id, limit]) => {
        const actual = month.filter((tx) => tx.type === 'expense' && tx.category === id).reduce((total, tx) => total + tx.amount, 0);
        return { id, limit, actual };
      }).sort((a, b) => b.actual / b.limit - a.actual / a.limit).slice(0, 4);
      const details = limited.length ? `\n${limited.map((item) => `${categoryOf(item.id).label}: ${money(item.actual)} / ${money(item.limit)}`).join('\n')}` : '';
      return `This month: ${money(spent)} spent from your ${money(effectiveBudget)} available budget. ${remaining >= 0 ? `${money(remaining)} left.` : `${money(Math.abs(remaining))} over budget.`}${details}`;
    }
    case 'goal_status': {
      if (!ctx.goals.length) return "You haven't created a savings goal yet. I can help you create one.";
      const estimates = estimateGoals(ctx.goals, ctx.transactions, ctx.now);
      return `Your savings goals (deadline and affordability are estimates, not guarantees):\n${ctx.goals.slice(0, 8).map((goal) => {
        const estimate = estimates.find((item) => item.goalId === goal.id);
        const percent = goal.target > 0 && Number.isFinite(goal.saved) ? Math.min(100, Math.round(goal.saved / goal.target * 100)) : 0;
        return `${goal.name}: ${money(goal.saved)} of ${money(goal.target)} (${percent}%). ${estimate?.explanation ?? ''}`;
      }).join('\n')}`;
    }
    case 'find_transactions': {
      const found = findActionMatches(action, ctx);
      const description = action.query ? `matching “${action.query}”` : 'matching those filters';
      if (!found.length) return `I couldn't find any transactions ${description} for ${actionScopeLabel(action)}.`;
      return `I found ${found.length} matching transaction${found.length === 1 ? '' : 's'}:\n${found.slice(0, 8).map((tx) => `• ${tx.title} — ${money(tx.amount)} on ${new Date(tx.date).toLocaleDateString()}`).join('\n')}`;
    }
    case 'daily_breakdown': {
      const totals = dailyTotals(action, ctx);
      if (totals === null) {
        return 'That date range is too long for a daily breakdown. Choose a range of 366 days or less.';
      }
      if (!totals.length) return 'There are no transactions in the selected period.';
      const maxExpenseDay = totals.reduce<(typeof totals)[number] | null>(
        (max, row) => !max || row.expenses > max.expenses ? row : max,
        null,
      );
      const output = totals.map((row) =>
        `${new Date(`${row.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}: expenses ${money(row.expenses)}, income ${money(row.income)}, net ${money(row.net)}`,
      ).join('\n');
      const maxLine = maxExpenseDay && maxExpenseDay.expenses > 0
        ? `\nHighest spending day: ${new Date(`${maxExpenseDay.date}T12:00:00`).toLocaleDateString()} (${money(maxExpenseDay.expenses)}).`
        : '';
      return `Daily income, expenses and net for ${actionScopeLabel(action)} (zero-transaction days included):\n${output}${maxLine}`;
    }
    case 'category_breakdown': {
      const totals = records.filter((tx) => tx.type === 'expense').reduce<Record<string, number>>((out, tx) => {
        out[tx.category] = (out[tx.category] ?? 0) + tx.amount;
        return out;
      }, {});
      const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);
      if (!sorted.length) return `No expenses to group by category for ${actionScopeLabel(action)}.`;
      return `Expense totals by category for ${actionScopeLabel(action)}:\n${sorted.map(([id, amount]) => `${categoryOf(id).label}: ${money(amount)}`).join('\n')}`;
    }
    case 'category_summary': {
      const category = ctx.categories.find((item) => item.id === action.category && item.kind === 'expense');
      if (!category) return 'I could not match that expense category in Tally.';
      const matching = records.filter((tx) => tx.type === 'expense' && tx.category === category.id);
      const total = matching.reduce((value, tx) => value + tx.amount, 0);
      return `You spent ${money(total)} on ${category.label} across ${matching.length} transaction${matching.length === 1 ? '' : 's'} for ${actionScopeLabel(action)}.`;
    }
    case 'recurring_insights': {
      const recentCutoff = ctx.now.getTime() - 90 * 86_400_000;
      const recent = ctx.transactions.filter((tx) => new Date(tx.date).getTime() >= recentCutoff && new Date(tx.date).getTime() <= ctx.now.getTime());
      const candidates = detectRecurringCandidates(recent, ctx.recurringRules ?? []);
      if (!candidates.length) return 'I could not find a sufficiently consistent recurring pattern in the recent 90 days of local transaction history. No recurring rule was created.';
      return `Possible recurring patterns from your local transaction history (suggestions only; nothing was saved):\n${candidates.slice(0, 5).map((item) =>
        `• ${item.title}: about ${money(item.amount)} ${item.frequency} (${item.confidence} confidence). ${item.explanation}`
      ).join('\n')}\nReview each pattern on the Recurring screen before creating a rule.`;
    }
    case 'financial_forecast': {
      const budget = ctx.monthlyBudget + carriedInto(ctx.rollover, ctx.transactions, ctx.now);
      const forecast = forecastMonth(ctx.transactions, ctx.now, budget, ctx.recurringRules ?? []);
      if (!forecast.sufficientHistory || forecast.estimatedEndOfMonthSpending === null) {
        const remaining = forecast.budgetRemainingNow === null ? '' : ` Current budget remaining is ${money(forecast.budgetRemainingNow)}.`;
        return `I can't make a reliable end-of-month forecast yet. ${forecast.basis} Current month spending is ${money(forecast.currentSpending)}.${remaining}`;
      }
      const remaining = forecast.estimatedBudgetRemaining;
      const budgetLine = remaining === null ? '' : ` Estimated budget remaining: ${money(remaining)}${remaining < 0 ? ' over budget' : ''}.`;
      return `Estimated end-of-month spending: about ${money(forecast.estimatedEndOfMonthSpending)}. This is a projection, not a guarantee.${budgetLine}\n${forecast.basis}`;
    }
    default:
      return 'I could not run that request.';
  }
}

export function describePendingAction(action: AiAction, target?: Tx) {
  switch (action.type) {
    case 'set_monthly_budget':
      return action.amount ? `Set your monthly budget to ${money(action.amount)}?` : 'Remove your monthly budget? Your category limits stay.';
    case 'set_category_budget':
      return action.amount ? `Set the ${categoryOf(action.category ?? '').label} limit to ${money(action.amount)}?` : `Remove the ${categoryOf(action.category ?? '').label} limit?`;
    case 'create_goal':
      return `Create “${action.name}” with a target of ${money(action.amount ?? 0)}${action.deadline ? ` by ${action.deadline}` : ''}?`;
    case 'delete_transaction':
      return target ? `Delete “${target.title}” (${categoryOf(target.category).label}, ${money(target.amount)}, ${new Date(target.date).toLocaleDateString()})?` : 'Delete this transaction?';
    default:
      return 'Review this change before applying it.';
  }
}
