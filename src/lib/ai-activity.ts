import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { decryptAiLocalValue, encryptAiLocalValue } from './ai-memory';
import {
  aiActivityRetentionCutoff,
  sanitizeAiActivityInput,
  type AiActivityInput,
  type AiActivityItem,
} from './ai-activity-policy';

export {
  aiActivityRetentionCutoff,
  sanitizeAiActivityInput,
  type AiActivityCategory,
  type AiActivityInput,
  type AiActivityItem,
  type AiActivityOperation,
  type AiActivityProvider,
  type AiActivityStatus,
} from './ai-activity-policy';

type ActivityRow = {
  id: string;
  ciphertext: string;
};

type StoredActivity = AiActivityInput & {
  createdAt: string;
};

const MAX_ACTIVITY_ITEMS = 5000;
const DEFAULT_PAGE_SIZE = 100;

function parseStoredActivity(ciphertext: string): StoredActivity {
  const parsed = JSON.parse(ciphertext) as Record<string, unknown>;
  const safe = sanitizeAiActivityInput(parsed);
  if (typeof parsed.createdAt !== 'string' || !Number.isFinite(Date.parse(parsed.createdAt))) {
    throw new Error('Invalid encrypted activity timestamp.');
  }
  return { ...safe, createdAt: parsed.createdAt };
}

/**
 * Logs action metadata only. Never pass prompts, model replies, merchant names, amounts,
 * transaction IDs, account names, receipt images or other user-entered content here.
 * The timestamp is encrypted with the event; the plaintext sequence column is only an ordering index.
 */
export async function recordAiActivity(db: SQLiteDatabase, input: AiActivityInput) {
  const safeInput = sanitizeAiActivityInput(input);
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const ciphertext = await encryptAiLocalValue(JSON.stringify({ ...safeInput, createdAt }));
  // Use one conditional INSERT so simultaneous events cannot exceed the storage cap.
  const result = await db.runAsync(
    'INSERT INTO ai_activity_logs (id, ciphertext) SELECT ?, ? WHERE (SELECT COUNT(*) FROM ai_activity_logs) < ?',
    id,
    ciphertext,
    MAX_ACTIVITY_ITEMS,
  );
  return result.changes > 0;
}

export async function listAiActivity(
  db: SQLiteDatabase,
  limit = DEFAULT_PAGE_SIZE,
  offset = 0,
): Promise<AiActivityItem[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const safeOffset = Math.max(0, Math.floor(offset));
  const rows = await db.getAllAsync<ActivityRow>(
    'SELECT id, ciphertext FROM ai_activity_logs ORDER BY sequence DESC LIMIT ? OFFSET ?',
    safeLimit,
    safeOffset,
  );
  const items: AiActivityItem[] = [];
  for (const row of rows) {
    try {
      const data = parseStoredActivity(await decryptAiLocalValue(row.ciphertext));
      items.push({ id: row.id, ...data });
    } catch {
      throw new Error('Tally could not unlock its AI activity history. The encrypted log has not been changed.');
    }
  }
  return items;
}

export async function countAiActivity(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM ai_activity_logs');
  return row?.count ?? 0;
}

export async function clearAiActivity(db: SQLiteDatabase) {
  return db.runAsync('DELETE FROM ai_activity_logs');
}

/** Optional retention. Zero means keep until the user clears the log. The event timestamp stays encrypted. */
export async function pruneAiActivity(db: SQLiteDatabase, retentionDays: number) {
  const cutoff = aiActivityRetentionCutoff(retentionDays);
  if (!cutoff) return;

  const rows = await db.getAllAsync<ActivityRow>('SELECT id, ciphertext FROM ai_activity_logs');
  const expired: string[] = [];
  for (const row of rows) {
    let event: StoredActivity;
    try {
      event = parseStoredActivity(await decryptAiLocalValue(row.ciphertext));
    } catch {
      throw new Error('Tally could not unlock its AI activity history. Automatic cleanup stopped without changing the log.');
    }
    if (event.createdAt < cutoff) expired.push(row.id);
  }

  if (!expired.length) return;
  await db.withTransactionAsync(async () => {
    for (const id of expired) {
      await db.runAsync('DELETE FROM ai_activity_logs WHERE id = ?', id);
    }
  });
}

export const AI_ACTIVITY_MAX_ITEMS = MAX_ACTIVITY_ITEMS;
