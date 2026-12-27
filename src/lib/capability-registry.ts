export const CAPABILITY_REGISTRY_VERSION = 1;
export const MIN_SUPPORTED_APP_VERSION = 1;
export const MAX_SUPPORTED_APP_VERSION = 1;

export type CapabilityId =
  | 'navigate'
  | 'read_financial_summary'
  | 'read_budget_status'
  | 'read_goal_status'
  | 'search_transactions'
  | 'propose_budget_change'
  | 'propose_goal_creation'
  | 'propose_transaction_deletion'
  | 'analyze_recurring_patterns'
  | 'estimate_financial_forecast';

export type CapabilityDefinition = {
  id: CapabilityId;
  version: 1;
  minimumAppVersion: number;
  maximumAppVersion: number;
  permission: 'read_local' | 'navigate' | 'confirm_write';
};

export const LOCAL_CAPABILITIES: readonly CapabilityDefinition[] = [
  { id: 'navigate', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'navigate' },
  { id: 'read_financial_summary', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'read_local' },
  { id: 'read_budget_status', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'read_local' },
  { id: 'read_goal_status', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'read_local' },
  { id: 'search_transactions', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'read_local' },
  { id: 'propose_budget_change', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'confirm_write' },
  { id: 'propose_goal_creation', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'confirm_write' },
  { id: 'propose_transaction_deletion', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'confirm_write' },
  { id: 'analyze_recurring_patterns', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'read_local' },
  { id: 'estimate_financial_forecast', version: 1, minimumAppVersion: 1, maximumAppVersion: 1, permission: 'read_local' },
];

const ACTION_CAPABILITY: Record<string, CapabilityId | null> = {
  none: null,
  navigate: 'navigate',
  monthly_summary: 'read_financial_summary',
  daily_breakdown: 'read_financial_summary',
  category_breakdown: 'read_financial_summary',
  category_summary: 'read_financial_summary',
  top_expenses: 'read_financial_summary',
  account_balance: 'read_financial_summary',
  budget_status: 'read_budget_status',
  goal_status: 'read_goal_status',
  find_transactions: 'search_transactions',
  set_monthly_budget: 'propose_budget_change',
  set_category_budget: 'propose_budget_change',
  create_goal: 'propose_goal_creation',
  delete_transaction: 'propose_transaction_deletion',
  recurring_insights: 'analyze_recurring_patterns',
  financial_forecast: 'estimate_financial_forecast',
};
const locallyApprovedIds = new Set(LOCAL_CAPABILITIES.map((capability) => capability.id));

export function isLocallyApprovedAction(actionType: string) {
  const capability = ACTION_CAPABILITY[actionType];
  return capability === null || (typeof capability === 'string' && locallyApprovedIds.has(capability));
}

export type CapabilityUpdate = {
  registryVersion: number;
  minimumAppVersion: number;
  maximumAppVersion: number;
  capabilities: { id: string; version: number }[];
};

export function validateCapabilityUpdate(update: unknown, appVersion: number) {
  if (!update || typeof update !== 'object') return { accepted: false, reason: 'invalid_update' } as const;
  const value = update as Partial<CapabilityUpdate>;
  if (value.registryVersion !== CAPABILITY_REGISTRY_VERSION
    || !Number.isInteger(value.minimumAppVersion)
    || !Number.isInteger(value.maximumAppVersion)
    || (value.minimumAppVersion ?? Infinity) > appVersion
    || (value.maximumAppVersion ?? -Infinity) < appVersion
    || !Array.isArray(value.capabilities)) {
    return { accepted: false, reason: 'incompatible_version' } as const;
  }
  const local = new Map(LOCAL_CAPABILITIES.map((capability) => [capability.id, capability]));
  const seen = new Set<string>();
  for (const candidate of value.capabilities) {
    if (!candidate || typeof candidate.id !== 'string' || !/^[a-z][a-z0-9_]{1,63}$/.test(candidate.id)
      || !Number.isInteger(candidate.version) || seen.has(candidate.id)) {
      return { accepted: false, reason: 'invalid_capability' } as const;
    }
    const allowed = local.get(candidate.id as CapabilityId);
    if (!allowed || allowed.version !== candidate.version) {
      return { accepted: false, reason: 'unapproved_capability' } as const;
    }
    seen.add(candidate.id);
  }
  return {
    accepted: true,
    capabilities: LOCAL_CAPABILITIES.filter((capability) => seen.has(capability.id)),
  } as const;
}
