import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';

import { useAppTheme } from '@/theme/theme';
import { PressScale, T } from './ui';

/** The way forward on an empty screen: straight to a new expense. */
export function AddExpenseButton({ label = 'Add an expense' }: { label?: string }) {
  const { colors } = useAppTheme();
  return (
    <PressScale
      onPress={() => router.push('/add')}
      accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.ink, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, marginTop: 6 }}>
      <Ionicons name="add" size={16} color={colors.bg} />
      <T variant="label" color={colors.bg}>{label}</T>
    </PressScale>
  );
}
