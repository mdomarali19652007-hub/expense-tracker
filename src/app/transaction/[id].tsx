import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { Toast } from '@/components/celebrate';
import { ConfirmSheet } from '@/components/confirm';
import { Backdrop, Skeleton } from '@/components/motion';
import { Card, CategoryIcon, IconButton, Money, PressScale, T } from '@/components/ui';
import { categoryOf, type IconName } from '@/lib/categories';
import { money, shortDate, timeLabel, txRef } from '@/lib/format';
import { ScheduleModal } from '@/components/schedule-modal';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

export default function TransactionDetails() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { txs, loaded, add, remove, update, accounts, recurringRules, addRecurring, stopRecurring } = useStore();
  const tx = txs.find((t) => t.id === id);

  const [note, setNote] = useState(tx?.note ?? '');
  const [editingNote, setEditingNote] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const shot = useRef<ComponentRef<typeof View>>(null);

  if (!loaded) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg, padding: 18, gap: 16 }]}>
        <Skeleton w={72} h={72} r={36} style={{ alignSelf: 'center', marginTop: 60 }} />
        <Skeleton w="50%" h={24} style={{ alignSelf: 'center' }} />
        <Skeleton h={260} r={26} />
      </SafeAreaView>
    );
  }

  if (!tx) {
    return (
      <SafeAreaView style={[styles.fill, styles.center, { backgroundColor: colors.bg, gap: 12 }]}>
        <T variant="h2">Transaction not found</T>
        <PressScale onPress={() => router.back()} style={[styles.pillBtn, { backgroundColor: colors.ink }]}>
          <T variant="label" color={colors.bg}>
            Go back
          </T>
        </PressScale>
      </SafeAreaView>
    );
  }

  const income = tx.type === 'income';
  const transfer = tx.type === 'transfer';
  const account = accounts.find((a) => a.id === tx.accountId);
  const toAccount = accounts.find((a) => a.id === tx.toAccountId);
  const recurring = recurringRules.find((r) => r.sourceId === tx.id && r.active);
  const cat = categoryOf(tx.category);
  const date = new Date(tx.date);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  };

  const repeat = () => {
    const { id: _id, ...rest } = tx;
    add({ ...rest, date: new Date().toISOString() });
    flash('Added again for today');
  };

  const del = () => {
    setAskDelete(false);
    remove(tx.id);
    router.back();
  };

  // view-shot's types predate RN 0.88's ReactNativeElement refs; the runtime accepts them as-is.
  const target = shot as unknown as Parameters<typeof captureRef>[0];

  /** Snapshot the summary block as a PNG and hand it to the share sheet. */
  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      if (Platform.OS === 'web') {
        // view-shot needs the optional html2canvas-pro package on web; the phone app is the target.
        flash('Image sharing works in the phone app');
      } else {
        const uri = await captureRef(target, { format: 'png', quality: 1, result: 'tmpfile' });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share transaction' });
        } else {
          flash('Sharing isn’t available on this device');
        }
      }
    } catch {
      flash('Couldn’t create the image');
    } finally {
      setSharing(false);
    }
  };

  const saveNote = () => {
    setEditingNote(false);
    if ((tx.note ?? '') === note.trim()) return;
    update(tx.id, { note: note.trim() || undefined });
    flash(note.trim() ? 'Note saved' : 'Note removed');
  };

  const rows: { k: string; v: string; dot?: string; icon?: IconName }[] = [
    { k: 'Status', v: 'Completed', icon: 'checkmark-circle' },
    ...(transfer ? [] : [{ k: 'Category', v: cat.label, dot: cat.color }]),
    { k: 'Type', v: transfer ? 'Transfer' : income ? 'Income' : 'Expense' },
    { k: 'Date', v: `${shortDate(date)} ${date.getFullYear()}, ${timeLabel(date)}` },
    { k: 'Reference', v: txRef(tx.id) },
  ];
  if (transfer) {
    rows.push({ k: 'From', v: account?.name ?? 'Deleted account' }, { k: 'To', v: toAccount?.name ?? 'Deleted account' });
  } else if (account) rows.push({ k: 'Account', v: account.name });
  if (recurring) rows.push({ k: 'Recurring', v: `${recurring.frequency[0].toUpperCase()}${recurring.frequency.slice(1)} · next ${new Date(recurring.nextDate).toLocaleDateString()}` });
  if (tx.note && !editingNote) rows.push({ k: 'Note', v: tx.note });

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top']}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Transaction</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {/* The edit form is for spending and income; a transfer is deleted and re-made instead. */}
          {transfer ? null : (
            <IconButton icon="create-outline" label="Edit transaction" onPress={() => router.push({ pathname: '/edit/[id]', params: { id: tx.id } })} />
          )}
          <IconButton icon={sharing ? 'hourglass-outline' : 'share-outline'} label="Share as image" onPress={share} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Everything inside this view becomes the shared image. */}
        <View ref={shot} collapsable={false} style={[styles.shot, { backgroundColor: colors.bg }]}>
          <View style={styles.hero}>
            <Animated.View>
              <CategoryIcon id={tx.category} size={72} dir={tx.type} />
            </Animated.View>
            <Animated.View style={{ alignItems: 'center', gap: 2 }}>
              <T variant="title" style={{ fontSize: 24, textAlign: 'center' }}>
                {tx.title}
              </T>
              <Money value={tx.amount} size={44} prefix={transfer ? '' : income ? '+' : '−'} color={income ? colors.pos : colors.ink} />
            </Animated.View>
          </View>

          <Card style={{ paddingVertical: 4 }}>
            {rows.map((r, i) => (
              <View key={r.k} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}>
                <T variant="body" color={colors.inkSoft}>
                  {r.k}
                </T>
                <View style={styles.rowValue}>
                  {r.dot ? <View style={[styles.dot, { backgroundColor: r.dot }]} /> : null}
                  {r.icon ? <Ionicons name={r.icon} size={15} color={colors.pos} /> : null}
                  <T
                    variant="bodyStrong"
                    numberOfLines={r.k === 'Note' ? 3 : 1}
                    style={[
                      { flexShrink: 1, textAlign: 'right' },
                      r.k === 'Reference' ? { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13 } : null,
                    ]}>
                    {r.v}
                  </T>
                </View>
              </View>
            ))}
          </Card>
          <T variant="caption" color={colors.inkFaint} style={{ textAlign: 'center', marginTop: 12 }}>
            Tally
          </T>
        </View>


        {editingNote ? (
          <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOut.duration(150)}>
            <Card style={{ gap: 12 }}>
              <TextInput
                autoFocus
                value={note}
                onChangeText={setNote}
                placeholder="Add a note…"
                placeholderTextColor={colors.inkFaint}
                multiline
                style={[
                  { fontFamily: F.body, fontSize: 15, color: colors.ink, minHeight: 56, textAlignVertical: 'top' },
                  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                ]}
              />
              <PressScale onPress={saveNote} style={[styles.pillBtn, { backgroundColor: colors.ink, alignSelf: 'flex-end' }]}>
                <T variant="label" color={colors.bg}>
                  Save note
                </T>
              </PressScale>
            </Card>
          </Animated.View>
        ) : null}
      </ScrollView>

      {/* Actions live on the bottom edge, below the content they act on. */}
      <View style={[styles.dock, { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, 14), borderTopColor: colors.line }]}>
        <View style={styles.actions}>
          <Action icon="repeat" label="Repeat" onPress={repeat} />
          {/* Schedules repeat one account's spending or income; they don't carry a second account. */}
          {transfer ? null : (
            <Action icon={recurring ? 'calendar' : 'calendar-outline'} label={recurring ? 'Stop' : 'Schedule'} onPress={() => {
              if (recurring) stopRecurring(recurring.id).then(() => flash('Recurring schedule stopped'));
              else setScheduleOpen(true);
            }} />
          )}
          <Action icon={tx.note ? 'create' : 'create-outline'} label={tx.note ? 'Edit note' : 'Note'} onPress={() => {
              setNote(tx.note ?? '');
              setEditingNote(true);
            }} />
          <Action icon="trash-outline" label="Delete" danger onPress={() => setAskDelete(true)} />
        </View>
      </View>

      <ScheduleModal visible={scheduleOpen} onClose={() => setScheduleOpen(false)} onPick={async (frequency) => {
        try {
          await addRecurring(tx, frequency);
          setScheduleOpen(false);
          flash(`Scheduled ${frequency}`);
        } catch {
          flash('Could not create the recurring schedule');
        }
      }} />

      <ConfirmSheet
        visible={askDelete}
        icon="trash"
        title="Delete this transaction?"
        message={`${tx.title} · ${transfer ? money(tx.amount) : money(income ? tx.amount : -tx.amount, { sign: true })} on ${shortDate(date)}`}
        consequences={[
          transfer ? 'Both account balances go back to how they were' : 'It’s removed from Activity, Insights and your budgets',
          ...(recurring ? ['Its repeat schedule stops too'] : []),
          'This can’t be undone',
        ]}
        confirmLabel="Delete"
        onConfirm={del}
        onCancel={() => setAskDelete(false)}
      />

      <Toast text={toast} icon="checkmark-circle" bottom={130} />
    </SafeAreaView>
  );
}

function Action({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} containerStyle={{ flex: 1 }} style={{ alignItems: 'center', gap: 6 }}>
      <View style={[styles.actionCircle, { backgroundColor: colors.surface }]}>
        <Ionicons name={icon} size={20} color={danger ? colors.neg : colors.ink} />
      </View>
      <T variant="caption" color={danger ? colors.neg : colors.ink}>
        {label}
      </T>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 4 },
  content: { paddingHorizontal: 18, paddingBottom: 48 },
  shot: { paddingVertical: 12, paddingHorizontal: 2 },
  hero: { alignItems: 'center', gap: 12, paddingTop: 4, paddingBottom: 20 },
  actions: { flexDirection: 'row', width: '100%', maxWidth: 520, alignSelf: 'center' },
  dock: { paddingTop: 12, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  actionCircle: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingVertical: 13 },
  rowValue: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1, justifyContent: 'flex-end' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  pillBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
});