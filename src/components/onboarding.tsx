import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ExpenseCategoryId, IconName } from '@/lib/categories';
import { SEED_BUDGETS } from '@/state/seed';
import { useAppTheme } from '@/theme/theme';
import { Backdrop } from './motion';
import { IconButton, PressScale, T } from './ui';

export const ONBOARDING_STEPS = 5;

/** The suggested monthly total: the default category budgets added up. */
export const DEFAULT_BUDGET_TOTAL = Object.values(SEED_BUDGETS).reduce((a, b) => a + b, 0);

/**
 * Splits a monthly total across categories in the same proportions as the defaults, rounded to
 * tidy numbers. Whatever rounding leaves over goes to the largest category, so the parts add up.
 */
export function splitBudget(total: number): Record<ExpenseCategoryId, number> {
  const unit = total >= 5000 ? 50 : 1;
  const ids = Object.keys(SEED_BUDGETS) as ExpenseCategoryId[];
  const out = {} as Record<ExpenseCategoryId, number>;
  let used = 0;
  for (const id of ids) {
    out[id] = Math.round(((SEED_BUDGETS[id] / DEFAULT_BUDGET_TOTAL) * total) / unit) * unit;
    used += out[id];
  }
  const largest = ids.reduce((a, b) => (SEED_BUDGETS[a] >= SEED_BUDGETS[b] ? a : b));
  out[largest] = Math.max(0, out[largest] + total - used);
  return out;
}

// The budget total is the one choice held until the end, because it is saved together with the
// data choice. Name and currency are saved as soon as each step is confirmed.
type Draft = { budget: number; setBudget: (n: number) => void };
const DraftCtx = createContext<Draft | null>(null);

export function OnboardingDraft({ children }: { children: ReactNode }) {
  const [budget, setBudget] = useState(DEFAULT_BUDGET_TOTAL);
  return <DraftCtx.Provider value={{ budget, setBudget }}>{children}</DraftCtx.Provider>;
}

export function useDraft() {
  const v = useContext(DraftCtx);
  if (!v) throw new Error('useDraft must be used inside OnboardingDraft');
  return v;
}

/** Shared chrome for each onboarding step: back button, progress, heading, body, bottom button. */
export function StepFrame({
  step,
  title,
  children,
  footer,
  scroll = true,
}: {
  step: number;
  title: string;
  children?: ReactNode;
  footer: ReactNode;
  scroll?: boolean;
}) {
  const { colors } = useAppTheme();
  const body = (
    <>
      <T variant="display" style={{ fontSize: 32, lineHeight: 38 }}>
        {title}
      </T>
      <View style={{ gap: 12, flex: scroll ? undefined : 1 }}>{children}</View>
    </>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          {step > 1 ? <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} /> : <View style={{ width: 42 }} />}
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`Step ${step} of ${ONBOARDING_STEPS}`}
            style={styles.progress}>
            {Array.from({ length: ONBOARDING_STEPS }, (_, i) => (
              <View key={i} style={[styles.seg, { backgroundColor: i < step ? colors.ink : colors.line }]} />
            ))}
          </View>
          <View style={{ width: 42 }} />
        </View>

        {scroll ? (
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {body}
          </ScrollView>
        ) : (
          <View style={[styles.body, { flex: 1 }]}>{body}</View>
        )}

        <View style={styles.footer}>{footer}</View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function NextButton({
  label = 'Continue',
  icon = 'arrow-forward',
  onPress,
  disabled,
}: {
  label?: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <PressScale
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      scaleTo={0.97}
      style={[styles.next, { backgroundColor: disabled ? colors.line : colors.ink }]}>
      <T variant="bodyStrong" color={disabled ? colors.inkFaint : colors.bg}>
        {label}
      </T>
      <Ionicons name={icon} size={19} color={disabled ? colors.inkFaint : colors.bg} />
    </PressScale>
  );
}

/** A large selectable card, used for the data choice. */
export function OptionCard({
  icon,
  title,
  detail,
  on,
  onPress,
}: {
  icon: IconName;
  title: string;
  detail?: string;
  on: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      scaleTo={0.98}
      style={[styles.option, { backgroundColor: colors.surface, borderColor: on ? colors.ink : 'transparent' }]}>
      <View style={[styles.optionIcon, { backgroundColor: on ? colors.ink : colors.surfaceAlt }]}>
        <Ionicons name={icon} size={22} color={on ? colors.bg : colors.ink} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyStrong">{title}</T>
        {detail ? (
          <T variant="caption" color={colors.neg}>
            {detail}
          </T>
        ) : null}
      </View>
      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? colors.ink : colors.inkFaint} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 6, height: 54 },
  progress: { flex: 1, flexDirection: 'row', gap: 6, marginHorizontal: 18, maxWidth: 260 },
  seg: { flex: 1, height: 5, borderRadius: 3 },
  body: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 24, gap: 26, width: '100%', maxWidth: 560, alignSelf: 'center' },
  footer: { paddingHorizontal: 22, paddingBottom: 12, paddingTop: 8, width: '100%', maxWidth: 560, alignSelf: 'center' },
  next: { height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, borderWidth: 2 },
  optionIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
