import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform } from 'react-native';

import { backupFileName, makeBackup, parseBackup, summarize, type Backup } from '@/lib/backup';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { ConfirmSheet } from './confirm';

type Note = { ok: boolean; text: string };

const shortDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'an unknown date';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Saving a backup file, picking one, and the confirm sheet before it replaces this phone's data.
 * Used by Settings and by the welcome screen (the usual place to restore on a new phone).
 */
export function useBackup() {
  const db = useSQLiteContext();
  const store = useStore();
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [pending, setPending] = useState<Backup | null>(null);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const json = JSON.stringify(await makeBackup(db));
      const name = backupFileName();
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
        const f = new File(Paths.cache, name);
        if (f.exists) f.delete();
        f.create();
        f.write(json);
        await Sharing.shareAsync(f.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save your backup' });
      }
      setNote({ ok: true, text: 'Backup ready. Keep it somewhere off this phone.' });
    } catch (e) {
      console.warn('Backup failed', e);
      setNote({ ok: false, text: 'The backup couldn’t be made. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    if (busy) return;
    setNote(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const text = Platform.OS === 'web' && asset.file ? await asset.file.text() : await new File(asset.uri).text();
      setPending(parseBackup(text));
    } catch (e) {
      console.warn('Could not open backup', e);
      setNote({ ok: false, text: e instanceof Error && e.message.includes('backup') ? e.message : 'That file couldn’t be opened.' });
    }
  };

  const apply = async (b: Backup) => {
    setPending(null);
    setBusy(true);
    try {
      await store.restore(b);
      await settings.reload();
      setNote({ ok: true, text: `Restored ${plural(b.tables.transactions.length, 'transaction')}.` });
    } catch (e) {
      console.warn('Restore failed', e);
      setNote({ ok: false, text: 'Restore failed, so nothing was changed.' });
    } finally {
      setBusy(false);
    }
  };

  const s = pending ? summarize(pending) : null;
  const sheet = (
    <ConfirmSheet
      visible={!!pending}
      icon="cloud-download"
      title="Restore this backup?"
      message={`Saved on ${shortDate(s?.createdAt ?? '')}.`}
      consequences={[
        `Brings back ${plural(s?.transactions ?? 0, 'transaction')}, ${plural(s?.accounts ?? 0, 'account')} and ${plural(s?.goals ?? 0, 'goal')}`,
        store.txs.length
          ? `Replaces the ${plural(store.txs.length, 'transaction')} on this phone`
          : 'Budgets, categories and settings come back too',
        'Your app lock on this phone stays as it is',
      ]}
      confirmLabel="Restore"
      onConfirm={() => pending && apply(pending)}
      onCancel={() => setPending(null)}
    />
  );

  return { save, pick, busy, note, sheet };
}
