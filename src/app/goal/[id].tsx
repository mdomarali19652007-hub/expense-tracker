import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Celebration } from '@/components/celebrate';
import { AmountPad, FormTop, formStyles as styles, SavedScreen } from '@/components/tx-form';
import type { IconName } from '@/lib/categories';
import { money } from '@/lib/format';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

type Dir = 'add' | 'take';

/** What the success screen says after money goes in: the quarter mark passed, or what's left. */
function progressLine(name: string, before: number, after: number, target: number) {
  const mark = [0.75, 0.5, 0.25].find((m) => before / target < m && after / target >= m);
  if (mark === 0.5) return `Halfway to ${name}!`;
  if (mark) return mark === 0.75 ? `So close! 75% of the way to ${name}` : `Off to a great start: 25% of ${name}`;
  if (after >= target) return `${money(after - target, { cents: false })} over the target`;
  return `${money(target - after, { cents: false })} to go`;
}

const DAY = 86_400_000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** A rough, friendly span: days under two weeks, then weeks, then months. */
const span = (days: number) =>
  days < 14 ? plural(days, 'day') : days < 60 ? plural(Math.round(days / 7), 'week') : plural(Math.round(days / 30), 'month');

/** One quiet line under a reached goal: how long it took, and how it did against its date. */
function reachedDetails(createdAt: string, deadline?: string) {
  const took = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / DAY));
  const parts = [took === 0 ? 'Saved in a day' : `Saved in ${span(took)}`];
  if (deadline) {
    const early = Math.floor((new Date(deadline).getTime() - Date.now()) / DAY);
    // Only mentioned when it's good news.
    if (early >= 1) parts.push(`${span(early)} early`);
    else if (early === 0) parts.push('right on time');
  }
  return parts.join(' · ');
}

/** Full-screen keypad for putting money into a savings goal or taking it out, like adding a transaction. */
export default function GoalMoney() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { goals, contribute } = useStore();
  const goal = goals.find((g) => g.id === id);
  // Kept from the moment of saving, so the success screen doesn't jump when the store updates.
  const [start] = useState(() => goal?.saved ?? 0);
  const [dir, setDir] = useState<Dir>('add');
  const [amount, setAmount] = useState('0');
  const [done, setDone] = useState<{ after: number; reached: boolean } | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const savedOnce = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  // The goal was deleted elsewhere (or the link is stale): nothing to add to.
  useEffect(() => {
    if (!goal && !done) router.back();
  }, [goal, done]);
  if (!goal) return null;

  const value = parseFloat(amount) || 0;
  const tooMuch = dir === 'take' && value > start;

  const save = async () => {
    if (!value || tooMuch || savedOnce.current) return;
    savedOnce.current = true;
    const change = dir === 'add' ? value : -value;
    try {
      await contribute(goal.id, change);
    } catch (e) {
      console.warn('Could not update goal', e);
      savedOnce.current = false;
      return;
    }
    const after = Math.max(0, start + change);
    const reached = start < goal.target && after >= goal.target;
    setDone({ after, reached });
    if (reached) setCelebrate(true);
    else closeTimer.current = setTimeout(() => router.back(), 1400);
  };

  // Reaching the goal goes straight to the celebration: no receipt screen flashing behind it.
  if (done?.reached) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <Celebration
          visible={celebrate}
          icon={goal.icon as IconName}
          color={goal.color}
          amount={done.after}
          title={`${goal.name} is fully saved`}
          details={reachedDetails(goal.createdAt, goal.deadline)}
          onClose={() => {
            setCelebrate(false);
            router.back();
          }}
        />
      </View>
    );
  }

  if (done) {
    const adding = dir === 'add';
    return (
      <SavedScreen
        icon={adding ? 'arrow-down' : 'arrow-up'}
        tint={adding ? colors.pos : colors.ink}
        onTint={adding ? '#fff' : colors.bg}
        value={value}
        prefix={adding ? '+' : '−'}
        title={adding ? `Added to ${goal.name}` : `Taken out of ${goal.name}`}
        lines={[adding ? progressLine(goal.name, start, done.after, goal.target) : `${money(done.after, { cents: false })} still saved`]}
      />
    );
  }

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <FormTop step={0} steps={['Amount']} onBack={() => router.back()} />
      <AmountPad<Dir>
        options={[
          { key: 'add', label: 'Add money', icon: 'add' },
          { key: 'take', label: 'Withdraw', icon: 'remove' },
        ]}
        mode={dir}
        onMode={setDir}
        prompt={dir === 'add' ? `How much for ${goal.name}?` : `How much are you taking out?`}
        tint={dir === 'add' ? colors.pos : colors.ink}
        note={
          tooMuch
            ? `Only ${money(start)} is saved here`
            : `${money(start, { cents: false })} saved of ${money(goal.target, { cents: false })}`
        }
        blocked={tooMuch}
        amount={amount}
        setAmount={setAmount}
        action={dir === 'add' ? 'Add to goal' : 'Withdraw'}
        actionIcon="checkmark"
        onNext={save}
      />
    </SafeAreaView>
  );
}
