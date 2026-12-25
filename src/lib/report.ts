import { categoryOf } from './categories';
import { between, byCategory, daysInMonth, pctChange, sum, type Tx } from './stats';

export type MonthReport = {
  start: Date;
  end: Date;
  txs: Tx[];
  income: number;
  expense: number;
  net: number;
  /** Change in spending against the month before, in percent. */
  expenseChange: number;
  incomeChange: number;
  categories: { id: string; label: string; color: string; value: number; share: number }[];
  /** Spending per calendar day. */
  daily: number[];
  top: Tx[];
};

export const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
export const shiftMonth = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);

/** Everything a report or an export needs about one calendar month. Transfers are left out of the totals. */
export function monthReport(all: Tx[], month: Date): MonthReport {
  const start = monthStart(month);
  const end = shiftMonth(start, 1);
  const txs = between(all, start, end);
  const prev = between(all, shiftMonth(start, -1), start);
  const income = sum(txs, 'income');
  const expense = sum(txs, 'expense');
  const by = byCategory(txs);
  const categories = Object.entries(by)
    .map(([id, value]) => {
      const c = categoryOf(id);
      return { id, label: c.label, color: c.color, value: value ?? 0, share: expense ? (value ?? 0) / expense : 0 };
    })
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);
  const daily = new Array<number>(daysInMonth(start)).fill(0);
  for (const t of txs) if (t.type === 'expense') daily[new Date(t.date).getDate() - 1] += t.amount;
  const top = txs.filter((t) => t.type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 5);
  return {
    start,
    end,
    txs,
    income,
    expense,
    net: income - expense,
    expenseChange: pctChange(expense, sum(prev, 'expense')),
    incomeChange: pctChange(income, sum(prev, 'income')),
    categories,
    daily,
    top,
  };
}
