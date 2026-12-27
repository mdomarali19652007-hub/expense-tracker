import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { Card, IconButton, Money, PressScale, T } from '@/components/ui';
import type { IconName } from '@/lib/categories';
import { estimateGoals } from '@/lib/financial-intelligence';
import { money, shortDate } from '@/lib/format';
import type { Goal } from '@/lib/stats';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

/** Whole months from now until `iso`, at least 1. */
function monthsUntil(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  return Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth());
}

const newGoal = () => router.push('/goal-form');

export default function Goals() {
  const { colors } = useAppTheme();
  const { goals, txs, deleteGoal } = useStore();
  const goalEstimates = estimateGoals(goals, txs, new Date());
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const totalSaved = goals.reduce((a, g) => a + g.saved, 0);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Savings goals</T>
        <IconButton icon="add" label="New goal" onPress={newGoal} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {goals.length > 0 ? (
          <Card style={{ gap: 4 }}>
            <T variant="caption" color={colors.inkSoft}>
              Saved across {goals.length} {goals.length === 1 ? 'goal' : 'goals'}
            </T>
            <Money value={totalSaved} size={34} />
          </Card>
        ) : null}

        {goals.length === 0 ? (
          <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 32, marginTop: 6 }}>
            <View style={[styles.goalIcon, { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="flag-outline" size={26} color={colors.ink} />
            </View>
            <T variant="bodyStrong">What are we saving for?</T>
            <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center', maxWidth: 280 }}>
              A phone, a laptop, a trip home. Set a target and Tally works out how much to put aside each month.
            </T>
            <PressScale
              onPress={newGoal}
              style={[styles.pill, { backgroundColor: colors.ink }]}>
              <T variant="label" color={colors.bg}>
                Create a goal
              </T>
            </PressScale>
          </Card>
        ) : null}

        <View style={{ gap: 12, marginTop: 16 }}>
          {goals.map((g) => {
            const pct = Math.min(1, g.saved / g.target);
            const left = Math.max(0, g.target - g.saved);
            const perMonth = g.deadline && left > 0 ? left / monthsUntil(g.deadline) : 0;
            return (
              <View key={g.id}>
                <Card style={{ gap: 12 }}>
                  <View style={styles.row}>
                    <View style={[styles.goalIcon, { backgroundColor: g.color }]}>
                      <Ionicons name={g.icon as IconName} size={22} color="#151A23" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong">{g.name}</T>
                      <T variant="caption" color={colors.inkSoft}>
                        {pct >= 1 ? 'Goal smashed 🎉' : `${money(left, { cents: false })} to go`}
                        {g.deadline ? ` · by ${shortDate(new Date(g.deadline))}` : ''}
                      </T>
                    </View>
                    <T variant="h2">{Math.round(pct * 100)}%</T>
                  </View>
                  <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                    <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: pct >= 1 ? colors.pos : g.color }]} />
                  </View>
                  <View style={styles.row}>
                    <T variant="caption" color={colors.inkSoft} style={{ flex: 1 }}>
                      {money(g.saved, { cents: false })} of {money(g.target, { cents: false })}
                      {perMonth ? ` · about ${money(perMonth, { cents: false })}/month` : ''}
                    </T>
                  </View>
                  {(() => {
                    const estimate = goalEstimates.find((item) => item.goalId === g.id);
                    return estimate && estimate.status !== 'complete'
                      ? <T variant="caption" color={estimate.status === 'at_risk_estimate' ? colors.neg : colors.inkSoft}>{estimate.explanation}</T>
                      : null;
                  })()}
                  <View style={styles.row}>
                    <PressScale containerStyle={{ flex: 1 }} onPress={() => router.push({ pathname: '/goal/[id]', params: { id: g.id } })} style={[styles.action, { backgroundColor: colors.ink }]}>
                      <T variant="label" color={colors.bg}>
                        Add or withdraw
                      </T>
                    </PressScale>
                    <IconButton
                      icon="create-outline"
                      label={`Edit ${g.name}`}
                      onPress={() => router.push({ pathname: '/goal-form', params: { id: g.id } })}
                    />
                    <IconButton icon="trash-outline" label={`Delete ${g.name}`} onPress={() => setDeleting(g)} />
                  </View>
                </Card>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <ConfirmSheet
        visible={deleting !== null}
        icon="trash"
        title={`Delete “${deleting?.name ?? ''}”?`}
        message="The goal and its saved total are removed."
        consequences={[`${money(deleting?.saved ?? 0)} set aside here is forgotten`, 'Your accounts and transactions are not touched', 'This can’t be undone']}
        confirmLabel="Delete goal"
        onConfirm={async () => {
          const target = deleting;
          setDeleting(null);
          if (target) await deleteGoal(target.id);
        }}
        onCancel={() => setDeleting(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 60, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, marginTop: 4 },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  action: { height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
