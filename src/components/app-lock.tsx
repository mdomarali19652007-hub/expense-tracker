import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { T, tap } from '@/components/ui';
import { biometricReady, biometricUnlock, lockSupported, PIN_LENGTH, readPin } from '@/lib/lock';
import { useSettings } from '@/state/settings';
import { F, useAppTheme } from '@/theme/theme';

/** How long the app may sit in the background before it asks again. */
const GRACE_MS = 30_000;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'] as const;

/** Four dots and a number pad. Calls `onComplete` with the digits once all are entered. */
export function PinPad({
  title,
  subtitle,
  error,
  onComplete,
  onBiometric,
  disabled,
}: {
  title: string;
  subtitle?: string;
  error?: string;
  onComplete: (pin: string) => void;
  onBiometric?: () => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  const [pin, setPin] = useState('');
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  useEffect(() => {
    if (!error) return;
    shake.set(withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 50 }), withTiming(-6, { duration: 50 }), withTiming(0, { duration: 50 })));
  }, [error, shake]);

  const press = (k: (typeof KEYS)[number]) => {
    if (disabled) return;
    if (k === 'bio') return onBiometric?.();
    tap();
    if (k === 'del') return setPin((p) => p.slice(0, -1));
    const next = (pin + k).slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length === PIN_LENGTH) {
      // Let the last dot fill before the screen changes.
      setTimeout(() => {
        onComplete(next);
        setPin('');
      }, 120);
    }
  };

  return (
    <View style={styles.pad}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <View style={[styles.lockIcon, { backgroundColor: colors.surface }]}>
          <Ionicons name="lock-closed" size={24} color={colors.ink} />
        </View>
        <T variant="h2" accessibilityRole="header">
          {title}
        </T>
        <T variant="caption" color={error ? colors.neg : colors.inkSoft} style={{ textAlign: 'center', minHeight: 18 }}>
          {error || subtitle || ' '}
        </T>
      </View>
      <Animated.View style={[styles.dots, shakeStyle]} accessibilityLabel={`${pin.length} of ${PIN_LENGTH} digits entered`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View key={i} style={[styles.dot, { borderColor: colors.ink, backgroundColor: i < pin.length ? colors.ink : 'transparent' }]} />
        ))}
      </Animated.View>
      <View style={styles.keys}>
        {KEYS.map((k) =>
          k === 'bio' && !onBiometric ? (
            <View key={k} style={styles.key} />
          ) : (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={k === 'del' ? 'Delete digit' : k === 'bio' ? 'Use fingerprint' : k}
              onPress={() => press(k)}
              style={({ pressed }) => [styles.key, { backgroundColor: pressed ? colors.surface : 'transparent', opacity: disabled ? 0.4 : 1 }]}>
              {k === 'del' ? (
                <Ionicons name="backspace-outline" size={24} color={colors.ink} />
              ) : k === 'bio' ? (
                <Ionicons name="finger-print" size={28} color={colors.ink} />
              ) : (
                <T style={{ fontFamily: F.display, fontSize: 28 }}>{k}</T>
              )}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

/**
 * Covers the app until the PIN or fingerprint is given: on launch, and after more
 * than 30 seconds in the background. Does nothing unless the lock is turned on.
 */
export function AppLock() {
  const { colors } = useAppTheme();
  const { lock, lockBiometric, onboarded } = useSettings();
  const active = lockSupported && lock && onboarded;
  const [locked, setLocked] = useState(active);
  const [error, setError] = useState('');
  const [fails, setFails] = useState(0);
  const [coolUntil, setCoolUntil] = useState(0);
  const [bio, setBio] = useState(false);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    if (!active) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') hiddenAt.current = Date.now();
      if (s === 'active') {
        if (hiddenAt.current && Date.now() - hiddenAt.current > GRACE_MS) setLocked(true);
        hiddenAt.current = null;
      }
    });
    return () => sub.remove();
  }, [active]);

  useEffect(() => {
    if (!locked || !active || !lockBiometric) return;
    let alive = true;
    biometricReady().then(async (ok) => {
      if (!alive) return;
      setBio(ok);
      if (ok && (await biometricUnlock()) && alive) setLocked(false);
    });
    return () => {
      alive = false;
    };
  }, [locked, active, lockBiometric]);

  useEffect(() => {
    if (!active || !locked) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [active, locked]);

  useEffect(() => {
    if (!coolUntil) return;
    const t = setTimeout(() => {
      setCoolUntil(0);
      setError('');
    }, coolUntil - Date.now());
    return () => clearTimeout(t);
  }, [coolUntil]);

  if (!active || !locked) return null;

  const check = async (pin: string) => {
    const saved = await readPin();
    if (!saved || pin === saved) {
      setFails(0);
      setError('');
      setLocked(false);
      return;
    }
    const n = fails + 1;
    setFails(n);
    if (n >= 5) {
      setCoolUntil(Date.now() + 30_000);
      setFails(0);
      setError('Too many tries. Wait 30 seconds.');
    } else {
      setError(`Wrong PIN. ${5 - n} ${5 - n === 1 ? 'try' : 'tries'} left.`);
    }
  };

  return (
    <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, zIndex: 100 }]}>
      <SafeAreaView style={{ flex: 1, justifyContent: 'center' }}>
        <PinPad
          title="Enter your PIN"
          subtitle={bio ? 'Or use your fingerprint' : undefined}
          error={error}
          disabled={coolUntil > 0}
          onComplete={check}
          onBiometric={bio ? async () => (await biometricUnlock()) && setLocked(false) : undefined}
        />
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pad: { alignItems: 'center', gap: 28, paddingHorizontal: 24, width: '100%', maxWidth: 380, alignSelf: 'center' },
  lockIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  dots: { flexDirection: 'row', gap: 18 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  keys: { flexDirection: 'row', flexWrap: 'wrap', width: 300, rowGap: 10 },
  key: { width: 100, height: 70, borderRadius: 35, alignItems: 'center', justifyContent: 'center' },
});
