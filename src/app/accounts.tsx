import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Toast } from '@/components/celebrate';
import { ConfirmSheet } from '@/components/confirm';
import { Backdrop } from '@/components/motion';
import { Card, Chip, IconButton, Money, PressScale, T } from '@/components/ui';
import { accountBalance, type Account, type AccountType } from '@/lib/stats';
import { money } from '@/lib/format';
import { useStore } from '@/state/store';
import { F, useAppTheme } from '@/theme/theme';

const TYPES: { key: AccountType; label: string }[] = [
  { key: 'cash', label: 'Cash' },
  { key: 'bank', label: 'Bank' },
  { key: 'card', label: 'Card' },
  { key: 'mobile_wallet', label: 'Mobile wallet' },
  { key: 'other', label: 'Other' },
];

export default function AccountsScreen() {
  const { colors } = useAppTheme();
  const { accounts, txs, recurringRules, addAccount, updateAccount, deleteAccount } = useStore();
  const [toast, setToast] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Account | null>(null);
  const flash = (text: string) => {
    setToast(text);
    setTimeout(() => setToast((t) => (t === text ? null : t)), 2000);
  };
  const usage = (id: string) =>
    txs.filter((t) => t.accountId === id || t.toAccountId === id).length +
    recurringRules.filter((r) => r.active && r.accountId === id).length;
  const [editing, setEditing] = useState<Account | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('cash');
  const [opening, setOpening] = useState('0');
  const [error, setError] = useState('');

  const total = useMemo(() => accounts.reduce((sum, a) => sum + accountBalance(a, txs), 0), [accounts, txs]);

  const startEdit = (account?: Account) => {
    setFormOpen(true);
    setEditing(account ?? null);
    setName(account?.name ?? '');
    setType(account?.type ?? 'cash');
    setOpening(String(account?.openingBalance ?? 0));
    setError('');
  };

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    const cleanName = name.trim();
    const balance = Number(opening);
    if (!cleanName) return setError('Enter an account name.');
    if (!Number.isFinite(balance)) return setError('Enter a valid opening balance.');
    setSaving(true);
    try {
      if (editing) await updateAccount(editing.id, { name: cleanName, type, openingBalance: balance });
      else await addAccount({ name: cleanName, type, openingBalance: balance });
      setFormOpen(false);
      setEditing(null);
      setName('');
      setOpening('0');
      flash(editing ? `${cleanName} saved` : `${cleanName} added`);
    } catch {
      setError('Could not save this account. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top']}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Accounts & wallets</T>
        <IconButton icon="add" label="Add account" onPress={() => startEdit()} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 6 }}>
          <T variant="caption" color={colors.inkSoft}>Total across all accounts</T>
          <Money value={total} size={36} />
          <T variant="caption" color={colors.inkSoft}>Opening balances + income − expenses</T>
          <PressScale
            onPress={() => router.push('/transfer')}
            accessibilityRole="button"
            style={[styles.move, { backgroundColor: colors.ink }]}>
            <Ionicons name="swap-horizontal" size={17} color={colors.bg} />
            <T variant="label" color={colors.bg}>Move money between accounts</T>
          </PressScale>
        </Card>

        {formOpen ? (
          <Card style={{ marginTop: 16, gap: 12 }}>
            <View style={styles.row}>
              <T variant="h2">{editing ? 'Edit account' : 'New account'}</T>
              <PressScale onPress={() => { setFormOpen(false); setEditing(null); setError(''); }}><Ionicons name="close" size={20} color={colors.inkSoft} /></PressScale>
            </View>
            <FieldLabel>Account name</FieldLabel>
            <TextInput value={name} onChangeText={setName} placeholder="e.g. Salary account" placeholderTextColor={colors.inkFaint} style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }]} />
            <FieldLabel>Account type</FieldLabel>
            <View style={styles.chips}>
              {TYPES.map((t) => <Chip key={t.key} label={t.label} on={type === t.key} onPress={() => setType(t.key)} />)}
            </View>
            <FieldLabel>Opening balance</FieldLabel>
            <TextInput value={opening} onChangeText={setOpening} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.inkFaint} style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }]} />
            {error ? <T variant="caption" color={colors.neg}>{error}</T> : null}
            <PressScale onPress={save} style={[styles.save, { backgroundColor: colors.ink }]}>
              <T variant="bodyStrong" color={colors.bg}>{editing ? 'Save changes' : 'Create account'}</T>
            </PressScale>
            {editing ? (
              usage(editing.id) === 0 ? (
                <PressScale onPress={() => setRemoving(editing)} style={styles.remove}>
                  <T variant="label" color={colors.neg}>Remove this account</T>
                </PressScale>
              ) : (
                <T variant="caption" color={colors.inkFaint} style={{ textAlign: 'center' }}>
                  Used by {usage(editing.id)} transactions or schedules, so it can’t be removed. Rename it instead.
                </T>
              )
            ) : null}
          </Card>
        ) : (
          <PressScale onPress={() => startEdit()} style={[styles.add, { borderColor: colors.line }]}>
            <Ionicons name="add-circle-outline" size={18} color={colors.ink} />
            <T variant="label">Add an account or wallet</T>
          </PressScale>
        )}

        <T variant="h2" style={{ marginTop: 24, marginBottom: 10 }}>Your accounts</T>
        {accounts.map((account) => {
          const balance = accountBalance(account, txs);
          const count = txs.filter((t) => t.accountId === account.id || t.toAccountId === account.id).length;
          return (
            <Card key={account.id} style={{ marginBottom: 10, gap: 10 }}>
              <View style={styles.row}>
                <View style={[styles.accountIcon, { backgroundColor: colors.surfaceAlt }]}>
                  <Ionicons name={account.type === 'cash' ? 'cash-outline' : account.type === 'mobile_wallet' ? 'phone-portrait-outline' : account.type === 'card' ? 'card-outline' : account.type === 'bank' ? 'business-outline' : 'wallet-outline'} size={20} color={colors.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong">{account.name}</T>
                  <T variant="caption" color={colors.inkSoft}>{TYPES.find((t) => t.key === account.type)?.label} · {count} transactions</T>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Money value={balance} size={20} color={balance < 0 ? colors.neg : colors.ink} />
                  <PressScale onPress={() => startEdit(account)}><T variant="caption" color={colors.inkSoft}>Edit</T></PressScale>
                </View>
              </View>
              <View style={[styles.balanceLine, { borderTopColor: colors.line }]}>
                <T variant="caption" color={colors.inkSoft}>Opening balance</T>
                <T variant="caption" color={colors.inkSoft}>{money(account.openingBalance)}</T>
              </View>
            </Card>
          );
        })}
        {accounts.length === 0 ? <T variant="caption" color={colors.inkSoft}>No accounts yet. Where does your money live? Add it above.</T> : null}
      </ScrollView>
      <Toast text={toast} />
      <ConfirmSheet
        visible={removing !== null}
        icon="trash"
        title={`Remove “${removing?.name ?? ''}”?`}
        message="It has no transactions, so nothing else changes."
        consequences={['The account disappears from pickers and totals', 'This can’t be undone']}
        confirmLabel="Remove account"
        onConfirm={async () => {
          const target = removing;
          setRemoving(null);
          setFormOpen(false);
          setEditing(null);
          if (target) await deleteAccount(target.id).then(() => flash(`${target.name} removed`)).catch(() => setError('Could not remove the account.'));
        }}
        onCancel={() => setRemoving(null)}
      />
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
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { height: 46, borderRadius: 14, paddingHorizontal: 14, fontFamily: F.body, fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  move: { marginTop: 10, height: 44, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  remove: { height: 40, alignItems: 'center', justifyContent: 'center' },
  save: { height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  add: { marginTop: 16, height: 52, borderWidth: 1, borderStyle: 'dashed', borderRadius: 18, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  accountIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  balanceLine: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between' },
});