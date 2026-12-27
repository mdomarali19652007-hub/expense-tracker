import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect, type ReactNode } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCategory, type CategoryId, type IconName, type TxType } from '@/lib/categories';
import { currencySymbol, splitMoney } from '@/lib/format';
import { F, useAppTheme } from '@/theme/theme';
import { useStore } from '@/state/store';
import { glassRim } from './glass';
import { PageSkeleton, useReady } from './motion';

export function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

/** Direction icons: expense leaves (↗), income arrives (↙), a transfer moves sideways (⇄). */
export const DIR_ICON: Record<TxType, { icon: IconName; rotate: string }> = {
  expense: { icon: 'arrow-up', rotate: '45deg' },
  income: { icon: 'arrow-down', rotate: '45deg' },
  transfer: { icon: 'swap-horizontal', rotate: '0deg' },
};

const variants = StyleSheet.create({
  display: { fontFamily: F.displayX, fontSize: 40, letterSpacing: -1.2, lineHeight: 46 },
  title: { fontFamily: F.display, fontSize: 30, letterSpacing: -0.8, lineHeight: 36 },
  h2: { fontFamily: F.display, fontSize: 19, letterSpacing: -0.3, lineHeight: 24 },
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: F.bodyBold, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: F.bodySemi, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: F.body, fontSize: 12, lineHeight: 16 },
});

export type Variant = keyof typeof variants;

export function T({
  variant = 'body',
  color,
  style,
  ...rest
}: TextProps & { variant?: Variant; color?: string }) {
  const { colors } = useAppTheme();
  return <Text {...rest} style={[variants[variant], { color: color ?? colors.ink }, style]} />;
}

/** Pressable that springs down slightly while held. */
export function PressScale({
  children,
  style,
  containerStyle,
  onPress,
  scaleTo = 0.95,
  haptic = true,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  /** Applied to the scaling view (looks). */
  style?: StyleProp<ViewStyle>;
  /** Applied to the outer pressable (layout, e.g. flex: 1 in a row). */
  containerStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: boolean;
}) {
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return (
    <Pressable
      {...rest}
      style={containerStyle}
      onPressIn={() => s.set(withSpring(scaleTo, { damping: 34, stiffness: 420, mass: 1 }))}
      onPressOut={() => s.set(withSpring(1, { damping: 24, stiffness: 300, mass: 1 }))}
      onPress={(e) => {
        if (haptic) tap();
        onPress?.(e);
      }}>
      <Animated.View style={[style, anim]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Amount with the cents dimmed. BDT uses the supplied transparent taka PNG directly. */
export function Money({
  value,
  size = 40,
  color,
  dim,
  prefix = '',
  style,
}: {
  value: number;
  size?: number;
  color?: string;
  dim?: string;
  prefix?: string;
  /** Ignored; amounts no longer count up. Kept so existing call sites compile. */
  animate?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  const { whole, cents } = splitMoney(value);
  // splitMoney drops the sign, so a balance below zero has to show its own.
  const sign = prefix || (value < 0 && Number(`${whole.replace(/,/g, '')}.${cents || 0}`) > 0 ? '−' : '');
  const symbol = currencySymbol();
  const ink = color ?? colors.ink;
  const markHeight = size * 0.85;
  const markWidth = markHeight * (1467 / 1690);
  const amountStyle = { fontFamily: F.displayX, fontSize: size, letterSpacing: -size * 0.03, color: ink };

  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: size * 0.035 }, style]}>
      {sign ? <Text style={amountStyle}>{sign}</Text> : null}
      {symbol === '৳' ? (
        <Image
          source={require('../../assets/images/taka-symbol-mark.png')}
          resizeMode="contain"
          style={{ width: markWidth, height: markHeight, tintColor: ink }}
          accessibilityLabel="Bangladeshi taka"
        />
      ) : (
        <Text style={amountStyle}>{symbol}</Text>
      )}
      <Text numberOfLines={1} style={amountStyle}>
        {whole}
        {cents ? <Text style={{ color: dim ?? colors.inkFaint }}>.{cents}</Text> : null}
      </Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useAppTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface }, style]}>{children}</View>;
}

export function CategoryIcon({ id, size = 42, dir }: { id: CategoryId; size?: number; dir?: TxType }) {
  const { colors } = useAppTheme();
  const c = useCategory(id);
  const badge = Math.max(16, size * 0.38);
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: c.color,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Ionicons name={c.icon} size={size * 0.46} color="#151A23" />
      </View>
      {dir ? (
        <View
          style={{
            position: 'absolute',
            right: -3,
            bottom: -3,
            width: badge,
            height: badge,
            borderRadius: badge / 2,
            backgroundColor: dir === 'income' ? colors.pos : dir === 'transfer' ? colors.inkSoft : colors.ink,
            borderWidth: 2,
            borderColor: colors.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Ionicons
            name={DIR_ICON[dir].icon}
            size={badge * 0.55}
            color={dir === 'income' ? '#fff' : colors.surface}
            style={{ transform: [{ rotate: DIR_ICON[dir].rotate }] }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
}: {
  icon: IconName;
  onPress?: () => void;
  label: string;
}) {
  const { colors, mode } = useAppTheme();
  return (
    <PressScale
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.iconBtn, { backgroundColor: colors.surface, boxShadow: glassRim(mode === 'dark', 0.8) }]}>
      <Ionicons name={icon} size={19} color={colors.ink} />
    </PressScale>
  );
}

/** Pill toggle with a sliding thumb. */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string; icon?: IconName; iconRotate?: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const { colors } = useAppTheme();
  const idx = Math.max(0, options.findIndex((o) => o.key === value));
  const n = options.length;
  const pos = useSharedValue(idx);
  useEffect(() => {
    pos.set(withTiming(idx, { duration: 260 }));
  }, [idx, pos]);
  const thumb = useAnimatedStyle(() => ({ left: `${(pos.get() * 100) / n}%` }));
  return (
    <View style={[styles.seg, { backgroundColor: colors.surface }]}>
      <View style={{ flexDirection: 'row' }}>
        <Animated.View style={[styles.segThumb, { width: `${100 / n}%`, backgroundColor: colors.ink }, thumb]} />
        {options.map((o) => {
          const on = o.key === value;
          const fg = on ? colors.bg : colors.inkSoft;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => {
                tap();
                onChange(o.key);
              }}
              style={styles.segItem}>
              {o.icon ? (
                <Ionicons name={o.icon} size={15} color={fg} style={{ transform: [{ rotate: o.iconRotate ?? '0deg' }] }} />
              ) : null}
              <T variant="label" color={fg}>
                {o.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.sectionHeader}>
      <T variant="h2">{title}</T>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} disabled={!onAction}>
          <T variant="label" color={colors.inkSoft}>
            {action}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Chip({ label, on, onPress, color }: { label: string; on: boolean; onPress: () => void; color?: string }) {
  const { colors } = useAppTheme();
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[
        styles.chip,
        { backgroundColor: on ? colors.ink : colors.surface, borderColor: on ? colors.ink : colors.line },
      ]}>
      {color ? <View style={[styles.chipDot, { backgroundColor: color }]} /> : null}
      <T variant="label" color={on ? colors.bg : colors.ink}>
        {label}
      </T>
    </PressScale>
  );
}

/**
 * Scrollable tab page, with room for the floating tab bar. See-through: the tabs share one backdrop.
 * The first frame shows a skeleton; the real content mounts a frame later.
 */
export function Screen({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  const frame = useReady();
  const { loaded, loadError, retryLoad } = useStore();
  const ready = frame && loaded && !loadError;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.screenContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {loadError ? (
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 44, paddingHorizontal: 12 }}>
            <Ionicons name="cloud-offline-outline" size={34} color={colors.neg} />
            <T variant="h2">Couldn’t load your data</T>
            <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>{loadError}</T>
            <PressScale onPress={retryLoad} accessibilityRole="button" style={{ backgroundColor: colors.ink, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999 }}>
              <T variant="label" color={colors.bg}>Try again</T>
            </PressScale>
          </View>
        ) : ready ? children : <PageSkeleton />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, padding: 18 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  seg: { borderRadius: 999, padding: 4 },
  segThumb: { position: 'absolute', top: 0, bottom: 0, borderRadius: 999 },
  segItem: { flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 26,
    marginBottom: 12,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  screenContent: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 130 },
});

/**
 * On/off switch drawn in the app's own ink, so it matches both themes on every platform
 * (the system Switch is green-and-blue on Android).
 */
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { colors } = useAppTheme();
  const t = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    t.set(withSpring(value ? 1 : 0, { damping: 28, stiffness: 320, mass: 1 }));
  }, [value, t]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: t.get() * 20 }] }));
  const fill = useAnimatedStyle(() => ({ opacity: t.get() }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
      onPress={() => {
        tap();
        onChange(!value);
      }}
      style={[toggleStyles.track, { backgroundColor: colors.line }]}>
      <Animated.View style={[StyleSheet.absoluteFill, toggleStyles.fill, { backgroundColor: colors.ink }, fill]} />
      <Animated.View style={[toggleStyles.knob, { backgroundColor: value ? colors.bg : colors.surface }, knob]} />
    </Pressable>
  );
}

const toggleStyles = StyleSheet.create({
  track: { width: 50, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center' },
  fill: { borderRadius: 15 },
  knob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
