import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Card, PressScale, T } from '@/components/ui';
import { budgetTitle } from '@/lib/copy';
import { expenseCategories, keepsName } from '@/lib/categories';
import { money } from '@/lib/format';
import { addDays, between, byCategory, startOfDay, startOfMonth } from '@/lib/stats';
import { useNow } from '@/lib/use-now';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

const AMBER = '#D99A36';
/** Shows the small units only when there are some, so a limit of 0.50 never reads as 0. */
const whole = (n: number) => money(n, { cents: !Number.isInteger(n) });

/** Categories at 80% or more of this month's limit, worst first. */
export function useBudgetWarnings() {
  const { txs, budgets } = useStore();
  const now = useNow();
  const spentBy = byCategory(between(txs, startOfMonth(now), addDays(startOfDay(now), 1)));
  return expenseCategories()
    .map((category) => ({ category, spent: spentBy[category.id] ?? 0, limit: budgets[category.id] ?? 0 }))
    .filter((w) => w.limit > 0 && w.spent / w.limit >= 0.8)
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit);
}

/** The worst budget at 80%+, with how many more need a look. Renders nothing when all is well. */
export function BudgetWarning({ link = false }: { link?: boolean }) {
  const { colors } = useAppTheme();
  const now = useNow();
  const warnings = useBudgetWarnings();
  if (!warnings.length) return null;
  const w = warnings[0];
  const over = w.spent >= w.limit;
  const tint = over ? colors.neg : AMBER;

  const body = (
    <Card style={[styles.card, { borderColor: tint }]}>
      <View style={[styles.icon, { backgroundColor: `${tint}22` }]}>
        <Ionicons name="alert-circle" size={18} color={tint} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyStrong" color={over ? colors.neg : colors.ink}>
          {budgetTitle(w.category.id, w.category.label, over ? 100 : 80, keepsName(w.category.id), `${w.category.id}${now.getFullYear()}-${now.getMonth() + 1}`)}
        </T>
        <T variant="caption" color={colors.inkSoft}>
          {whole(w.spent)} of {whole(w.limit)}{w.spent > w.limit ? `, ${whole(w.spent - w.limit)} over` : ` (${Math.round((w.spent / w.limit) * 100)}%)`}
          {warnings.length > 1 ? ` · ${warnings.length - 1} more ${warnings.length === 2 ? 'needs' : 'need'} a look` : ''}
        </T>
      </View>
      {link ? <Ionicons name="chevron-forward" size={16} color={colors.inkFaint} /> : null}
    </Card>
  );

  return link ? (
    <PressScale onPress={() => router.navigate('/budgets')} accessibilityRole="button" scaleTo={0.98}>
      {body}
    </PressScale>
  ) : (
    body
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
