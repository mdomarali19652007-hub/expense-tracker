import type { AiAction, AiContext } from './ai-entry';
import { dailyTotals, findActionMatches, periodTransactions } from './ai-actions';
import { isDateInActionScope } from './ai-intent';
import { categoryOf, type TxType } from './categories';
import { detectRecurringCandidates, estimateGoals, forecastMonth } from './financial-intelligence';
import { dayLabel, money, shortDate } from './format';
import { carriedInto } from './rollover';
import { accountBalance, sum, type Tx } from './stats';

type Tone = 'pos' | 'neg';
export type AnswerRow = {
  key: string;
  label: string;
  value: string;
  detail?: string;
  /** A longer explanation under the row. */
  note?: string;
  category?: string;
  type?: TxType;
  /** Opens this transaction. */
  txId?: string;
  /** Share of the total or of the biggest row, 0 to 1. */
  share?: number;
  /** Part of a limit used, where more is worse. */
  used?: number;
};
/** An answer about saved records, worked out on the phone and laid out by `AnswerCardView`. */
export type AnswerCard = {
  title: string;
  /** The period it covers. */
  scope?: string;
  figure?: { label: string; value: string; tone?: Tone };
  used?: number;
  stats: { label: string; value: string; tone?: Tone }[];
  rows: AnswerRow[];
  note?: string;
};

const noon = (day: string) => new Date(`${day}T12:00:00`);
const signed = (n: number) => (n ? money(n, { sign: true }) : money(0));
const toneOf = (n: number): Tone | undefined => (n < 0 ? 'neg' : n > 0 ? 'pos' : undefined);
const isExpense = (tx: Tx) => tx.type === 'expense';

function byCategory(records: Tx[]) {
  const totals = new Map<string, number>();
  for (const tx of records.filter(isExpense)) totals.set(tx.category, (totals.get(tx.category) ?? 0) + tx.amount);
  return [...totals].sort((a, b) => b[1] - a[1]);
}

function categoryRows(records: Tx[], total: number): AnswerRow[] {
  return byCategory(records).map(([id, amount]) => ({
    key: id, category: id, label: categoryOf(id).label, value: money(amount),
    detail: `${Math.round((amount / total) * 100)}%`, share: amount / total,
  }));
}

function txRows(list: Tx[], now: Date): AnswerRow[] {
  return list.map((tx) => ({
    key: tx.id, txId: tx.id, category: tx.category, type: tx.type, label: tx.title,
    detail: dayLabel(new Date(tx.date), now) + (new Date(tx.date).getFullYear() === now.getFullYear() ? '' : `, ${new Date(tx.date).getFullYear()}`),
    value: tx.type === 'income' ? money(tx.amount, { sign: true }) : money(tx.amount),
  }));
}

/** Transactions that fit a request too loose to act on. */
export const matchesCard = (matches: Tx[], now: Date): AnswerCard => ({ title: `${matches.length} matches`, stats: [], rows: txRows(matches, now) });

/** The card for a question about saved records, or null when a plain sentence says it better. */
export function answerCard(action: AiAction, ctx: AiContext): AnswerCard | null {
  const { now } = ctx;
  const asked = (ctx.requestText ?? '').normalize('NFC');
  const bangla = /[\u0980-\u09FF]/.test(asked);
  const say = (english: string, inBangla: string) => (bangla ? inBangla : english);

  const start = action.startDate ?? action.date;
  const end = action.endDate ?? start;
  const day = (value: string) => {
    const label = dayLabel(noon(value), now);
    return label === 'Today' ? say(label, 'আজ') : label === 'Yesterday' ? say(label, 'গতকাল') : shortDate(noon(value), now);
  };
  const scope = start && end
    ? start === end ? day(start) : `${shortDate(noon(start), now)} – ${shortDate(noon(end), now)}`
    : action.period === 'week' ? say('Last 7 days', 'গত ৭ দিন') : action.period === 'all' ? say('All time', 'সব মিলিয়ে') : say('This month', 'এই মাস');

  const records = start
    ? ctx.transactions.filter((tx) => isDateInActionScope(action, tx.date, now))
    : periodTransactions(ctx, action.period);
  const spentLabel = say('Spent', 'খরচ');
  const receivedLabel = say('Received', 'আয়');

  switch (action.type) {
    case 'monthly_summary': {
      const list = action.category ? records.filter((tx) => tx.type !== 'transfer' && tx.category === action.category) : records;
      const expenses = sum(list, 'expense');
      const income = sum(list, 'income');
      const count = list.filter(isExpense).length;
      const spent = { label: spentLabel, value: money(expenses) };
      const received = { label: receivedLabel, value: money(income), tone: toneOf(income) };
      const aboutIncome = /\b(income|earn(?:ed)?|received?)\b|আয়/i.test(asked) && !/spen[dt]|expense|khor|খরচ|ব্যয়/i.test(asked);
      return {
        title: scope,
        figure: aboutIncome ? received : spent,
        stats: [
          aboutIncome ? spent : received,
          { label: say('Net', 'নিট'), value: signed(income - expenses), tone: toneOf(income - expenses) },
          { label: say('Expenses', 'কয়টি খরচ'), value: String(count) },
        ],
        rows: expenses ? categoryRows(list, expenses).slice(0, 3) : [],
      };
    }
    case 'top_expenses': {
      const list = records.filter((tx) => isExpense(tx) && (!action.category || tx.category === action.category)).sort((a, b) => b.amount - a.amount).slice(0, 5);
      return list.length ? { title: say('Biggest expenses', 'সবচেয়ে বড় খরচ'), scope, stats: [], rows: txRows(list, now) } : null;
    }
    case 'account_balance': {
      const account = ctx.accounts.find((item) => item.id === action.account);
      if (!account) return null;
      const balance = accountBalance(account, ctx.transactions);
      return { title: account.name, figure: { label: say('Balance', 'ব্যালেন্স'), value: money(balance), tone: balance < 0 ? 'neg' : undefined }, stats: [], rows: [], note: 'Opening balance plus everything you’ve logged.' };
    }
    case 'budget_status': {
      const month = periodTransactions(ctx, 'month');
      const spent = sum(month, 'expense');
      const budget = ctx.monthlyBudget + carriedInto(ctx.rollover, ctx.transactions, now);
      const title = say('Budget', 'বাজেট');
      const thisMonth = say('This month', 'এই মাস');
      if (budget <= 0) return { title, scope: thisMonth, figure: { label: spentLabel, value: money(spent) }, stats: [], rows: [], note: 'Set a monthly budget to see what’s left.' };
      const left = budget - spent;
      const totals = new Map(byCategory(month));
      const limits = Object.entries(ctx.budgets).filter(([, limit]) => limit > 0)
        .map(([id, limit]) => ({ id, limit, actual: totals.get(id) ?? 0 }))
        .sort((a, b) => b.actual / b.limit - a.actual / a.limit).slice(0, 4);
      return {
        title, scope: thisMonth, used: spent / budget,
        figure: { label: left < 0 ? say('Over budget', 'বাজেটের বেশি') : say('Left to spend', 'বাকি আছে'), value: money(Math.abs(left)), tone: left < 0 ? 'neg' : undefined },
        stats: [{ label: spentLabel, value: money(spent) }, { label: title, value: money(budget) }],
        rows: limits.map(({ id, limit, actual }) => ({
          key: id, category: id, label: categoryOf(id).label, value: money(actual), used: actual / limit,
          detail: actual > limit ? `${money(actual - limit)} over ${money(limit)}` : `${money(limit - actual)} left of ${money(limit)}`,
        })),
      };
    }
    case 'goal_status': {
      if (!ctx.goals.length) return null;
      const estimates = estimateGoals(ctx.goals, ctx.transactions, now);
      return {
        title: say('Savings goals', 'সঞ্চয়ের লক্ষ্য'), stats: [],
        rows: ctx.goals.map((goal) => {
          const share = goal.target > 0 && Number.isFinite(goal.saved) ? Math.max(0, Math.min(1, goal.saved / goal.target)) : 0;
          return { key: goal.id, label: goal.name, value: money(goal.saved), detail: `${Math.round(share * 100)}% of ${money(goal.target)}`, share, note: estimates.find((item) => item.goalId === goal.id)?.explanation };
        }),
        note: 'Dates are estimates, not promises.',
      };
    }
    case 'find_transactions': {
      const found = findActionMatches(action, ctx);
      if (!found.length) return null;
      return { title: action.query ? `“${action.query}”` : 'Transactions', scope, figure: { label: 'Found', value: String(found.length) }, stats: [], rows: txRows(found, now) };
    }
    case 'daily_breakdown': {
      const totals = dailyTotals(action, ctx);
      if (!totals?.length) return null;
      const highest = totals.reduce((max, row) => (row.expenses > max.expenses ? row : max));
      const expenses = totals.reduce((total, row) => total + row.expenses, 0);
      const income = totals.reduce((total, row) => total + row.income, 0);
      return {
        title: say('Day by day', 'দিন অনুযায়ী'), scope,
        figure: { label: spentLabel, value: money(expenses) },
        stats: [
          { label: receivedLabel, value: money(income), tone: toneOf(income) },
          { label: say('Net', 'নিট'), value: signed(income - expenses), tone: toneOf(income - expenses) },
          ...(highest.expenses ? [{ label: say('Highest day', 'সবচেয়ে বেশি'), value: day(highest.date) }] : []),
        ],
        // Newest first, so the days shown before "Show all" are the ones that matter most.
        rows: [...totals].reverse().map((row) => ({
          key: row.date, label: dayLabel(noon(row.date), now), value: money(row.expenses),
          detail: row.income ? `${money(row.income, { sign: true })} received` : undefined,
          share: highest.expenses ? row.expenses / highest.expenses : 0,
        })),
      };
    }
    case 'category_breakdown': {
      // The AI sometimes asks for the breakdown of a single category.
      if (action.category) return answerCard({ ...action, type: 'category_summary' }, ctx);
      const total = sum(records, 'expense');
      return total ? { title: say('By category', 'ক্যাটাগরি অনুযায়ী'), scope, figure: { label: spentLabel, value: money(total) }, stats: [], rows: categoryRows(records, total) } : null;
    }
    case 'category_summary': {
      const category = ctx.categories.find((item) => item.id === action.category && item.kind === 'expense');
      if (!category) return null;
      const list = records.filter((tx) => isExpense(tx) && tx.category === category.id).sort((a, b) => b.date.localeCompare(a.date));
      const total = sum(list, 'expense');
      return {
        title: category.label, scope, figure: { label: spentLabel, value: money(total) },
        stats: list.length ? [{ label: say('Expenses', 'কয়টি খরচ'), value: String(list.length) }, { label: say('Average', 'গড়'), value: money(total / list.length) }] : [],
        rows: txRows(list, now),
      };
    }
    case 'recurring_insights': {
      const cutoff = now.getTime() - 90 * 86_400_000;
      const recent = ctx.transactions.filter((tx) => new Date(tx.date).getTime() >= cutoff && new Date(tx.date).getTime() <= now.getTime());
      const candidates = detectRecurringCandidates(recent, ctx.recurringRules ?? []).slice(0, 5);
      if (!candidates.length) return null;
      return {
        title: 'Looks like it repeats', scope: 'Last 90 days', stats: [],
        rows: candidates.map((item, i) => ({ key: String(i), label: item.title, value: `~${money(item.amount)}`, detail: `${item.frequency}, ${item.confidence} confidence`, note: item.explanation })),
        note: 'Only suggestions. Nothing was saved. Add the real ones on the Recurring screen.',
      };
    }
    case 'financial_forecast': {
      const budget = ctx.monthlyBudget + carriedInto(ctx.rollover, ctx.transactions, now);
      const forecast = forecastMonth(ctx.transactions, now, budget, ctx.recurringRules ?? []);
      const estimate = forecast.sufficientHistory ? forecast.estimatedEndOfMonthSpending : null;
      const left = estimate === null ? forecast.budgetRemainingNow : forecast.estimatedBudgetRemaining;
      const leftStat = left === null ? [] : [{ label: left < 0 ? 'Over budget' : 'Budget left', value: money(Math.abs(left)), tone: left < 0 ? 'neg' as const : undefined }];
      if (estimate === null) {
        return { title: 'Too early to predict', scope: 'This month', figure: { label: 'Spent so far', value: money(forecast.currentSpending) }, stats: leftStat, rows: [], note: forecast.basis };
      }
      return {
        title: 'End of month', figure: { label: 'Likely spending', value: `~${money(estimate)}` },
        stats: [{ label: 'So far', value: money(forecast.currentSpending) }, ...leftStat], rows: [],
        note: `An estimate, not a promise. ${forecast.basis}`,
      };
    }
    default:
      return null;
  }
}
