import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/motion';
import { useBackup } from '@/components/backup';
import { NextButton } from '@/components/onboarding';
import { PressScale, T } from '@/components/ui';
import type { IconName } from '@/lib/categories';
import { currencySymbol } from '@/lib/format';
import { F, useAppTheme } from '@/theme/theme';

const POINTS: { icon: IconName; title: string }[] = [
  { icon: 'flash-outline', title: 'Log a spend in seconds' },
  { icon: 'pie-chart-outline', title: 'Budgets that keep you honest' },
  { icon: 'lock-closed-outline', title: 'Stays on this phone' },
];

export default function Welcome() {
  const { colors } = useAppTheme();
  const backup = useBackup();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <View style={styles.body}>
        <Animated.View entering={ZoomIn.duration(360)} style={[styles.mark, { backgroundColor: colors.ink }]}>
          <T style={{ fontFamily: F.displayX, fontSize: 44, lineHeight: 52, color: colors.bg }}>{currencySymbol()}</T>
        </Animated.View>

        <View style={{ gap: 8 }}>
          <T variant="display" style={{ fontSize: 46, lineHeight: 50 }}>
            Tally
          </T>
          <T variant="body" color={colors.inkSoft} style={{ fontSize: 17, lineHeight: 24 }}>
            Your money has stories. Tally takes notes, no spreadsheet needed.
          </T>
        </View>

        <View style={{ gap: 18, marginTop: 8 }}>
          {POINTS.map((p) => (
            <View key={p.title} style={styles.point}>
              <View style={[styles.pointIcon, { backgroundColor: colors.surface }]}>
                <Ionicons name={p.icon} size={20} color={colors.ink} />
              </View>
              <T variant="bodyStrong" style={{ flex: 1 }}>{p.title}</T>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        {backup.note && !backup.note.ok ? (
          <T variant="caption" color={colors.neg} style={{ textAlign: 'center', marginBottom: 10 }}>{backup.note.text}</T>
        ) : null}
        <NextButton label="Get started" onPress={() => router.push('/onboarding/name')} />
        <PressScale onPress={backup.pick} disabled={backup.busy} accessibilityRole="button" accessibilityLabel="Restore from backup" style={styles.restore}>
          <Ionicons name="cloud-download-outline" size={17} color={colors.inkSoft} />
          <T variant="bodyStrong" color={colors.inkSoft}>{backup.busy ? 'Restoring…' : 'Restore from backup'}</T>
        </PressScale>
      </View>
      {backup.sheet}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 26, gap: 22, width: '100%', maxWidth: 560, alignSelf: 'center' },
  mark: { width: 76, height: 76, borderRadius: 24, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-6deg' }] },
  point: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pointIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  restore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  footer: { paddingHorizontal: 22, paddingBottom: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
