import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  randomUUID,
} from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

export type AiMemory = {
  id: string;
  text: string;
  source: 'ai' | 'user';
  createdAt: string;
  updatedAt: string;
};

type MemoryRow = {
  id: string;
  ciphertext: string;
  source: 'ai' | 'user';
  created_at: string;
  updated_at: string;
};

const KEY_NAME = 'tally.ai-memory-key';
const MAX_MEMORIES = 40;
const MAX_MEMORY_LENGTH = 220;
let keyPromise: Promise<AESEncryptionKey> | null = null;

async function encryptionKey(): Promise<AESEncryptionKey> {
  if (Platform.OS === 'web') {
    throw new Error('Encrypted AI memory is available in the Android and iOS apps, not in the web preview.');
  }

  if (!keyPromise) {
    keyPromise = (async () => {
      let encoded = await SecureStore.getItemAsync(KEY_NAME);
      if (!encoded) {
        const generated = await AESEncryptionKey.generate();
        encoded = await generated.encoded('hex');
        await SecureStore.setItemAsync(KEY_NAME, encoded);
      }
      return AESEncryptionKey.import(encoded, 'hex');
    })().catch((error) => {
      keyPromise = null;
      throw error;
    });
  }
  return keyPromise;
}

async function encrypt(value: string) {
  const key = await encryptionKey();
  const sealed = await aesEncryptAsync(new TextEncoder().encode(value), key);
  return sealed.combined('base64');
}

async function decrypt(value: string) {
  const key = await encryptionKey();
  const sealed = AESSealedData.fromCombined(value);
  const plain = await aesDecryptAsync(sealed, key);
  return new TextDecoder().decode(plain);
}

/** Shared local encryption for other AI state that must not be stored as readable SQLite text. */
export const encryptAiLocalValue = encrypt;
export const decryptAiLocalValue = decrypt;

function normalizeMemory(value: string) {
  return value.trim().split(/\s+/g).join(' ').slice(0, MAX_MEMORY_LENGTH);
}

/** Keep automatic memories conservative: never retain financial details or sensitive attributes. */
function isSafeSuggestedMemory(value: string) {
  if (/[0-9]/.test(value) || ['৳', '$', '€', '£'].some((symbol) => value.includes(symbol))) return false;
  const blockedTerms = [
    'transaction', 'merchant', 'account', 'balance', 'salary', 'income', 'expense',
    'bank', 'wallet', 'payment', 'receipt', 'pin', 'password', 'passcode', 'email',
    'phone', 'address', 'medical', 'health', 'diagnosis', 'politics', 'political',
    'religion', 'sexual', 'race', 'ethnic', 'passport', 'national id',
  ];
  const normalized = value.toLocaleLowerCase();
  return !blockedTerms.some((term) => normalized.includes(term));
}

export async function listAiMemories(db: SQLiteDatabase): Promise<AiMemory[]> {
  const rows = await db.getAllAsync<MemoryRow>(
    'SELECT id, ciphertext, source, created_at, updated_at FROM ai_memories ORDER BY updated_at DESC',
  );
  const memories: AiMemory[] = [];
  for (const row of rows) {
    try {
      memories.push({
        id: row.id,
        text: await decrypt(row.ciphertext),
        source: row.source,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
    } catch {
      throw new Error('Tally could not unlock its saved AI memory. Your encrypted memory has not been changed.');
    }
  }
  return memories;
}

/** Save only short, non-sensitive facts suggested by the AI. Full conversations are never stored. */
export async function saveSuggestedMemories(db: SQLiteDatabase, suggestions: string[]) {
  const clean = [...new Set(
    suggestions.map(normalizeMemory).filter((item) => item.length >= 4 && isSafeSuggestedMemory(item)),
  )].slice(0, 3);
  if (!clean.length) return;

  const existing = await listAiMemories(db);
  const known = new Set(existing.map((item) => item.text.toLocaleLowerCase()));
  const now = new Date().toISOString();

  for (const text of clean) {
    const normalized = text.toLocaleLowerCase();
    if (known.has(normalized)) continue;
    if (existing.length >= MAX_MEMORIES) break;

    const id = randomUUID();
    await db.runAsync(
      'INSERT INTO ai_memories (id, ciphertext, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      id,
      await encrypt(text),
      'ai',
      now,
      now,
    );
    known.add(normalized);
    existing.push({ id, text, source: 'ai', createdAt: now, updatedAt: now });
  }
}

export async function addUserMemory(db: SQLiteDatabase, value: string) {
  const text = normalizeMemory(value);
  if (text.length < 4) throw new Error('Write at least a few words.');
  const existing = await listAiMemories(db);
  if (existing.some((item) => item.text.toLocaleLowerCase() === text.toLocaleLowerCase())) return;
  if (existing.length >= MAX_MEMORIES) throw new Error('Your AI memory is full. Delete an old item first.');
  const now = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO ai_memories (id, ciphertext, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    randomUUID(),
    await encrypt(text),
    'user',
    now,
    now,
  );
}

export async function updateAiMemory(db: SQLiteDatabase, id: string, value: string) {
  const text = normalizeMemory(value);
  if (text.length < 4) throw new Error('Write at least a few words.');
  await db.runAsync(
    'UPDATE ai_memories SET ciphertext = ?, source = ?, updated_at = ? WHERE id = ?',
    await encrypt(text),
    'user',
    new Date().toISOString(),
    id,
  );
}

export function deleteAiMemory(db: SQLiteDatabase, id: string) {
  return db.runAsync('DELETE FROM ai_memories WHERE id = ?', id);
}

export function clearAiMemories(db: SQLiteDatabase) {
  return db.runAsync('DELETE FROM ai_memories');
}
