import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AmountSheet } from '@/components/amount-sheet';
import { BudgetWarning } from '@/components/budget-warning';
import { ConfirmSheet } from '@/components/confirm';
import { LimitChanges, limitChanges } from '@/components/limit-changes';
import { BarcodeProgress } from '@/components/charts';
import { Card, CategoryIcon, Money, PressScale, Screen, SectionHeader, T, Toggle } from '@/components/ui';
import { categoryOf, expenseCategories, type ExpenseCategoryId, type IconName } from '@/lib/categories';
import { money, monthLong } from '@/lib/format';
import { applySplit, splitFrom } from '@/lib/limits';
import { badgesFor } from '@/lib/badges';
import { addDays, between, byCategory, daysInMonth, startOfDay, startOfMonth, sum } from '@/lib/stats';
import { useNow } from '@/lib/use-now';
import { useSettings } from '@/state/settings';
import { useMonthBudget, useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

export default function Budgets() {
  const { colors } = useAppTheme();
  const { txs, budgets, rollover, split, setMonthlyBudget, setRollover } = useStore();

  const { goals } = useStore();
  const { noSpendDays } = useSettings();
  const [editing, setEditing] = useState(false);
  /** A new budget waiting for a yes or no on the limits that go with it. */
  const [pending, setPending] = useState<{ total: number; limits: Record<ExpenseCategoryId, number> } | null>(null);
  const [failed, setFailed] = useState(false);

  const now = useNow();
  const { set: budget, carried, total } = useMonthBudget(now);
  const lastMonth = monthLong(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const nextMonth = monthLong(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  const tonight = addDays(startOfDay(now), 1);
  const monthTx = between(txs, startOfMonth(now), tonight);
  const spentBy = byCategory(monthTx);
  const spent = sum(monthTx);
  const elapsed = now.getDate() / daysInMonth(now);
  const cats = expenseCategories();
  const limitOf = (id: ExpenseCategoryId) => budgets[id] ?? 0;
  // What the limits leave of the monthly budget; negative when they add up to more than it.
  const limits = cats.reduce((a, c) => a + limitOf(c.id), 0);
  const unassigned = Math.round((budget - limits) * 100) / 100;
  const budgeted = cats.filter((c) => limitOf(c.id) > 0);
  const onPace = budgeted.filter((c) => (spentBy[c.id] ?? 0) <= limitOf(c.id) * elapsed * 1.1).length;
  const badges = badgesFor(txs, budgets, noSpendDays, now);
  const earned = badges.filter((b) => b.earned).length;

  const ids = cats.map((c) => c.id);

  const changeBudget = async (n: number) => {
    setFailed(false);
    if (n === budget) return;
    const next = applySplit(split ?? splitFrom(budgets, budget), n, ids);
    if (limitChanges(ids, budgets, next).length) setPending({ total: n, limits: next });
    else await setMonthlyBudget(n);
  };
  const settle = (withLimits: boolean) => {
    if (!pending) return;
    setPending(null);
    setMonthlyBudget(pending.total, withLimits ? pending.limits : undefined).catch((e) => {
      console.warn('Could not save the budget', e);
      setFailed(true);
    });
  };

  return (
    <Screen>
      <T variant="title">Budgets</T>
      <T variant="caption" color={colors.inkSoft} style={{ marginTop: 2 }}>
        {monthLong(now)} · {daysInMonth(now) - now.getDate() + 1} days left
      </T>
      <View style={{ marginTop: 14 }}>
        <BudgetWarning />
      </View>

      <View>
      <View>
      <Card style={{ marginTop: 16, gap: 14 }}>
        <View style={styles.row}>
          <View>
            <T variant="caption" color={colors.inkSoft}>
              {!total ? 'Spent this month' : spent > total ? 'Over budget' : 'Left to spend'}
            </T>
            <Money value={total ? Math.abs(total - spent) : spent} size={36} />
          </View>
          {budgeted.length ? (
            <View style={[styles.pill, { backgroundColor: colors.surfaceAlt }]}>
              <T variant="label">{monthTx.length ? `${onPace}/${budgeted.length} on pace` : 'Fresh month'}</T>
            </View>
          ) : null}
        </View>
        <BarcodeProgress progress={total ? spent / total : 0} height={26} delay={150} />
        <View style={styles.row}>
          <T variant="caption" color={colors.inkSoft}>
            Spent {money(spent)}
          </T>
          <PressScale
            onPress={() => setEditing(true)}
            accessibilityRole="button"
            accessibilityLabel="Change monthly budget"
            style={styles.editLink}>
            <T variant="caption" color={colors.ink}>
              {budget ? `Budget ${money(budget, { cents: false })}` : 'Set a budget'}
            </T>
            <Ionicons name="pencil" size={12} color={colors.ink} />
          </PressScale>
        </View>
        {failed ? (
          <T variant="caption" color={colors.neg}>
            The budget couldn’t be saved. Try again.
          </T>
        ) : null}
        <View style={[styles.rollover, { borderTopColor: colors.line }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="label">Carry over unused budget</T>
            <T variant="caption" color={colors.inkSoft}>
              {!rollover?.on
                ? 'Leftovers taste better next month'
                : carried
                  ? `${money(carried)} added from ${lastMonth}`
                  : `What’s left will be added to ${nextMonth}`}
            </T>
          </View>
          <Toggle value={rollover?.on ?? false} onChange={setRollover} label="Carry over unused budget" />
        </View>
      </Card>
      </View>

      <View style={styles.links}>
        <LinkTile
          icon="flag-outline"
          label="Goals"
          detail={goals.length ? `${goals.length} saving` : 'Dream a little'}
          onPress={() => router.push('/goals')}
        />
        <LinkTile icon="pricetags-outline" label="Categories" detail={`${cats.length} for spending`} onPress={() => router.push('/categories')} />
      </View>

      <SectionHeader title="Badges" action={`${earned} of ${badges.length} earned`} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, flexGrow: 0 }} contentContainerStyle={{ gap: 14, paddingHorizontal: 18 }}>
        {badges.map((b, i) => (
          <View key={b.key} style={{ alignItems: 'center', gap: 4, width: 84 }}>
            <View style={[styles.badge, { backgroundColor: b.earned ? b.color : colors.surfaceAlt, borderColor: b.earned ? 'rgba(255,255,255,0.6)' : colors.line }]}>
              <Ionicons name={b.earned ? b.icon : 'lock-closed'} size={24} color={b.earned ? '#141414' : colors.inkFaint} />
            </View>
            <T variant="caption" color={b.earned ? colors.ink : colors.inkSoft} style={{ textAlign: 'center' }}>
              {b.label}
            </T>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.row, { marginTop: 26, marginBottom: 12 }]}>
        <T variant="h2">Categories</T>
        <PressScale onPress={() => router.push('/limits')} accessibilityRole="button" style={[styles.edit, { backgroundColor: colors.ink }]}>
          <Ionicons name="pencil" size={13} color={colors.bg} />
          <T variant="label" color={colors.bg}>
            Edit limits
          </T>
        </PressScale>
      </View>
      {budget && limits && unassigned ? (
        <T variant="caption" color={unassigned < 0 ? colors.neg : colors.inkSoft} style={{ marginBottom: 12 }}>
          {unassigned < 0
            ? `Limits add up to ${money(limits)}, ${money(-unassigned)} more than your budget. Tap Edit limits to fix it.`
            : `Limits add up to ${money(limits)}, ${money(unassigned)} of your budget is free`}
        </T>
      ) : null}
      <View style={{ gap: 10 }}>
        {cats.map((c, i) => {
          const id = c.id as ExpenseCategoryId;
          const limit = limitOf(id);
          const s = spentBy[id] ?? 0;
          const left = limit - s;
          return (
            <View key={id}>
            <Card style={{ gap: 12 }}>
              <View style={styles.row}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                  <CategoryIcon id={id} size={38} />
                  <View style={{ flex: 1 }}>
                    <T variant="bodyStrong">{categoryOf(id).label}</T>
                    <T variant="caption" color={limit && left < 0 ? colors.neg : colors.inkSoft}>
                      {!limit ? 'No limit set' : left < 0 ? `${money(-left)} over` : `${money(left)} left`}
                    </T>
                  </View>
                </View>
              </View>
              <BarcodeProgress progress={limit ? s / limit : 0} delay={150 + Math.min(i, 5) * 60} />
              <View style={styles.row}>
                <T variant="caption" color={colors.inkSoft}>
                  Spent {money(s)}
                </T>
                {limit ? (
                  <T variant="caption" color={colors.ink}>
                    Limit {money(limit, { cents: false })}
                  </T>
                ) : null}
              </View>
            </Card>
            </View>
          );
        })}
      </View>
      </View>
      {editing ? (
        <AmountSheet
          title="Monthly budget"
          initial={budget}
          removeLabel={budget ? 'Remove budget' : undefined}
          onSubmit={changeBudget}
          onClose={() => setEditing(false)}
        />
      ) : null}
      <ConfirmSheet
        visible={!!pending}
        calm
        icon="pie-chart"
        title={pending?.total ? 'Update your limits too?' : 'Clear your limits too?'}
        message={pending?.total ? `Your budget becomes ${money(pending.total)}. Here are your limits in the same split.` : 'Your monthly budget goes away. Category limits can stay on without it.'}
        confirmLabel={pending?.total ? 'Update limits' : 'Clear limits'}
        cancelLabel="Keep my limits"
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
        onDismiss={() => setPending(null)}>
        <LimitChanges changes={pending ? limitChanges(ids, budgets, pending.limits) : []} budget={pending?.total ?? 0} />
      </ConfirmSheet>
    </Screen>
  );
}

function LinkTile({ icon, label, detail, onPress }: { icon: IconName; label: string; detail: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} containerStyle={{ flex: 1 }} style={[styles.link, { backgroundColor: colors.surface }]}>
      <View style={[styles.linkIcon, { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name={icon} size={18} color={colors.ink} />
      </View>
      <View style={{ gap: 1 }}>
        <T variant="bodyStrong" numberOfLines={1}>
          {label}
        </T>
        <T variant="caption" color={colors.inkSoft} numberOfLines={1}>
          {detail}
        </T>
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  rollover: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  badge: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  links: { flexDirection: 'row', gap: 10, marginTop: 14 },
  link: { gap: 10, padding: 14, borderRadius: 22 },
  linkIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  editLink: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
