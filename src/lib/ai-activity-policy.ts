export type AiActivityCategory = 'request' | 'transaction' | 'action';
export type AiActivityStatus =
  | 'started'
  | 'proposed'
  | 'approved'
  | 'dismissed'
  | 'completed'
  | 'failed'
  | 'undone';
export type AiActivityProvider = 'Groq' | 'Local';

export type AiActivityOperation =
  | 'assistant_request'
  | 'transaction_entries'
  | 'monthly_summary'
  | 'top_expenses'
  | 'account_balance'
  | 'budget_status'
  | 'goal_status'
  | 'find_transactions'
  | 'set_monthly_budget'
  | 'set_category_budget'
  | 'create_goal'
  | 'delete_transaction'
  | 'recurring_insights'
  | 'financial_forecast'
  | 'daily_breakdown'
  | 'category_breakdown'
  | 'category_summary';

export type AiActivityInput = {
  category: AiActivityCategory;
  operation: AiActivityOperation;
  status: AiActivityStatus;
  provider: AiActivityProvider;
};

export type AiActivityItem = AiActivityInput & {
  id: string;
  createdAt: string;
};

const ALLOWED_CATEGORIES = new Set<AiActivityCategory>(['request', 'transaction', 'action']);
const ALLOWED_STATUSES = new Set<AiActivityStatus>(['started', 'proposed', 'approved', 'dismissed', 'completed', 'failed', 'undone']);
const ALLOWED_PROVIDERS = new Set<AiActivityProvider>(['Groq', 'Local']);
const ALLOWED_OPERATIONS = new Set<AiActivityOperation>([
  'assistant_request', 'transaction_entries', 'monthly_summary', 'top_expenses', 'account_balance',
  'budget_status', 'goal_status', 'find_transactions', 'set_monthly_budget', 'set_category_budget',
  'create_goal', 'delete_transaction', 'recurring_insights', 'financial_forecast',
  'daily_breakdown', 'category_breakdown', 'category_summary',
]);

/** Rebuilds the event from an allowlist so extra prompt or financial fields can never be persisted. */
export function sanitizeAiActivityInput(value: unknown): AiActivityInput {
  if (!value || typeof value !== 'object') throw new Error('Invalid AI activity event.');
  const input = value as Record<string, unknown>;
  if (!ALLOWED_CATEGORIES.has(input.category as AiActivityCategory)
    || !ALLOWED_OPERATIONS.has(input.operation as AiActivityOperation)
    || !ALLOWED_STATUSES.has(input.status as AiActivityStatus)
    || !ALLOWED_PROVIDERS.has(input.provider as AiActivityProvider)) {
    throw new Error('Invalid AI activity event.');
  }
  return {
    category: input.category as AiActivityCategory,
    operation: input.operation as AiActivityOperation,
    status: input.status as AiActivityStatus,
    provider: input.provider as AiActivityProvider,
  };
}

/** Returns the ISO cutoff for a valid automatic-retention choice; null means keep indefinitely. */
export function aiActivityRetentionCutoff(retentionDays: number, now = new Date()): string | null {
  if (![30, 90, 365].includes(retentionDays)) return null;
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - retentionDays);
  return cutoff.toISOString();
}
