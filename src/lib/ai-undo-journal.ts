import type { SQLiteDatabase } from 'expo-sqlite';

import type { AiAction, AiUndo } from './ai-entry';
import type { RecurringFrequency, Tx } from './stats';
import { decryptAiLocalValue, encryptAiLocalValue } from './ai-memory';
import { parseStoredAiUndo, type StoredAiUndo } from './ai-undo-policy';

type UndoRow = { id: string; ciphertext: string };

export async function saveAiUndo(db: SQLiteDatabase, id: string, action: AiAction, undo: AiUndo) {
  await insertUndo(db, id, { id, action, undo });
}

export async function saveAiEntryUndo(db: SQLiteDatabase, id: string, transactions: Tx[], repeats: (RecurringFrequency | null)[]) {
  await insertUndo(db, id, { id, action: null, undo: { type: 'added_transactions', transactions, repeats } });
}

async function insertUndo(db: SQLiteDatabase, id: string, record: StoredAiUndo) {
  const payload = JSON.stringify(record);
  await db.runAsync(
    'INSERT INTO ai_undo_journal (id, ciphertext, created_at) VALUES (?, ?, ?)',
    id,
    await encryptAiLocalValue(payload),
    new Date().toISOString(),
  );
}

export async function loadPendingAiUndos(db: SQLiteDatabase): Promise<StoredAiUndo[]> {
  const rows = await db.getAllAsync<UndoRow>('SELECT id, ciphertext FROM ai_undo_journal ORDER BY created_at DESC');
  const pending: StoredAiUndo[] = [];
  for (const row of rows) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await decryptAiLocalValue(row.ciphertext));
    } catch {
      throw new Error('Tally could not unlock a saved Undo action. The encrypted record has not been changed.');
    }
    const item = parseStoredAiUndo(parsed);
    if (!item || item.id !== row.id) throw new Error('A saved Undo action is invalid. It has not been changed.');
    pending.push(item);
  }
  return pending;
}

export function consumeAiUndo(db: SQLiteDatabase, id: string) {
  return db.runAsync('DELETE FROM ai_undo_journal WHERE id = ?', id);
}
