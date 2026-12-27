import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmountSheet } from '@/components/amount-sheet';
import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { Card, CategoryIcon, IconButton, Money, PressScale, T } from '@/components/ui';
import { categoryOf } from '@/lib/categories';
import { detectRecurringCandidates, type RecurringCandidate } from '@/lib/financial-intelligence';
import { currencyDecimals, money } from '@/lib/format';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';
import type { RecurringRule } from '@/lib/stats';

export default function RecurringTransactions() {
  const { colors } = useAppTheme();
  const { recurringRules, txs, accounts, stopRecurring, setRecurringAmount, addRecurring } = useStore();
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [pendingStop, setPendingStop] = useState<RecurringRule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingSuggestion, setPendingSuggestion] = useState<RecurringCandidate | null>(null);
  const [today] = useState(() => new Date());
  const suggestions = useMemo(() => {
    const recentCutoff = today.getTime() - 400 * 86_400_000;
    return detectRecurringCandidates(txs.filter((tx) => new Date(tx.date).getTime() >= recentCutoff), recurringRules);
  }, [txs, recurringRules, today]);

  const active = recurringRules.filter((rule) => rule.active);
  const stopped = recurringRules.filter((rule) => !rule.active);

  const confirmStop = async () => {
    if (!pendingStop) return;
    try {
      await stopRecurring(pendingStop.id);
      setError(null);
    } catch {
      setError('Could not stop this schedule. Please try again.');
    } finally {
      setPendingStop(null);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Recurring transactions</T>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>

        {error ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Ionicons name="alert-circle" size={17} color={colors.neg} />
            <T variant="caption" color={colors.neg}>{error}</T>
          </View>
        ) : null}

        {suggestions.length > 0 ? (
          <>
            <View style={styles.sectionHead}>
              <T variant="h2">Possible patterns</T>
              <T variant="caption" color={colors.inkSoft}>{suggestions.length}</T>
            </View>
            <T variant="caption" color={colors.inkSoft} style={{ marginBottom: 10 }}>
              These are local estimates from repeated transactions. Review each one; Tally never creates a schedule automatically.
            </T>
            <View style={{ gap: 10 }}>
              {suggestions.map((suggestion) => (
                <Card key={`${suggestion.title}-${suggestion.type}-${suggestion.category}`} style={{ gap: 10 }}>
                  <View style={styles.ruleRow}>
                    <CategoryIcon id={suggestion.category} size={42} dir={suggestion.type} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T variant="bodyStrong">{suggestion.title}</T>
                      <T variant="caption" color={colors.inkSoft}>
                        {suggestion.frequency[0].toUpperCase() + suggestion.frequency.slice(1)} · {suggestion.confidence} confidence
                      </T>
                    </View>
                    <T variant="bodyStrong">{money(suggestion.amount, { cents: false })}</T>
                  </View>
                  <T variant="caption" color={colors.inkSoft}>{suggestion.explanation}</T>
                  <PressScale onPress={() => setPendingSuggestion(suggestion)} style={[styles.action, { alignSelf: 'flex-start', backgroundColor: colors.ink }]}>
                    <T variant="label" color={colors.bg}>Review schedule</T>
                  </PressScale>
                </Card>
              ))}
            </View>
          </>
        ) : null}

        {recurringRules.length === 0 ? (
          <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 30 }}>
            <Ionicons name="repeat-outline" size={32} color={colors.inkFaint} />
            <T variant="bodyStrong">Nothing on repeat yet</T>
            <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center', maxWidth: 280 }}>
              Rent, Netflix, salary. Set it once and Tally logs it for you.
            </T>
            <PressScale
              onPress={() => router.push({ pathname: '/add', params: { details: '1' } })}
              style={{ backgroundColor: colors.ink, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, marginTop: 4 }}>
              <T variant="label" color={colors.bg}>Add transaction</T>
            </PressScale>
          </Card>
        ) : null}

        {active.length > 0 ? (
          <>
            <View style={styles.sectionHead}>
              <T variant="h2">Active schedules</T>
              <T variant="caption" color={colors.inkSoft}>{active.length}</T>
            </View>
            <View style={{ gap: 10 }}>
              {active.map((rule) => (
                <RuleCard
                  key={rule.id}
                  rule={rule}
                  accountName={accounts.find((a) => a.id === rule.accountId)?.name}
                  hasSource={txs.some((tx) => tx.id === rule.sourceId)}
                  onOpen={() => router.push({ pathname: '/transaction/[id]', params: { id: rule.sourceId } })}
                  onStop={() => setPendingStop(rule)}
                  onEdit={() => setEditingRule(rule)}
                />
              ))}
            </View>
          </>
        ) : null}

        {stopped.length > 0 ? (
          <>
            <View style={styles.sectionHead}>
              <T variant="h2">Stopped</T>
              <T variant="caption" color={colors.inkSoft}>{stopped.length}</T>
            </View>
            <View style={{ gap: 10 }}>
              {stopped.map((rule) => (
                <RuleCard
                  key={rule.id}
                  rule={rule}
                  accountName={accounts.find((a) => a.id === rule.accountId)?.name}
                  hasSource={txs.some((tx) => tx.id === rule.sourceId)}
                  stopped
                  onOpen={() => router.push({ pathname: '/transaction/[id]', params: { id: rule.sourceId } })}
                />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>

      {editingRule ? (
        <AmountSheet
          title={`${editingRule.title} amount`}
          hint="Used from the next repeat on. Ones already recorded don’t change."
          initial={editingRule.amount}
          allowZero={false}
          onSubmit={(n) => setRecurringAmount(editingRule.id, n)}
          onClose={() => setEditingRule(null)}
        />
      ) : null}
      <ConfirmSheet
        visible={pendingStop !== null}
        icon="pause-circle-outline"
        title="Stop this schedule?"
        message={pendingStop ? pendingStop.title : ''}
        consequences={[
          'No more transactions will be generated from this schedule',
          'Transactions already created will stay in your history',
        ]}
        confirmLabel="Stop schedule"
        onConfirm={confirmStop}
        onCancel={() => setPendingStop(null)}
      />
      <ConfirmSheet
        visible={pendingSuggestion !== null}
        icon="repeat-outline"
        title="Create this recurring schedule?"
        message={pendingSuggestion ? `${pendingSuggestion.title} · ${pendingSuggestion.frequency} · about ${money(pendingSuggestion.amount, { cents: false })} per repeat` : ''}
        consequences={[
          'Tally will create future local transactions from this schedule',
          'This pattern was inferred from past transactions and may be wrong',
          'You can stop the schedule later; no payment will be made',
        ]}
        confirmLabel="Create schedule"
        onConfirm={async () => {
          const suggestion = pendingSuggestion;
          setPendingSuggestion(null);
          const source = suggestion && txs.find((tx) => suggestion.transactionIds.includes(tx.id));
          if (!suggestion || !source) {
            setError('The source transaction is no longer available. No schedule was created.');
            return;
          }
          try {
            await addRecurring({
              ...source,
              title: suggestion.title,
              amount: Number(suggestion.amount.toFixed(currencyDecimals())),
            }, suggestion.frequency);
            setError(null);
          } catch {
            setError('Could not create this schedule. No recurring rule was saved; please try again.');
          }
        }}
        onCancel={() => setPendingSuggestion(null)}
      />
    </SafeAreaView>
  );
}

function RuleCard({
  rule,
  accountName,
  hasSource,
  stopped = false,
  onOpen,
  onStop,
  onEdit,
}: {
  rule: RecurringRule;
  accountName?: string;
  hasSource: boolean;
  stopped?: boolean;
  onOpen: () => void;
  onStop?: () => void;
  onEdit?: () => void;
}) {
  const { colors } = useAppTheme();
  const date = new Date(rule.nextDate);
  const frequency = rule.frequency[0].toUpperCase() + rule.frequency.slice(1);

  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.ruleRow}>
        <CategoryIcon id={rule.category} size={42} dir={rule.type} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="bodyStrong">{rule.title}</T>
          <Money value={rule.amount} size={23} prefix={rule.type === 'income' ? '+' : '−'} color={rule.type === 'income' ? colors.pos : colors.ink} />
          <T variant="caption" color={colors.inkSoft}>
            {categoryOf(rule.category).label} · {accountName ?? 'Account'}
          </T>
        </View>
        <View style={[styles.status, { backgroundColor: colors.surfaceAlt }]}>
          <T variant="caption" color={stopped ? colors.inkFaint : colors.pos}>{stopped ? 'Stopped' : 'Active'}</T>
        </View>
      </View>
      <View style={[styles.bottomRow, { borderTopColor: colors.line }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="caption" color={colors.inkSoft}>{frequency}</T>
          <T variant="label">{stopped ? 'Schedule paused' : `Next · ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`}</T>
        </View>
        <View style={styles.actions}>
          {hasSource ? (
            <PressScale onPress={onOpen} style={[styles.action, { backgroundColor: colors.surfaceAlt }]}>
              <T variant="label">View</T>
            </PressScale>
          ) : null}
          {!stopped && onEdit ? (
            <PressScale onPress={onEdit} style={[styles.action, { backgroundColor: colors.surfaceAlt }]}>
              <T variant="label">Edit</T>
            </PressScale>
          ) : null}
          {!stopped && onStop ? (
            <PressScale onPress={onStop} style={[styles.action, { backgroundColor: `${colors.neg}18` }]}>
              <T variant="label" color={colors.neg}>Stop</T>
            </PressScale>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 4 },
  content: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 140 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  status: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  bottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  action: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
});
