import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ExpenseCategoryId, IconName } from '@/lib/categories';
import type { Tx } from '@/lib/stats';
import { SEED_BUDGETS } from '@/state/seed';
import { useAppTheme } from '@/theme/theme';
import { Backdrop } from './motion';
import { IconButton, PressScale, T } from './ui';

export const ONBOARDING_STEPS = 4;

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

// The first expense and the budget are held until the end and saved together, so stopping halfway
// leaves nothing behind. Name and currency are saved as soon as each step is confirmed.
type Draft = { budget: number; setBudget: (n: number) => void; first: Tx | null; setFirst: (tx: Tx | null) => void };
const DraftCtx = createContext<Draft | null>(null);

export function OnboardingDraft({ children }: { children: ReactNode }) {
  const [budget, setBudget] = useState(0);
  const [first, setFirst] = useState<Tx | null>(null);
  return <DraftCtx.Provider value={{ budget, setBudget, first, setFirst }}>{children}</DraftCtx.Provider>;
}

export function useDraft() {
  const v = useContext(DraftCtx);
  if (!v) throw new Error('useDraft must be used inside OnboardingDraft');
  return v;
}

/** Tally talking the new person through setup. The lines are written ahead: no key, no internet, no waiting. */
function Guide({ says, note }: { says: string; note?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.guide}>
      <Image source={require('../../assets/images/logo.png')} accessible={false} style={styles.face} />
      <Animated.View entering={FadeInDown.duration(260)} style={[styles.bubble, { backgroundColor: colors.surface }]}>
        <T variant="title" accessibilityRole="header">{says}</T>
        {note ? <T variant="body" color={colors.inkSoft}>{note}</T> : null}
      </Animated.View>
    </View>
  );
}

/** Shared chrome for each onboarding step: back button, progress, what Tally says, body, bottom button. */
export function StepFrame({
  step,
  says,
  note,
  children,
  footer,
  scroll = true,
}: {
  step: number;
  says: string;
  note?: string;
  children?: ReactNode;
  footer: ReactNode;
  scroll?: boolean;
}) {
  const { colors } = useAppTheme();
  const body = (
    <>
      <Guide says={says} note={note} />
      <View style={{ gap: 12, flex: scroll ? undefined : 1 }}>{children}</View>
    </>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          <IconButton icon="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/onboarding'))} />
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

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 6, height: 54 },
  progress: { flex: 1, flexDirection: 'row', gap: 6, marginHorizontal: 18, maxWidth: 260 },
  seg: { flex: 1, height: 5, borderRadius: 3 },
  body: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 24, gap: 26, width: '100%', maxWidth: 560, alignSelf: 'center' },
  guide: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  face: { width: 46, height: 46, transform: [{ rotate: '-6deg' }] },
  bubble: { flex: 1, gap: 6, padding: 18, borderRadius: 24, borderBottomLeftRadius: 6 },
  footer: { paddingHorizontal: 22, paddingBottom: 12, paddingTop: 8, width: '100%', maxWidth: 560, alignSelf: 'center' },
  next: { height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
