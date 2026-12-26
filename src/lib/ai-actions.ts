import { categoryOf } from './categories';
import type { AiAction, AiContext } from './ai-entry';
import { accountBalance, between, periodRange, sum, type Tx } from './stats';
import { money } from './format';
import { carriedInto } from './rollover';
const OLDER_HISTORY_DAYS = 90;
/** Ask before a local read can search beyond the recent window. */
export function requiresOlderHistory(action: AiAction, now = new Date()) {
  if (['account_balance', 'delete_transaction'].includes(action.type)) return true;
  if (['monthly_summary', 'top_expenses', 'find_transactions'].includes(action.type) && action.period === 'all') return true;
  if (action.date) {
    const date = new Date(action.date + 'T00:00:00');
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - OLDER_HISTORY_DAYS);
    if (Number.isFinite(date.getTime()) && date < cutoff) return true;
  }
  return false;
}


function periodTransactions(ctx: AiContext, period: AiAction['period']) {
  if (period === 'all') return ctx.transactions;
  const { start, end } = periodRange(period, ctx.now);
  return between(ctx.transactions, start, end);
}

function dateKey(value: string) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function periodLabel(period: AiAction['period']) {
  return period === 'week' ? 'the last 7 days' : period === 'all' ? 'all time' : 'this month';
}

export function findActionMatches(action: AiAction, ctx: AiContext): Tx[] {
  // A date query and destructive matching must search the whole local history.
  // Otherwise a default month filter could hide an older duplicate and select the wrong row.
  let records = action.type === 'delete_transaction' || action.date
    ? ctx.transactions
    : periodTransactions(ctx, action.period);
  if (action.date) records = records.filter((tx) => dateKey(tx.date) === action.date);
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

export function runAiReadAction(action: AiAction, ctx: AiContext): string {
  const records = periodTransactions(ctx, action.period);
  switch (action.type) {
    case 'monthly_summary': {
      const expenses = sum(records, 'expense');
      const income = sum(records, 'income');
      const count = records.filter((tx) => tx.type === 'expense').length;
      const top = Object.entries(records.reduce<Record<string, number>>((out, tx) => {
        if (tx.type === 'expense') out[tx.category] = (out[tx.category] ?? 0) + tx.amount;
        return out;
      }, {})).sort((a, b) => b[1] - a[1])[0];
      const topLine = top ? ` Your biggest category was ${categoryOf(top[0]).label} (${money(top[1])}).` : '';
      return `For ${periodLabel(action.period)}, you spent ${money(expenses)} and received ${money(income)}. Net: ${money(income - expenses)} across ${count} expenses.${topLine}`;
    }
    case 'top_expenses': {
      let list = records.filter((tx) => tx.type === 'expense');
      if (action.category) list = list.filter((tx) => tx.category === action.category);
      list.sort((a, b) => b.amount - a.amount);
      if (!list.length) return `I couldn't find any expenses for ${periodLabel(action.period)}.`;
      return `Your biggest expenses for ${periodLabel(action.period)}:\n${list.slice(0, 5).map((tx, i) => `${i + 1}. ${tx.title} — ${money(tx.amount)} (${new Date(tx.date).toLocaleDateString()})`).join('\n')}`;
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
      return `Your savings goals:\n${ctx.goals.slice(0, 8).map((goal) => `${goal.name}: ${money(goal.saved)} of ${money(goal.target)} (${goal.target > 0 ? Math.min(100, Math.round(goal.saved / goal.target * 100)) : 0}%)`).join('\n')}`;
    }
    case 'find_transactions': {
      const found = findActionMatches(action, ctx);
      if (!found.length) return `I couldn't find a transaction matching “${action.query}” for ${periodLabel(action.period)}.`;
      return `I found ${found.length} matching transaction${found.length === 1 ? '' : 's'}:\n${found.slice(0, 8).map((tx) => `• ${tx.title} — ${money(tx.amount)} on ${new Date(tx.date).toLocaleDateString()}`).join('\n')}`;
    }
    default:
      return 'I could not run that request.';
  }
}

export function describePendingAction(action: AiAction, target?: Tx) {
  switch (action.type) {
    case 'set_monthly_budget':
      return `Set your monthly budget to ${money(action.amount ?? 0)}?`;
    case 'set_category_budget':
      return `Set the ${categoryOf(action.category ?? '').label} limit to ${money(action.amount ?? 0)}?`;
    case 'create_goal':
      return `Create “${action.name}” with a target of ${money(action.amount ?? 0)}${action.deadline ? ` by ${action.deadline}` : ''}?`;
    case 'delete_transaction':
      return target ? `Delete “${target.title}” (${categoryOf(target.category).label}, ${money(target.amount)}, ${new Date(target.date).toLocaleDateString()})?` : 'Delete this transaction?';
    default:
      return 'Review this change before applying it.';
  }
}
