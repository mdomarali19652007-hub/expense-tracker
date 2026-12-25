import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/motion';
import { Card, Chip, IconButton, PressScale, Segmented, T } from '@/components/ui';
import { expenseCategories, incomeCategories, type CategoryId, type TxType } from '@/lib/categories';
import { money } from '@/lib/format';
import type { Account, Method, Tx } from '@/lib/stats';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

const dateValue = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export default function EditTransaction() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { txs, accounts, loaded, update } = useStore();
  const tx = txs.find((item) => item.id === id);
  const { colors } = useAppTheme();

  if (!loaded) {
    return <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]}><T variant="body">Loading transaction…</T></SafeAreaView>;
  }
  if (!tx) {
    return <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12 }]}><T variant="h2">Transaction not found</T><PressScale onPress={() => router.back()}><T variant="label">Go back</T></PressScale></SafeAreaView>;
  }

  return <EditForm key={tx.id} tx={tx} accounts={accounts} onSave={(patch) => update(tx.id, patch)} />;
}

function EditForm({
  tx,
  accounts,
  onSave,
}: {
  tx: Tx;
  accounts: Account[];
  onSave: (patch: Partial<Omit<Tx, 'id'>>) => void;
}) {
  const { colors } = useAppTheme();
  const [title, setTitle] = useState(tx.title);
  const [amount, setAmount] = useState(String(tx.amount));
  const [type, setType] = useState<TxType>(tx.type);
  const [category, setCategory] = useState<CategoryId>(tx.category);
  const [accountId, setAccountId] = useState(tx.accountId ?? 'account-card');
  const [date, setDate] = useState(dateValue(new Date(tx.date)));
  const [note, setNote] = useState(tx.note ?? '');
  const [error, setError] = useState('');

  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const categories = type === 'income' ? incomeCategories() : expenseCategories();

  const save = () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return setError('Enter an amount greater than zero.');
    if (!title.trim()) return setError('Enter a transaction title.');
    const parts = date.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return setError('Use YYYY-MM-DD for the date.');
    const [year, month, day] = parts;
    const original = new Date(tx.date);
    const parsed = new Date(year, month - 1, day, original.getHours(), original.getMinutes(), 0, 0);
    if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) return setError('Enter a real calendar date.');
    if (!account) return setError('Create an account before saving this transaction.');
    const method: Method = account.type === 'cash' ? 'cash' : account.type === 'card' ? 'card' : 'bank';
    onSave({
      title: title.trim(),
      amount: Math.round(value * 100) / 100,
      type,
      category,
      accountId: account.id,
      method,
      date: parsed.toISOString(),
      note: note.trim() || undefined,
    });
    router.back();
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Cancel editing" onPress={() => router.back()} />
        <T variant="bodyStrong">Edit transaction</T>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Segmented options={[{ key: 'expense', label: 'Expense' }, { key: 'income', label: 'Income' }]} value={type} onChange={(next) => {
          setType(next);
          setCategory((next === 'income' ? incomeCategories() : expenseCategories())[0].id);
        }} />
        <Card style={{ marginTop: 16, gap: 8 }}>
          <FieldLabel>Amount</FieldLabel>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.inkFaint} style={[styles.amount, { color: colors.ink }]} />
          <FieldLabel>Title</FieldLabel>
          <TextInput value={title} onChangeText={setTitle} placeholder="What was this for?" placeholderTextColor={colors.inkFaint} style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }]} />
          <FieldLabel>Date (YYYY-MM-DD)</FieldLabel>
          <TextInput value={date} onChangeText={setDate} placeholder="2026-12-14" placeholderTextColor={colors.inkFaint} autoCapitalize="none" style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }]} />
        </Card>
        <T variant="h2" style={{ marginTop: 20, marginBottom: 10 }}>Category</T>
        <View style={styles.chips}>
          {categories.map((c) => <Chip key={c.id} label={c.label} color={c.color} on={category === c.id} onPress={() => setCategory(c.id)} />)}
        </View>
        <T variant="h2" style={{ marginTop: 20, marginBottom: 10 }}>Account</T>
        <View style={styles.chips}>
          {accounts.map((a) => <Chip key={a.id} label={a.name} on={accountId === a.id} onPress={() => setAccountId(a.id)} />)}
        </View>
        <Card style={{ marginTop: 18, gap: 8 }}>
          <FieldLabel>Note</FieldLabel>
          <TextInput value={note} onChangeText={setNote} multiline placeholder="Add a note…" placeholderTextColor={colors.inkFaint} style={[styles.input, styles.note, { color: colors.ink, backgroundColor: colors.surfaceAlt }]} />
        </Card>
        {error ? <T variant="caption" color={colors.neg} style={{ marginTop: 12 }}>{error}</T> : null}
        <PressScale onPress={save} style={[styles.save, { backgroundColor: colors.ink }]}>
          <T variant="bodyStrong" color={colors.bg}>Save changes · {money(Number(amount) || 0)}</T>
        </PressScale>
      </ScrollView>
    </SafeAreaView>
  );
}

function FieldLabel({ children }: { children: string }) {
  const { colors } = useAppTheme();
  return <T variant="caption" color={colors.inkSoft}>{children}</T>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 44 },
  amount: { fontFamily: F.display, fontSize: 36, paddingVertical: 8 },
  input: { height: 46, borderRadius: 14, paddingHorizontal: 14, fontFamily: F.body, fontSize: 15 },
  note: { minHeight: 90, paddingTop: 12, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  save: { height: 54, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
});
