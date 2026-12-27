import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { Card, Chip, IconButton, PressScale, T } from '@/components/ui';
import {
  AI_ACTIVITY_MAX_ITEMS,
  clearAiActivity,
  countAiActivity,
  listAiActivity,
  pruneAiActivity,
  type AiActivityItem,
} from '@/lib/ai-activity';
import { useSettings } from '@/state/settings';
import { useAppTheme } from '@/theme/theme';

const PAGE_SIZE = 100;

const OPERATION_LABELS: Record<AiActivityItem['operation'], string> = {
  assistant_request: 'Assistant request',
  transaction_entries: 'Transaction entries',
  monthly_summary: 'Monthly summary',
  daily_breakdown: 'Daily breakdown',
  category_breakdown: 'Category breakdown',
  category_summary: 'Category summary',
  top_expenses: 'Top expenses',
  account_balance: 'Account balance',
  budget_status: 'Budget status',
  goal_status: 'Savings goals',
  find_transactions: 'Find transactions',
  set_monthly_budget: 'Change monthly budget',
  set_category_budget: 'Change category budget',
  create_goal: 'Create savings goal',
  delete_transaction: 'Delete transaction',
  recurring_insights: 'Recurring spending insights',
  financial_forecast: 'Financial forecast',
};

const STATUS_LABELS: Record<AiActivityItem['status'], string> = {
  started: 'Started',
  proposed: 'Waiting for review',
  approved: 'Approved',
  dismissed: 'Cancelled',
  completed: 'Completed',
  failed: 'Failed',
  undone: 'Undone',
};

const RETENTION_OPTIONS = [
  { value: 0 as const, label: 'Never' },
  { value: 30 as const, label: '30 days' },
  { value: 90 as const, label: '90 days' },
  { value: 365 as const, label: '1 year' },
];

export default function AiActivityScreen() {
  const { colors } = useAppTheme();
  const db = useSQLiteContext();
  const settings = useSettings();
  const [items, setItems] = useState<AiActivityItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(Platform.OS !== 'web');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const offset = useRef(0);
  const loadingRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    loadingRef.current = true;
    void (async () => {
      await pruneAiActivity(db, settings.aiLogRetentionDays);
      if (!active) return;
      setLoading(true);
      setFeedback('');
      const [count, page] = await Promise.all([
        countAiActivity(db),
        listAiActivity(db, PAGE_SIZE, 0),
      ]);
      if (!active) return;
      setTotal(count);
      setItems(page);
      offset.current = page.length;
      setHasMore(count > page.length);
    })()
      .catch((error) => {
        if (active) setFeedback(error instanceof Error ? error.message : 'Could not load AI activity.');
      })
      .finally(() => {
        if (active) {
          loadingRef.current = false;
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [db, settings.aiLogRetentionDays]);


  const loadOlder = async () => {
    if (loadingRef.current || offset.current >= total || Platform.OS === 'web') return;
    loadingRef.current = true;
    setLoading(true);
    setFeedback('');
    try {
      const page = await listAiActivity(db, PAGE_SIZE, offset.current);
      setItems((current) => [...current, ...page]);
      offset.current += page.length;
      setHasMore(offset.current < total);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not load older activity.');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  const clear = async () => {
    if (busy) return;
    setBusy(true);
    setConfirmClear(false);
    setFeedback('');
    try {
      await clearAiActivity(db);
      setItems([]);
      setTotal(0);
      setHasMore(false);
      offset.current = 0;
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not clear AI activity.');
    } finally {
      setBusy(false);
    }
  };

  const changeRetention = (days: 0 | 30 | 90 | 365) => {
    settings.set('aiLogRetentionDays', days);
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">AI activity</T>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 8 }}>
          <T variant="title">What Tally AI did.</T>
          <T variant="body" color={colors.inkSoft}>
            A local timeline of requests, proposed changes, approvals and results. Prompts, replies, receipts, transaction names and amounts are never stored in this log.
          </T>
        </View>

        {Platform.OS === 'web' ? (
          <Card style={{ gap: 8 }}>
            <T variant="bodyStrong">Available in the mobile app</T>
            <T variant="body" color={colors.inkSoft}>
              Encrypted AI activity history uses the phone’s secure storage and is available in Android and iOS builds.
            </T>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 12 }}>
              <View style={styles.summaryRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="bodyStrong">Activity retained</T>
                  <T variant="caption" color={colors.inkSoft}>
                    {total.toLocaleString()} of {AI_ACTIVITY_MAX_ITEMS.toLocaleString()} events
                  </T>
                </View>
                {total ? (
                  <PressScale onPress={() => setConfirmClear(true)} disabled={busy} style={styles.clearButton}>
                    <Ionicons name="trash-outline" size={15} color={colors.neg} />
                    <T variant="label" color={colors.neg}>Clear</T>
                  </PressScale>
                ) : null}
              </View>
              <View style={{ gap: 6 }}>
                <T variant="bodyStrong">Automatic cleanup</T>
                <T variant="caption" color={colors.inkSoft}>
                  Choose how long to keep activity. “Never” keeps it until you clear it.
                </T>
                <View style={styles.chips}>
                  {RETENTION_OPTIONS.map((option) => (
                    <Chip
                      key={option.value}
                      label={option.label}
                      on={settings.aiLogRetentionDays === option.value}
                      onPress={() => changeRetention(option.value)}
                    />
                  ))}
                </View>
              </View>
            </Card>

            {loading && !items.length ? (
              <Card style={styles.empty}>
                <T variant="body" color={colors.inkSoft}>Loading encrypted activity…</T>
              </Card>
            ) : items.length ? (
              <>
                {items.map((item) => (
                  <Card key={item.id} style={styles.event}>
                    <View style={[styles.eventIcon, { backgroundColor: colors.surfaceAlt }]}>
                      <Ionicons
                        name={item.category === 'request' ? 'sparkles-outline' : item.category === 'transaction' ? 'receipt-outline' : 'git-branch-outline'}
                        size={18}
                        color={colors.ink}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <T variant="bodyStrong">{OPERATION_LABELS[item.operation]}</T>
                      <View style={styles.meta}>
                        <T variant="caption" color={colors.inkSoft}>{STATUS_LABELS[item.status]}</T>
                        <T variant="caption" color={colors.inkFaint}>·</T>
                        <T variant="caption" color={colors.inkSoft}>{item.provider}</T>
                      </View>
                      <T variant="caption" color={colors.inkFaint}>
                        {new Date(item.createdAt).toLocaleString()}
                      </T>
                    </View>
                  </Card>
                ))}
                {hasMore ? (
                  <View style={{ alignItems: 'center', paddingVertical: 6 }}>
                    <Chip label={loading ? 'Loading…' : 'Load older activity'} on={false} onPress={loadOlder} />
                  </View>
                ) : null}
              </>
            ) : (
              <Card style={styles.empty}>
                <Ionicons name="time-outline" size={26} color={colors.inkFaint} />
                <T variant="bodyStrong">No AI activity yet</T>
                <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>
                  Requests and reviewed actions will appear here. This log never stores the conversation itself.
                </T>
              </Card>
            )}
            {feedback ? <T variant="caption" color={colors.neg}>{feedback}</T> : null}
            <Card style={{ gap: 8 }}>
              <T variant="bodyStrong">Privacy and storage</T>
              <T variant="body" color={colors.inkSoft}>
                Events are encrypted on this device. The log has a 5,000-event limit. Once it is full, Tally stops adding new log entries until old ones are cleared or automatic cleanup frees space; financial actions continue to use their normal approval flow.
              </T>
            </Card>
          </>
        )}
      </ScrollView>

      <ConfirmSheet
        visible={confirmClear}
        icon="trash"
        title="Clear AI activity?"
        message="This permanently deletes the AI activity timeline from this device. It does not delete transactions, saved AI memory or queued requests."
        consequences={[total.toLocaleString() + ' activity events will be deleted']}
        confirmLabel="Clear activity"
        onConfirm={clear}
        onCancel={() => setConfirmClear(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 36, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clearButton: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  event: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  eventIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  empty: { minHeight: 130, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 22 },
});
