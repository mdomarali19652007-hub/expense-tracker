import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { NextButton, StepFrame, useDraft } from '@/components/onboarding';
import { Chip, T } from '@/components/ui';
import { methodFor } from '@/lib/ai-entry';
import { categoryOf, expenseCategories } from '@/lib/categories';
import { currencySymbol } from '@/lib/format';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

export default function ExpenseStep() {
  const { colors } = useAppTheme();
  const { accounts } = useStore();
  const { first, setFirst } = useDraft();
  const [amount, setAmount] = useState(first ? String(first.amount) : '');
  const [category, setCategory] = useState(first?.category ?? '');
  const [accountId, setAccountId] = useState(first?.accountId ?? '');
  const account = accounts.find((a) => a.id === accountId) ?? accounts.find((a) => a.type === 'cash') ?? accounts[0];
  const value = parseFloat(amount) || 0;

  const onText = (t: string) => {
    const clean = t.replace(/[^0-9.]/g, '');
    if (/^\d{0,9}(\.\d{0,2})?$/.test(clean)) setAmount(clean);
  };

  const next = () => {
    setFirst(value ? {
      id: first?.id ?? `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: categoryOf(category).label,
      amount: value,
      category,
      type: 'expense',
      date: new Date().toISOString(),
      method: methodFor(account),
      accountId: account?.id,
    } : null);
    router.push('/onboarding/budget');
  };

  return (
    <StepFrame
      step={3}
      says="What did you last spend money on?"
      note="A coffee, a bus ride, anything. It’s your first entry."
      footer={<NextButton label={value ? 'Continue' : 'Skip for now'} disabled={value > 0 && !category} onPress={next} />}>
      <View style={[styles.amount, { backgroundColor: colors.surface }]}>
        <T style={{ fontFamily: F.displayX, fontSize: 34, color: colors.inkSoft }}>{currencySymbol()}</T>
        <TextInput
          value={amount}
          onChangeText={onText}
          keyboardType="decimal-pad"
          accessibilityLabel="Amount spent"
          placeholder="0"
          placeholderTextColor={colors.inkFaint}
          style={[styles.input, { color: colors.ink }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
        />
      </View>
      <Choices title="What for?">
        {expenseCategories().map((c) => <Chip key={c.id} label={c.label} on={category === c.id} onPress={() => setCategory(c.id)} />)}
      </Choices>
      <Choices title="Paid from">
        {accounts.map((a) => <Chip key={a.id} label={a.name} on={account?.id === a.id} onPress={() => setAccountId(a.id)} />)}
      </Choices>
    </StepFrame>
  );
}

function Choices({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ gap: 10, marginTop: 6 }}>
      <T variant="caption" color={colors.inkSoft}>{title}</T>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  amount: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 22, paddingHorizontal: 18, height: 84 },
  input: { flex: 1, minWidth: 0, fontFamily: F.displayX, fontSize: 40, letterSpacing: -1, height: 84 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
