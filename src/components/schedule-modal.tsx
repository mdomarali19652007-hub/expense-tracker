import { StyleSheet, View } from 'react-native';

import type { RecurringFrequency } from '@/lib/stats';
import { Sheet } from '@/components/sheet';
import { PressScale, T } from '@/components/ui';
import { useAppTheme } from '@/theme/theme';

export function ScheduleModal({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (frequency: RecurringFrequency) => void;
}) {
  const { colors } = useAppTheme();
  const options: { key: RecurringFrequency; label: string; detail: string }[] = [
    { key: 'weekly', label: 'Every week', detail: 'Create an entry every 7 days' },
    { key: 'monthly', label: 'Every month', detail: 'Create an entry on the same monthly date' },
    { key: 'yearly', label: 'Every year', detail: 'Create an entry once a year' },
  ];

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.sheet}>
        <T variant="h2">Make this transaction recurring</T>
        <T variant="caption" color={colors.inkSoft}>
          Due entries are added automatically when you open the app.
        </T>
        {options.map((option) => (
          <PressScale key={option.key} onPress={() => onPick(option.key)} style={[styles.option, { backgroundColor: colors.surfaceAlt }]}>
            <T variant="bodyStrong">{option.label}</T>
            <T variant="caption" color={colors.inkSoft}>
              {option.detail}
            </T>
          </PressScale>
        ))}
        <PressScale onPress={onClose} style={styles.cancel}>
          <T variant="label" color={colors.inkSoft}>
            Cancel
          </T>
        </PressScale>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 10 },
  option: { padding: 14, borderRadius: 16, gap: 3 },
  cancel: { alignItems: 'center', padding: 12 },
});
