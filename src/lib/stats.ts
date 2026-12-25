import type { CategoryId, TxType } from './categories';

export type Method = 'card' | 'cash' | 'bank';
export type AccountType = 'cash' | 'bank' | 'card' | 'mobile_wallet' | 'other';
export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly';

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  openingBalance: number;
  createdAt: string;
};

export type Tx = {
  id: string;
  title: string;
  amount: number;
  category: CategoryId;
  type: TxType;
  date: string;
  method: Method;
  accountId?: string;
  /** Transfers only: the account the money went into. `accountId` is where it came from. */
  toAccountId?: string;
  note?: string;
};

export type Goal = {
  id: string;
  name: string;
  target: number;
  saved: number;
  icon: string;
  color: string;
  /** Optional ISO date to reach the target by. */
  deadline?: string;
  createdAt: string;
};

export type RecurringRule = {
  id: string;
  sourceId: string;
  title: string;
  amount: number;
  category: CategoryId;
  type: TxType;
  method: Method;
  accountId: string;
  note?: string;
  frequency: RecurringFrequency;
  nextDate: string;
  active: boolean;
};

export type Period = 'week' | 'month';

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
export const daysInMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

export function addMonthsClamped(date: Date, months: number) {
  const day = date.getDate();
  const wasMonthEnd = day === daysInMonth(date);
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1, date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
  result.setDate(wasMonthEnd ? daysInMonth(result) : Math.min(day, daysInMonth(result)));
  return result;
}

export function nextOccurrence(from: Date, frequency: RecurringFrequency) {
  if (frequency === 'weekly') return addDays(from, 7);
  if (frequency === 'monthly') return addMonthsClamped(from, 1);
  const next = new Date(from);
  next.setFullYear(next.getFullYear() + 1);
  if (next.getMonth() !== from.getMonth()) next.setDate(0);
  return next;
}

export function between(txs: Tx[], start: Date, end: Date) {
  const s = start.getTime();
  const e = end.getTime();
  return txs.filter((t) => {
    const x = new Date(t.date).getTime();
    return x >= s && x < e;
  });
}

export function sum(txs: Tx[], type: TxType = 'expense') {
  return txs.reduce((a, t) => (t.type === type ? a + t.amount : a), 0);
}

export function byCategory(txs: Tx[], type: TxType = 'expense') {
  const out: Partial<Record<CategoryId, number>> = {};
  for (const t of txs) if (t.type === type) out[t.category] = (out[t.category] ?? 0) + t.amount;
  return out;
}

/** Current week or calendar-month-to-date, plus a matching comparison window. */
export function periodRange(period: Period, now = new Date()) {
  const end = addDays(startOfDay(now), 1);
  if (period === 'week') {
    const len = 7;
    const start = addDays(end, -len);
    return { start, end, prevStart: addDays(start, -len), len, label: 'Last 7 days' };
  }
  const start = startOfMonth(now);
  const len = now.getDate();
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousMonthEnd = new Date(previousMonthStart.getFullYear(), previousMonthStart.getMonth(), Math.min(len, daysInMonth(previousMonthStart)) + 1);
  const prevLen = Math.max(1, Math.round((previousMonthEnd.getTime() - previousMonthStart.getTime()) / 86400000));
  return { start, end, prevStart: previousMonthStart, len, prevLen, label: 'This month' };
}

/** Expense total per day, oldest first. */
export function dailySeries(txs: Tx[], start: Date, days: number) {
  const out = new Array<number>(days).fill(0);
  const s = startOfDay(start).getTime();
  for (const t of txs) {
    if (t.type !== 'expense') continue;
    const i = Math.floor((startOfDay(new Date(t.date)).getTime() - s) / 86400000);
    if (i >= 0 && i < days) out[i] += t.amount;
  }
  return out;
}

export function pctChange(cur: number, prev: number) {
  if (prev === 0) return cur === 0 ? 0 : 100;
  return ((cur - prev) / prev) * 100;
}

export function accountBalance(account: Account, txs: Tx[]) {
  return account.openingBalance + txs.reduce((total, tx) => {
    if (tx.type === 'transfer') {
      if (tx.accountId === account.id) total -= tx.amount;
      if (tx.toAccountId === account.id) total += tx.amount;
      return total;
    }
    if (tx.accountId !== account.id) return total;
    return total + (tx.type === 'income' ? tx.amount : -tx.amount);
  }, 0);
}