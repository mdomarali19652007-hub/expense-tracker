import type { SQLiteDatabase } from 'expo-sqlite';

import type { Account, AccountType, Goal, Method, RecurringFrequency, RecurringRule, Tx } from '@/lib/stats';
import { nextOccurrence } from '@/lib/stats';
import { parseSplit, splitFrom, sumOf, type Split } from '@/lib/limits';
import { parseRollover, startRollover, type Rollover } from '@/lib/rollover';
import { isBuiltIn, type Category, type CategoryId, type ExpenseCategoryId, type IconName, type TxType } from '@/lib/categories';
import { SEED_BUDGETS } from './seed';

export const DB_NAME = 'tally.db';
const DB_VERSION = 8;

const DEFAULT_ACCOUNTS: Account[] = [
  { id: 'account-cash', name: 'Cash', type: 'cash', openingBalance: 0, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'account-bank', name: 'Bank account', type: 'bank', openingBalance: 0, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'account-card', name: 'Debit card', type: 'card', openingBalance: 0, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'account-bkash', name: 'bKash', type: 'mobile_wallet', openingBalance: 0, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'account-nagad', name: 'Nagad', type: 'mobile_wallet', openingBalance: 0, createdAt: '2026-01-01T00:00:00.000Z' },
];

export async function migrate(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version >= DB_VERSION) return;

  if (version === 0) {
    await db.execAsync(`
      PRAGMA journal_mode = 'wal';
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        category TEXT NOT NULL,
        type TEXT NOT NULL,
        date TEXT NOT NULL,
        method TEXT NOT NULL,
        note TEXT
      );
      CREATE INDEX IF NOT EXISTS transactions_date ON transactions (date DESC);
      CREATE TABLE IF NOT EXISTS budgets (
        category TEXT PRIMARY KEY NOT NULL,
        amount REAL NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
    version = 1;
  }

  if (version === 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        opening_balance REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      ALTER TABLE transactions ADD COLUMN account_id TEXT;
      UPDATE transactions
        SET account_id = CASE method
          WHEN 'cash' THEN 'account-cash'
          WHEN 'card' THEN 'account-card'
          ELSE 'account-bank'
        END
        WHERE account_id IS NULL;
      CREATE TABLE IF NOT EXISTS recurring_rules (
        id TEXT PRIMARY KEY NOT NULL,
        source_id TEXT NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        category TEXT NOT NULL,
        type TEXT NOT NULL,
        method TEXT NOT NULL,
        account_id TEXT NOT NULL,
        note TEXT,
        frequency TEXT NOT NULL,
        next_date TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS recurring_rules_due ON recurring_rules (active, next_date);
    `);
    for (const account of DEFAULT_ACCOUNTS) {
      await db.runAsync(
        'INSERT OR IGNORE INTO accounts (id, name, type, opening_balance, created_at) VALUES (?, ?, ?, ?, ?)',
        account.id, account.name, account.type, account.openingBalance, account.createdAt,
      );
    }
    version = 2;
  }

  if (version === 2) {
    await db.execAsync(`
      ALTER TABLE transactions ADD COLUMN to_account_id TEXT;
      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY NOT NULL,
        label TEXT NOT NULL,
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        target REAL NOT NULL,
        saved REAL NOT NULL DEFAULT 0,
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        deadline TEXT,
        created_at TEXT NOT NULL
      );
    `);
    version = 3;
  }
  if (version === 3) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS ai_memories (
        id TEXT PRIMARY KEY NOT NULL,
        ciphertext TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'ai',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ai_memories_updated ON ai_memories (updated_at DESC);
    `);
    version = 4;
  }

  if (version === 4) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS ai_task_queue (
        id TEXT PRIMARY KEY NOT NULL,
        ciphertext TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ai_task_queue_created ON ai_task_queue (created_at ASC);
    `);
    version = 5;
  }
  if (version === 5) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS ai_activity_logs (
        id TEXT PRIMARY KEY NOT NULL,
        ciphertext TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ai_activity_created ON ai_activity_logs (created_at DESC);
    `);
    version = 6;
  }

  if (version === 6) {
    await db.execAsync(`
      CREATE TABLE ai_activity_logs_v7 (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        ciphertext TEXT NOT NULL
      );
      INSERT INTO ai_activity_logs_v7 (id, ciphertext)
        SELECT id, ciphertext FROM ai_activity_logs ORDER BY created_at ASC;
      DROP TABLE ai_activity_logs;
      ALTER TABLE ai_activity_logs_v7 RENAME TO ai_activity_logs;
    `);
    version = 7;
  }

  if (version === 7) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS ai_undo_journal (
        id TEXT PRIMARY KEY NOT NULL,
        ciphertext TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ai_undo_created ON ai_undo_journal (created_at DESC);
    `);
    version = 8;
  }

  await db.execAsync(`PRAGMA user_version = ${DB_VERSION}`);
}

type TxRow = { id: string; title: string; amount: number; category: string; type: string; date: string; method: string; account_id: string | null; to_account_id: string | null; note: string | null };
type CategoryRow = { id: string; label: string; icon: string; color: string; kind: string };
type GoalRow = { id: string; name: string; target: number; saved: number; icon: string; color: string; deadline: string | null; created_at: string };
type AccountRow = { id: string; name: string; type: string; opening_balance: number; created_at: string };
type RecurringRow = { id: string; source_id: string; title: string; amount: number; category: string; type: string; method: string; account_id: string; note: string | null; frequency: string; next_date: string; active: number };

export async function processDueRecurring(db: SQLiteDatabase, now = new Date()) {
  const rules = await db.getAllAsync<RecurringRow>('SELECT * FROM recurring_rules WHERE active = 1 AND next_date <= ?', now.toISOString());
  if (!rules.length) return;
  await db.withTransactionAsync(async () => {
    for (const rule of rules) {
      let next = new Date(rule.next_date);
      let generated = 0;
      while (next <= now && generated < 120) {
        const id = `rec-${rule.id}-${next.toISOString().slice(0, 10)}`;
        await db.runAsync(
          'INSERT OR IGNORE INTO transactions (id, title, amount, category, type, date, method, note, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, rule.title, rule.amount, rule.category, rule.type, next.toISOString(), rule.method, rule.note, rule.account_id,
        );
        next = nextOccurrence(next, rule.frequency as RecurringFrequency);
        generated += 1;
      }
      await db.runAsync('UPDATE recurring_rules SET next_date = ? WHERE id = ?', next.toISOString(), rule.id);
    }
  });
}

export async function loadAll(db: SQLiteDatabase) {
  await processDueRecurring(db);
  const rows = await db.getAllAsync<TxRow>('SELECT * FROM transactions ORDER BY date DESC');
  const txs: Tx[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    amount: r.amount,
    category: r.category as CategoryId,
    type: r.type as TxType,
    date: r.date,
    method: r.method as Method,
    accountId: r.account_id ?? undefined,
    ...(r.to_account_id ? { toAccountId: r.to_account_id } : {}),
    ...(r.note ? { note: r.note } : {}),
  }));
  const budgetRows = await db.getAllAsync<{ category: string; amount: number }>('SELECT * FROM budgets');
  const budgets = { ...SEED_BUDGETS };
  for (const b of budgetRows) budgets[b.category as ExpenseCategoryId] = b.amount;
  const accountRows = await db.getAllAsync<AccountRow>('SELECT * FROM accounts ORDER BY created_at, name');
  const accounts: Account[] = accountRows.map((a) => ({
    id: a.id, name: a.name, type: a.type as AccountType, openingBalance: a.opening_balance, createdAt: a.created_at,
  }));
  const recurringRows = await db.getAllAsync<RecurringRow>('SELECT * FROM recurring_rules ORDER BY active DESC, next_date');
  const recurringRules: RecurringRule[] = recurringRows.map((r) => ({
    id: r.id, sourceId: r.source_id, title: r.title, amount: r.amount, category: r.category as CategoryId, type: r.type as TxType,
    method: r.method as Method, accountId: r.account_id, note: r.note ?? undefined,
    frequency: r.frequency as RecurringFrequency, nextDate: r.next_date, active: r.active === 1,
  }));
  const categoryRows = await db.getAllAsync<CategoryRow>('SELECT * FROM categories ORDER BY created_at');
  const categories: Category[] = categoryRows.map((c) => ({
    id: c.id, label: c.label, icon: c.icon as IconName, color: c.color, kind: c.kind as Category['kind'], custom: true,
  }));
  // The starting budgets above would bring back a deleted built-in's limit.
  for (const c of categories) if (c.kind === 'deleted') delete budgets[c.id];
  const goalRows = await db.getAllAsync<GoalRow>('SELECT * FROM goals ORDER BY created_at');
  const goals: Goal[] = goalRows.map((g) => ({
    id: g.id, name: g.name, target: g.target, saved: g.saved, icon: g.icon, color: g.color,
    deadline: g.deadline ?? undefined, createdAt: g.created_at,
  }));
  const monthlyBudget = await loadMonthlyBudget(db, budgets);
  const rollover = await loadRollover(db);
  const splitRow = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'limitSplit'");
  const split = parseSplit(splitRow?.value);
  return { txs, budgets, monthlyBudget, rollover, split, accounts, recurringRules, categories, goals };
}

/**
 * The monthly budget is its own number, kept with the settings so backups carry it. Category limits
 * don't change it. Data from before it was saved (or an old backup) starts from the limits' sum,
 * which is what the app showed then, and is fixed from that point on.
 */
async function loadMonthlyBudget(db: SQLiteDatabase, budgets: Record<ExpenseCategoryId, number>) {
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'monthlyBudget'");
  const saved = row ? Number(row.value) : NaN;
  if (Number.isFinite(saved) && saved >= 0) return saved;
  const total = sumOf(budgets);
  await setMonthlyBudgetRow(db, total);
  return total;
}

async function loadRollover(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'budgetRollover'");
  return parseRollover(row?.value);
}

export function setRolloverRow(db: SQLiteDatabase, rollover: Rollover) {
  return db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('budgetRollover', ?)", JSON.stringify(rollover));
}

export function setSplitRow(db: SQLiteDatabase, split: Split) {
  return db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('limitSplit', ?)", JSON.stringify(split));
}

export function setMonthlyBudgetRow(db: SQLiteDatabase, total: number) {
  return db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('monthlyBudget', ?)", String(total));
}

function accountForMethod(method: Method) {
  return method === 'cash' ? 'account-cash' : method === 'card' ? 'account-card' : 'account-bank';
}

export async function insertTx(db: SQLiteDatabase, t: Tx) {
  await db.runAsync(
    'INSERT OR REPLACE INTO transactions (id, title, amount, category, type, date, method, note, account_id, to_account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    t.id, t.title, t.amount, t.category, t.type, t.date, t.method, t.note ?? null, t.accountId ?? accountForMethod(t.method), t.toAccountId ?? null,
  );
  // Keep a linked recurring template in sync when its source transaction is edited.
  await db.runAsync(
    'UPDATE recurring_rules SET title = ?, amount = ?, category = ?, type = ?, method = ?, account_id = ?, note = ? WHERE source_id = ? AND active = 1',
    t.title, t.amount, t.category, t.type, t.method, t.accountId ?? accountForMethod(t.method), t.note ?? null, t.id,
  );
}

export async function deleteTx(db: SQLiteDatabase, id: string) {
  await db.runAsync('UPDATE recurring_rules SET active = 0 WHERE source_id = ?', id);
  return db.runAsync('DELETE FROM transactions WHERE id = ?', id);
}

export function setBudgetRow(db: SQLiteDatabase, category: ExpenseCategoryId, amount: number) {
  return db.runAsync('INSERT OR REPLACE INTO budgets (category, amount) VALUES (?, ?)', category, amount);
}

export function insertAccount(db: SQLiteDatabase, account: Account) {
  return db.runAsync(
    'INSERT INTO accounts (id, name, type, opening_balance, created_at) VALUES (?, ?, ?, ?, ?)',
    account.id, account.name, account.type, account.openingBalance, account.createdAt,
  );
}

/** Only called for accounts with no transactions or schedules, so nothing points at it. */
export function deleteAccountRow(db: SQLiteDatabase, id: string) {
  return db.runAsync('DELETE FROM accounts WHERE id = ?', id);
}

export function updateAccountRow(db: SQLiteDatabase, account: Account) {
  return db.runAsync(
    'UPDATE accounts SET name = ?, type = ?, opening_balance = ? WHERE id = ?',
    account.name, account.type, account.openingBalance, account.id,
  );
}

export function insertRecurringRule(db: SQLiteDatabase, rule: RecurringRule) {
  return db.runAsync(
    'INSERT OR REPLACE INTO recurring_rules (id, source_id, title, amount, category, type, method, account_id, note, frequency, next_date, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    rule.id, rule.sourceId, rule.title, rule.amount, rule.category, rule.type, rule.method, rule.accountId, rule.note ?? null,
    rule.frequency, rule.nextDate, rule.active ? 1 : 0,
  );
}

export function setRecurringAmount(db: SQLiteDatabase, id: string, amount: number) {
  return db.runAsync('UPDATE recurring_rules SET amount = ? WHERE id = ?', amount, id);
}

export function setRecurringActive(db: SQLiteDatabase, id: string, active: boolean) {
  return db.runAsync('UPDATE recurring_rules SET active = ? WHERE id = ?', active ? 1 : 0, id);
}

export async function replaceAllData(db: SQLiteDatabase, txs: Tx[], budgets: Record<ExpenseCategoryId, number> = SEED_BUDGETS) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM ai_undo_journal');
    await db.runAsync('DELETE FROM transactions');
    await db.runAsync('DELETE FROM recurring_rules');
    await db.runAsync('DELETE FROM budgets');
    // Sample data uses the built-in categories, so bring back any that were deleted.
    if (txs.length) await db.runAsync("DELETE FROM categories WHERE kind = 'deleted'");
    for (const t of txs) await insertTx(db, t);
    for (const [category, amount] of Object.entries(budgets)) await setBudgetRow(db, category as ExpenseCategoryId, amount);
    await setMonthlyBudgetRow(db, sumOf(budgets));
    await setSplitRow(db, splitFrom(budgets, sumOf(budgets)));
    // The spending behind any carry-over is gone, so past months would look entirely unspent.
    if ((await loadRollover(db))?.on) await setRolloverRow(db, startRollover(sumOf(budgets)));
    else await db.runAsync("DELETE FROM settings WHERE key = 'budgetRollover'");
  });
}

/** Sets these limits, and the monthly budget to their sum. */
export async function replaceBudgets(db: SQLiteDatabase, budgets: Record<ExpenseCategoryId, number>) {
  await db.withTransactionAsync(async () => {
    for (const [category, amount] of Object.entries(budgets)) await setBudgetRow(db, category as ExpenseCategoryId, amount);
    await setMonthlyBudgetRow(db, sumOf(budgets));
    await setSplitRow(db, splitFrom(budgets, sumOf(budgets)));
  });
}
/** The saved row that hides a built-in category. */
export const deletedCategory = (id: CategoryId): Category => ({ id, label: '', icon: 'trash-outline', color: '', kind: 'deleted' });

export function insertCategory(db: SQLiteDatabase, c: Category) {
  return db.runAsync(
    'INSERT OR REPLACE INTO categories (id, label, icon, color, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    c.id, c.label, c.icon, c.color, c.kind, new Date().toISOString(),
  );
}

/**
 * Deletes a category and its budget, moving its transactions and schedules to `fallback`.
 * Built-ins are defined in code, so removing one leaves a 'deleted' row that keeps it hidden.
 */
export async function deleteCategoryRow(db: SQLiteDatabase, id: CategoryId, fallback: CategoryId) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE transactions SET category = ? WHERE category = ?', fallback, id);
    await db.runAsync('UPDATE recurring_rules SET category = ? WHERE category = ?', fallback, id);
    await db.runAsync('DELETE FROM budgets WHERE category = ?', id);
    await db.runAsync('DELETE FROM categories WHERE id = ?', id);
    if (isBuiltIn(id)) await insertCategory(db, deletedCategory(id));
  });
}

export function upsertGoal(db: SQLiteDatabase, g: Goal) {
  return db.runAsync(
    'INSERT OR REPLACE INTO goals (id, name, target, saved, icon, color, deadline, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    g.id, g.name, g.target, g.saved, g.icon, g.color, g.deadline ?? null, g.createdAt,
  );
}

export function deleteGoalRow(db: SQLiteDatabase, id: string) {
  return db.runAsync('DELETE FROM goals WHERE id = ?', id);
}
