import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Every table Tally keeps, with the columns a backup may carry. Column names are only ever taken
 * from this list, never from the file, so a damaged or hand-edited backup can't inject SQL.
 */
const TABLES = {
  transactions: ['id', 'title', 'amount', 'category', 'type', 'date', 'method', 'note', 'account_id', 'to_account_id'],
  budgets: ['category', 'amount'],
  accounts: ['id', 'name', 'type', 'opening_balance', 'created_at'],
  recurring_rules: ['id', 'source_id', 'title', 'amount', 'category', 'type', 'method', 'account_id', 'note', 'frequency', 'next_date', 'active'],
  categories: ['id', 'label', 'icon', 'color', 'kind', 'created_at'],
  goals: ['id', 'name', 'target', 'saved', 'icon', 'color', 'deadline', 'created_at'],
  settings: ['key', 'value'],
} as const;

type Table = keyof typeof TABLES;
type Row = Record<string, string | number | null>;

/**
 * The app lock belongs to the phone, not the data: the PIN sits in SecureStore and isn't in the
 * backup, so restoring `lock: true` onto a new phone would lock the owner out.
 */
const DEVICE_SETTINGS = ['lock', 'lockBiometric'];

export type Backup = {
  app: 'tally';
  format: 1;
  createdAt: string;
  tables: Record<Table, Row[]>;
};

export type BackupSummary = { transactions: number; accounts: number; goals: number; createdAt: string };

export async function makeBackup(db: SQLiteDatabase): Promise<Backup> {
  const tables = {} as Record<Table, Row[]>;
  for (const table of Object.keys(TABLES) as Table[]) {
    const rows = await db.getAllAsync<Row>(`SELECT ${TABLES[table].join(', ')} FROM ${table}`);
    tables[table] = table === 'settings' ? rows.filter((r) => !DEVICE_SETTINGS.includes(String(r.key))) : rows;
  }
  return { app: 'tally', format: 1, createdAt: new Date().toISOString(), tables };
}

export const backupFileName = (d = new Date()) =>
  `tally-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;

/** Reads a backup file's text. Throws a message meant for the user when it isn't one. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file isn’t a Tally backup.');
  }
  const b = data as Partial<Backup> | null;
  if (!b || b.app !== 'tally' || typeof b.tables !== 'object' || !b.tables) throw new Error('This file isn’t a Tally backup.');
  if (b.format !== 1) throw new Error('This backup is from a newer version of Tally. Update the app first.');
  const tables = {} as Record<Table, Row[]>;
  for (const table of Object.keys(TABLES) as Table[]) {
    const rows = (b.tables as Record<string, unknown>)[table] ?? [];
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object')) throw new Error('This backup is damaged.');
    tables[table] = rows as Row[];
  }
  return { app: 'tally', format: 1, createdAt: typeof b.createdAt === 'string' ? b.createdAt : '', tables };
}

export const summarize = (b: Backup): BackupSummary => ({
  transactions: b.tables.transactions.length,
  accounts: b.tables.accounts.length,
  goals: b.tables.goals.length,
  createdAt: b.createdAt,
});

/**
 * Replaces everything on this phone with the backup, in one database transaction: if any row
 * fails, nothing changes. This phone's app-lock settings are kept.
 */
export async function restoreBackup(db: SQLiteDatabase, b: Backup) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM ai_undo_journal');
    for (const table of Object.keys(TABLES) as Table[]) {
      if (table === 'settings') {
        await db.runAsync(`DELETE FROM settings WHERE key NOT IN (${DEVICE_SETTINGS.map(() => '?').join(', ')})`, ...DEVICE_SETTINGS);
      } else {
        await db.runAsync(`DELETE FROM ${table}`);
      }
      const cols = TABLES[table];
      const sql = `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      for (const row of b.tables[table]) {
        if (table === 'settings' && DEVICE_SETTINGS.includes(String(row.key))) continue;
        await db.runAsync(sql, ...cols.map((c) => row[c] ?? null));
      }
    }
    // A restored phone skips onboarding: the backup already holds a name, currency and budgets.
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('onboarded', 'true')");
  });
}
