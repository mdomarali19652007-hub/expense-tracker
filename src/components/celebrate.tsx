import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOutDown,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { T } from '@/components/ui';
import { PrimaryButton } from '@/components/tx-form';
import type { IconName } from '@/lib/categories';
import { money } from '@/lib/format';
import { useAppTheme } from '@/theme/theme';

/*
 * Every `useAnimatedStyle` body runs on the UI thread on a phone, where it may only use shared
 * values, numbers it closed over and `Math`. Calling one of our own functions from in there
 * crashes the app (web doesn't mind, so test on a device).
 */

/** Seconds the confetti is in the air. */
const AIR = 2.2;
const MEDAL = 112;

/** Same numbers on every render, so the burst never reshuffles mid-flight. */
const rand = (i: number, n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;

type Bit = { vx: number; vy: number; delay: number; spin: number; w: number; h: number; color: string };

/** One small puff from behind the medal, fanned upwards. */
function makeBurst(colors: string[]): Bit[] {
  return Array.from({ length: 26 }, (_, i) => {
    // Between 25° and 155° above horizontal, so it rises before it falls.
    const angle = ((25 + rand(i, 1) * 130) * Math.PI) / 180;
    const speed = 300 + rand(i, 2) * 260;
    const w = 4 + rand(i, 3) * 4;
    return {
      vx: Math.cos(angle) * speed,
      vy: -Math.sin(angle) * speed,
      delay: rand(i, 4) * 0.06,
      spin: (rand(i, 5) - 0.5) * 360,
      w,
      h: rand(i, 6) > 0.5 ? w * 1.8 : w,
      color: colors[i % colors.length],
    };
  });
}

function Piece({ bit, clock }: { bit: Bit; clock: SharedValue<number> }) {
  const { vx, vy, delay, spin } = bit;
  const style = useAnimatedStyle(() => {
    const s = Math.max(0, clock.get() - delay);
    // Air drag (k) bleeds off the burst; gravity (g) then takes it down gently.
    const k = 3.2;
    const g = 520;
    const d = (1 - Math.exp(-k * s)) / k;
    return {
      // Fades on the shared clock, so every piece is gone when the burst ends.
      opacity: s <= 0 ? 0 : Math.min(1, Math.max(0, (AIR - clock.get()) / 0.6)),
      transform: [
        { translateX: vx * d },
        { translateY: (vy - g / k) * d + (g / k) * s },
        { rotate: `${s * spin}deg` },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.piece, { width: bit.w, height: bit.h, marginLeft: -bit.w / 2, marginTop: -bit.h / 2, backgroundColor: bit.color }, style]}
    />
  );
}

/** Counts from 0 up to `to` with an ease-out, after `delay` ms. */
function useCountUp(to: number, delay: number, ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = Date.now() + delay;
    const tick = () => {
      const p = Math.min(1, Math.max(0, (Date.now() - start) / ms));
      setN(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, delay, ms]);
  return n;
}

type CelebrationProps = {
  visible: boolean;
  icon?: IconName;
  color?: string;
  /** Counted up from zero when given. */
  amount?: number;
  title: string;
  /** One quiet line of facts under the title. */
  details?: string;
  action?: string;
  onClose: () => void;
};

function Moment({ icon, color, amount, title, details, action, onClose }: Omit<CelebrationProps, 'visible'> & { icon: IconName; color: string; action: string }) {
  const { colors } = useAppTheme();
  const still = useReducedMotion();
  const bits = useMemo(() => (still ? [] : makeBurst([color, colors.ink, colors.inkSoft])), [still, color, colors.ink, colors.inkSoft]);
  const pop = useSharedValue(0);
  const clock = useSharedValue(0);

  useEffect(() => {
    // Settles once, no wobble; the burst leaves just as it lands.
    pop.set(withSpring(1, { damping: 24, stiffness: 220, mass: 1 }));
    clock.set(withDelay(140, withTiming(AIR, { duration: AIR * 1000, easing: Easing.linear })));
    const buzz = setTimeout(() => {
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, 140);
    return () => clearTimeout(buzz);
  }, [pop, clock]);

  const medal = useAnimatedStyle(() => ({ opacity: Math.min(1, pop.get() * 1.5), transform: [{ scale: 0.7 + pop.get() * 0.3 }] }));
  const counted = useCountUp(amount ?? 0, 200, 700);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      <View style={styles.stage}>
        <View style={styles.hero}>
          <View pointerEvents="none" style={styles.origin}>
            {bits.map((b, i) => (
              <Piece key={i} bit={b} clock={clock} />
            ))}
          </View>
          <Animated.View style={[styles.medal, { backgroundColor: color }, medal]}>
            <Ionicons name={icon} size={46} color="#151A23" />
          </Animated.View>
        </View>

        <Animated.View entering={FadeIn.delay(180).duration(320)} style={styles.words}>
          {amount != null && (
            <T variant="display" style={styles.center}>
              {money(Math.round(counted), { cents: false })}
            </T>
          )}
          <T variant="h2" style={styles.center}>
            {title}
          </T>
          {!!details && (
            <T variant="label" color={colors.inkSoft} style={styles.center}>
              {details}
            </T>
          )}
        </Animated.View>
      </View>

      <Animated.View entering={FadeIn.delay(450).duration(300)} style={styles.footer}>
        <PrimaryButton label={action} icon="checkmark" onPress={onClose} />
      </Animated.View>
    </SafeAreaView>
  );
}

/** A quiet full-screen moment for real milestones, like reaching a goal. */
export function Celebration({ visible, icon = 'trophy', color = '#FFCF5C', action = 'Done', ...rest }: CelebrationProps) {
  if (!visible) return null;
  return (
    <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={rest.onClose}>
      <Moment icon={icon} color={color} action={action} {...rest} />
    </Modal>
  );
}

/** A short line that floats in at the bottom, for smaller wins ("Halfway there"). */
export function Toast({ text, icon = 'sparkles', bottom = 40 }: { text: string | null; icon?: IconName; bottom?: number }) {
  const { colors } = useAppTheme();
  if (!text) return null;
  return (
    <Animated.View
      key={text}
      entering={FadeInDown.duration(280)}
      exiting={FadeOutDown.duration(200)}
      pointerEvents="none"
      style={[styles.toast, { bottom, backgroundColor: colors.ink }]}>
      <Ionicons name={icon} size={16} color={colors.bg} />
      <T variant="label" color={colors.bg}>
        {text}
      </T>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 28 },
  hero: { width: MEDAL, height: MEDAL, alignItems: 'center', justifyContent: 'center' },
  origin: { position: 'absolute', left: '50%', top: '50%' },
  piece: { position: 'absolute', left: 0, top: 0, borderRadius: 1.5 },
  medal: { width: MEDAL, height: MEDAL, borderRadius: MEDAL / 2, alignItems: 'center', justifyContent: 'center' },
  words: { alignItems: 'center', gap: 6 },
  center: { textAlign: 'center' },
  footer: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  toast: {
    position: 'absolute',
    maxWidth: '92%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
  },
});
