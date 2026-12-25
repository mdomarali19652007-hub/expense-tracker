import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { NextButton, OptionCard, splitBudget, StepFrame, useDraft } from '@/components/onboarding';
import { T } from '@/components/ui';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

type Choice = 'keep' | 'fresh' | 'sample';

export default function StartStep() {
  const { colors } = useAppTheme();
  const { txs, loaded, begin } = useStore();
  const settings = useSettings();
  const { budget } = useDraft();
  const existing = txs.length;
  // Someone updating from a build without onboarding keeps their data by default.
  // Worked out each render until picked, since the data may still be loading.
  const [picked, setChoice] = useState<Choice | null>(null);
  const choice: Choice = picked ?? (existing ? 'keep' : 'fresh');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const finish = async () => {
    if (busy || !loaded) return;
    setBusy(true);
    setError(false);
    try {
      await begin(choice, splitBudget(budget));
      // The root layout's guard swaps onboarding for the tabs once this is set.
      settings.set('onboarded', true);
    } catch (e) {
      console.warn('Could not finish onboarding', e);
      setError(true);
      setBusy(false);
    }
  };

  return (
    <StepFrame
      step={5}
      title="Ready when you are"
      footer={
        busy || !loaded ? (
          <View style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : (
          <NextButton label="Open Tally" icon="checkmark" onPress={finish} />
        )
      }>
      {existing ? (
        <OptionCard
          icon="folder-open-outline"
          title={`Keep my ${existing} ${existing === 1 ? 'transaction' : 'transactions'}`}
          on={choice === 'keep'}
          onPress={() => setChoice('keep')}
        />
      ) : null}
      <OptionCard
        icon="sparkles-outline"
        title="Start fresh"
        detail={existing ? 'Deletes your current transactions' : undefined}
        on={choice === 'fresh'}
        onPress={() => setChoice('fresh')}
      />
      <OptionCard
        icon="flask-outline"
        title="Explore with sample data"
        detail={existing ? 'Deletes your current transactions' : undefined}
        on={choice === 'sample'}
        onPress={() => setChoice('sample')}
      />
      {error ? (
        <T variant="caption" color={colors.neg}>
          Something went wrong saving that. Try again.
        </T>
      ) : null}
    </StepFrame>
  );
}
