import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useWidth } from '@/components/charts';
import { Backdrop } from '@/components/motion';
import { TransactionRow } from '@/components/transaction-row';
import { Card, IconButton, Money, PressScale, SectionHeader, T } from '@/components/ui';
import { money, monthLong } from '@/lib/format';
import { monthReport, monthStart, shiftMonth } from '@/lib/report';
import { forecastMonth } from '@/lib/financial-intelligence';
import { carriedInto } from '@/lib/rollover';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

export default function Reports() {
  const { colors } = useAppTheme();
  const { txs, monthlyBudget, rollover, recurringRules } = useStore();
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const r = monthReport(txs, month);
  const thisMonth = monthStart(new Date());
  const earliest = txs.length ? monthStart(new Date(txs[txs.length - 1].date)) : thisMonth;
  const canBack = month > earliest;
  const canForward = month < thisMonth;
  const title = `${monthLong(month)} ${month.getFullYear()}`;
  const chart = useWidth();
  const peak = Math.max(...r.daily, 1);
  const forecast = forecastMonth(
    txs,
    new Date(),
    monthlyBudget + carriedInto(rollover, txs, new Date()),
    recurringRules,
  );
  const isCurrentMonth = month.getFullYear() === thisMonth.getFullYear() && month.getMonth() === thisMonth.getMonth();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Reports</T>
        <IconButton icon="share-outline" label="Export this month" onPress={() => router.push({ pathname: '/export', params: { month: month.toISOString() } })} />
      </View>

      <View style={styles.stepper}>
        <PressScale
          accessibilityLabel="Previous month"
          onPress={() => canBack && setMonth(shiftMonth(month, -1))}
          style={[styles.arrow, { backgroundColor: colors.surface, opacity: canBack ? 1 : 0.35 }]}>
          <Ionicons name="chevron-back" size={18} color={colors.ink} />
        </PressScale>
        <T variant="h2" accessibilityRole="header" style={{ flex: 1, textAlign: 'center' }}>
          {title}
        </T>
        <PressScale
          accessibilityLabel="Next month"
          onPress={() => canForward && setMonth(shiftMonth(month, 1))}
          style={[styles.arrow, { backgroundColor: colors.surface, opacity: canForward ? 1 : 0.35 }]}>
          <Ionicons name="chevron-forward" size={18} color={colors.ink} />
        </PressScale>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 14 }}>
          {isCurrentMonth ? (
            <Card style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="sparkles-outline" size={18} color={colors.ink} />
                <T variant="bodyStrong">Month-end estimate</T>
              </View>
              {forecast.estimatedEndOfMonthSpending === null ? (
                <>
                  <T variant="caption" color={colors.inkSoft}>{forecast.basis}</T>
                  {forecast.budgetRemainingNow !== null ? (
                    <T variant="caption" color={forecast.budgetRemainingNow >= 0 ? colors.inkSoft : colors.neg}>
                      Current budget remaining: {money(forecast.budgetRemainingNow, { cents: false })}.
                    </T>
                  ) : null}
                </>
              ) : (
                <>
                  <Money value={forecast.estimatedEndOfMonthSpending} size={25} />
                  <T variant="caption" color={colors.inkSoft}>{forecast.basis}</T>
                  {forecast.estimatedBudgetRemaining !== null ? (
                    <T variant="caption" color={forecast.estimatedBudgetRemaining >= 0 ? colors.pos : colors.neg}>
                      Estimated budget remaining: {money(forecast.estimatedBudgetRemaining, { cents: false })}. Not a guarantee.
                    </T>
                  ) : null}
                </>
              )}
            </Card>
          ) : null}
          {r.txs.length === 0 ? (
            <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 34 }}>
              <Ionicons name="calendar-clear-outline" size={30} color={colors.inkFaint} />
              <T variant="bodyStrong">{monthLong(month)} is keeping secrets</T>
              <T variant="caption" color={colors.inkSoft}>Nothing was logged this month.</T>
            </Card>
          ) : (
            <>
              <Card style={{ gap: 14 }}>
                <View style={styles.row}>
                  <Figure label="Money in" value={r.income} change={r.incomeChange} good="up" />
                  <View style={[styles.divider, { backgroundColor: colors.line }]} />
                  <Figure label="Money out" value={r.expense} change={r.expenseChange} good="down" />
                </View>
                <View style={[styles.netRow, { borderTopColor: colors.line }]}>
                  <T variant="caption" color={colors.inkSoft}>
                    {!r.income ? 'Log your income to see what you keep' : r.net >= 0 ? 'Kept this month' : 'Spent more than came in'}
                  </T>
                  {r.income ? (
                    <T variant="bodyStrong" color={r.net >= 0 ? colors.pos : colors.neg}>
                      {money(Math.abs(r.net), { cents: false })}
                    </T>
                  ) : null}
                </View>
              </Card>

              <SectionHeader title="Spending by day" />
              <Card>
                <View onLayout={chart.onLayout} style={[styles.bars, { height: 110 }]}>
                  {r.daily.map((v, i) => (
                    <View
                      key={i}
                      style={{
                        width: Math.max(2, chart.width / r.daily.length - 3),
                        height: v ? Math.max(3, (v / peak) * 100) : 3,
                        borderRadius: 3,
                        backgroundColor: v === peak && v > 0 ? colors.neg : v ? colors.ink : colors.line,
                      }}
                    />
                  ))}
                </View>
                <View style={[styles.row, { justifyContent: 'space-between', marginTop: 6 }]}>
                  <T variant="caption" color={colors.inkFaint}>1</T>
                  <T variant="caption" color={colors.inkFaint}>{r.daily.length}</T>
                </View>
              </Card>

              {r.categories.length ? (
                <>
                  <SectionHeader title="Where it went" />
                  <Card style={{ gap: 12 }}>
                    {r.categories.map((c) => (
                      <View key={c.id} style={{ gap: 6 }}>
                        <View style={[styles.row, { justifyContent: 'space-between' }]}>
                          <T variant="bodyStrong">{c.label}</T>
                          <T variant="body">
                            {money(c.value, { cents: false })} · {Math.round(c.share * 100)}%
                          </T>
                        </View>
                        <T variant="caption" color={c.change === null ? colors.inkSoft : c.change > 0 ? colors.neg : colors.pos}>
                          {c.change === null ? 'New this month'
                            : Math.abs(c.change) < 0.5 ? 'About the same as last month'
                              : `${c.change > 0 ? '↑' : '↓'} ${Math.abs(c.change).toFixed(0)}% vs last month`}
                        </T>
                        <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                          <View style={{ width: `${c.share * 100}%`, height: '100%', borderRadius: 4, backgroundColor: c.color }} />
                        </View>
                      </View>
                    ))}
                  </Card>
                </>
              ) : null}

              {r.top.length ? (
                <>
                  <SectionHeader title="Biggest expenses" />
                  <Card style={{ paddingVertical: 4 }}>
                    {r.top.map((t) => (
                      <TransactionRow key={t.id} tx={t} showDate />
                    ))}
                  </Card>
                </>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Figure({ label, value, change, good }: { label: string; value: number; change: number; good: 'up' | 'down' }) {
  const { colors } = useAppTheme();
  const flat = Math.abs(change) < 0.5;
  const better = good === 'up' ? change > 0 : change < 0;
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <T variant="caption" color={colors.inkSoft}>
        {label}
      </T>
      <Money value={value} size={24} />
      <T variant="caption" color={flat ? colors.inkSoft : better ? colors.pos : colors.neg}>
        {flat ? 'Same as last month' : `${change > 0 ? '↑' : '↓'} ${Math.abs(change).toFixed(0)}% vs last month`}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 8, width: '100%', maxWidth: 560, alignSelf: 'center' },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 60, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  divider: { width: 1, alignSelf: 'stretch' },
  netRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
});
