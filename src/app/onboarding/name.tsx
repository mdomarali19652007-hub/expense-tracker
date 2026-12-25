import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, TextInput } from 'react-native';

import { NextButton, StepFrame } from '@/components/onboarding';
import { useSettings } from '@/state/settings';
import { F, useAppTheme } from '@/theme/theme';

export default function NameStep() {
  const { colors } = useAppTheme();
  const settings = useSettings();
  const [name, setName] = useState(settings.name);

  const next = () => {
    settings.set('name', name.trim());
    router.push('/onboarding/currency');
  };

  return (
    <StepFrame
      step={2}
      title="First things first. Your name?"
      footer={<NextButton label={name.trim() ? 'Continue' : 'Skip'} onPress={next} />}>
      <TextInput
        value={name}
        onChangeText={setName}
        onSubmitEditing={next}
        autoFocus
        autoCapitalize="words"
        autoComplete="given-name"
        returnKeyType="next"
        maxLength={40}
        placeholder="Your name"
        placeholderTextColor={colors.inkFaint}
        style={[
          styles.input,
          { color: colors.ink, backgroundColor: colors.surface },
          Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
        ]}
      />
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  input: { fontFamily: F.display, fontSize: 24, height: 64, borderRadius: 20, paddingHorizontal: 18 },
});
