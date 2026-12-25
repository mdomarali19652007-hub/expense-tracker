import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AmountSheet } from '@/components/amount-sheet';
import { ConfirmSheet } from '@/components/confirm';
import { LimitChanges, limitChanges } from '@/components/limit-changes';
import { Backdrop } from '@/components/motion';
import { PrimaryButton, SavedScreen } from '@/components/tx-form';
import { Card, CategoryIcon, IconButton, PressScale, T } from '@/components/ui';
import { categoryOf, expenseCategories, type ExpenseCategoryId, type IconName } from '@/lib/categories';
import { money } from '@/lib/format';
import { applySplit, splitFrom, sumOf } from '@/lib/limits';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

/** A quarter of the limit's order of magnitude: 25 for ৳520, 2,500 for ৳20,000. */
const stepFor = (limit: number) => Math.max(1, 10 ** Math.floor(Math.log10(Math.max(limit, 10))) / 4);

/** Edits every category limit together. Nothing is saved until the changes are confirmed. */
export default function Limits() {
  const { colors } = useAppTheme();
  const { budgets, monthlyBudget: budget, saveLimits } = useStore();
  /** Only the limits touched here; the rest show what is saved. */
  const [draft, setDraft] = useState<Record<ExpenseCategoryId, number>>({});
  const [typing, setTyping] = useState<ExpenseCategoryId | null>(null);
  const [asking, setAsking] = useState(false);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const ids = expenseCategories().map((c) => c.id);
  const limits = Object.fromEntries(ids.map((id) => [id, draft[id] ?? budgets[id] ?? 0]));
  const changes = limitChanges(ids, budgets, limits);
  const total = sumOf(limits);
  const free = Math.round((budget - total) * 100) / 100;
  const over = budget > 0 && free < 0;

  usePreventRemove(changes.length > 0 && !saved, ({ repeat }) => setLeave(() => repeat));

  const set = (id: ExpenseCategoryId, n: number) => setDraft((d) => ({ ...d, [id]: Math.max(0, Math.round(n * 100) / 100) }));

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    setAsking(false);
    try {
      await saveLimits(limits);
      setSaved(true);
      timer.current = setTimeout(() => router.back(), 1400);
    } catch (e) {
      console.warn('Could not save limits', e);
      busy.current = false;
      setError('Your limits couldn’t be saved. Try again.');
    }
  };

  if (saved) {
    return <SavedScreen icon="checkmark" tint={colors.ink} onTint={colors.bg} value={total} title="Limits saved" lines={['Your new split is locked in']} />;
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T variant="bodyStrong">Edit limits</T>
        <View style={{ width: 42 }} />
      </View>

      <View style={{ paddingHorizontal: 18 }}>
        <Card style={{ gap: 10 }}>
          <View style={styles.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="h2" color={over ? colors.neg : colors.ink} accessibilityLiveRegion="polite">
                {!budget ? `${money(total)} in limits` : over ? `${money(-free)} too much` : free ? `${money(free)} left to assign` : 'Every bit has a job 👏'}
              </T>
              <T variant="caption" color={colors.inkSoft}>
                {!budget ? 'No monthly budget set yet' : over ? `Trim it to fit your ${money(budget)} budget` : `Out of your ${money(budget)} budget`}
              </T>
            </View>
            {over ? (
              <PressScale
                onPress={() => setDraft(applySplit(splitFrom(limits, budget), budget, ids))}
                accessibilityRole="button"
                style={[styles.fit, { backgroundColor: colors.ink }]}>
                <T variant="label" color={colors.bg}>
                  Fit to budget
                </T>
              </PressScale>
            ) : null}
          </View>
          {budget ? (
            <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
              <View style={[styles.track, { width: `${Math.min(1, total / budget) * 100}%`, backgroundColor: over ? colors.neg : colors.ink }]} />
            </View>
          ) : null}
        </Card>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {ids.map((id) => {
          const name = categoryOf(id).label;
          const n = limits[id];
          const step = (icon: IconName, to: number, label: string) => (
            <PressScale accessibilityRole="button" accessibilityLabel={`${label} ${name} limit`} onPress={() => set(id, to)} scaleTo={0.85} style={[styles.step, { backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name={icon} size={16} color={colors.ink} />
            </PressScale>
          );
          return (
            <Card key={id} style={styles.item}>
              <CategoryIcon id={id} size={38} />
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="bodyStrong" numberOfLines={1}>
                  {name}
                </T>
                <PressScale onPress={() => setTyping(id)} accessibilityRole="button" accessibilityLabel={`Type ${name} limit`} style={styles.amount}>
                  <T variant="label">{n ? money(n, { cents: !Number.isInteger(n) }) : 'No limit'}</T>
                  {budget && n ? (
                    <T variant="caption" color={colors.inkSoft}>
                      {Math.round((n / budget) * 100)}%
                    </T>
                  ) : null}
                  <Ionicons name="pencil" size={12} color={colors.inkSoft} />
                </PressScale>
              </View>
              {step('remove', n - stepFor(n - 1), 'Lower')}
              {step('add', n + stepFor(n), 'Raise')}
            </Card>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        {error ? (
          <T variant="caption" color={colors.neg} style={{ textAlign: 'center' }}>
            {error}
          </T>
        ) : null}
        <PrimaryButton label="Save limits" icon="checkmark" disabled={!changes.length || over} onPress={() => setAsking(true)} />
      </View>

      {typing ? <AmountSheet title={`${categoryOf(typing).label} limit`} initial={limits[typing]} confirmLabel="Done" onSubmit={(n) => set(typing, n)} onClose={() => setTyping(null)} /> : null}
      <ConfirmSheet
        visible={asking}
        calm
        icon="pie-chart"
        title="Save your new limits?"
        message="We’ll use this split from now on."
        confirmLabel="Save limits"
        cancelLabel="Keep editing"
        onConfirm={save}
        onCancel={() => setAsking(false)}>
        <LimitChanges changes={changes} budget={budget} />
      </ConfirmSheet>
      <ConfirmSheet
        visible={!!leave}
        icon="arrow-undo"
        title="Leave without saving?"
        message="Your limits go back to how they were."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => {
          setLeave(null);
          setDraft({});
          leave?.();
        }}
        onCancel={() => setLeave(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fit: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 20, gap: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  step: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12, gap: 8 },
});
