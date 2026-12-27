import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { SlideInLeft, SlideInRight, SlideOutLeft, SlideOutRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/motion';
import { AccountIcon, AmountStep, DayPicker, Field, FormTop, formStyles as styles, PickStep, PickTile, PrimaryButton, SavedScreen, SummaryCard } from '@/components/tx-form';
import { CategoryIcon, Chip, PressScale, T } from '@/components/ui';
import { categoryOf, expenseCategories, incomeCategories, type CategoryId, type TxType } from '@/lib/categories';
import { expenseSaved, incomeSaved } from '@/lib/copy';
import { money } from '@/lib/format';
import { accountBalance, addDays, between, byCategory, startOfDay, startOfMonth, type Account, type Method, type RecurringFrequency, type Tx } from '@/lib/stats';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

const STEPS = ['Amount', 'Category', 'Details'] as const;
const TRANSFER_STEPS = ['Amount', 'From', 'To', 'Details'] as const;
const REPEATS: { key: RecurringFrequency | null; label: string }[] = [
  { key: null, label: 'Never' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

/**
 * Expense, income and transfer share one flow: amount, then what it was (a category, or the two
 * accounts), then details. Switching type on the first step keeps the amount and stays on screen.
 */
export default function AddTransaction({ initialType }: { initialType?: TxType }) {
  const { colors } = useAppTheme();
  const { add, addRecurring, txs, accounts } = useStore();
  const params = useLocalSearchParams<{ type?: string; from?: string }>();
  const startType: TxType = initialType ?? (params.type === 'income' || params.type === 'transfer' ? params.type : 'expense');

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [type, setType] = useState<TxType>(startType);
  const [amount, setAmount] = useState('0');
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [title, setTitle] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);
  const [method, setMethod] = useState<Method>(type === 'income' ? 'bank' : 'card');
  /** Until one is picked, the account last used for this type, as in the AI chat. */
  const [pickedAccount, setAccountId] = useState<string | null>(null);
  const accountId = pickedAccount ?? txs.find((t) => t.type === type && accounts.some((a) => a.id === t.accountId))?.accountId
    ?? (type === 'income' ? 'account-bank' : 'account-card');
  const selectedAccount = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const [note, setNote] = useState('');
  const [repeat, setRepeat] = useState<RecurringFrequency | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // Transfer accounts. Until picked, From defaults to a bank account (or the one passed in).
  const [pickedFrom, setFrom] = useState(params.from ?? '');
  const [toId, setTo] = useState('');
  const fromId = pickedFrom || accounts.find((a) => a.type === 'bank')?.id || accounts[0]?.id || '';
  const fromAcc = accounts.find((a) => a.id === fromId);
  const toAcc = accounts.find((a) => a.id === toId && a.id !== fromId);
  const transfer = type === 'transfer';
  const steps = transfer ? TRANSFER_STEPS : STEPS;

  const value = parseFloat(amount) || 0;
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
  };

  const switchType = (t: TxType) => {
    setType(t);
    setCategory(null);
    setMethod(t === 'income' ? 'bank' : 'card');
    setAccountId(null);
  };

  const savedOnce = useRef(false);
  const saveTransfer = () => {
    if (!value || !fromAcc || !toAcc || savedOnce.current) return;
    savedOnce.current = true;
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    add({
      title: `${fromAcc.name} → ${toAcc.name}`,
      amount: Math.round(value * 100) / 100,
      category: 'transfer',
      type: 'transfer',
      date: d.toISOString(),
      method: fromAcc.type === 'cash' ? 'cash' : fromAcc.type === 'card' ? 'card' : 'bank',
      accountId: fromAcc.id,
      toAccountId: toAcc.id,
      note: note.trim() || undefined,
    });
    setSaved(`${fromAcc.name} → ${toAcc.name}`);
    closeTimer.current = setTimeout(() => router.back(), 1400);
  };

  const save = () => {
    // A quick double tap would otherwise record the same spend twice.
    if (!value || !category || savedOnce.current) return;
    savedOnce.current = true;
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const finalTitle = title.trim() || categoryOf(category).label;
    const tx = {
      title: finalTitle,
      amount: Math.round(value * 100) / 100,
      category,
      type,
      date: d.toISOString(),
      method: selectedAccount?.type === 'cash' ? 'cash' : selectedAccount?.type === 'card' ? 'card' : selectedAccount ? 'bank' : method,
      accountId: selectedAccount?.id ?? accountId,
      note: note.trim() || undefined,
    } satisfies Omit<Tx, 'id'>;
    const id = add(tx);
    if (repeat) addRecurring({ ...tx, id }, repeat).catch((e) => console.warn('Could not schedule repeat', e));
    setSaved(finalTitle);
    closeTimer.current = setTimeout(() => router.back(), 1400);
  };

  const monthSpend = byCategory(between(txs, startOfMonth(new Date()), addDays(startOfDay(new Date()), 1)), type);

  if (saved && transfer) {
    return <SavedScreen icon="swap-horizontal" tint={colors.ink} onTint={colors.bg} value={value} title={saved} lines={['Moved, safe and sound']} />;
  }

  if (saved && category) {
    const income = type === 'income';
    return (
      <SavedScreen
        icon="checkmark"
        tint={income ? colors.pos : colors.ink}
        onTint={income ? '#fff' : colors.bg}
        value={value}
        prefix={income ? '+' : '−'}
        title={saved}
        lines={[
          `${income ? incomeSaved(saved + value) : expenseSaved(saved + value)}${saved !== categoryOf(category).label ? ` · ${categoryOf(category).label}` : ''}`,
          ...(repeat ? [`Repeats ${repeat}`] : []),
        ]}
      />
    );
  }

  const enter = dir > 0 ? SlideInRight.duration(200) : SlideInLeft.duration(200);
  const exit = dir > 0 ? SlideOutLeft.duration(160) : SlideOutRight.duration(160);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <Backdrop />
      <FormTop step={step} steps={steps} onBack={() => (step === 0 ? router.back() : go(step - 1))} />

      <View style={styles.stage}>
        {step === 0 ? (
          <Animated.View key="amount" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <AmountStep type={type} onType={switchType} amount={amount} setAmount={setAmount} onNext={() => go(1)} />
          </Animated.View>
        ) : transfer && step === 1 ? (
          <Animated.View key="from" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <PickStep title="From which account?">
              {accounts.map((a) => (
                <PickTile
                  key={a.id}
                  icon={<AccountIcon type={a.type} />}
                  title={a.name}
                  detail={money(accountBalance(a, txs), { cents: false })}
                  on={fromId === a.id}
                  onPress={() => {
                    setFrom(a.id);
                    if (toId === a.id) setTo('');
                    setTimeout(() => go(2), 140);
                  }}
                />
              ))}
              <AddAccountTile />
            </PickStep>
          </Animated.View>
        ) : transfer && step === 2 ? (
          <Animated.View key="to" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <PickStep title="To which account?">
              {accounts
                .filter((a) => a.id !== fromId)
                .map((a) => (
                  <PickTile
                    key={a.id}
                    icon={<AccountIcon type={a.type} />}
                    title={a.name}
                    detail={money(accountBalance(a, txs), { cents: false })}
                    on={toAcc?.id === a.id}
                    onPress={() => {
                      setTo(a.id);
                      setTimeout(() => go(3), 140);
                    }}
                  />
                ))}
              <AddAccountTile />
            </PickStep>
          </Animated.View>
        ) : transfer ? (
          <Animated.View key="transfer-details" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <TransferDetails
              value={value}
              from={fromAcc?.name ?? ''}
              to={toAcc?.name ?? ''}
              daysAgo={daysAgo}
              setDaysAgo={setDaysAgo}
              note={note}
              setNote={setNote}
              onEditAmount={() => go(0)}
              onEditAccounts={() => go(1)}
              onSave={saveTransfer}
              ready={!!fromAcc && !!toAcc}
            />
          </Animated.View>
        ) : step === 1 ? (
          <Animated.View key="category" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <PickStep title={type === 'income' ? 'Where is it from?' : 'What was it for?'}>
              {(type === 'income' ? incomeCategories() : expenseCategories()).map((c) => (
                <PickTile
                  key={c.id}
                  icon={<CategoryIcon id={c.id} size={46} />}
                  title={c.label}
                  detail={`${money(monthSpend[c.id] ?? 0, { cents: false })} this month`}
                  on={category === c.id}
                  onPress={() => {
                    setCategory(c.id);
                    setTimeout(() => go(2), 140);
                  }}
                />
              ))}
            </PickStep>
          </Animated.View>
        ) : (
          <Animated.View key="details" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <DetailsStep
              type={type}
              value={value}
              category={category ?? (type === 'income' ? incomeCategories() : expenseCategories())[0].id}
              title={title}
              setTitle={setTitle}
              daysAgo={daysAgo}
              setDaysAgo={setDaysAgo}
              method={method}
              setMethod={setMethod}
              accounts={accounts}
              accountId={selectedAccount?.id ?? accountId}
              setAccountId={(id) => {
                setAccountId(id);
                const selected = accounts.find((a) => a.id === id);
                setMethod(selected?.type === 'cash' ? 'cash' : selected?.type === 'card' ? 'card' : 'bank');
              }}
              note={note}
              setNote={setNote}
              repeat={repeat}
              setRepeat={setRepeat}
              onEditAmount={() => go(0)}
              onEditCategory={() => go(1)}
              onSave={save}
            />
          </Animated.View>
        )}
      </View>
    </SafeAreaView>
  );
}

function AddAccountTile() {
  const { colors } = useAppTheme();
  return (
    <PickTile
      icon={
        <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="add" size={22} color={colors.inkSoft} />
        </View>
      }
      title="New account"
      on={false}
      onPress={() => router.push('/accounts')}
    />
  );
}

function TransferDetails(props: {
  value: number;
  from: string;
  to: string;
  daysAgo: number;
  setDaysAgo: (n: number) => void;
  note: string;
  setNote: (s: string) => void;
  onEditAmount: () => void;
  onEditAccounts: () => void;
  onSave: () => void;
  ready: boolean;
}) {
  const { colors } = useAppTheme();
  const inputWeb = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
      <ScrollView contentContainerStyle={[styles.pad, { gap: 18 }]} keyboardShouldPersistTaps="handled">
        <SummaryCard
          icon={<AccountIcon type="transfer" />}
          label={`${props.from} → ${props.to}`}
          value={props.value}
          color={colors.ink}
          onEditLabel={props.onEditAccounts}
          onEditAmount={props.onEditAmount}
        />
        <Field label="Date">
          <DayPicker daysAgo={props.daysAgo} onChange={props.setDaysAgo} />
        </Field>
        <Field label="Note (optional)">
          <View style={[styles.input, styles.noteBox, { backgroundColor: colors.surface }]}>
            <TextInput
              value={props.note}
              onChangeText={props.setNote}
              placeholder="Anything worth remembering?"
              placeholderTextColor={colors.inkFaint}
              multiline
              style={[styles.inputText, { color: colors.ink, minHeight: 64, textAlignVertical: 'top' }, inputWeb]}
            />
          </View>
        </Field>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton label="Save transfer" icon="checkmark" disabled={!props.ready} onPress={props.onSave} />
      </View>
    </KeyboardAvoidingView>
  );
}

function DetailsStep(props: {
  type: TxType;
  value: number;
  category: CategoryId;
  title: string;
  setTitle: (s: string) => void;
  daysAgo: number;
  setDaysAgo: (n: number) => void;
  method: Method;
  setMethod: (m: Method) => void;
  accounts: Account[];
  accountId: string;
  setAccountId: (id: string) => void;
  note: string;
  setNote: (s: string) => void;
  repeat: RecurringFrequency | null;
  setRepeat: (f: RecurringFrequency | null) => void;
  onEditAmount: () => void;
  onEditCategory: () => void;
  onSave: () => void;
}) {
  const { colors } = useAppTheme();
  const { type, value, category } = props;
  const inputWeb = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
      <ScrollView contentContainerStyle={[styles.pad, { gap: 18 }]} keyboardShouldPersistTaps="handled">
        <SummaryCard
          icon={<CategoryIcon id={category} size={46} dir={type} />}
          label={`${type === 'income' ? 'Income' : 'Expense'} · ${categoryOf(category).label}`}
          value={value}
          color={type === 'income' ? colors.pos : colors.ink}
          onEditLabel={props.onEditCategory}
          onEditAmount={props.onEditAmount}
        />

        <Field label="Title">
          <View style={[styles.input, { backgroundColor: colors.surface }]}>
            <TextInput
              value={props.title}
              onChangeText={props.setTitle}
              placeholder={categoryOf(category).label}
              placeholderTextColor={colors.inkFaint}
              style={[styles.inputText, { color: colors.ink }, inputWeb]}
            />
          </View>
        </Field>

        <Field label="Date">
          <DayPicker daysAgo={props.daysAgo} onChange={props.setDaysAgo} />
        </Field>

        <Field label={type === 'income' ? 'Received into' : 'Paid from'}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {props.accounts.map((account) => (
              <Chip key={account.id} label={account.name} on={props.accountId === account.id} onPress={() => props.setAccountId(account.id)} />
            ))}
            <PressScale onPress={() => router.push('/accounts')} style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: colors.line }}>
              <T variant="label" color={colors.inkSoft}>+ Account</T>
            </PressScale>
          </View>
        </Field>

        <Field label="Repeats">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {REPEATS.map((r) => (
              <Chip key={r.label} label={r.label} on={props.repeat === r.key} onPress={() => props.setRepeat(r.key)} />
            ))}
          </View>
        </Field>

        <Field label="Note (optional)">
          <View style={[styles.input, styles.noteBox, { backgroundColor: colors.surface }]}>
            <TextInput
              value={props.note}
              onChangeText={props.setNote}
              placeholder="Anything worth remembering?"
              placeholderTextColor={colors.inkFaint}
              multiline
              style={[styles.inputText, { color: colors.ink, minHeight: 64, textAlignVertical: 'top' }, inputWeb]}
            />
          </View>
        </Field>
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton label={`Save ${type}`} icon="checkmark" onPress={props.onSave} />
      </View>
    </KeyboardAvoidingView>
  );
}

