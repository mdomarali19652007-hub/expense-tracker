import { categoryOf } from './categories';
import { addDays, between, byCategory, startOfDay, startOfMonth, sum, type Tx } from './stats';

export type FinancialCheckup = {
  title: string;
  body: string;
  fingerprint: string;
  severity: 'notice' | 'high';
};

/** Compare the latest 7 days with the preceding 21-day weekly average, locally. */
export function findFinancialCheckup(txs: Tx[], monthlyBudget: number, now = new Date()): FinancialCheckup | null {
  const today = startOfDay(now);
  const currentStart = addDays(today, -6);
  const previousStart = addDays(currentStart, -21);
  const currentExpenses = between(txs, currentStart, addDays(today, 1)).filter((tx) => tx.type === 'expense');
  const previousExpenses = between(txs, previousStart, currentStart).filter((tx) => tx.type === 'expense');
  const minimumDelta = Math.max(300, monthlyBudget * 0.02);

  const currentByCategory = byCategory(currentExpenses);
  const previousByCategory = byCategory(previousExpenses);
  const signals = Object.entries(currentByCategory)
    .map(([id, amount]) => {
      const currentAmount = amount ?? 0;
      const baseline = (previousByCategory[id as keyof typeof previousByCategory] ?? 0) / 3;
      const delta = currentAmount - baseline;
      const ratio = baseline > 0 ? currentAmount / baseline : 0;
      return { id, baseline, delta, ratio };
    })
    .filter((signal) => signal.baseline > 0 && signal.ratio >= 1.6 && signal.delta >= minimumDelta)
    .sort((a, b) => b.delta - a.delta);

  if (signals.length) {
    const top = signals.slice(0, 2);
    const first = top[0];
    const label = categoryOf(first.id).label;
    const ratio = Math.round(first.ratio * 10) / 10;
    const body = top.length > 1
      ? label + ' spending is about ' + ratio + '× your recent weekly average. ' + categoryOf(top[1].id).label + ' is also unusually high.'
      : label + ' spending is about ' + ratio + '× your recent weekly average. It may be worth reviewing this week’s purchases.';
    const fingerprint = 'spend:' + today.toISOString().slice(0, 10) + ':' + top.map((item) => item.id).join(',');
    return { title: 'A spending pattern changed', body, fingerprint, severity: first.ratio >= 2.2 ? 'high' : 'notice' };
  }

  if (monthlyBudget > 0) {
    const monthStart = startOfMonth(now);
    const monthExpenses = between(txs, monthStart, addDays(today, 1)).filter((tx) => tx.type === 'expense');
    const spent = sum(monthExpenses, 'expense');
    const elapsed = Math.max(1, now.getDate());
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const expected = monthlyBudget * (elapsed / days);
    if (spent >= monthlyBudget * 0.65 && spent > expected * 1.2) {
      const pace = expected > 0 ? spent / expected : 0;
      return {
        title: 'Your budget is moving faster than usual',
        body: 'You have used ' + Math.round((spent / monthlyBudget) * 100) + '% of this month’s budget. Spending is about ' + Math.round(pace * 100) + '% of the expected pace.',
        fingerprint: 'pace:' + today.toISOString().slice(0, 10),
        severity: spent >= monthlyBudget ? 'high' : 'notice',
      };
    }
  }

  return null;
}
