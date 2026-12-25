import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { Chip, PressScale, T } from '@/components/ui';
import { expenseCategories, type CategoryId } from '@/lib/categories';
import { F, useAppTheme } from '@/theme/theme';

export type ActivityTagFilter = 'all' | 'expense' | 'income' | CategoryId;
export type ActivityDateFilter = 'all' | 'today' | 'week' | 'month';

export type ActivityFilterValues = {
  tag: ActivityTagFilter;
  date: ActivityDateFilter;
  accountId: string;
  minAmount: string;
  maxAmount: string;
};

type Props = {
  visible: boolean;
  values: ActivityFilterValues;
  accounts: { id: string; name: string }[];
  onClose: () => void;
  onApply: (values: ActivityFilterValues) => void;
};

const DATE_OPTIONS: { key: ActivityDateFilter; label: string }[] = [
  { key: 'all', label: 'Any date' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'This month' },
];

export function ActivityFilterSheet({ visible, values, accounts, onClose, onApply }: Props) {
  const { colors } = useAppTheme();
  const [tag, setTag] = useState<ActivityTagFilter>(values.tag);
  const [date, setDate] = useState<ActivityDateFilter>(values.date);
  const [accountId, setAccountId] = useState(values.accountId);
  const [minAmount, setMinAmount] = useState(values.minAmount);
  const [maxAmount, setMaxAmount] = useState(values.maxAmount);

  const min = minAmount.trim() ? Number(minAmount) : null;
  const max = maxAmount.trim() ? Number(maxAmount) : null;
  const invalidAmount =
    (min !== null && (!Number.isFinite(min) || min < 0)) ||
    (max !== null && (!Number.isFinite(max) || max < 0)) ||
    (min !== null && max !== null && Number.isFinite(min) && Number.isFinite(max) && min > max);

  const reset = () => {
    setTag('all');
    setDate('all');
    setAccountId('all');
    setMinAmount('');
    setMaxAmount('');
  };

  const apply = () => {
    if (invalidAmount) return;
    onApply({ tag, date, accountId, minAmount: minAmount.trim(), maxAmount: maxAmount.trim() });
  };

  return (
    <Sheet visible={visible} onClose={onClose} label="Close filters" drag="handle">
      <View style={styles.sheet}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <T variant="h2">Filters</T>
            <T variant="caption" color={colors.inkSoft}>
              Narrow down your transactions
            </T>
          </View>
          <PressScale onPress={reset} style={styles.clear}>
            <T variant="label" color={colors.inkSoft}>
              Clear all
            </T>
          </PressScale>
          <PressScale onPress={onClose} accessibilityLabel="Close filters" style={[styles.close, { backgroundColor: colors.surfaceAlt }]}>
            <Ionicons name="close" size={19} color={colors.ink} />
          </PressScale>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <SectionTitle>Tags</SectionTitle>
          <View style={styles.chips}>
            <Chip label="All" on={tag === 'all'} onPress={() => setTag('all')} />
            <Chip label="Expenses" on={tag === 'expense'} onPress={() => setTag('expense')} />
            {expenseCategories().map((category) => (
              <Chip key={category.id} label={category.label} color={category.color} on={tag === category.id} onPress={() => setTag(category.id)} />
            ))}
            <Chip label="Income" color={colors.pos} on={tag === 'income'} onPress={() => setTag('income')} />
          </View>

          <SectionTitle>Date range</SectionTitle>
          <View style={styles.chips}>
            {DATE_OPTIONS.map((option) => (
              <Chip key={option.key} label={option.label} on={date === option.key} onPress={() => setDate(option.key)} />
            ))}
          </View>

          {accounts.length > 0 ? (
            <>
              <SectionTitle>Account</SectionTitle>
              <View style={styles.chips}>
                <Chip label="All accounts" on={accountId === 'all'} onPress={() => setAccountId('all')} />
                {accounts.map((account) => (
                  <Chip key={account.id} label={account.name} on={accountId === account.id} onPress={() => setAccountId(account.id)} />
                ))}
              </View>
            </>
          ) : null}

          <SectionTitle>Amount range</SectionTitle>
          <View style={styles.amountRow}>
            <View style={{ flex: 1, gap: 6 }}>
              <T variant="caption" color={colors.inkSoft}>
                Minimum
              </T>
              <TextInput
                value={minAmount}
                onChangeText={setMinAmount}
                placeholder="0"
                keyboardType="decimal-pad"
                placeholderTextColor={colors.inkFaint}
                style={[
                  styles.amountInput,
                  { color: colors.ink, backgroundColor: colors.surfaceAlt, borderColor: colors.line },
                  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                ]}
              />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <T variant="caption" color={colors.inkSoft}>
                Maximum
              </T>
              <TextInput
                value={maxAmount}
                onChangeText={setMaxAmount}
                placeholder="No limit"
                keyboardType="decimal-pad"
                placeholderTextColor={colors.inkFaint}
                style={[
                  styles.amountInput,
                  { color: colors.ink, backgroundColor: colors.surfaceAlt, borderColor: colors.line },
                  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                ]}
              />
            </View>
          </View>
          {invalidAmount ? (
            <T variant="caption" color={colors.neg}>
              Enter valid positive amounts, and make sure the minimum is not greater than the maximum.
            </T>
          ) : null}
        </ScrollView>

        <PressScale
          accessibilityRole="button"
          accessibilityState={{ disabled: invalidAmount }}
          disabled={invalidAmount}
          onPress={apply}
          style={[styles.apply, { backgroundColor: colors.ink, opacity: invalidAmount ? 0.45 : 1 }]}>
          <T variant="label" color={colors.bg}>
            Apply filters
          </T>
        </PressScale>
      </View>
    </Sheet>
  );
}

function SectionTitle({ children }: { children: string }) {
  const { colors } = useAppTheme();
  return (
    <T variant="label" color={colors.inkSoft} style={styles.sectionTitle}>
      {children}
    </T>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 12, flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clear: { paddingVertical: 10, paddingHorizontal: 4 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexShrink: 1 },
  content: { gap: 10, paddingBottom: 10 },
  sectionTitle: { marginTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amountRow: { flexDirection: 'row', gap: 10 },
  amountInput: { height: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 13, fontFamily: F.body, fontSize: 14 },
  apply: { minHeight: 50, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
