import { Stack } from 'expo-router';

import { OnboardingDraft } from '@/components/onboarding';
import { useAppTheme } from '@/theme/theme';

export default function OnboardingLayout() {
  const { colors } = useAppTheme();
  return (
    <OnboardingDraft>
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
    </OnboardingDraft>
  );
}
