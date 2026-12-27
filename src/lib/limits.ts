import type { ExpenseCategoryId } from './categories';
import { currencyDecimals } from './format';

type Amounts = Record<ExpenseCategoryId, number>;
/** Each category's share of the monthly budget, 0 to 1. Together they may leave some unassigned. */
export type Split = Record<ExpenseCategoryId, number>;

const cents = (n: number) => Math.round(n * 100) / 100;
export const sumOf = (amounts: Amounts) => cents(Object.values(amounts).reduce((a, b) => a + b, 0));

/** The split these limits make. Limits that go past the budget are measured against each other instead. */
export function splitFrom(limits: Amounts, budget: number): Split {
  const base = Math.max(budget, sumOf(limits));
  return Object.fromEntries(Object.entries(limits).map(([id, n]) => [id, base ? n / base : 0]));
}

/** Limits for `budget` in this split, in round amounts that never add up to more than it. */
export function applySplit(split: Split, budget: number, ids: ExpenseCategoryId[]): Amounts {
  // Never finer than the currency shows, or a limit of 0.25 would read as 0 and be passed at once.
  const unit = budget >= 5000 ? 10 : budget >= 100 ? 1 : 10 ** -Math.min(2, currencyDecimals());
  const round = (n: number) => cents(Math.round(n / unit) * unit);
  const out: Amounts = Object.fromEntries(ids.map((id) => [id, round((split[id] ?? 0) * budget)]));
  const shares = ids.reduce((a, id) => a + (split[id] ?? 0), 0);
  if (!shares) return out;
  // Rounding leaves a little over or under; the largest limit takes it.
  const target = shares > 0.9999 ? budget : Math.min(budget, round(shares * budget));
  const largest = ids.reduce((a, b) => (out[a] >= out[b] ? a : b));
  out[largest] = Math.max(0, cents(out[largest] + target - sumOf(out)));
  return out;
}

/** Reads the saved row; null when there is none or it is malformed. */
export function parseSplit(text: string | undefined): Split | null {
  if (!text) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number' && v >= 0 && v <= 1));
  } catch {
    return null;
  }
}
