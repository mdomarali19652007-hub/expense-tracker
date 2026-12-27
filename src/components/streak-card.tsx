import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { weekdayShort } from '@/lib/format';
import { markDay, streak, unmarkDay } from '@/lib/habits';
import { addDays, startOfDay } from '@/lib/stats';
import { useNow } from '@/lib/use-now';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';
import { Card, PressScale, T } from './ui';

const FLAME = '#FFAA7A';

/** Days logged, the last seven at a glance, and a way to count a day with no spending. */
export function StreakCard() {
  const { colors } = useAppTheme();
  const { txs } = useStore();
  const { noSpendDays, set } = useSettings();
  const now = useNow();
  const s = streak(txs, noSpendDays, now);
  if (!txs.length && !noSpendDays) return null;

  const today = startOfDay(now);
  // Something automatic, like rent, may have gone out already.
  const spentToday = txs.some((t) => t.type === 'expense' && startOfDay(new Date(t.date)).getTime() === today.getTime());
  const line =
    s.today === 'nospend' ? 'Nothing spent today. That counts.'
    : s.today === 'logged' ? 'Today’s in. Nice.'
    : s.days ? 'Today is still open.'
    : 'A fresh start whenever you like.';

  return (
    <Card style={{ gap: 14 }}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: s.days ? FLAME : colors.surfaceAlt }]}>
          <Ionicons name="flame" size={20} color={s.days ? '#151A23' : colors.inkFaint} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{s.days === 1 ? '1 day logged' : `${s.days} days logged`}</T>
          <T variant="caption" color={colors.inkSoft}>{line}</T>
        </View>
        {s.today === 'nospend' ? (
          <Pressable onPress={() => set('noSpendDays', unmarkDay(noSpendDays, new Date()))} accessibilityRole="button" accessibilityLabel="Undo nothing spent today" hitSlop={12}>
            <T variant="label" color={colors.inkSoft}>Undo</T>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.week} accessible accessibilityLabel={`${s.week.filter(Boolean).length} of the last 7 days logged`}>
        {s.week.map((on, i) => {
          const isToday = i === 6;
          return (
            <View key={i} style={styles.day}>
              <View style={[styles.dot, { backgroundColor: on ? FLAME : colors.surfaceAlt, borderColor: isToday && !on ? colors.inkFaint : 'transparent' }]}>
                {on ? <Ionicons name="checkmark" size={14} color="#151A23" /> : null}
              </View>
              <T variant="caption" color={isToday ? colors.ink : colors.inkSoft}>{weekdayShort(addDays(today, i - 6)).slice(0, 2)}</T>
            </View>
          );
        })}
      </View>
      {s.today === 'open' ? (
        <PressScale
          onPress={() => set('noSpendDays', markDay(noSpendDays, new Date()))}
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: colors.surfaceAlt }]}>
          <Ionicons name="leaf-outline" size={16} color={colors.ink} />
          <T variant="label">{spentToday ? 'Nothing else today' : 'Nothing spent today'}</T>
        </PressScale>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 5 },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 999, paddingVertical: 12 },
});
