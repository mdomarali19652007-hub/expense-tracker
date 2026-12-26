import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/lib/categories';
import { useAppTheme } from '@/theme/theme';
import { glassRim, glassShadow, glassSheen, HALO } from './glass';
import { DIR_ICON, PressScale, T } from './ui';

/** The tab bar and the "+" sit side by side and share these. */
export const DOCK = { height: 62, gap: 10, maxWidth: 460, side: 16 } as const;
export const dockBottom = (inset: number) => Math.max(inset, 12);

const ITEM = 54;
const ITEM_GAP = 16;

type Item = { label: string; hint: string; icon: IconName; rotate?: string; tint: 'ink' | 'neg' | 'pos'; go: () => void };

/** Nearest the thumb first: the list grows upwards from the button. */
const ITEMS: Item[] = [
  {
    label: 'Expense',
    hint: 'Money you spent',
    icon: DIR_ICON.expense.icon,
    rotate: DIR_ICON.expense.rotate,
    tint: 'neg',
    go: () => router.push('/add'),
  },
  {
    label: 'Income',
    hint: 'Money you received',
    icon: DIR_ICON.income.icon,
    rotate: DIR_ICON.income.rotate,
    tint: 'pos',
    go: () => router.push({ pathname: '/add', params: { type: 'income' } }),
  },
  { label: 'AI chat', hint: 'Describe it or send a receipt', icon: 'sparkles', tint: 'ink', go: () => router.push('/assistant') },
];

/**
 * The round "+". Tapping it turns the plus into a cross while the options rise out of it one after
 * another, each a round button with its name beside it. The cross, the page behind or Back closes it.
 */
export function AddMenu({ open, onChange }: { open: boolean; onChange: (open: boolean) => void }) {
  const { colors, mode } = useAppTheme();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const dark = mode === 'dark';
  const turn = useSharedValue(0);
  const dim = useSharedValue(0);

  useEffect(() => {
    turn.set(withSpring(open ? 1 : 0, { damping: 21, stiffness: 210, mass: 1 }));
    dim.set(withTiming(open ? 1 : 0, { duration: open ? 240 : 200 }));
  }, [open, turn, dim]);

  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onChange(false);
      return true;
    });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onChange(false);
    if (Platform.OS === 'web') window.addEventListener('keydown', onKey);
    return () => {
      back.remove();
      if (Platform.OS === 'web') window.removeEventListener('keydown', onKey);
    };
  }, [open, onChange]);

  // Three eighths of a turn: a plus ends up as a cross, and the spin is easy to see.
  const cross = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 135}deg` }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: dim.get() }));

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, scrim]}>
        <Pressable
          accessible={open}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          onPress={() => onChange(false)}
          style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(6,8,11,0.86)' : 'rgba(236,237,240,0.92)' }]}
        />
      </Animated.View>

      <View pointerEvents="box-none" style={[styles.wrap, { bottom: dockBottom(insets.bottom) }]}>
        <View pointerEvents="box-none" style={styles.dock}>
          <View
            pointerEvents={open ? 'box-none' : 'none'}
            aria-hidden={!open}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
            style={styles.items}>
            {ITEMS.map((item, i) => (
              <MenuItem
                key={item.label}
                item={item}
                index={i}
                open={open}
                onPress={() => {
                  onChange(false);
                  if (item.label === 'AI chat') {
                    router.push({ pathname: '/assistant', params: { source: pathname } });
                  } else {
                    item.go();
                  }
                }}
              />
            ))}
          </View>

          <PressScale
            onPress={() => onChange(!open)}
            accessibilityRole="button"
            accessibilityLabel={open ? 'Close' : 'Add'}
            accessibilityState={{ expanded: open }}
            scaleTo={0.9}
            style={styles.button}>
            <View pointerEvents="none" collapsable={false} renderToHardwareTextureAndroid style={styles.halo}>
              <View style={[styles.face, { backgroundColor: colors.ink, boxShadow: `${glassShadow(dark)}, ${glassRim(!dark, dark ? 1 : 1.4)}` }]} />
            </View>
            <Animated.View collapsable={false} renderToHardwareTextureAndroid style={cross}>
              <Ionicons name="add" size={32} color={colors.bg} />
            </Animated.View>
          </PressScale>
        </View>
      </View>
    </View>
  );
}

function MenuItem({ item, index, open, onPress }: { item: Item; index: number; open: boolean; onPress: () => void }) {
  const { colors, mode } = useAppTheme();
  const v = useSharedValue(0);

  useEffect(() => {
    // Up one by one; back down in reverse, and quicker.
    v.set(
      open
        ? withDelay(40 + index * 65, withSpring(1, { damping: 17, stiffness: 230, mass: 0.8 }))
        : withDelay((ITEMS.length - 1 - index) * 30, withTiming(0, { duration: 130 })),
    );
  }, [open, index, v]);

  const rise = useAnimatedStyle(() => ({
    opacity: interpolate(v.get(), [0, 0.35], [0, 1], 'clamp'),
    transform: [{ translateY: (1 - v.get()) * (ITEM + ITEM_GAP) }],
  }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: 0.4 + 0.6 * v.get() }] }));
  // The name follows its button, sliding out from behind it.
  const name = useAnimatedStyle(() => ({
    opacity: interpolate(v.get(), [0.45, 0.95], [0, 1], 'clamp'),
    transform: [{ translateX: interpolate(v.get(), [0.3, 1], [18, 0], 'clamp') }],
  }));

  return (
    <Animated.View style={rise}>
      <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`${item.label}. ${item.hint}`} scaleTo={0.94} style={styles.item}>
        <Animated.View style={name}>
          <T style={styles.name}>{item.label}</T>
        </Animated.View>
        <Animated.View collapsable={false} renderToHardwareTextureAndroid style={[styles.icon, glassSheen(0.14, 0), { backgroundColor: colors[item.tint], boxShadow: glassRim(true, 1.6) }, grow]}>
          <Ionicons
            name={item.icon}
            size={24}
            color={item.tint === 'ink' ? colors.bg : mode === 'dark' && item.tint === 'pos' ? '#062012' : '#fff'}
            style={{ transform: [{ rotate: item.rotate ?? '0deg' }] }}
          />
        </Animated.View>
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: DOCK.side, right: DOCK.side, alignItems: 'center' },
  dock: { width: '100%', maxWidth: DOCK.maxWidth, alignItems: 'flex-end' },
  button: { width: DOCK.height, height: DOCK.height, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', top: -HALO, right: -HALO, bottom: -HALO, left: -HALO, padding: HALO },
  face: { flex: 1, borderRadius: DOCK.height / 2 },
  // Centred over the button.
  items: {
    position: 'absolute',
    right: (DOCK.height - ITEM) / 2,
    bottom: DOCK.height + 20,
    flexDirection: 'column-reverse',
    alignItems: 'flex-end',
    gap: ITEM_GAP,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  name: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  icon: { width: ITEM, height: ITEM, borderRadius: ITEM / 2, alignItems: 'center', justifyContent: 'center' },
});
