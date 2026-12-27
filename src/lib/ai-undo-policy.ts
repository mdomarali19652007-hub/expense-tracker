import type { AiAction, AiUndo } from './ai-entry';
import type { Goal, Tx } from './stats';

export type UndoState = {
  monthlyBudget: number;
  budgets: Record<string, number>;
  goals: Goal[];
  transactions: Tx[];
};

export type StoredAiUndo = {
  id: string;
  action: AiAction | null;
  undo: AiUndo;
};

/** A persisted snapshot is usable only if the original action's result is still present. */
export function aiUndoIsStillValid(action: AiAction | null, undo: AiUndo, state: UndoState): boolean {
  switch (undo.type) {
    case 'monthly_budget':
      return action?.type === 'set_monthly_budget' && action.amount !== null
        && state.monthlyBudget === action.amount && Number.isFinite(undo.previous) && undo.previous >= 0;
    case 'category_budget':
      return action?.type === 'set_category_budget' && action.category === undo.category && action.amount !== null
        && state.budgets[undo.category] === action.amount && Number.isFinite(undo.previous) && undo.previous >= 0;
    case 'create_goal': {
      const goal = state.goals.find((item) => item.id === undo.goalId);
      return action?.type === 'create_goal' && !!goal
        && goal.name === undo.expected.name && goal.target === undo.expected.target && goal.saved === undo.expected.saved
        && goal.icon === undo.expected.icon && goal.color === undo.expected.color && goal.deadline === undo.expected.deadline;
    }
    case 'delete_transaction':
      return action?.type === 'delete_transaction' && !!undo.tx.id && !state.transactions.some((tx) => tx.id === undo.tx.id)
        && Number.isFinite(undo.tx.amount) && undo.tx.amount > 0
        && Number.isFinite(new Date(undo.tx.date).getTime());
    case 'added_transactions':
      return action === null && undo.transactions.length > 0 && undo.transactions.every((snapshot) => {
        const current = state.transactions.find((tx) => tx.id === snapshot.id);
        return !!current && sameTransaction(current, snapshot);
      });
  }
}

const ACTION_TYPES = new Set([
  'set_monthly_budget', 'set_category_budget', 'create_goal', 'delete_transaction',
]);

function sameTransaction(a: Tx, b: Tx) {
  return a.id === b.id && a.title === b.title && a.amount === b.amount && a.category === b.category
    && a.type === b.type && a.date === b.date && a.method === b.method
    && a.accountId === b.accountId && a.toAccountId === b.toAccountId && (a.note ?? '') === (b.note ?? '');
}

export function parseStoredAiUndo(value: unknown): StoredAiUndo | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<StoredAiUndo>;
  if (typeof record.id !== 'string' || !record.id
    || !(record.action === null || (record.action && typeof record.action === 'object'
      && ACTION_TYPES.has(record.action.type)))
    || !record.undo || typeof record.undo !== 'object') return null;
  const action = record.action as AiAction | null;
  const undo = record.undo as AiUndo;
  if (undo.type === 'added_transactions') {
    if (action !== null || !Array.isArray(undo.transactions) || !undo.transactions.length
      || !Array.isArray(undo.repeats) || undo.repeats.length !== undo.transactions.length
      || undo.repeats.some((repeat) => repeat !== null && !['weekly', 'monthly', 'yearly'].includes(repeat))
      || undo.transactions.some((tx) => !tx || typeof tx.id !== 'string' || !tx.id
        || typeof tx.title !== 'string' || !Number.isFinite(tx.amount) || tx.amount <= 0
        || !Number.isFinite(new Date(tx.date).getTime()))) return null;
    return { id: record.id, action, undo };
  }
  if (!action) return null;
  switch (action.type) {
    case 'set_monthly_budget':
      if (undo.type !== 'monthly_budget' || !Number.isFinite(undo.previous) || undo.previous < 0
        || !Number.isFinite(action.amount)) return null;
      break;
    case 'set_category_budget':
      if (undo.type !== 'category_budget' || !undo.category || !Number.isFinite(undo.previous) || undo.previous < 0
        || action.category !== undo.category || !Number.isFinite(action.amount)) return null;
      break;
    case 'create_goal':
      if (undo.type !== 'create_goal' || !undo.goalId || !action.name || !Number.isFinite(action.amount)
        || !undo.expected || undo.expected.name !== action.name || undo.expected.target !== action.amount
        || !Number.isFinite(undo.expected.saved) || undo.expected.saved < 0
        || typeof undo.expected.icon !== 'string' || typeof undo.expected.color !== 'string'
        || (undo.expected.deadline !== undefined && !Number.isFinite(new Date(undo.expected.deadline).getTime()))) return null;
      break;
    case 'delete_transaction': {
      if (undo.type !== 'delete_transaction') return null;
      const tx = undo.tx as Tx | undefined;
      if (!tx || typeof tx.id !== 'string' || typeof tx.title !== 'string' || !Number.isFinite(tx.amount)
        || tx.amount <= 0 || !Number.isFinite(new Date(tx.date).getTime()) || !Array.isArray(undo.recurringRules)) return null;
      break;
    }
  }
  return { id: record.id, action, undo };
}
