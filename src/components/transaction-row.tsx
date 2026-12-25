import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useCategory } from '@/lib/categories';
import { dayLabel, money, timeLabel } from '@/lib/format';
import type { Tx } from '@/lib/stats';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';
import { CategoryIcon, T } from './ui';

/** One transaction; tapping opens its details page. A plain Pressable keeps long lists cheap. */
/** `showDate` adds the day, for lists that aren't already grouped by date. */
export function TransactionRow({ tx, showDate }: { tx: Tx; showDate?: boolean }) {
  const { colors } = useAppTheme();
  const { accounts } = useStore();
  const cat = useCategory(tx.category);
  const income = tx.type === 'income';
  const transfer = tx.type === 'transfer';
  const name = (id?: string) => accounts.find((a) => a.id === id)?.name ?? 'Account';
  const detail = transfer ? `${name(tx.accountId)} → ${name(tx.toAccountId)}` : cat.label;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tx.title}, ${money(tx.amount)}`}
      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <CategoryIcon id={tx.category} dir={tx.type} />
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" numberOfLines={1}>
          {tx.title}
        </T>
        <T variant="caption" color={colors.inkSoft} numberOfLines={1}>
          {detail} · {showDate ? `${dayLabel(new Date(tx.date))}, ` : ''}{timeLabel(new Date(tx.date))}
        </T>
      </View>
      <T variant="bodyStrong" color={income ? colors.pos : transfer ? colors.inkSoft : colors.ink}>
        {transfer ? money(tx.amount) : money(income ? tx.amount : -tx.amount, { sign: true })}
      </T>
      <Ionicons name="chevron-forward" size={15} color={colors.inkFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
});
