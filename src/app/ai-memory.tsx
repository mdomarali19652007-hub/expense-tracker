import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { PrimaryButton } from '@/components/tx-form';
import { Card, IconButton, PressScale, T, Toggle } from '@/components/ui';
import {
  addUserMemory,
  clearAiMemories,
  deleteAiMemory,
  listAiMemories,
  updateAiMemory,
  type AiMemory,
} from '@/lib/ai-memory';
import { useSettings } from '@/state/settings';
import { F, useAppTheme } from '@/theme/theme';

type PendingConfirm = { type: 'delete'; id: string } | { type: 'clear' } | null;

export default function AiMemoryScreen() {
  const { colors } = useAppTheme();
  const db = useSQLiteContext();
  const settings = useSettings();
  const [loading, setLoading] = useState(Platform.OS !== 'web');
  const [memories, setMemories] = useState<AiMemory[]>([]);

  const [busy, setBusy] = useState(false);
  const [newText, setNewText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirm, setConfirm] = useState<PendingConfirm>(null);
  const [feedback, setFeedback] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setFeedback('');
    try {
      setMemories(await listAiMemories(db));
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not load AI memory.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    listAiMemories(db)
      .then((items) => { if (active) setMemories(items); })
      .catch((error) => { if (active) setFeedback(error instanceof Error ? error.message : 'Could not load AI memory.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db]);


  const add = async () => {
    if (busy || !newText.trim()) return;

    setFeedback('');
    try {
      await addUserMemory(db, newText);
      setNewText('');
      await refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not save that memory.');
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback('');
    try {
      await updateAiMemory(db, id, editText);
      setEditingId(null);
      setEditText('');
      await refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not update that memory.');
    } finally {
      setBusy(false);
    }
  };

  const confirmAction = async () => {
    const selected = confirm;
    if (!selected || busy) return;
    setConfirm(null);
    setBusy(true);
    setFeedback('');
    try {
      if (selected.type === 'clear') {
        await clearAiMemories(db);
        setMemories([]);
        setEditingId(null);
      } else {
        await deleteAiMemory(db, selected.id);
        setMemories((items) => items.filter((item) => item.id !== selected.id));
        if (editingId === selected.id) setEditingId(null);
      }
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not delete AI memory.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">AI memory</T>
        <View style={{ width: 42 }} />
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={{ gap: 8 }}>
            <T variant="title">A little context, remembered.</T>
            <T variant="body" color={colors.inkSoft}>
              Tally can remember useful preferences between chats. It does not keep full conversations or your transaction history here.
            </T>
          </View>

          <Card style={{ gap: 12 }}>
            <View style={styles.settingRow}>
              <View style={[styles.iconWrap, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="sparkles-outline" size={19} color={colors.ink} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="bodyStrong">Use AI memory</T>
                <T variant="caption" color={colors.inkSoft}>
                  {settings.aiMemoryEnabled ? 'Saved context can be used in future chats.' : 'Memory is off. Existing memories are kept but not used.'}
                </T>
              </View>
              <Toggle
                value={settings.aiMemoryEnabled}
                onChange={(value) => settings.set('aiMemoryEnabled', value)}
                label="Use AI memory"
              />
            </View>
          </Card>

          {Platform.OS === 'web' ? (
            <Card style={{ gap: 8 }}>
              <T variant="bodyStrong">Available in the mobile app</T>
              <T variant="body" color={colors.inkSoft}>
                Encrypted AI memory uses the phone’s secure storage and is available in the Android and iOS builds. It is not enabled in the web preview.
              </T>
            </Card>
          ) : (
            <>
              <Card style={{ gap: 10 }}>
                <View style={{ gap: 3 }}>
                  <T variant="bodyStrong">Add a memory</T>
                  <T variant="caption" color={colors.inkSoft}>
                    For example: “I prefer short answers” or “Use Banglish when I write in Banglish”.
                  </T>
                </View>
                <TextInput
                  value={newText}
                  onChangeText={setNewText}
                  editable={!busy}
                  multiline
                  maxLength={220}
                  placeholder="What should Tally remember?"
                  placeholderTextColor={colors.inkFaint}
                  style={[
                    styles.input,
                    { color: colors.ink, backgroundColor: colors.surfaceAlt, minHeight: 76 },

                  ]}
                />
                <View style={styles.addFooter}>
                  <T variant="caption" color={colors.inkFaint}>{newText.length}/220</T>
                  <View style={{ width: 150 }}>
                    <PrimaryButton label={busy ? 'Saving…' : 'Add memory'} icon="checkmark" disabled={busy || newText.trim().length < 4} onPress={add} />
                  </View>
                </View>
              </Card>

              <View style={styles.sectionHead}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="h2">Saved memories</T>
                  <T variant="caption" color={colors.inkSoft}>{memories.length} of 40</T>
                </View>
                {memories.length ? (
                  <PressScale onPress={() => setConfirm({ type: 'clear' })} disabled={busy} style={styles.clearButton}>
                    <Ionicons name="trash-outline" size={15} color={colors.neg} />
                    <T variant="label" color={colors.neg}>Clear all</T>
                  </PressScale>
                ) : null}
              </View>

              {loading ? (
                <Card style={styles.empty}>
                  <T variant="body" color={colors.inkSoft}>Loading encrypted memories…</T>
                </Card>
              ) : memories.length ? (
                memories.map((item) => (
                  <Card key={item.id} style={{ gap: 10 }}>
                    {editingId === item.id ? (
                      <>
                        <TextInput
                          value={editText}
                          onChangeText={setEditText}
                          editable={!busy}
                          multiline
                          maxLength={220}
                          style={[
                            styles.input,
                            { color: colors.ink, backgroundColor: colors.surfaceAlt, minHeight: 76 },

                          ]}
                        />
                        <View style={styles.rowActions}>
                          <PressScale onPress={() => { setEditingId(null); setEditText(''); }} style={styles.actionButton}>
                            <T variant="label" color={colors.inkSoft}>Cancel</T>
                          </PressScale>
                          <PressScale onPress={() => saveEdit(item.id)} disabled={busy || editText.trim().length < 4} style={styles.actionButton}>
                            <Ionicons name="checkmark" size={16} color={colors.pos} />
                            <T variant="label" color={colors.pos}>Save</T>
                          </PressScale>
                        </View>
                      </>
                    ) : (
                      <>
                        <T variant="body">{item.text}</T>
                        <View style={styles.rowActions}>
                          <T variant="caption" color={colors.inkFaint}>{item.source === 'user' ? 'Added by you' : 'Remembered by Tally'}</T>
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <IconButton
                              icon="create-outline"
                              label="Edit memory"
                              onPress={() => { setEditingId(item.id); setEditText(item.text); }}
                            />
                            <IconButton
                              icon="trash-outline"
                              label="Delete memory"
                              onPress={() => setConfirm({ type: 'delete', id: item.id })}
                            />
                          </View>
                        </View>
                      </>
                    )}
                  </Card>
                ))
              ) : (
                <Card style={styles.empty}>
                  <Ionicons name="sparkles-outline" size={24} color={colors.inkFaint} />
                  <T variant="bodyStrong">Nothing remembered yet</T>
                  <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>
                    Useful preferences may be saved from future chats. You can also add your own above.
                  </T>
                </Card>
              )}
            </>
          )}

          {feedback ? <T variant="caption" color={colors.neg}>{feedback}</T> : null}

          <Card style={{ gap: 8 }}>
            <T variant="bodyStrong">Privacy and control</T>
            <T variant="body" color={colors.inkSoft}>
              Memories are encrypted with AES-GCM on this device. The encryption key is kept in system secure storage (Android Keystore or iOS Keychain). Only saved memory notes are sent with AI requests when memory is enabled.
            </T>
            <T variant="body" color={colors.inkSoft}>
              Automatic suggestions are filtered to avoid financial records and sensitive personal details. Review anything you add manually before saving. Turning memory off stops Tally from reading or adding memories; it does not delete existing ones. AI memories are currently excluded from backups and exports.
            </T>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmSheet
        visible={!!confirm}
        icon="trash"
        title={confirm?.type === 'clear' ? 'Clear all AI memory?' : 'Delete this memory?'}
        message={confirm?.type === 'clear' ? 'This permanently deletes every saved memory on this device.' : 'This memory will be permanently deleted from this device.'}
        consequences={confirm?.type === 'clear' ? [memories.length + ' saved ' + (memories.length === 1 ? 'memory' : 'memories') + ' will be deleted'] : ['Only this memory will be deleted']}
        confirmLabel={confirm?.type === 'clear' ? 'Clear all' : 'Delete'}
        onConfirm={confirmAction}
        onCancel={() => setConfirm(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 36, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  input: { fontFamily: F.body, fontSize: 15, lineHeight: 21, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, textAlignVertical: 'top' },
  addFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  clearButton: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 },
  rowActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 7 },
  empty: { minHeight: 130, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 22 },
});
