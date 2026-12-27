import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DIR_ICON, IconButton, Money, PressScale, Segmented, T, tap } from '@/components/ui';
import type { IconName, TxType } from '@/lib/categories';
import { currencyDecimals, currencySymbol, weekdayShort } from '@/lib/format';
import { addDays, startOfDay } from '@/lib/stats';
import { F, useAppTheme } from '@/theme/theme';

/**
 * The pieces every money-entry flow shares (expense, income, transfer), so the three read as one
 * form: the same top bar, keypad, fields, button and success screen.
 */

type SegmentedOption<K extends string> = { key: K; label: string; icon?: IconName; iconRotate?: string };

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const;

/** Close (first step) or back, then one bar segment per step. */
export function FormTop({ step, steps, onBack }: { step: number; steps: readonly string[]; onBack: () => void }) {
  return (
    <View style={styles.top}>
      <IconButton icon={step === 0 ? 'close' : 'chevron-back'} label={step === 0 ? 'Close' : 'Back'} onPress={onBack} />
      <View style={styles.progress} accessible accessibilityLabel={`Step ${step + 1} of ${steps.length}, ${steps[step]}`}>
        {steps.map((s, i) => (
          <ProgressSeg key={s} on={i <= step} />
        ))}
      </View>
    </View>
  );
}

function ProgressSeg({ on }: { on: boolean }) {
  const { colors } = useAppTheme();
  const w = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    w.set(withTiming(on ? 1 : 0, { duration: 220 }));
  }, [on, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  return (
    <View style={[styles.seg, { backgroundColor: colors.line }]}>
      <Animated.View style={[styles.segFill, { backgroundColor: colors.ink }, fill]} />
    </View>
  );
}

const PROMPT: Record<TxType, string> = {
  expense: 'How much did you spend?',
  income: 'How much came in?',
  transfer: 'How much are you moving?',
};

/** Expense / Income / Transfer switch, the amount, and the keypad. */
export function AmountStep({
  type,
  onType,
  amount,
  setAmount,
  extra,
  onNext,
}: {
  type: TxType;
  onType: (t: TxType) => void;
  amount: string;
  setAmount: (fn: (a: string) => string) => void;
  extra?: ReactNode;
  onNext: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <AmountPad
      options={[
        { key: 'expense', label: 'Expense', icon: DIR_ICON.expense.icon, iconRotate: DIR_ICON.expense.rotate },
        { key: 'income', label: 'Income', icon: DIR_ICON.income.icon, iconRotate: DIR_ICON.income.rotate },
        { key: 'transfer', label: 'Transfer', icon: DIR_ICON.transfer.icon },
      ]}
      mode={type}
      onMode={onType}
      prompt={PROMPT[type]}
      tint={type === 'income' ? colors.pos : colors.ink}
      amount={amount}
      setAmount={setAmount}
      action="Continue"
      actionIcon="arrow-forward"
      extra={extra}
      onNext={onNext}
    />
  );
}

/**
 * A mode switch, a prompt, the big amount and the keypad, with one button at the bottom. Every
 * screen that asks for an amount uses it, so they all type and look the same.
 */
export function AmountPad<K extends string>({
  options,
  mode,
  onMode,
  prompt,
  tint,
  note,
  amount,
  setAmount,
  action,
  actionIcon,
  blocked,
  extra,
  onNext,
}: {
  /** The switch above the amount; left out when there's only one kind of entry. */
  options?: SegmentedOption<K>[];
  mode?: K;
  onMode?: (m: K) => void;
  prompt: string;
  /** Colour of the amount once it's above zero. */
  tint: string;
  /** Short line under the amount; shown in red when `blocked`. */
  note?: string;
  amount: string;
  setAmount: (fn: (a: string) => string) => void;
  action: string;
  actionIcon: 'arrow-forward' | 'checkmark';
  /** Keeps the button off even with an amount typed, e.g. withdrawing more than there is. */
  blocked?: boolean;
  /** Sits between the amount and the keypad. */
  extra?: ReactNode;
  onNext: () => void;
}) {
  const { colors } = useAppTheme();
  const value = parseFloat(amount) || 0;
  const [whole, cents] = amount.split('.');

  const press = (k: (typeof KEYS)[number]) => {
    tap();
    setAmount((a) => {
      if (k === 'del') return a.length <= 1 ? '0' : a.slice(0, -1);
      if (k === '.') return a.includes('.') || currencyDecimals() === 0 ? a : `${a}.`;
      if (a.includes('.') && a.split('.')[1].length >= currencyDecimals()) return a;
      if (a.replace('.', '').length >= 8) return a;
      return a === '0' ? k : a + k;
    });
  };

  return (
    <View style={styles.fill}>
      {options && mode !== undefined && onMode ? (
        <View style={styles.pad}>
          <Segmented options={options} value={mode} onChange={onMode} />
        </View>
      ) : null}

      <View style={[styles.fill, styles.center, { paddingHorizontal: 18 }]}>
        <T variant="label" color={colors.inkSoft}>
          {prompt}
        </T>
        <T
          style={{ fontFamily: F.displayX, fontSize: 68, letterSpacing: -2, lineHeight: 78 }}
          color={value ? (blocked ? colors.neg : tint) : colors.inkFaint}
          numberOfLines={1}
          adjustsFontSizeToFit>
          {currencySymbol()}
          {Number(whole).toLocaleString('en-US')}
          {cents !== undefined ? (
            <T style={{ fontFamily: F.displayX, fontSize: 68 }} color={colors.inkFaint}>
              .{cents}
            </T>
          ) : null}
        </T>
        {note ? (
          <T variant="caption" color={blocked && value ? colors.neg : colors.inkSoft} style={{ textAlign: 'center' }}>
            {note}
          </T>
        ) : null}
      </View>

      {extra}

      <View style={styles.keypad}>
        {KEYS.map((k) => (
          <Pressable
            key={k}
            accessibilityLabel={k === 'del' ? 'Delete digit' : k}
            onPress={() => press(k)}
            style={({ pressed }) => [styles.key, { backgroundColor: pressed ? colors.surface : 'transparent' }]}>
            {k === 'del' ? <Ionicons name="backspace-outline" size={24} color={colors.ink} /> : <T style={{ fontFamily: F.display, fontSize: 26 }}>{k}</T>}
          </Pressable>
        ))}
      </View>

      <View style={styles.footer}>
        <PrimaryButton label={action} icon={actionIcon} disabled={!value || blocked} onPress={onNext} />
      </View>
    </View>
  );
}

/** A large tappable tile in a two-column grid: categories, accounts. */
export function PickTile({
  icon,
  title,
  detail,
  on,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  detail?: string;
  on: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.gridCell}>
      <PressScale onPress={onPress} style={[styles.tile, { backgroundColor: colors.surface, borderColor: on ? colors.ink : 'transparent' }]}>
        {icon}
        <View style={{ gap: 2 }}>
          <T variant="bodyStrong" numberOfLines={1}>
            {title}
          </T>
          {detail ? (
            <T variant="caption" color={colors.inkSoft} numberOfLines={1}>
              {detail}
            </T>
          ) : null}
        </View>
        {on ? (
          <View style={[styles.check, { backgroundColor: colors.ink }]}>
            <Ionicons name="checkmark" size={13} color={colors.bg} />
          </View>
        ) : null}
      </PressScale>
    </View>
  );
}

const ACCOUNT_ICON: Record<string, IconName> = {
  cash: 'cash-outline',
  bank: 'business-outline',
  card: 'card-outline',
  mobile_wallet: 'phone-portrait-outline',
  transfer: 'swap-horizontal',
};

/** Round icon for an account type, sized like a category icon. */
export function AccountIcon({ type, size = 46 }: { type: string; size?: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={ACCOUNT_ICON[type] ?? 'wallet-outline'} size={size * 0.46} color={colors.ink} />
    </View>
  );
}

/** Title over a scrolling two-column grid of tiles. */
export function PickStep({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <T variant="title">{title}</T>
      <View style={styles.grid}>{children}</View>
    </ScrollView>
  );
}

/** The amount and what it is, at the top of the details step. Each part is tappable to go back and change it. */
export function SummaryCard({
  icon,
  label,
  value,
  color,
  onEditLabel,
  onEditAmount,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  color: string;
  onEditLabel: () => void;
  onEditAmount: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.summary, { backgroundColor: colors.surface }]}>
      {icon}
      <View style={{ flex: 1 }}>
        <Pressable onPress={onEditLabel} hitSlop={6}>
          <T variant="caption" color={colors.inkSoft} numberOfLines={1}>
            {label} ✎
          </T>
        </Pressable>
        <Pressable onPress={onEditAmount} hitSlop={6}>
          <Money value={value} size={28} color={color} />
        </Pressable>
      </View>
    </View>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ gap: 8 }}>
      <T variant="label" color={colors.inkSoft}>
        {label}
      </T>
      {children}
    </View>
  );
}

/** Today and the seven days before it. */
export function DayPicker({ daysAgo, onChange }: { daysAgo: number; onChange: (n: number) => void }) {
  const { colors } = useAppTheme();
  const today = startOfDay(new Date());
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {Array.from({ length: 8 }, (_, i) => {
        const d = addDays(today, -i);
        const on = daysAgo === i;
        return (
          <PressScale key={i} onPress={() => onChange(i)} style={[styles.day, { backgroundColor: on ? colors.ink : colors.surface }]}>
            <T variant="caption" color={on ? colors.bg : colors.inkSoft}>
              {i === 0 ? 'Today' : weekdayShort(d)}
            </T>
            <T variant="h2" color={on ? colors.bg : colors.ink}>
              {d.getDate()}
            </T>
          </PressScale>
        );
      })}
    </ScrollView>
  );
}

export function PrimaryButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: 'arrow-forward' | 'checkmark';
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <PressScale
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      scaleTo={0.97}
      style={[styles.primary, { backgroundColor: disabled ? colors.line : colors.ink }]}>
      <T variant="bodyStrong" color={disabled ? colors.inkFaint : colors.bg}>
        {label}
      </T>
      <Ionicons name={icon} size={19} color={disabled ? colors.inkFaint : colors.bg} />
    </PressScale>
  );
}

/** The confirmation after saving: a badge, the amount, what it was, one useful fact, and what to do next. */
export function SavedScreen({
  icon,
  tint,
  onTint,
  value,
  prefix,
  title,
  lines,
  highlight,
  actions,
  onDone = () => router.back(),
}: {
  icon: IconName;
  tint: string;
  onTint: string;
  value: number;
  prefix?: string;
  title: string;
  lines: string[];
  highlight?: string | null;
  /** Smaller choices above Done, such as Undo. */
  actions?: { label: string; icon: IconName; onPress: () => void }[];
  onDone?: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]}>
      <View style={[styles.fill, styles.center, { paddingHorizontal: 24 }]}>
        <Animated.View entering={ZoomIn.duration(220).easing(Easing.out(Easing.cubic))} style={[styles.doneBadge, { backgroundColor: tint }]}>
          <Ionicons name={icon} size={40} color={onTint} />
        </Animated.View>
        <Animated.View entering={FadeIn.delay(120).duration(200)} style={{ alignItems: 'center', gap: 4, marginTop: 18 }}>
          <Money value={value} size={40} prefix={prefix} color={tint === colors.pos ? colors.pos : colors.ink} />
          <T variant="bodyStrong" numberOfLines={2} style={{ textAlign: 'center' }}>
            {title}
          </T>
          {lines.map((l) => (
            <T key={l} variant="caption" color={colors.inkSoft}>
              {l}
            </T>
          ))}
          {highlight ? (
            <View style={[styles.highlight, { backgroundColor: colors.surface }]}>
              <T variant="bodyStrong" style={{ textAlign: 'center' }}>{highlight}</T>
            </View>
          ) : null}
        </Animated.View>
      </View>
      <View style={[styles.footer, { gap: 10 }]}>
        {actions?.length ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {actions.map((a) => (
              <PressScale key={a.label} onPress={a.onPress} accessibilityRole="button" containerStyle={{ flex: 1 }} style={[styles.primary, { backgroundColor: colors.surface }]}>
                <Ionicons name={a.icon} size={18} color={colors.ink} />
                <T variant="bodyStrong">{a.label}</T>
              </PressScale>
            ))}
          </View>
        ) : null}
        <PrimaryButton label="Done" icon="checkmark" onPress={onDone} />
      </View>
    </SafeAreaView>
  );
}

export const formStyles = StyleSheet.create({
  fill: { flex: 1 },
  stage: { flex: 1, overflow: 'hidden' },
  pad: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16 },
  footer: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  input: { borderRadius: 18, paddingHorizontal: 16 },
  noteBox: { paddingVertical: 10 },
  inputText: { fontFamily: F.body, fontSize: 15, minHeight: 50 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

const styles = StyleSheet.create({
  ...formStyles,
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  progress: { flex: 1, flexDirection: 'row', gap: 6 },
  seg: { flex: 1, height: 5, borderRadius: 3, overflow: 'hidden' },
  segFill: { height: 5, borderRadius: 3 },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 18 },
  key: { width: '33.33%', height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  primary: { height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  gridCell: { flexBasis: '45%', flexGrow: 1 },
  tile: { borderRadius: 22, padding: 16, gap: 14, borderWidth: 2, minHeight: 132 },
  check: { position: 'absolute', top: 12, right: 12, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22 },
  day: { width: 58, height: 66, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 2 },
  highlight: { marginTop: 14, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 18 },
  doneBadge: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
});
