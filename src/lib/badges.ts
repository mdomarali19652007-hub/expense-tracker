import { expenseCategories, type IconName } from './categories';
import { addDays, between, byCategory, dailySeries, daysInMonth, startOfDay, startOfMonth, sum, type Tx } from './stats';

export type Badge = { key: string; label: string; icon: IconName; color: string; earned: boolean; how: string };

const DAY = 86_400_000;

/**
 * Badges are earned from real history, so a new account starts with none:
 * a week of tracking, staying on pace with a week of data, a true no-spend day
 * since tracking began, and a finished month inside every budget.
 */
export function badgesFor(txs: Tx[], budgets: Record<string, number>, now = new Date()): Badge[] {
  const today = startOfDay(now);
  const first = txs.reduce<Date | null>((min, t) => {
    const d = startOfDay(new Date(t.date));
    return !min || d < min ? d : min;
  }, null);
  const trackedDays = first ? Math.round((today.getTime() - first.getTime()) / DAY) : 0;

  // On pace: a week into the month, with spending, and two-thirds of budgeted categories on pace.
  const monthTx = between(txs, startOfMonth(now), addDays(today, 1));
  const spentBy = byCategory(monthTx);
  const elapsed = now.getDate() / daysInMonth(now);
  const budgeted = expenseCategories().filter((c) => (budgets[c.id] ?? 0) > 0);
  const onPace = budgeted.filter((c) => (spentBy[c.id] ?? 0) <= (budgets[c.id] ?? 0) * elapsed * 1.1).length;
  const onTrack = now.getDate() >= 7 && trackedDays >= 7 && sum(monthTx, 'expense') > 0 && budgeted.length > 0 && onPace >= Math.ceil(budgeted.length * 0.66);

  // No-spend day: a full day, after tracking started and before today, with no expenses.
  const span = Math.min(trackedDays, 30);
  const noSpend = span > 0 && dailySeries(txs, addDays(today, -span), span).some((v) => v === 0);

  // Perfect month: last calendar month, tracked from its start, every budget kept.
  const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastTx = between(txs, lastStart, startOfMonth(now));
  const lastBy = byCategory(lastTx);
  const perfect =
    !!first &&
    first <= addDays(lastStart, 3) &&
    lastTx.length > 0 &&
    budgeted.every((c) => (lastBy[c.id] ?? 0) <= (budgets[c.id] ?? 0));

  return [
    { key: 'week', label: 'First week', icon: 'flame', color: '#FFAA7A', earned: trackedDays >= 7, how: 'Track for 7 days' },
    { key: 'pace', label: 'On track', icon: 'shield-checkmark', color: '#86CBFF', earned: onTrack, how: 'Stay on pace a week in' },
    { key: 'nospend', label: 'No-spend day', icon: 'leaf', color: '#86DCAB', earned: noSpend, how: 'A full day, no spending' },
    { key: 'perfect', label: 'Perfect month', icon: 'trophy', color: '#FFCF5C', earned: perfect, how: 'Keep every budget a month' },
  ];
}
