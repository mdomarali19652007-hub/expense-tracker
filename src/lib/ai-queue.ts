import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { decryptAiLocalValue, encryptAiLocalValue } from './ai-memory';

export type QueuedAiTask = {
  id: string;
  text: string;
  createdAt: string;
};

type QueueRow = {
  id: string;
  ciphertext: string;
  created_at: string;
};

const MAX_QUEUED_TASKS = 10;

/** Store only text requests. Receipt photos are deliberately never copied into the retry queue. */
export async function enqueueAiTask(db: SQLiteDatabase, text: string): Promise<QueuedAiTask> {
  const clean = text.trim().slice(0, 1000);
  if (!clean) throw new Error('There is no text request to queue.');

  const count = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM ai_task_queue');
  if ((count?.count ?? 0) >= MAX_QUEUED_TASKS) {
    throw new Error('Your AI queue is full. Retry or remove an older request first.');
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO ai_task_queue (id, ciphertext, created_at, updated_at) VALUES (?, ?, ?, ?)',
    id,
    await encryptAiLocalValue(clean),
    createdAt,
    createdAt,
  );
  return { id, text: clean, createdAt };
}

export async function listQueuedAiTasks(db: SQLiteDatabase): Promise<QueuedAiTask[]> {
  const rows = await db.getAllAsync<QueueRow>(
    'SELECT id, ciphertext, created_at FROM ai_task_queue ORDER BY created_at ASC',
  );
  const tasks: QueuedAiTask[] = [];
  for (const row of rows) {
    try {
      tasks.push({
        id: row.id,
        text: await decryptAiLocalValue(row.ciphertext),
        createdAt: row.created_at,
      });
    } catch {
      throw new Error('Tally could not unlock a saved AI request. It has not been changed.');
    }
  }
  return tasks;
}

export function removeQueuedAiTask(db: SQLiteDatabase, id: string) {
  return db.runAsync('DELETE FROM ai_task_queue WHERE id = ?', id);
}
