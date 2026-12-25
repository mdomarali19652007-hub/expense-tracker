import { ScrollView, StyleSheet, View } from 'react-native';

import { CategoryIcon, T } from '@/components/ui';
import { categoryOf, type ExpenseCategoryId } from '@/lib/categories';
import { money } from '@/lib/format';
import { useAppTheme } from '@/theme/theme';

export type LimitChange = { id: ExpenseCategoryId; from: number; to: number };

/** The categories whose limit differs between the two sets. */
export const limitChanges = (ids: ExpenseCategoryId[], from: Record<string, number>, to: Record<string, number>): LimitChange[] =>
  ids.map((id) => ({ id, from: from[id] ?? 0, to: to[id] ?? 0 })).filter((c) => c.from !== c.to);

const whole = (n: number) => money(n, { cents: !Number.isInteger(n) });

/** "Old → new" for each changed limit, with its share of the budget. For confirmation cards. */
export function LimitChanges({ changes, budget }: { changes: LimitChange[]; budget: number }) {
  const { colors } = useAppTheme();
  return (
    <ScrollView style={[styles.box, { backgroundColor: colors.surfaceAlt }]} contentContainerStyle={styles.list} showsVerticalScrollIndicator={changes.length > 5}>
      {changes.map((c) => (
        <View key={c.id} style={styles.row}>
          <CategoryIcon id={c.id} size={32} />
          <View style={{ flex: 1 }}>
            <T variant="label" numberOfLines={1}>
              {categoryOf(c.id).label}
            </T>
            <T variant="caption" color={colors.inkSoft}>
              {whole(c.from)} → <T variant="label">{whole(c.to)}</T>
            </T>
          </View>
          {budget ? (
            <T variant="caption" color={colors.inkSoft}>
              {Math.round((c.to / budget) * 100)}%
            </T>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: 'stretch', borderRadius: 18, maxHeight: 270, flexGrow: 0, flexShrink: 1 },
  list: { padding: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
