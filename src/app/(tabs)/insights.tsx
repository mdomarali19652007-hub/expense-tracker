import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AddExpenseButton } from '@/components/add-button';
import { PaceChart, SegmentDonut, SemiArcs, useWidth } from '@/components/charts';
import { Card, CategoryIcon, DIR_ICON, Money, PressScale, Screen, SectionHeader, Segmented, T } from '@/components/ui';
import { categoryOf, expenseCategories, type ExpenseCategoryId, type TxType } from '@/lib/categories';
import { money, monthLong, shortDate } from '@/lib/format';
import { addDays, between, byCategory, dailySeries, pctChange, periodRange, startOfDay, startOfMonth, sum, type Period } from '@/lib/stats';
import { useNow } from '@/lib/use-now';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

export default function Insights() {
  const { colors } = useAppTheme();
  const { txs, monthlyBudget } = useStore();
  const [period, setPeriod] = useState<Period>('month');
  const arcBox = useWidth();

  const now = useNow();
  const { start, end, prevStart, len, prevLen = len } = periodRange(period, now);
  const cur = between(txs, start, end);
  const prev = between(txs, prevStart, addDays(prevStart, prevLen));
  const total = sum(cur);
  const prevTotal = sum(prev);
  const change = pctChange(total, prevTotal);
  const curBy = byCategory(cur);
  const prevBy = byCategory(prev);

  const ranked = expenseCategories().map((c) => ({ ...c, value: curBy[c.id] ?? 0, prev: prevBy[c.id] ?? 0 }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 4);

  // Money score: half savings rate (40%+ = full marks), half budget pace.
  const income = sum(cur, 'income');
  const savingsRate = income ? (income - total) / income : 0;
  const budgetForPeriod = (monthlyBudget * len) / 30;
  const paceScore = budgetForPeriod ? Math.max(0, Math.min(1, 1.5 - total / budgetForPeriod)) : 0;
  const score = Math.round(10 * (0.5 * Math.max(0, Math.min(savingsRate / 0.4, 1)) + 0.5 * paceScore) * 10) / 10;

  const series = dailySeries(txs, start, len);
  const peak = series.indexOf(Math.max(...series));
  const peakLabel = shortDate(addDays(start, peak));
  // The period ends today, so the pace target is its whole pro-rated budget.
  const paceDiff = total - budgetForPeriod;

  // Where income went, 50/30/20 style: essentials, lifestyle, and what was kept.
  const of = (ids: ExpenseCategoryId[]) => ids.reduce((a, id) => a + (curBy[id] ?? 0), 0);
  const essentials = of(['bills', 'food', 'transport', 'health', 'education']);
  // Everything else, custom categories included, counts as lifestyle.
  const lifestyle = Math.max(0, total - essentials);
  const split = [
    { key: 'essentials', label: 'Essentials', value: essentials, color: '#FFCF5C', target: 0.5 },
    { key: 'lifestyle', label: 'Lifestyle', value: lifestyle, color: '#FFA3C0', target: 0.3 },
    { key: 'saved', label: 'Kept', value: Math.max(0, income - total), color: '#86DCAB', target: 0.2 },
  ];

  // Calendar-month totals, independent of the 7/30-day toggle below.
  const today = now;
  const monthTx = between(txs, startOfMonth(today), addDays(startOfDay(today), 1));

  return (
    <Screen>
      <View style={styles.between}>
        <T variant="title" style={{ flex: 1 }}>Insights</T>
        <PressScale onPress={() => router.push('/reports')} accessibilityRole="button" style={[styles.reports, { backgroundColor: colors.surface }]}>
          <Ionicons name="document-text-outline" size={16} color={colors.ink} />
          <T variant="label">Reports</T>
        </PressScale>
      </View>
      <View>
        <Card style={{ marginTop: 14, gap: 14 }}>
          <View style={styles.rangeRow}>
            <Ionicons name="calendar-outline" size={14} color={colors.inkSoft} />
            <T variant="caption" color={colors.inkSoft}>
              {monthLong(today)} 1–{today.getDate()}
            </T>
          </View>
          <View style={styles.flowRow}>
            <Flow type="income" label="Money in" value={sum(monthTx, 'income')} />
            <View style={[styles.flowDivider, { backgroundColor: colors.line }]} />
            <Flow type="expense" label="Money out" value={sum(monthTx, 'expense')} />
          </View>
        </Card>
      </View>
      <View style={{ marginTop: 14 }}>
        <Segmented
          options={[
            { key: 'week', label: 'Last 7 days' },
            { key: 'month', label: 'This month' },
          ]}
          value={period}
          onChange={setPeriod}
        />
      </View>

      {cur.length === 0 ? (
        <View>
          <Card style={{ marginTop: 14, alignItems: 'center', paddingVertical: 30, gap: 10 }}>
            <Ionicons name="analytics-outline" size={34} color={colors.inkFaint} />
            <T variant="bodyStrong">No clues {period === 'week' ? 'from the last 7 days' : 'this month'}</T>
            <T variant="caption" color={colors.inkSoft}>Add something and Tally gets nosy.</T>
            <AddExpenseButton />
          </Card>
        </View>
      ) : (
      <View key={period}>
      <View>
      <Card style={{ marginTop: 14 }}>
        <View style={styles.between}>
          <View>
            <T variant="caption" color={colors.inkSoft}>
              Total spending
            </T>
            <Money value={total} size={34} />
          </View>
          <View style={[styles.change, { backgroundColor: change > 0 ? 'rgba(224,72,77,0.12)' : 'rgba(23,152,90,0.12)' }]}>
            <Ionicons name={change > 0 ? 'trending-up' : 'trending-down'} size={14} color={change > 0 ? colors.neg : colors.pos} />
            <T variant="label" color={change > 0 ? colors.neg : colors.pos}>
              {Math.abs(change).toFixed(0)}%
            </T>
          </View>
        </View>

        <View onLayout={arcBox.onLayout} style={{ marginTop: 18, alignItems: 'center' }}>
          <SemiArcs items={ranked.map((r) => ({ value: r.value, color: r.color }))} width={Math.min(arcBox.width, 300)} />
          <View style={{ position: 'absolute', bottom: 0, alignItems: 'center' }}>
            <T variant="caption" color={colors.inkSoft}>
              Top category
            </T>
            <T variant="bodyStrong">{ranked[0] ? categoryOf(ranked[0].id).label : '—'}</T>
          </View>
        </View>

        <View style={styles.grid}>
          {ranked.map((r) => {
            const pc = pctChange(r.value, r.prev);
            return (
              <View key={r.id} style={[styles.tile, { borderColor: colors.line }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <CategoryIcon id={r.id as ExpenseCategoryId} size={24} />
                  <T variant="caption" color={colors.inkSoft} numberOfLines={1} style={{ flex: 1 }}>
                    {r.label}
                  </T>
                </View>
                <View style={styles.between}>
                  <T variant="bodyStrong">{money(r.value, { cents: false })}</T>
                  <T variant="caption" color={Math.abs(pc) < 0.5 ? colors.inkSoft : pc > 0 ? colors.neg : colors.pos}>
                    {Math.abs(pc) < 0.5 ? '±' : pc > 0 ? '↑' : '↓'} {Math.abs(pc).toFixed(0)}%
                  </T>
                </View>
              </View>
            );
          })}
        </View>
      </Card>
      </View>

      {income ? (
      <View>
      <SectionHeader title="Money health" action={`${score.toFixed(1)} / 10`} />
      <Card style={{ alignItems: 'center', paddingTop: 22, gap: 18 }}>
        <SegmentDonut segments={split.map((p) => ({ value: p.value, color: p.color }))}>
          <T variant="caption" color={colors.inkSoft}>
            Income
          </T>
          <Money value={income} size={26} />
          <T variant="caption" color={colors.inkSoft} style={{ marginTop: 2 }}>
            {score >= 7.5 ? 'Glowing' : score >= 5 ? 'Getting there' : 'A bit spicy'}
          </T>
        </SegmentDonut>
        <View style={{ alignSelf: 'stretch', gap: 2 }}>
          {split.map((p) => {
            const share = income ? p.value / income : 0;
            const ok = p.key === 'saved' ? share >= p.target : share <= p.target;
            return (
              <View key={p.key} style={[styles.legendRow, { borderTopColor: colors.line }]}>
                <View style={[styles.legendDot, { backgroundColor: p.color }]} />
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong">{p.label}</T>
                  <T variant="caption" color={colors.inkSoft}>
                    Aim {p.key === 'saved' ? '≥' : '≤'}
                    {Math.round(p.target * 100)}%
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T variant="bodyStrong">{Math.round(share * 100)}%</T>
                  <T variant="caption" color={ok ? colors.pos : colors.neg}>
                    {money(p.value, { cents: false })}
                  </T>
                </View>
              </View>
            );
          })}
        </View>
        {total > income ? (
          <T variant="caption" color={colors.neg} style={{ textAlign: 'center' }}>
            {money(total - income, { cents: false })} more went out than came in. It happens.
          </T>
        ) : null}
      </Card>
      </View>
      ) : (
        <View>
          <SectionHeader title="Money health" />
          <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 26 }}>
            <Ionicons name="heart-outline" size={28} color={colors.inkFaint} />
            <T variant="bodyStrong">Waiting for your income</T>
            <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>Log what you earn and see how much of it you keep.</T>
          </Card>
        </View>
      )}

      <View>
      <SectionHeader title="Spending pace" />
      <Card style={{ gap: 14 }}>
        {monthlyBudget ? (
          <>
        <View>
          <T variant="h2" color={paceDiff > 0 ? colors.neg : colors.pos}>
            {money(Math.abs(paceDiff), { cents: false })} {paceDiff > 0 ? 'over' : 'under'} pace
          </T>
          <T variant="caption" color={colors.inkSoft}>
            {money(total, { cents: false })} spent of a {money(budgetForPeriod, { cents: false })} budget for these {len} days
          </T>
        </View>
        <PaceChart daily={series} budget={budgetForPeriod} />
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: paceDiff > 0 ? colors.neg : colors.accent }]} />
            <T variant="caption" color={colors.inkSoft}>Your spending</T>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colors.inkFaint, height: 2 }]} />
            <T variant="caption" color={colors.inkSoft}>Even budget pace</T>
          </View>
        </View>
          </>
        ) : (
          <View>
            <T variant="h2">{money(total, { cents: false })} spent</T>
            <T variant="caption" color={colors.inkSoft}>Set a monthly budget to see if you’re on pace.</T>
          </View>
        )}
        <View style={styles.stats}>
          <Stat label="Avg per day" value={money(total / len, { cents: false })} />
          <Stat label={`Biggest · ${peakLabel}`} value={money(series[peak] ?? 0, { cents: false })} />
          <Stat label="No-spend days" value={String(series.filter((v) => v === 0).length)} />
        </View>
      </Card>
      </View>
      </View>
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T variant="caption" color={colors.inkSoft} numberOfLines={1}>
        {label}
      </T>
      <T variant="bodyStrong">{value}</T>
    </View>
  );
}

function Flow({ type, label, value }: { type: TxType; label: string; value: number }) {
  const { colors } = useAppTheme();
  const tint = type === 'income' ? colors.pos : colors.neg;
  return (
    <View style={{ flex: 1, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={[styles.flowIcon, { backgroundColor: `${tint}22` }]}>
          <Ionicons name={DIR_ICON[type].icon} size={14} color={tint} style={{ transform: [{ rotate: DIR_ICON[type].rotate }] }} />
        </View>
        <T variant="caption" color={colors.inkSoft}>
          {label}
        </T>
      </View>
      <Money value={value} size={22} />
    </View>
  );
}

const styles = StyleSheet.create({
  reports: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 40, borderRadius: 999 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flowRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  flowDivider: { width: 1, alignSelf: 'stretch' },
  flowIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth },
  legendDot: { width: 12, height: 12, borderRadius: 6 },
  legend: { flexDirection: 'row', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 3, borderRadius: 2 },
  stats: { flexDirection: 'row', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  change: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 },
  tile: { width: '48.5%', flexGrow: 1, flexBasis: '45%', borderWidth: 1, borderRadius: 18, padding: 12, gap: 10 },
});