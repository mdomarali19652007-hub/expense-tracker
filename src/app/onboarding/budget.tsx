import { router } from 'expo-router';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { NextButton, splitBudget, StepFrame, useDraft } from '@/components/onboarding';
import { CategoryIcon, Chip, T } from '@/components/ui';
import { categoryOf, type ExpenseCategoryId } from '@/lib/categories';
import { currencySymbol, money } from '@/lib/format';
import { F, useAppTheme } from '@/theme/theme';

// Suggested monthly totals, in round numbers that suit the taka.
const PRESETS = [30000, 50000, 75000, 100000];

export default function BudgetStep() {
  const { colors } = useAppTheme();
  const { budget, setBudget } = useDraft();
  const split = splitBudget(budget);

  const onText = (t: string) => {
    const digits = t.replace(/[^0-9]/g, '').slice(0, 9);
    setBudget(digits ? parseInt(digits, 10) : 0);
  };

  return (
    <StepFrame
      step={4}
      title="How much for the month?"
      footer={<NextButton disabled={budget <= 0} onPress={() => router.push('/onboarding/start')} />}>
      <View style={[styles.amount, { backgroundColor: colors.surface }]}>
        <T style={{ fontFamily: F.displayX, fontSize: 34, color: colors.inkSoft }}>{currencySymbol()}</T>
        <TextInput
          value={budget ? budget.toLocaleString('en-US') : ''}
          onChangeText={onText}
          keyboardType="number-pad"
          accessibilityLabel="Monthly budget"
          placeholder="0"
          placeholderTextColor={colors.inkFaint}
          style={[
            styles.input,
            { color: colors.ink },
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          ]}
        />
      </View>

      <View style={styles.chips}>
        {PRESETS.map((p) => (
          <Chip key={p} label={money(p, { cents: false })} on={budget === p} onPress={() => setBudget(p)} />
        ))}
      </View>

      <View style={[styles.split, { backgroundColor: colors.surface }]}>
        {(Object.keys(split) as ExpenseCategoryId[]).map((id) => (
          <View key={id} style={styles.splitRow}>
            <CategoryIcon id={id} size={34} />
            <T variant="body" style={{ flex: 1 }}>
              {categoryOf(id).label}
            </T>
            <T variant="bodyStrong">{money(split[id], { cents: false })}</T>
          </View>
        ))}
      </View>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  amount: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 22, paddingHorizontal: 18, height: 84 },
  input: { flex: 1, fontFamily: F.displayX, fontSize: 40, letterSpacing: -1, height: 84 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  split: { borderRadius: 22, padding: 14, gap: 12 },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
