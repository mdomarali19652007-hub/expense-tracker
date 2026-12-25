import Ionicons from '@expo/vector-icons/Ionicons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { router, usePathname } from 'expo-router';
import { createContext, useContext, useEffect, useState } from 'react';
import { PixelRatio, Platform, Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { AddMenu, DOCK, dockBottom } from '@/components/add-menu';
import { glassRim, glassShadow, glassSheen, HALO } from '@/components/glass';
import { Backdrop } from '@/components/motion';
import { tap } from '@/components/ui';
import type { IconName } from '@/lib/categories';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';
import { useAppTheme } from '@/theme/theme';

/**
 * Bubble motion: a quick slide with one small overshoot, then still. Tuned to settle in about a
 * third of a second (damping ratio ~0.75), instead of wobbling for most of a second.
 */
const SLIDE = { damping: 26, stiffness: 380, mass: 0.8 };
/** The bubble's stretch springs back with a single soft rebound. Always set `mass`: the library's default is 4, which wobbles. */
const SETTLE = { damping: 26, stiffness: 360, mass: 1 };
const LIFT = { damping: 28, stiffness: 360, mass: 1 };

const TABS = [
  { name: 'index', href: '/', icon: 'home', label: 'Home' },
  { name: 'activity', href: '/activity', icon: 'receipt', label: 'Activity' },
  { name: 'budgets', href: '/budgets', icon: 'pie-chart', label: 'Budgets' },
  { name: 'insights', href: '/insights', icon: 'stats-chart', label: 'Insights' },
] as const;

const PAD = 5;
const TAB_H = DOCK.height - PAD * 2;
const RADIUS = DOCK.height / 2;
/** Room around the droplet for its own small shadow (see HALO). */
const DROP_HALO = 14;
/** Icons are drawn at their magnified size and shrunk at rest, so the cached picture stays sharp. */
const ICON = 27;
const REST = 24 / ICON;

/** The droplet's position, in tabs (0 = first, fractional while it moves or is dragged). */
const LensPos = createContext<SharedValue<number> | null>(null);

export default function TabsLayout() {
  // Amounts read the currency, and icons read the category registry, as they render, so the
  // tab screens remount when either changes. Only the tabs: remounting the root Stack would
  // lose the open Settings screen on native.
  const { currency } = useSettings();
  const { categoriesVersion } = useStore();
  const { colors } = useAppTheme();
  const [adding, setAdding] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* One backdrop for all four tabs, whose pages are see-through: it is a full-screen picture that
          Android would otherwise repaint on every tab switch. */}
      <Backdrop />
      {/* Screen readers skip the page and the bar while the add menu covers them. */}
      <View style={{ flex: 1 }} importantForAccessibility={adding ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={adding}>
        <Tabs key={`${currency}-${categoriesVersion}`} style={{ flex: 1 }}>
          {/* Without an explicit flex the slot grows to its content on web and nothing scrolls. */}
          <TabSlot style={{ flex: 1 }} />
          <TabList asChild>
            <GlassBar>
              {TABS.map((t, i) => (
                <TabTrigger key={t.name} name={t.name} href={t.href} asChild>
                  <TabButton icon={t.icon} label={t.label} index={i} />
                </TabTrigger>
              ))}
            </GlassBar>
          </TabList>
        </Tabs>
      </View>
      <AddMenu open={adding} onChange={setAdding} />
    </View>
  );
}

/**
 * A floating capsule of liquid glass. On iOS 26 the material is the system's own; elsewhere it is
 * a tinted, slightly see-through pane that is drawn once and reused (see glass.tsx for why).
 *
 * What makes it read as glass rather than a plain pill:
 * - light caught along the top edge and, fainter, along the bottom;
 * - one droplet that slides between tabs, stretching as it moves. Tabs are icons only, so the
 *   droplet always covers the whole of the tab it is on;
 * - icons swell as the droplet passes over them, as if seen through it;
 * - drag along the bar to slide the droplet and let go on a tab to open it. The droplet lifts and
 *   swells past the bar's edge while a finger is on it.
 */
function GlassBar({ children, style: _ignored, ...rest }: ViewProps) {
  const insets = useSafeAreaInsets();
  const { mode } = useAppTheme();
  const dark = mode === 'dark';
  const liquid = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const pathname = usePathname();
  const focused = Math.max(
    0,
    TABS.findIndex((t) => t.href === pathname),
  );
  const [width, setWidth] = useState(0);
  const tabW = width ? (width - PAD * 2) / TABS.length : 0;

  const pos = useSharedValue(focused);
  const stretch = useSharedValue(1);
  const lift = useSharedValue(0);
  const dragging = useSharedValue(false);

  useEffect(() => {
    if (dragging.get()) return;
    pos.set(withSpring(focused, SLIDE));
    stretch.set(withSequence(withTiming(1.12, { duration: 90 }), withSpring(1, SETTLE)));
  }, [focused, pos, stretch, dragging]);

  const open = (i: number) => {
    if (i !== focused) router.navigate(TABS[i].href);
    else pos.set(withSpring(i, SLIDE));
  };

  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    onBegin: () => {
      lift.set(withSpring(1, LIFT));
    },
    onActivate: () => {
      dragging.set(true);
    },
    onUpdate: (e) => {
      if (!tabW) return;
      const p = Math.max(0, Math.min(TABS.length - 1, (e.x - PAD - tabW / 2) / tabW));
      pos.set(p);
      stretch.set(1 + Math.min(0.3, Math.abs(e.velocityX) / 2500));
    },
    onDeactivate: () => {
      const i = Math.round(pos.get());
      dragging.set(false);
      pos.set(withSpring(i, SLIDE));
      stretch.set(withSpring(1, SETTLE));
      scheduleOnRN(open, i);
    },
    onFinalize: () => {
      dragging.set(false);
      lift.set(withSpring(0, LIFT));
    },
  });

  const lens = useAnimatedStyle(() => {
    const k = stretch.get();
    const up = 1 + 0.2 * lift.get();
    return {
      transform: [{ translateX: PAD + pos.get() * tabW }, { scaleX: k * up }, { scaleY: up / Math.sqrt(k) }],
    };
  });

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: dockBottom(insets.bottom) }]}>
      <View pointerEvents="box-none" style={styles.dock}>
        <View style={[styles.bar, liquid && { boxShadow: glassShadow(dark) }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {liquid ? (
            <GlassView glassEffectStyle="clear" colorScheme={dark ? 'dark' : 'light'} isInteractive style={[StyleSheet.absoluteFill, styles.clip]} />
          ) : (
            <View pointerEvents="none" collapsable={false} renderToHardwareTextureAndroid style={styles.halo}>
              {/* The tint keeps the icons readable while a hint of the page still shows through. */}
              <View
                style={[
                  styles.pane,
                  glassSheen(dark ? 0.09 : 0.35, 0),
                  { backgroundColor: dark ? 'rgba(27,31,39,0.9)' : 'rgba(247,248,249,0.86)', boxShadow: `${glassShadow(dark)}, ${glassRim(dark)}` },
                ]}
              />
            </View>
          )}

          {tabW ? (
            <Animated.View
              pointerEvents="none"
              collapsable={false}
              renderToHardwareTextureAndroid
              style={[styles.lens, { width: PixelRatio.roundToNearestPixel(tabW) + DROP_HALO * 2 }, lens]}>
              {/* The droplet: a clearer, brighter bead of glass. */}
              <View
                style={[
                  styles.drop,
                  glassSheen(dark ? 0.2 : 0.95, dark ? 0.08 : 0.55),
                  { boxShadow: `${dark ? '0px 3px 10px rgba(0,0,0,0.35)' : '0px 3px 10px rgba(21,26,35,0.12)'}, ${glassRim(dark, 1.3)}` },
                ]}
              />
            </Animated.View>
          ) : null}

          <LensPos.Provider value={pos}>
            <GestureDetector gesture={pan}>
              <View {...rest} style={styles.row}>
                {children}
              </View>
            </GestureDetector>
          </LensPos.Provider>
        </View>
        {/* Room for the "+", which floats above everything here (see AddMenu). */}
        <View pointerEvents="none" style={{ width: DOCK.height }} />
      </View>
    </View>
  );
}

type TabButtonProps = TabTriggerSlotProps & { icon: IconName; label: string; index: number };

// `ref` from the slot props is typed against the View class, which RN 0.88 no longer exports; the
// button doesn't need it, so it's left out.
function TabButton({ icon, label, index, isFocused, onPress, ref: _ref, ...props }: TabButtonProps) {
  const { colors } = useAppTheme();
  const pos = useContext(LensPos);
  // Magnified while the droplet is over this tab.
  const lensed = useAnimatedStyle(() => {
    const near = pos ? Math.max(0, 1 - Math.abs(pos.get() - index)) : isFocused ? 1 : 0;
    return { transform: [{ scale: REST + (1 - REST) * near }] };
  });
  const tint = isFocused ? colors.ink : colors.inkSoft;
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      onPress={(e) => {
        tap();
        onPress?.(e);
      }}
      style={styles.tab}>
      <Animated.View collapsable={false} renderToHardwareTextureAndroid style={lensed}>
        <Ionicons name={(isFocused ? icon : `${icon}-outline`) as IconName} size={ICON} color={tint} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: DOCK.side, right: DOCK.side, alignItems: 'center' },
  dock: { flexDirection: 'row', alignItems: 'center', gap: DOCK.gap, width: '100%', maxWidth: DOCK.maxWidth },
  // Not clipped, so the droplet can swell past the edge.
  bar: { flex: 1, height: DOCK.height, borderRadius: RADIUS },
  clip: { borderRadius: RADIUS, overflow: 'hidden' },
  halo: { position: 'absolute', top: -HALO, right: -HALO, bottom: -HALO, left: -HALO, padding: HALO },
  pane: { flex: 1, borderRadius: RADIUS },
  lens: { position: 'absolute', top: PAD - DROP_HALO, left: -DROP_HALO, height: TAB_H + DROP_HALO * 2, padding: DROP_HALO },
  drop: { flex: 1, borderRadius: TAB_H / 2 },
  row: { flexDirection: 'row', alignItems: 'center', padding: PAD },
  tab: { flex: 1, height: TAB_H, alignItems: 'center', justifyContent: 'center' },
});
