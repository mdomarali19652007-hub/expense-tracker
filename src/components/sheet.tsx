import { useEffect, useId, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useAppTheme } from '@/theme/theme';
import { glassRim } from './glass';

/*
 * Bottom cards, drawn inside the app's own window rather than in a React Native <Modal>.
 *
 * On Android a Modal is a separate window that resizes just after it appears. A card that is
 * already sliding then aims for the wrong place and snaps to the right one, and a Modal also
 * vanishes in a single frame when closed. Here the card's height is measured first, one value
 * drives it both ways, and it stays mounted until it has finished leaving.
 *
 * (iOS screens presented as native modals would sit above this host. The app ships on Android; if
 * that changes, wrap the host in react-native-screens' FullWindowOverlay.)
 */

const OPEN = { duration: 380, easing: Easing.bezier(0.32, 0.72, 0, 1) };
const CLOSE = { duration: 240, easing: Easing.bezier(0.4, 0, 0.7, 0.2) };
const KEYBOARD = { duration: 240, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** Gap between the card and the screen's edges. */
const GAP = 8;

type Options = { node: ReactNode; onClose: () => void; label: string; drag: 'card' | 'handle' };
type Entry = Options & { key: number; owner: string; closing: boolean };

let entries: Entry[] = [];
let nextKey = 1;
const listeners = new Set<() => void>();
const publish = (next: Entry[]) => {
  entries = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const read = () => entries;

/** Shows the owner's card, or refreshes what is on it. */
function show(owner: string, options: Options) {
  const open = entries.find((e) => e.owner === owner && !e.closing);
  if (open) publish(entries.map((e) => (e === open ? { ...e, ...options } : e)));
  else publish([...entries, { ...options, owner, key: nextKey++, closing: false }]);
}
/** Starts the exit. The card keeps its last contents, so its words don't change on the way out. */
function hide(owner: string) {
  if (entries.some((e) => e.owner === owner && !e.closing)) publish(entries.map((e) => (e.owner === owner ? { ...e, closing: true } : e)));
}
const remove = (key: number) => publish(entries.filter((e) => e.key !== key));

/** True while a card is up, so the page behind can be hidden from screen readers. */
export const useSheetOpen = () => useSyncExternalStore(subscribe, read, read).some((e) => !e.closing);

/** A card that slides up from the bottom. Tapping outside, dragging it down or Back calls `onClose`. */
export function Sheet({
  visible,
  onClose,
  label = 'Close',
  drag = 'card',
  children,
}: {
  visible: boolean;
  onClose: () => void;
  /** Read out for the area outside the card. */
  label?: string;
  /** Use `handle` when the card scrolls, so a drag inside it scrolls instead of closing. */
  drag?: 'card' | 'handle';
  children: ReactNode;
}) {
  const owner = useId();
  useLayoutEffect(() => {
    if (visible) show(owner, { node: children, onClose, label, drag });
    else hide(owner);
  }, [visible, owner, children, onClose, label, drag]);
  useEffect(() => () => hide(owner), [owner]);
  return null;
}

/** Mounted once, above every screen. */
export function SheetHost() {
  const list = useSyncExternalStore(subscribe, read, read);
  const [height, setHeight] = useState(0);
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height ? list.map((e) => <Card key={e.key} entry={e} hostHeight={height} />) : null}
    </View>
  );
}

function Card({ entry, hostHeight }: { entry: Entry; hostHeight: number }) {
  const { colors, mode } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { key, closing, onClose } = entry;
  const floor = Math.max(insets.bottom, GAP);

  /** 0 = below the screen, 1 = in place. */
  const p = useSharedValue(0);
  const h = useSharedValue(0);
  const pulled = useSharedValue(0);
  const keyboard = useSharedValue(0);

  useEffect(() => {
    if (closing) p.set(withTiming(0, CLOSE, () => scheduleOnRN(remove, key)));
  }, [closing, key, p]);

  useEffect(() => {
    if (closing) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (Platform.OS === 'web') window.addEventListener('keydown', onKey);
    return () => {
      back.remove();
      if (Platform.OS === 'web') window.removeEventListener('keydown', onKey);
    };
  }, [closing, onClose]);

  useEffect(() => {
    // The window doesn't shrink for the keyboard (edge-to-edge), so the card glides up over it.
    const ios = Platform.OS === 'ios';
    const cover = (top: number) => keyboard.set(withTiming(Math.max(0, hostHeight - top), KEYBOARD));
    const now = Platform.OS === 'web' ? undefined : Keyboard.metrics();
    if (now) cover(now.screenY);
    const up = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => cover(e.endCoordinates.screenY));
    const down = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => keyboard.set(withTiming(0, KEYBOARD)));
    return () => {
      up.remove();
      down.remove();
    };
  }, [hostHeight, keyboard]);

  const pan = usePanGesture({
    enabled: !closing,
    activeOffsetY: [-12, 12],
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      // Follows the finger down; resists being pulled up.
      pulled.set(e.translationY > 0 ? e.translationY : e.translationY / 10);
    },
    onDeactivate: (e) => {
      if (e.translationY > h.get() * 0.3 || e.velocityY > 800) scheduleOnRN(onClose);
      else pulled.set(withSpring(0, { damping: 30, stiffness: 320, mass: 1 }));
    },
  });

  const scrim = useAnimatedStyle(() => ({ opacity: p.get() * (1 - Math.min(0.6, Math.max(0, pulled.get()) / Math.max(1, h.get()))) }));
  const space = useAnimatedStyle(() => ({ paddingBottom: Math.max(floor, keyboard.get() + GAP) }));
  const slide = useAnimatedStyle(() => ({
    opacity: h.get() ? 1 : 0,
    transform: [{ translateY: (1 - p.get()) * (h.get() + Math.max(floor, keyboard.get() + GAP)) + pulled.get() }],
  }));

  const grabber = (
    <View style={styles.grab}>
      <View style={[styles.grabber, { backgroundColor: colors.line }]} />
    </View>
  );
  const body = (
    <Animated.View
      accessibilityViewIsModal
      onLayout={(e) => {
        const first = !h.get();
        h.set(e.nativeEvent.layout.height);
        if (first && !closing) p.set(withTiming(1, OPEN));
      }}
      style={[styles.card, { backgroundColor: colors.surface, boxShadow: glassRim(mode === 'dark', 0.8) }, slide]}>
      {entry.drag === 'handle' ? <GestureDetector gesture={pan}>{grabber}</GestureDetector> : grabber}
      {entry.node}
    </Animated.View>
  );

  return (
    <View pointerEvents={closing ? 'none' : 'auto'} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, scrim]}>
        <Pressable accessibilityRole="button" accessibilityLabel={entry.label} onPress={onClose} style={[StyleSheet.absoluteFill, styles.scrim]} />
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={[styles.stage, { paddingTop: insets.top + 12 }, space]}>
        {entry.drag === 'card' ? <GestureDetector gesture={pan}>{body}</GestureDetector> : body}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(0,0,0,0.55)' },
  stage: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', paddingHorizontal: GAP },
  card: { width: '100%', maxWidth: 560, alignSelf: 'center', flexShrink: 1, borderRadius: 34, paddingHorizontal: 20, paddingBottom: 20 },
  // Taller than it looks, so it is easy to catch with a thumb.
  grab: { alignSelf: 'stretch', alignItems: 'center', paddingTop: 10, paddingBottom: 14 },
  grabber: { width: 40, height: 5, borderRadius: 3 },
});
