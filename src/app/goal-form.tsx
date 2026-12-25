import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { SlideInLeft, SlideInRight, SlideOutLeft, SlideOutRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/motion';
import { AmountPad, Field, FormTop, formStyles as styles, PrimaryButton, SavedScreen, SummaryCard } from '@/components/tx-form';
import { Chip, PressScale, T } from '@/components/ui';
import { CATEGORY_COLORS, type IconName } from '@/lib/categories';
import { addMonthsClamped } from '@/lib/stats';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

const STEPS = ['Target', 'Details'] as const;

const GOAL_ICONS: IconName[] = [
  'phone-portrait-outline', 'laptop-outline', 'airplane-outline', 'home-outline', 'car-outline', 'school-outline',
  'heart-outline', 'gift-outline', 'bicycle-outline', 'umbrella-outline', 'medkit-outline', 'star-outline',
];
const DEADLINES = [
  { key: 'none', label: 'No date', months: 0 },
  { key: '3', label: '3 months', months: 3 },
  { key: '6', label: '6 months', months: 6 },
  { key: '12', label: '1 year', months: 12 },
] as const;

/** Whole months from now until `iso`, at least 1. */
function monthsUntil(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  return Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth());
}

/**
 * New goal and Edit goal, full screen like adding a transaction: the target on the keypad, then
 * name, icon, colour and date. Opened with `?id=` to edit an existing goal.
 */
export default function GoalForm() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { goals, saveGoal } = useStore();
  const existing = id ? goals.find((g) => g.id === id) : undefined;

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [amount, setAmount] = useState(existing ? String(existing.target) : '0');
  const [name, setName] = useState(existing?.name ?? '');
  const [icon, setIcon] = useState<IconName>((existing?.icon as IconName) ?? GOAL_ICONS[0]);
  const [color, setColor] = useState(existing?.color ?? CATEGORY_COLORS[0]);
  const [deadline, setDeadline] = useState<string | undefined>(existing?.deadline);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const savedOnce = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const value = parseFloat(amount) || 0;
  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
  };

  const save = async () => {
    const clean = name.trim();
    if (!clean || !value || savedOnce.current) return;
    savedOnce.current = true;
    try {
      await saveGoal({ id: existing?.id, name: clean, target: Math.round(value * 100) / 100, icon, color, deadline });
      setSaved(true);
      closeTimer.current = setTimeout(() => router.back(), 1400);
    } catch (e) {
      console.warn('Could not save goal', e);
      savedOnce.current = false;
      setError('The goal couldn’t be saved. Try again.');
    }
  };

  if (saved) {
    return (
      <SavedScreen
        icon={icon}
        tint={color}
        onTint="#151A23"
        value={value}
        title={name.trim()}
        lines={[existing ? 'New target locked in' : 'Goal set. Let’s get it.']}
      />
    );
  }

  const enter = dir > 0 ? SlideInRight.duration(200) : SlideInLeft.duration(200);
  const exit = dir > 0 ? SlideOutLeft.duration(160) : SlideOutRight.duration(160);
  const inputWeb = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <Backdrop />
      <FormTop step={step} steps={STEPS} onBack={() => (step === 0 ? router.back() : go(step - 1))} />

      <View style={styles.stage}>
        {step === 0 ? (
          <Animated.View key="target" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <AmountPad
              prompt={existing ? `New target for ${existing.name}` : 'How much do you need?'}
              tint={colors.ink}
              amount={amount}
              setAmount={setAmount}
              action="Continue"
              actionIcon="arrow-forward"
              onNext={() => go(1)}
            />
          </Animated.View>
        ) : (
          <Animated.View key="details" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
              <ScrollView contentContainerStyle={[styles.pad, { gap: 18 }]} keyboardShouldPersistTaps="handled">
                <SummaryCard
                  icon={
                    <View style={[local.badge, { backgroundColor: color }]}>
                      <Ionicons name={icon} size={22} color="#151A23" />
                    </View>
                  }
                  label="Target"
                  value={value}
                  color={colors.ink}
                  onEditLabel={() => go(0)}
                  onEditAmount={() => go(0)}
                />

                <Field label="Name">
                  <View style={[styles.input, { backgroundColor: colors.surface }]}>
                    <TextInput
                      value={name}
                      onChangeText={(t) => {
                        setName(t);
                        setError('');
                      }}
                      placeholder="New phone"
                      placeholderTextColor={colors.inkFaint}
                      maxLength={30}
                      autoFocus={!existing}
                      style={[styles.inputText, { color: colors.ink }, inputWeb]}
                    />
                  </View>
                </Field>

                <Field label="Icon">
                  <View style={styles.wrap}>
                    {GOAL_ICONS.map((g) => (
                      <PressScale
                        key={g}
                        accessibilityLabel={g.replace('-outline', '')}
                        accessibilityState={{ selected: icon === g }}
                        onPress={() => setIcon(g)}
                        style={[local.iconCell, { backgroundColor: icon === g ? colors.ink : colors.surface }]}>
                        <Ionicons name={g} size={20} color={icon === g ? colors.bg : colors.ink} />
                      </PressScale>
                    ))}
                  </View>
                </Field>

                <Field label="Colour">
                  <View style={styles.wrap}>
                    {CATEGORY_COLORS.slice(0, 8).map((c) => (
                      <PressScale
                        key={c}
                        accessibilityLabel={`Colour ${c}`}
                        accessibilityState={{ selected: color === c }}
                        onPress={() => setColor(c)}
                        style={[local.swatch, { backgroundColor: c, borderColor: color === c ? colors.ink : 'transparent' }]}>
                        {null}
                      </PressScale>
                    ))}
                  </View>
                </Field>

                <Field label="Reach it in">
                  <View style={styles.wrap}>
                    {DEADLINES.map((d) => {
                      const on = d.months === 0 ? !deadline : !!deadline && monthsUntil(deadline) === d.months;
                      return (
                        <Chip
                          key={d.key}
                          label={d.label}
                          on={on}
                          onPress={() => setDeadline(d.months ? addMonthsClamped(new Date(), d.months).toISOString() : undefined)}
                        />
                      );
                    })}
                  </View>
                </Field>

                {error ? (
                  <T variant="caption" color={colors.neg}>
                    {error}
                  </T>
                ) : null}
              </ScrollView>

              <View style={styles.footer}>
                <PrimaryButton label={existing ? 'Save changes' : 'Create goal'} icon="checkmark" disabled={!name.trim()} onPress={save} />
              </View>
            </KeyboardAvoidingView>
          </Animated.View>
        )}
      </View>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  badge: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  iconCell: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
});
