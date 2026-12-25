import { useEffect, useState } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import { useAppTheme } from '@/theme/theme';

/**
 * False for the first frame after mount, then true. Lets a screen paint a cheap skeleton at once
 * and build its real content a frame later, so taps and tab switches never wait on a big render.
 */
export function useReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return ready;
}

/** Placeholder block with a soft pulse. The pulse runs on the UI thread. */
export function Skeleton({ w = '100%', h = 16, r = 10, style }: { w?: DimensionValue; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useAppTheme();
  const o = useSharedValue(0.55);
  useEffect(() => {
    o.set(withRepeat(withTiming(1, { duration: 700 }), -1, true));
  }, [o]);
  const pulse = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: colors.surfaceAlt }, pulse, style]} />;
}

/** Rows shaped like transaction rows. */
export function RowSkeletons({ count = 6 }: { count?: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.row}>
          <Skeleton w={44} h={44} r={22} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton w="60%" h={13} />
            <Skeleton w="35%" h={10} />
          </View>
          <Skeleton w={56} h={13} />
        </View>
      ))}
    </View>
  );
}

/** Generic page placeholder: title, a big block, two cards. */
export function PageSkeleton() {
  return (
    <View style={{ gap: 14 }}>
      <Skeleton w="45%" h={28} r={12} />
      <Skeleton h={150} r={26} />
      <Skeleton h={190} r={26} />
      <RowSkeletons count={3} />
    </View>
  );
}

/**
 * Background texture: a fine dot grid.
 * Drawn once, behind everything, and never re-rendered by screen state.
 */
export function Backdrop() {
  const { colors, mode } = useAppTheme();
  const ink = colors.ink;
  const dot = mode === 'dark' ? 0.07 : 0.08;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="dots" width={22} height={22} patternUnits="userSpaceOnUse">
            <Circle cx={2} cy={2} r={1.1} fill={ink} fillOpacity={dot} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#dots)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, paddingHorizontal: 18, paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
