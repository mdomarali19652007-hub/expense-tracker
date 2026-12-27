import { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, View } from 'react-native';

import { NextButton, splitBudget, StepFrame, useDraft } from '@/components/onboarding';
import { CategoryIcon, Chip, T } from '@/components/ui';
import { categoryOf, type ExpenseCategoryId } from '@/lib/categories';
import { currencySymbol, money } from '@/lib/format';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

// Suggested monthly totals, in round numbers that suit the taka.
const PRESETS = [30000, 50000, 75000, 100000];

export default function BudgetStep() {
  const { colors } = useAppTheme();
  const { budget, setBudget, first } = useDraft();
  const { loaded, begin } = useStore();
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const split = splitBudget(budget);

  const onText = (t: string) => {
    const digits = t.replace(/[^0-9]/g, '').slice(0, 9);
    setBudget(digits ? parseInt(digits, 10) : 0);
  };

  const finish = async () => {
    if (busy || !loaded) return;
    setBusy(true);
    setFailed(false);
    try {
      await begin(budget > 0 ? split : null, first);
      // The root layout's guard swaps onboarding for the tabs once this is set.
      settings.set('onboarded', true);
    } catch (e) {
      console.warn('Could not finish onboarding', e);
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <StepFrame
      step={4}
      says={first ? `${money(first.amount)} for ${categoryOf(first.category).label}, got it! Want a monthly budget?` : 'Want a monthly budget?'}
      note="I’ll warn you before you reach it. You can change it any time."
      footer={
        busy || !loaded ? (
          <View style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {failed ? <T variant="caption" color={colors.neg} style={{ textAlign: 'center' }}>Something went wrong saving that. Try again.</T> : null}
            <NextButton label={budget > 0 ? 'Open Tally' : 'Skip and open Tally'} icon="checkmark" onPress={finish} />
          </View>
        )
      }>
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

      {budget > 0 ? <View style={[styles.split, { backgroundColor: colors.surface }]}>
        {(Object.keys(split) as ExpenseCategoryId[]).map((id) => (
          <View key={id} style={styles.splitRow}>
            <CategoryIcon id={id} size={34} />
            <T variant="body" style={{ flex: 1 }}>
              {categoryOf(id).label}
            </T>
            <T variant="bodyStrong">{money(split[id], { cents: false })}</T>
          </View>
        ))}
      </View> : null}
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
