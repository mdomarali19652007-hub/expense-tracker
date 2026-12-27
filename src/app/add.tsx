import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { SlideInLeft, SlideInRight, SlideOutLeft, SlideOutRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/motion';
import { AccountIcon, AmountStep, DayPicker, Field, FormTop, formStyles as styles, PickStep, PickTile, PrimaryButton, SavedScreen, SummaryCard } from '@/components/tx-form';
import { CategoryIcon, Chip, PressScale, T } from '@/components/ui';
import { methodFor } from '@/lib/ai-entry';
import { categorizeFromRules, parseAutomationRules } from '@/lib/automation-rules';
import { categoryOf, expenseCategories, incomeCategories, type CategoryId, type TxType } from '@/lib/categories';
import { expenseSaved, incomeSaved } from '@/lib/copy';
import { money } from '@/lib/format';
import { dayKey, savedLine, streak, usualExpenses, type Usual } from '@/lib/habits';
import { accountBalance, addDays, between, byCategory, startOfDay, startOfMonth, type Account, type Method, type RecurringFrequency, type Tx } from '@/lib/stats';
import { useSettings } from '@/state/settings';
import { useMonthBudget, useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

const STEPS = ['Amount', 'Category'] as const;
const DETAIL_STEPS = [...STEPS, 'Details'] as const;
const TRANSFER_STEPS = ['Amount', 'From', 'To', 'Details'] as const;
const REPEATS: { key: RecurringFrequency | null; label: string }[] = [
  { key: null, label: 'Never' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

/**
 * Expense, income and transfer share one flow: amount, then what it was (a category, or the two
 * accounts). Picking a category saves at once; details can be added from the saved screen.
 * Switching type on the first step keeps the amount and stays on screen.
 */
export default function AddTransaction({ initialType }: { initialType?: TxType }) {
  const { colors } = useAppTheme();
  const { add, update, remove, addRecurring, txs, accounts, budgets, categories } = useStore();
  const { total: monthTotal } = useMonthBudget(new Date());
  const { aiAutomationRules, noSpendDays } = useSettings();
  const params = useLocalSearchParams<{ type?: string; from?: string; details?: string }>();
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
  // Transfer accounts. Until picked, From defaults to a bank account (or the one passed in).
  const [pickedFrom, setFrom] = useState(params.from ?? '');
  const [toId, setTo] = useState('');
  const fromId = pickedFrom || accounts.find((a) => a.type === 'bank')?.id || accounts[0]?.id || '';
  const fromAcc = accounts.find((a) => a.id === fromId);
  const toAcc = accounts.find((a) => a.id === toId && a.id !== fromId);
  const transfer = type === 'transfer';
  const steps = transfer ? TRANSFER_STEPS : step === 2 ? DETAIL_STEPS : STEPS;

  const value = parseFloat(amount) || 0;
  /** The entry this screen has saved. While `done` is false it is open again for details. */
  const [savedId, setSavedId] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const saved = txs.find((t) => t.id === savedId);
  /** Schedules are made from the details step, so that link asks for it before saving. */
  const detailsFirst = params.details === '1';
  const usuals = type === 'expense' && !savedId && !detailsFirst ? usualExpenses(txs, new Date()) : [];

  const savedOnce = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stayOpen = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);
  // Opened from a notification, there may be nothing to go back to.
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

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

  /** Saves a new entry, or the changes to the one just saved. */
  const store = (tx: Omit<Tx, 'id'>, closeAfter: number) => {
    // A quick double tap would otherwise record the same spend twice.
    if (savedOnce.current) return null;
    savedOnce.current = true;
    let id = savedId;
    if (id) {
      // Automations sort by title, which may only have been typed now.
      const rules = parseAutomationRules(aiAutomationRules);
      update(id, rules.valid && tx.title !== saved?.title ? categorizeFromRules(tx, rules.rules, categories.filter((c) => c.kind === 'expense').map((c) => c.id)) : tx);
    } else id = add(tx);
    setSavedId(id);
    setDone(true);
    closeTimer.current = setTimeout(close, closeAfter);
    return id;
  };

  const when = () => {
    const d = new Date();
    // An entry being changed keeps its own time of day.
    if (saved) {
      const at = new Date(saved.date);
      d.setHours(at.getHours(), at.getMinutes(), at.getSeconds(), at.getMilliseconds());
    }
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString();
  };

  const saveTransfer = () => {
    if (!value || !fromAcc || !toAcc) return;
    store({
      title: `${fromAcc.name} → ${toAcc.name}`,
      amount: Math.round(value * 100) / 100,
      category: 'transfer',
      type: 'transfer',
      date: when(),
      method: methodFor(fromAcc),
      accountId: fromAcc.id,
      toAccountId: toAcc.id,
      note: note.trim() || undefined,
    }, 1400);
  };

  const save = (chosen: CategoryId, quick: boolean) => {
    if (!value) return;
    const tx = {
      title: title.trim() || categoryOf(chosen).label,
      amount: Math.round(value * 100) / 100,
      category: chosen,
      type,
      date: when(),
      method: selectedAccount ? methodFor(selectedAccount) : method,
      accountId: selectedAccount?.id ?? accountId,
      note: note.trim() || undefined,
    } satisfies Omit<Tx, 'id'>;
    const id = store(tx, quick ? 6000 : 1800);
    if (id && repeat) addRecurring({ ...tx, id }, repeat).catch((e) => console.warn('Could not schedule repeat', e));
  };

  const saveUsual = (u: Usual) => {
    const account = accounts.find((a) => a.id === u.accountId) ?? selectedAccount;
    store({ ...u, type: 'expense', date: new Date().toISOString(), accountId: account?.id ?? u.accountId, method: account ? methodFor(account) : u.method }, 6000);
  };

  const undo = () => {
    if (!savedId) return;
    stayOpen();
    remove(savedId);
    savedOnce.current = false;
    setSavedId(null);
    setDone(false);
    // Back to where the tap was, with the amount still typed.
    go(value ? 1 : 0);
  };

  const addDetails = () => {
    if (!saved) return;
    stayOpen();
    savedOnce.current = false;
    setAmount(String(saved.amount));
    setCategory(saved.category);
    setTitle(saved.title === categoryOf(saved.category).label ? '' : saved.title);
    setAccountId(saved.accountId ?? null);
    setDaysAgo(Math.max(0, Math.round((startOfDay(new Date()).getTime() - startOfDay(new Date(saved.date)).getTime()) / 86_400_000)));
    setDone(false);
    go(2);
  };

  const monthSpend = byCategory(between(txs, startOfMonth(new Date()), addDays(startOfDay(new Date()), 1)), type);

  if (done && saved?.type === 'transfer') {
    return <SavedScreen icon="swap-horizontal" tint={colors.ink} onTint={colors.bg} value={saved.amount} title={saved.title} lines={['Moved, safe and sound']} onDone={close} />;
  }

  if (done && saved) {
    const income = saved.type === 'income';
    const label = categoryOf(saved.category).label;
    const now = new Date();
    const firstToday = txs.filter((t) => t.type !== 'transfer' && dayKey(new Date(t.date)) === dayKey(now)).length === 1 && dayKey(new Date(saved.date)) === dayKey(now);
    const days = streak(txs, noSpendDays, now).days;
    const paidFrom = accounts.find((a) => a.id === saved.accountId)?.name;
    return (
      <SavedScreen
        icon="checkmark"
        tint={income ? colors.pos : colors.ink}
        onTint={income ? '#fff' : colors.bg}
        value={saved.amount}
        prefix={income ? '+' : '−'}
        title={saved.title}
        lines={[
          [saved.title === label ? null : label, paidFrom ? `${income ? 'Into' : 'From'} ${paidFrom}` : null].filter(Boolean).join(' · '),
          `${income ? incomeSaved(saved.title + saved.amount) : expenseSaved(saved.title + saved.amount)}${firstToday && days > 1 ? ` That’s ${days} days logged.` : ''}`,
          ...(repeat ? [`Repeats ${repeat}`] : []),
        ].filter(Boolean)}
        highlight={savedLine(saved, txs, { limit: budgets[saved.category] ?? 0, budget: monthTotal, label, now })}
        actions={repeat ? undefined : [
          { label: 'Undo', icon: 'arrow-undo', onPress: undo },
          { label: 'Add details', icon: 'create-outline', onPress: addDetails },
        ]}
        onDone={close}
      />
    );
  }

  // Once saved, leaving details keeps the entry as it was.
  const back = () => {
    if (savedId && step !== 2 && !transfer && category) go(2);
    else if (step === 0 || (savedId && step === 2 && !transfer)) close();
    else go(step - 1);
  };

  const enter = dir > 0 ? SlideInRight.duration(200) : SlideInLeft.duration(200);
  const exit = dir > 0 ? SlideOutLeft.duration(160) : SlideOutRight.duration(160);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <Backdrop />
      <FormTop step={step} steps={steps} onBack={back} />

      <View style={styles.stage}>
        {step === 0 ? (
          <Animated.View key="amount" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <AmountStep type={type} onType={switchType} amount={amount} setAmount={setAmount} onNext={() => go(savedId && category ? 2 : 1)}
              extra={usuals.length ? <Usuals items={usuals} hidden={value > 0} onPick={saveUsual} /> : null}
            />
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
                    if (savedId || detailsFirst) setTimeout(() => go(2), 140);
                    else save(c.id, true);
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
              onSave={() => category && save(category, false)}
            />
          </Animated.View>
        )}
      </View>
    </SafeAreaView>
  );
}

/** Expenses logged often, saved in one tap. Keeps its space while hidden so the amount doesn't jump. */
function Usuals({ items, hidden, onPick }: { items: Usual[]; hidden: boolean; onPick: (u: Usual) => void }) {
  const { colors } = useAppTheme();
  return (
    <View
      pointerEvents={hidden ? 'none' : 'auto'}
      aria-hidden={hidden}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={{ opacity: hidden ? 0 : 1, gap: 8, paddingBottom: 10 }}>
      <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>Your usuals, saved in one tap</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 18, flexGrow: 1, justifyContent: 'center' }}>
        {items.map((u) => (
          <Chip
            key={`${u.title}|${u.category}|${u.amount}`}
            label={`${u.title} ${money(u.amount, { cents: !Number.isInteger(u.amount) })}`}
            color={categoryOf(u.category).color}
            on={false}
            onPress={() => onPick(u)}
          />
        ))}
      </ScrollView>
    </View>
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

