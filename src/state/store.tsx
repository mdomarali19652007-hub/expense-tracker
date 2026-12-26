import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useContext, useEffect, useReducer, useRef, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { expenseCategories, incomeCategories, isBuiltIn, setSavedCategories, type Category, type CategoryKind, type ExpenseCategoryId, type IconName } from '@/lib/categories';
import { nextOccurrence, type Account, type AccountType, type Goal, type RecurringFrequency, type RecurringRule, type Tx } from '@/lib/stats';
import { setRecurringAmount, deleteAccountRow, deleteCategoryRow, deletedCategory, deleteGoalRow, deleteTx, insertAccount, insertCategory, upsertGoal, insertRecurringRule, insertTx, loadAll, replaceAllData, replaceBudgets, setBudgetRow, setMonthlyBudgetRow, setRolloverRow, setSplitRow, setRecurringActive, updateAccountRow } from './db';
import { buildSeed, SEED_BUDGETS } from './seed';
import { carriedInto, switchRollover, withBudget, type Rollover } from '@/lib/rollover';
import { splitFrom, type Split } from '@/lib/limits';
import { restoreBackup, type Backup } from '@/lib/backup';

type State = {
  loaded: boolean;
  loadError: string | null;
  txs: Tx[];
  /** Limit per category. Independent of `monthlyBudget`: they may add up to more or less. */
  budgets: Record<ExpenseCategoryId, number>;
  monthlyBudget: number;
  /** Carrying unused budget into the next month; null until it is first switched on. */
  rollover: Rollover | null;
  /** The split last confirmed; new budgets are divided by it. Null until limits or the budget change. */
  split: Split | null;
  accounts: Account[];
  recurringRules: RecurringRule[];
  /** Saved rows only: custom categories, plus edited or deleted built-ins. */
  categories: Category[];
  /** Bumped whenever saved categories change; the tab navigator is keyed by it. */
  categoriesVersion: number;
  goals: Goal[];
};

type Action =
  | { type: 'load'; data: Awaited<ReturnType<typeof loadAll>> }
  | { type: 'loadError'; message: string }
  | { type: 'add'; tx: Omit<Tx, 'id'>; id: string }
  | { type: 'remove'; id: string }
  | { type: 'restoreTransaction'; tx: Tx; recurringRules: RecurringRule[] }
  | { type: 'update'; id: string; patch: Partial<Omit<Tx, 'id'>> }
  | { type: 'limits'; budgets: Record<ExpenseCategoryId, number>; split: Split }
  | { type: 'monthlyBudget'; total: number; rollover: Rollover | null; budgets: Record<ExpenseCategoryId, number>; split: Split }
  | { type: 'rollover'; rollover: Rollover | null }
  | { type: 'addAccount'; account: Account }
  | { type: 'updateAccount'; account: Account }
  | { type: 'removeAccount'; id: string }
  | { type: 'addRecurring'; rule: RecurringRule }
  | { type: 'removeRecurring'; id: string }
  | { type: 'recurringAmount'; id: string; amount: number }
  | { type: 'categories'; categories: Category[]; txs?: Tx[]; recurringRules?: RecurringRule[]; budgets?: Record<ExpenseCategoryId, number> }
  | { type: 'goals'; goals: Goal[] };

const initialState: State = {
  loaded: false, loadError: null, txs: [], budgets: { ...SEED_BUDGETS }, monthlyBudget: 0, rollover: null, split: null, accounts: [], recurringRules: [],
  categories: [], categoriesVersion: 0, goals: [],
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'load':
      return { ...state, loaded: true, loadError: null, ...action.data };
    case 'categories':
      return {
        ...state,
        categories: action.categories,
        categoriesVersion: state.categoriesVersion + 1,
        txs: action.txs ?? state.txs,
        recurringRules: action.recurringRules ?? state.recurringRules,
        budgets: action.budgets ?? state.budgets,
      };
    case 'goals':
      return { ...state, goals: action.goals };
    case 'loadError':
      return { ...state, loaded: true, loadError: action.message };
    case 'add': {
      const tx: Tx = { ...action.tx, id: action.id };
      return { ...state, txs: [tx, ...state.txs].sort((a, b) => b.date.localeCompare(a.date)) };
    }
    case 'remove':
      // deleteTx also stops any schedule made from this transaction; mirror that here.
      return {
        ...state,
        txs: state.txs.filter((t) => t.id !== action.id),
        recurringRules: state.recurringRules.map((r) => (r.sourceId === action.id ? { ...r, active: false } : r)),
      };
    case 'restoreTransaction':
      return {
        ...state,
        txs: [action.tx, ...state.txs.filter((tx) => tx.id !== action.tx.id)].sort((a, b) => b.date.localeCompare(a.date)),
        recurringRules: state.recurringRules.map((rule) => action.recurringRules.find((saved) => saved.id === rule.id) ?? rule),
      };
    case 'update':
      return { ...state, txs: state.txs.map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)).sort((a, b) => b.date.localeCompare(a.date)) };
    case 'monthlyBudget':
      return { ...state, monthlyBudget: action.total, rollover: action.rollover, budgets: action.budgets, split: action.split };
    case 'rollover':
      return { ...state, rollover: action.rollover };
    case 'limits':
      return { ...state, budgets: action.budgets, split: action.split };
    case 'addAccount':
      return { ...state, accounts: [...state.accounts, action.account] };
    case 'removeAccount':
      return { ...state, accounts: state.accounts.filter((a) => a.id !== action.id) };
    case 'updateAccount':
      return { ...state, accounts: state.accounts.map((a) => a.id === action.account.id ? action.account : a) };
    case 'addRecurring':
      return { ...state, recurringRules: [...state.recurringRules, action.rule] };
    case 'recurringAmount':
      return { ...state, recurringRules: state.recurringRules.map((r) => (r.id === action.id ? { ...r, amount: action.amount } : r)) };
    case 'removeRecurring':
      return { ...state, recurringRules: state.recurringRules.map((r) => r.id === action.id ? { ...r, active: false } : r) };
  }
}
type StoreValue = State & {
  add: (tx: Omit<Tx, 'id'>) => string;
  remove: (id: string) => void;
  /** Waits for SQLite before updating state; used when an action must report a confirmed delete. */
  removeAndWait: (id: string) => Promise<void>;
  restoreTransaction: (tx: Tx, recurringRules: RecurringRule[]) => Promise<void>;
  update: (id: string, patch: Partial<Omit<Tx, 'id'>>) => void;
  /** Saves these limits together, and the split they make. The monthly budget stays as it is. */
  saveLimits: (limits: Record<ExpenseCategoryId, number>) => Promise<void>;
  /** Sets the monthly total. Category limits stay as they are unless new ones are given. */
  setMonthlyBudget: (total: number, limits?: Record<ExpenseCategoryId, number>) => Promise<void>;
  setRollover: (on: boolean) => void;
  addAccount: (data: { name: string; type: AccountType; openingBalance: number }) => Promise<void>;
  updateAccount: (id: string, patch: Partial<Pick<Account, 'name' | 'type' | 'openingBalance'>>) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  addRecurring: (tx: Tx, frequency: RecurringFrequency) => Promise<void>;
  /** Changes the amount future repeats are recorded with; past ones stay as they were. */
  setRecurringAmount: (id: string, amount: number) => Promise<void>;
  stopRecurring: (id: string) => Promise<void>;
  /** Replaces everything with a backup's contents. */
  restore: (backup: Backup) => Promise<void>;
  eraseAll: () => Promise<void>;
  loadSample: () => Promise<void>;
  retryLoad: () => Promise<void>;
  begin: (data: 'keep' | 'fresh' | 'sample', budgets: Record<ExpenseCategoryId, number>) => Promise<void>;
  saveCategory: (data: { id?: string; label: string; icon: IconName; color: string; kind: CategoryKind }) => Promise<void>;
  /** Moves a category's transactions and schedules to a fallback category, then deletes it. Keeps the last of each kind. */
  deleteCategory: (id: string, moveTo: string) => Promise<void>;
  saveGoal: (data: Omit<Goal, 'id' | 'createdAt' | 'saved'> & { id?: string; saved?: number }) => Promise<string>;
  /** Adds (or, with a negative amount, takes out) money from a goal. */
  contribute: (id: string, amount: number) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
};
const StoreCtx = createContext<StoreValue | null>(null);

/** Ids are time-based for readable sorting; the random tail keeps two made in one millisecond apart. */
const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export function StoreProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [state, dispatch] = useReducer(reducer, initialState);

  // Categories go into their module registry before the state that refers to them.
  const load = (data: Awaited<ReturnType<typeof loadAll>>) => {
    setSavedCategories(data.categories);
    dispatch({ type: 'load', data });
  };

  useEffect(() => {
    let alive = true;
    loadAll(db)
      .then((data) => { if (alive) load(data); })
      .catch((e) => {
        console.warn('Could not load data', e);
        if (alive) dispatch({ type: 'loadError', message: 'Your data could not be loaded from local storage.' });
      });
    return () => { alive = false; };
  }, [db]);

  // Repeats fall due while the app sits in the background too, so check again on every return.
  const rulesRef = useRef(state.recurringRules);
  useEffect(() => {
    rulesRef.current = state.recurringRules;
  }, [state.recurringRules]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      const now = new Date().toISOString();
      if (!rulesRef.current.some((r) => r.active && r.nextDate <= now)) return;
      loadAll(db).then(load).catch((e) => console.warn('Could not add due repeats', e));
    });
    return () => sub.remove();
  }, [db]);

  const persist = (p: Promise<unknown>) => p.catch((e) => console.warn('Could not save change', e));

  const value: StoreValue = {
    ...state,
    add: (tx) => {
      const id = newId('tx');
      dispatch({ type: 'add', tx, id });
      persist(insertTx(db, { ...tx, id }));
      return id;
    },
    remove: (id) => {
      dispatch({ type: 'remove', id });
      persist(deleteTx(db, id));
    },
    removeAndWait: async (id) => {
      await deleteTx(db, id);
      dispatch({ type: 'remove', id });
    },
    restoreTransaction: async (tx, recurringRules) => {
      await insertTx(db, tx);
      for (const rule of recurringRules) await setRecurringActive(db, rule.id, rule.active);
      dispatch({ type: 'restoreTransaction', tx, recurringRules });
    },
    update: (id, patch) => {
      const current = state.txs.find((t) => t.id === id);
      dispatch({ type: 'update', id, patch });
      if (current) persist(insertTx(db, { ...current, ...patch }));
    },
    saveLimits: async (limits) => {
      const split = splitFrom(limits, state.monthlyBudget);
      await db.withTransactionAsync(async () => {
        for (const [id, amount] of Object.entries(limits)) await setBudgetRow(db, id, amount);
        await setSplitRow(db, split);
      });
      dispatch({ type: 'limits', budgets: { ...state.budgets, ...limits }, split });
    },
    setMonthlyBudget: async (total, limits = {}) => {
      // Keeps the split from before the change, so "keep my limits" doesn't quietly redefine it.
      const split = state.split ?? splitFrom(state.budgets, state.monthlyBudget);
      const clean = Math.max(0, total);
      const rollover = state.rollover?.on ? withBudget(state.rollover, clean) : state.rollover;
      await db.withTransactionAsync(async () => {
        await setMonthlyBudgetRow(db, clean);
        await setSplitRow(db, split);
        for (const [id, amount] of Object.entries(limits)) await setBudgetRow(db, id, amount);
        if (rollover) await setRolloverRow(db, rollover);
      });
      dispatch({ type: 'monthlyBudget', total: clean, rollover, budgets: { ...state.budgets, ...limits }, split });
    },
    setRollover: (on) => {
      const rollover = switchRollover(state.rollover, on, state.monthlyBudget);
      dispatch({ type: 'rollover', rollover });
      if (rollover) persist(setRolloverRow(db, rollover));
    },
    addAccount: async (data) => {
      const account: Account = { id: newId('account'), ...data, createdAt: new Date().toISOString() };
      await insertAccount(db, account);
      dispatch({ type: 'addAccount', account });
    },
    deleteAccount: async (id) => {
      await deleteAccountRow(db, id);
      dispatch({ type: 'removeAccount', id });
    },
    updateAccount: async (id, patch) => {
      const current = state.accounts.find((a) => a.id === id);
      if (!current) return;
      const account = { ...current, ...patch };
      await updateAccountRow(db, account);
      dispatch({ type: 'updateAccount', account });
    },
    addRecurring: async (tx, frequency) => {
      const anchor = new Date();
      let firstDue = nextOccurrence(new Date(tx.date), frequency);
      while (firstDue <= anchor) firstDue = nextOccurrence(firstDue, frequency);
      const rule: RecurringRule = {
        id: newId('rule'), sourceId: tx.id, title: tx.title, amount: tx.amount, category: tx.category,
        type: tx.type, method: tx.method,
        accountId: tx.accountId ?? (tx.method === 'cash' ? 'account-cash' : tx.method === 'card' ? 'account-card' : 'account-bank'),
        note: tx.note, frequency, nextDate: firstDue.toISOString(), active: true,
      };
      await insertRecurringRule(db, rule);
      dispatch({ type: 'addRecurring', rule });
    },
    setRecurringAmount: async (id, amount) => {
      await setRecurringAmount(db, id, amount);
      dispatch({ type: 'recurringAmount', id, amount });
    },
    stopRecurring: async (id) => {
      await setRecurringActive(db, id, false);
      dispatch({ type: 'removeRecurring', id });
    },
    restore: async (backup) => {
      await restoreBackup(db, backup);
      load(await loadAll(db));
    },
    eraseAll: async () => {
      await replaceAllData(db, []);
      load(await loadAll(db));
    },
    retryLoad: async () => {
      try {
        load(await loadAll(db));
      } catch (e) {
        console.warn('Could not retry data load', e);
        dispatch({ type: 'loadError', message: 'Still unable to load your data. Please try again.' });
      }
    },
    loadSample: async () => {
      await replaceAllData(db, buildSeed());
      load(await loadAll(db));
    },
    begin: async (data, budgets) => {
      if (data === 'keep') {
        await replaceBudgets(db, budgets);
      } else {
        await replaceAllData(db, data === 'sample' ? buildSeed() : [], budgets);
      }
      load(await loadAll(db));
    },
    saveCategory: async ({ id, ...data }) => {
      const category: Category = { id: id ?? newId('cat'), ...data, custom: !id || !isBuiltIn(id) };
      await insertCategory(db, category);
      const exists = state.categories.some((c) => c.id === category.id);
      const categories = exists
        ? state.categories.map((c) => (c.id === category.id ? category : c))
        : [...state.categories, category];
      setSavedCategories(categories);
      dispatch({ type: 'categories', categories });
    },
    deleteCategory: async (id, moveTo) => {
      const all = [...expenseCategories(), ...incomeCategories()];
      const target = all.find((c) => c.id === id);
      if (!target) return;
      const fallback = all.find((c) => c.id === moveTo && c.id !== id && c.kind === target.kind)?.id;
      if (!fallback) throw new Error('No category to move transactions to');
      await deleteCategoryRow(db, id, fallback);
      const categories = state.categories.filter((c) => c.id !== id);
      if (isBuiltIn(id)) categories.push(deletedCategory(id));
      setSavedCategories(categories);
      const budgets = { ...state.budgets };
      delete budgets[id];
      dispatch({
        type: 'categories',
        categories,
        budgets,
        txs: state.txs.map((t) => (t.category === id ? { ...t, category: fallback } : t)),
        recurringRules: state.recurringRules.map((r) => (r.category === id ? { ...r, category: fallback } : r)),
      });
    },
    saveGoal: async ({ id, saved, ...data }) => {
      const current = id ? state.goals.find((g) => g.id === id) : undefined;
      const goal: Goal = {
        id: id ?? newId('goal'),
        createdAt: current?.createdAt ?? new Date().toISOString(),
        saved: saved ?? current?.saved ?? 0,
        ...data,
      };
      await upsertGoal(db, goal);
      dispatch({ type: 'goals', goals: current ? state.goals.map((g) => (g.id === id ? goal : g)) : [...state.goals, goal] });
      return goal.id;
    },
    contribute: async (id, amount) => {
      const current = state.goals.find((g) => g.id === id);
      if (!current) return;
      const goal = { ...current, saved: Math.max(0, current.saved + amount) };
      await upsertGoal(db, goal);
      dispatch({ type: 'goals', goals: state.goals.map((g) => (g.id === id ? goal : g)) });
    },
    deleteGoal: async (id) => {
      await deleteGoalRow(db, id);
      dispatch({ type: 'goals', goals: state.goals.filter((g) => g.id !== id) });
    },
  };
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const v = useContext(StoreCtx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

/** This month's budget: the amount set, what earlier months left over, and the two together. */
export function useMonthBudget(now: Date) {
  const { txs, monthlyBudget, rollover } = useStore();
  const carried = carriedInto(rollover, txs, now);
  return { set: monthlyBudget, carried, total: monthlyBudget + carried };
}
