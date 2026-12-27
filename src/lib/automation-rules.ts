import type { Tx } from './stats';

export type AutomationRule =
  | { id: string; version: 1; type: 'categorize_keyword'; keyword: string; category: string; enabled: boolean }
  | { id: string; version: 1; type: 'transaction_threshold'; amount: number; enabled: boolean }
  | { id: string; version: 1; type: 'monthly_spending_threshold'; amount: number; enabled: boolean };

export type AutomationRuleType = AutomationRule['type'];

export type AutomationValidation =
  | { valid: true; rules: AutomationRule[] }
  | { valid: false; error: string };

export function validateAutomationRules(value: unknown): AutomationValidation {
  if (!Array.isArray(value)) return { valid: false, error: 'Automation rules must be a list.' };
  if (value.length > 50) return { valid: false, error: 'You can save up to 50 automation rules.' };
  const ids = new Set<string>();
  const rules: AutomationRule[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') return { valid: false, error: 'A rule is not a valid object.' };
    const rule = candidate as Record<string, unknown>;
    if (typeof rule.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(rule.id) || ids.has(rule.id)
      || rule.version !== 1 || typeof rule.enabled !== 'boolean') {
      return { valid: false, error: 'A rule has an invalid id, duplicate id, version, or enabled state.' };
    }
    ids.add(rule.id);
    if (rule.type === 'categorize_keyword') {
      if (typeof rule.keyword !== 'string' || rule.keyword.trim().length < 2 || rule.keyword.trim().length > 60
        || typeof rule.category !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(rule.category)) {
        return { valid: false, error: 'A category rule needs a short keyword and a valid category id.' };
      }
      rules.push({
        id: rule.id, version: 1, type: rule.type, keyword: rule.keyword.trim().toLocaleLowerCase(),
        category: rule.category, enabled: rule.enabled,
      });
      continue;
    }
    if (rule.type === 'transaction_threshold' || rule.type === 'monthly_spending_threshold') {
      if (typeof rule.amount !== 'number' || !Number.isFinite(rule.amount) || rule.amount <= 0 || rule.amount > 1_000_000_000) {
        return { valid: false, error: 'A spending threshold must be a positive finite amount.' };
      }
      rules.push({ id: rule.id, version: 1, type: rule.type, amount: rule.amount, enabled: rule.enabled });
      continue;
    }
    return { valid: false, error: 'This automation type is not supported by Tally.' };
  }
  return { valid: true, rules };
}

export function parseAutomationRules(value: string): AutomationValidation {
  try {
    return validateAutomationRules(JSON.parse(value));
  } catch {
    return { valid: false, error: 'Saved automation rules could not be read. They have not been changed.' };
  }
}

/** Applies only a user's enabled, explicitly configured category rules to a new expense. */
export function categorizeFromRules(tx: Omit<Tx, 'id'>, rules: AutomationRule[], validCategories: string[]): Omit<Tx, 'id'> {
  if (tx.type !== 'expense') return tx;
  const title = tx.title.toLocaleLowerCase();
  const rule = rules.find((candidate) => candidate.enabled && candidate.type === 'categorize_keyword'
    && validCategories.includes(candidate.category) && title.includes(candidate.keyword));
  return rule?.type === 'categorize_keyword' ? { ...tx, category: rule.category as Tx['category'] } : tx;
}

export function triggeredSpendingRules(
  rules: AutomationRule[],
  transaction: Omit<Tx, 'id'>,
  existing: Tx[],
  now: Date,
): AutomationRule[] {
  if (transaction.type !== 'expense' || !Number.isFinite(transaction.amount) || transaction.amount <= 0) return [];
  const amountAlerts = rules.filter((rule) => rule.enabled && rule.type === 'transaction_threshold' && transaction.amount >= rule.amount);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const transactionTime = new Date(transaction.date).getTime();
  if (!Number.isFinite(transactionTime) || transactionTime < monthStart || transactionTime >= tomorrow) return amountAlerts;
  const existingMonthSpend = existing.filter((tx) => tx.type === 'expense' && Number.isFinite(tx.amount)
    && new Date(tx.date).getTime() >= monthStart && new Date(tx.date).getTime() < tomorrow)
    .reduce((total, tx) => total + tx.amount, 0);
  const monthlyAlerts = rules.filter((rule) => rule.enabled && rule.type === 'monthly_spending_threshold'
    && existingMonthSpend < rule.amount && existingMonthSpend + transaction.amount >= rule.amount);
  return [...amountAlerts, ...monthlyAlerts];
}
