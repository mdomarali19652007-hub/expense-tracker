import type { Goal, RecurringFrequency, RecurringRule, Tx } from './stats';

export type RecurringCandidate = {
  title: string;
  type: 'expense' | 'income';
  category: string;
  accountId?: string;
  amount: number;
  frequency: RecurringFrequency;
  confidence: 'medium' | 'high';
  transactionIds: string[];
  explanation: string;
};

export function findPossibleDuplicate(candidate: Omit<Tx, 'id'>, transactions: Tx[]): Tx | null {
  if (!Number.isFinite(candidate.amount) || candidate.amount <= 0 || !candidate.title.trim()) return null;
  const normalized = normalizedTitle(candidate.title);
  const words = new Set(normalized.split(' ').filter((word) => word.length > 1));
  const candidateDay = validDate(candidate.date);
  if (candidateDay === null) return null;
  return transactions.find((tx) => {
    if (tx.type !== candidate.type || tx.category !== candidate.category
      || !Number.isFinite(tx.amount) || Math.abs(tx.amount - candidate.amount) > 0.01) return false;
    const transactionDay = validDate(tx.date);
    if (transactionDay === null || Math.abs(transactionDay - candidateDay) > dayMs) return false;
    const otherWords = new Set(normalizedTitle(tx.title).split(' ').filter((word) => word.length > 1));
    const common = [...words].filter((word) => otherWords.has(word)).length;
    return words.size > 0 && common / Math.max(words.size, otherWords.size) >= 0.6;
  }) ?? null;
}

const dayMs = 86_400_000;
type NonTransferTx = Tx & { type: 'expense' | 'income' };
const isNonTransfer = (tx: Tx): tx is NonTransferTx => tx.type === 'expense' || tx.type === 'income';
const validDate = (value: string) => {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};
const median = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const normalizedTitle = (title: string) => title.toLocaleLowerCase().normalize('NFKD')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

function expectedFrequency(intervals: number[]): { frequency: RecurringFrequency; spread: number } | null {
  const average = median(intervals);
  const frequency: RecurringFrequency | null = average >= 5 && average <= 9 ? 'weekly'
    : average >= 24 && average <= 38 ? 'monthly'
      : average >= 330 && average <= 400 ? 'yearly' : null;
  if (!frequency) return null;
  const tolerance = frequency === 'weekly' ? 3 : frequency === 'monthly' ? 9 : 45;
  const spread = Math.max(...intervals.map((interval) => Math.abs(interval - average)));
  return spread <= tolerance ? { frequency, spread } : null;
}

/** Conservative local-only candidates; this function never creates a recurring rule. */
export function detectRecurringCandidates(
  transactions: Tx[],
  existingRules: RecurringRule[] = [],
): RecurringCandidate[] {
  const activeSignatures = new Set(existingRules.filter((rule) => rule.active)
    .map((rule) => `${normalizedTitle(rule.title)}:${rule.type}:${rule.category}`));
  const groups = new Map<string, NonTransferTx[]>();
  for (const tx of transactions) {
    if (!isNonTransfer(tx) || !Number.isFinite(tx.amount) || tx.amount <= 0 || validDate(tx.date) === null) continue;
    const title = normalizedTitle(tx.title);
    if (title.length < 4) continue;
    const key = `${title}:${tx.type}:${tx.category}:${tx.accountId ?? ''}`;
    const group = groups.get(key);
    if (group) group.push(tx);
    else groups.set(key, [tx]);
  }
  const candidates: RecurringCandidate[] = [];
  for (const group of groups.values()) {
    const ordered = [...group].sort((a, b) => a.date.localeCompare(b.date));
    if (ordered.length < 3) continue;
    const latest = ordered.slice(-6);
    const intervals = latest.slice(1).map((tx, index) =>
      (validDate(tx.date)! - validDate(latest[index].date)!) / dayMs);
    const pattern = expectedFrequency(intervals);
    if (!pattern) continue;
    const values = latest.map((tx) => tx.amount);
    const average = values.reduce((total, value) => total + value, 0) / values.length;
    const variation = average ? Math.max(...values.map((value) => Math.abs(value - average))) / average : Infinity;
    const tolerance = latest[0].type === 'income' ? 0.3 : 0.2;
    if (variation > tolerance) continue;
    const representative = latest[latest.length - 1];
    if (activeSignatures.has(`${normalizedTitle(representative.title)}:${representative.type}:${representative.category}`)) continue;
    const subscriptionHint = /subscription|membership|netflix|spotify|youtube|adobe|icloud|google one|rent|utility|electric|internet|salary|payroll|insurance/i.test(representative.title);
    if (representative.type === 'expense' && !subscriptionHint && representative.category !== 'bills'
      && !(pattern.frequency === 'weekly' && latest.length >= 5 && variation <= 0.08)) continue;
    candidates.push({
      title: representative.title,
      type: representative.type,
      category: representative.category,
      accountId: representative.accountId,
      amount: average,
      frequency: pattern.frequency,
      confidence: latest.length >= 4 && variation <= tolerance / 2 ? 'high' : 'medium',
      transactionIds: latest.map((tx) => tx.id),
      explanation: `${latest.length} similar ${representative.type === 'income' ? 'income entries' : 'payments'} appeared about every ${Math.round(median(intervals))} days with amounts varying by at most ${Math.round(variation * 100)}%. This is only a suggestion.`,
    });
  }
  return candidates.sort((a, b) => b.transactionIds.length - a.transactionIds.length);
}

export type Forecast = {
  sufficientHistory: boolean;
  elapsedDays: number;
  currentSpending: number;
  estimatedEndOfMonthSpending: number | null;
  budgetRemainingNow: number | null;
  estimatedBudgetRemaining: number | null;
  expectedRecurringBeforeMonthEnd: number;
  basis: string;
};

export function forecastMonth(
  transactions: Tx[],
  now: Date,
  budget: number | null,
  recurringRules: RecurringRule[] = [],
): Forecast {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const elapsedDays = Math.max(1, Math.min(now.getDate(), daysInMonth));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const entries = transactions.filter((tx) => tx.type === 'expense' && Number.isFinite(tx.amount) && tx.amount > 0
    && (validDate(tx.date) ?? Infinity) >= monthStart && (validDate(tx.date) ?? -Infinity) < endOfToday);
  const currentSpending = entries.reduce((total, tx) => total + tx.amount, 0);
  const dates = entries.map((tx) => validDate(tx.date)!).sort((a, b) => a - b);
  const observedDays = dates.length ? Math.floor((dates[dates.length - 1] - dates[0]) / dayMs) + 1 : 0;
  const sufficientHistory = entries.length >= 5 && observedDays >= 14 && elapsedDays >= 14;
  const expectedRecurringBeforeMonthEnd = recurringRules.filter((rule) => rule.active && rule.type === 'expense'
    && Number.isFinite(rule.amount) && rule.amount > 0
    && (validDate(rule.nextDate) ?? Infinity) >= now.getTime()
    && (validDate(rule.nextDate) ?? Infinity) < end)
    .reduce((total, rule) => total + rule.amount, 0);
  const estimate = sufficientHistory
    ? currentSpending / elapsedDays * daysInMonth + expectedRecurringBeforeMonthEnd
    : null;
  const validBudget = budget !== null && Number.isFinite(budget) && budget >= 0 ? budget : null;
  return {
    sufficientHistory,
    elapsedDays,
    currentSpending,
    estimatedEndOfMonthSpending: estimate,
    budgetRemainingNow: validBudget === null ? null : validBudget - currentSpending,
    estimatedBudgetRemaining: validBudget === null || estimate === null ? null : validBudget - estimate,
    expectedRecurringBeforeMonthEnd,
    basis: sufficientHistory
      ? `Estimate uses ${entries.length} local expense entries across ${observedDays} observed days, extrapolated over ${daysInMonth} days${expectedRecurringBeforeMonthEnd ? ' and adds known recurring bills due before month end' : ''}.`
      : 'There is not enough this-month history yet (at least five expenses across 14 observed days are needed).',
  };
}

export type GoalEstimate = {
  goalId: string;
  remaining: number;
  requiredPerMonth: number | null;
  estimatedAvailablePerMonth: number | null;
  achievable: boolean | null;
  status: 'complete' | 'on_track_estimate' | 'at_risk_estimate' | 'no_deadline' | 'insufficient_history';
  explanation: string;
};

export function estimateGoals(goals: Goal[], transactions: Tx[], now: Date): GoalEstimate[] {
  const validMonths = new Set(transactions.filter((tx) => {
    const time = validDate(tx.date);
    return time !== null && time < now.getTime() && time >= new Date(now.getFullYear(), now.getMonth() - 3, 1).getTime()
      && ['income', 'expense'].includes(tx.type) && Number.isFinite(tx.amount) && tx.amount > 0;
  }).map((tx) => {
    const date = new Date(tx.date);
    return `${date.getFullYear()}-${date.getMonth()}`;
  }));
  const net = transactions.reduce((total, tx) => {
    const time = validDate(tx.date);
    if (time === null || time >= now.getTime() || time < new Date(now.getFullYear(), now.getMonth() - 3, 1).getTime()) return total;
    if (!Number.isFinite(tx.amount) || tx.amount <= 0) return total;
    return total + (tx.type === 'income' ? tx.amount : tx.type === 'expense' ? -tx.amount : 0);
  }, 0);
  const available = validMonths.size >= 2 ? Math.max(0, net / validMonths.size) : null;
  return goals.map((goal) => {
    if (!Number.isFinite(goal.target) || goal.target <= 0 || !Number.isFinite(goal.saved) || goal.saved < 0) {
      return { goalId: goal.id, remaining: 0, requiredPerMonth: null, estimatedAvailablePerMonth: available, achievable: null, status: 'insufficient_history', explanation: 'This goal has incomplete or invalid amounts, so Tally cannot estimate its progress.' };
    }
    const remaining = Number.isFinite(goal.target) && Number.isFinite(goal.saved) ? Math.max(0, goal.target - goal.saved) : 0;
    if (remaining === 0) return { goalId: goal.id, remaining, requiredPerMonth: 0, estimatedAvailablePerMonth: available, achievable: true, status: 'complete', explanation: 'The recorded savings meet or exceed this goal target.' };
    if (!goal.deadline) return { goalId: goal.id, remaining, requiredPerMonth: null, estimatedAvailablePerMonth: available, achievable: null, status: 'no_deadline', explanation: 'Add a deadline to estimate a monthly savings pace.' };
    const deadline = validDate(goal.deadline);
    if (deadline === null || deadline <= now.getTime()) return { goalId: goal.id, remaining, requiredPerMonth: null, estimatedAvailablePerMonth: available, achievable: null, status: 'insufficient_history', explanation: 'The deadline is invalid or has passed, so no reliable pace estimate is available.' };
    const months = Math.max(1, (new Date(goal.deadline).getFullYear() - now.getFullYear()) * 12
      + new Date(goal.deadline).getMonth() - now.getMonth() + 1);
    const requiredPerMonth = remaining / months;
    if (available === null) return { goalId: goal.id, remaining, requiredPerMonth, estimatedAvailablePerMonth: null, achievable: null, status: 'insufficient_history', explanation: 'A pace is estimated from the deadline, but there is not enough recent income and expense history to assess affordability.' };
    const achievable = available >= requiredPerMonth;
    return {
      goalId: goal.id, remaining, requiredPerMonth, estimatedAvailablePerMonth: available, achievable,
      status: achievable ? 'on_track_estimate' : 'at_risk_estimate',
      explanation: achievable
        ? `About ${requiredPerMonth.toFixed(0)} per month is needed; recent recorded net cash flow averages about ${available.toFixed(0)} per month. This is an estimate, not a guarantee.`
        : `About ${requiredPerMonth.toFixed(0)} per month is needed, above the recent recorded net cash flow average of ${available.toFixed(0)}. Consider a later deadline or lower target; nothing has been changed.`,
    };
  });
}
