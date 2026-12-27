import { useEffect, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import type { ComponentProps, ReactNode } from 'react';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { clamp01 } from '@/lib/anim';
import { money } from '@/lib/format';
import { budgetColor, useAppTheme } from '@/theme/theme';
import { T } from './ui';

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);
const EASE = Easing.out(Easing.cubic);

/**
 * Charts draw their data instead of the page sliding in: a value grows from zero when the chart
 * mounts, and from its old value to the new one when the data changes. Runs on the UI thread,
 * and snaps straight to the end when the phone asks for reduced motion.
 */
function useTween(target: number, delay = 0, duration = 700) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.set(withDelay(delay, withTiming(target, { duration, easing: EASE })));
  }, [target, delay, duration, v]);
  return v;
}

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** Clockwise arc in SVG space (0° = right, 90° = down). */
function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const a = polar(cx, cy, r, from);
  const b = polar(cx, cy, r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}`;
}

/**
 * A stroked path revealed from its start. `shown` is the drawn fraction (0–1).
 * Hidden entirely at zero so a round cap doesn't leave a dot behind.
 */
function DrawPath({ d, length, shown, ...rest }: { d: string; length: number; shown: SharedValue<number> } & Omit<ComponentProps<typeof Path>, 'd'>) {
  const props = useAnimatedProps(() => {
    const k = Math.max(0, Math.min(1, shown.get()));
    return { strokeDashoffset: length * (1 - k), strokeOpacity: k > 0.005 ? 1 : 0 };
  });
  return <APath d={d} strokeDasharray={[length, length]} animatedProps={props} {...rest} />;
}

export function useWidth() {
  const [w, setW] = useState(0);
  return {
    width: w,
    // A tab that mounts hidden reports 0; keep the last real width instead of blanking the chart.
    onLayout: (e: LayoutChangeEvent) => {
      const next = Math.round(e.nativeEvent.layout.width);
      if (next > 0) setW(next);
    },
  };
}

/** Slim rounded meter; the fill takes one budget colour from green to red and grows to its value. */
export function MeterBar({ progress, height = 8, track, delay = 0 }: { progress: number; height?: number; track: string; delay?: number }) {
  const k = useTween(clamp01(progress), delay);
  const fill = useAnimatedStyle(() => ({ width: `${k.get() * 100}%` }));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: budgetColor(progress) }, fill]} />
    </View>
  );
}

/** Barcode-style progress (budget pin). The coloured bars fill left to right up to the amount spent. */
export function BarcodeProgress({
  progress,
  height = 20,
  count = 52,
  delay = 0,
}: {
  progress: number;
  height?: number;
  count?: number;
  delay?: number;
}) {
  const { colors } = useAppTheme();
  const { width, onLayout } = useWidth();
  const gap = 3;
  const filled = Math.round(count * clamp01(progress));
  const bar = width ? (width - gap * (count - 1)) / count : 0;
  // The clip stops in the gap after the last filled bar, so no bar is ever cut in half.
  const k = useTween(filled, delay, 650);
  const clip = useAnimatedStyle(() => {
    const n = Math.round(k.get());
    return { width: n ? n * bar + (n - 1) * gap : 0 };
  });
  const row = (color: string) => (
    // Drawn once and reused: this is one shape per bar, twice, for every budget on the page.
    <View collapsable={false} renderToHardwareTextureAndroid style={{ width, height, flexDirection: 'row', gap }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flex: 1, height, borderRadius: 2, backgroundColor: color }} />
      ))}
    </View>
  );
  return (
    <View onLayout={onLayout} style={{ height }}>
      {width ? (
        <>
          {row(colors.line)}
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, height, overflow: 'hidden' }, clip]}>
            {row(budgetColor(progress))}
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

/** Seven rounded columns that rise from the baseline one after another; today is highlighted. */
export function WeeklyBars({ values, labels, height = 120 }: { values: number[]; labels: string[]; height?: number }) {
  const { colors } = useAppTheme();
  const max = Math.max(...values, 1);
  const last = values.length - 1;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: height + 40 }}>
      {values.map((v, i) => {
        const today = i === last;
        const peak = v === max;
        return (
          <View key={i} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            {today || peak ? (
              <T variant="caption" color={today ? colors.ink : colors.inkSoft} numberOfLines={1} style={{ fontSize: 11, marginHorizontal: -10, textAlign: 'center' }}>
                {money(v, { cents: false })}
              </T>
            ) : null}
            <Column
              height={Math.max(6, (v / max) * height)}
              delay={i * 45}
              color={today ? colors.accent : peak ? colors.ink : colors.surfaceAlt}
              border={today || peak ? undefined : colors.line}
            />
            <T variant="caption" color={today ? colors.ink : colors.inkSoft}>
              {labels[i]}
            </T>
          </View>
        );
      })}
    </View>
  );
}

function Column({ height, delay, color, border }: { height: number; delay: number; color: string; border?: string }) {
  const h = useTween(height, delay, 560);
  const grow = useAnimatedStyle(() => ({ height: Math.max(6, h.get()) }));
  return (
    <Animated.View
      style={[{ width: '100%', borderRadius: 12, backgroundColor: color, borderWidth: border ? 1 : 0, borderColor: border }, grow]}
    />
  );
}

/** Concentric half-rings, one per category; each sweeps out from the left, outer ring first. */
export function SemiArcs({
  items,
  width,
  stroke = 14,
  gap = 6,
}: {
  items: { value: number; color: string }[];
  width: number;
  stroke?: number;
  gap?: number;
}) {
  const { colors } = useAppTheme();
  if (!width) return null;
  const outer = width / 2 - stroke / 2;
  const height = width / 2 + stroke / 2;
  const c = width / 2;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <Svg width={width} height={height}>
      {items.map((it, i) => {
        const r = outer - i * (stroke + gap);
        if (r <= stroke) return null;
        return (
          <G key={i}>
            <Path d={arc(c, c, r, 180, 360)} stroke={colors.surfaceAlt} strokeWidth={stroke} fill="none" strokeLinecap="round" />
            <SemiRing c={c} r={r} p={it.value / max} delay={i * 80} color={it.color} stroke={stroke} />
          </G>
        );
      })}
    </Svg>
  );
}

function SemiRing({ c, r, p, delay, color, stroke }: { c: number; r: number; p: number; delay: number; color: string; stroke: number }) {
  const k = useTween(clamp01(p), delay, 760);
  // The path is the whole half ring; the dash shows the share of it that this category fills.
  return (
    <DrawPath d={arc(c, c, r, 180, 359.99)} length={Math.PI * r} shown={k} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" />
  );
}

/** Small progress ring with the percentage in the middle (overview card). */
export function MiniRing({ progress, size = 64, stroke = 5, track, ink }: { progress: number; size?: number; stroke?: number; track: string; ink: string }) {
  const r = (size - stroke) / 2;
  const c = size / 2;
  const k = useTween(Math.min(0.9997, clamp01(progress)), 120, 800);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={c} cy={c} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <DrawPath d={arc(c, c, r, -90, 269.9)} length={2 * Math.PI * r} shown={k} stroke={budgetColor(progress)} strokeWidth={stroke} fill="none" strokeLinecap="round" />
      </Svg>
      <T variant="bodyStrong" color={ink} style={{ fontSize: 15 }} numberOfLines={1}>
        {progress < 9.995 ? `${Math.round(progress * 100)}%` : 'Over'}
      </T>
    </View>
  );
}

/**
 * Donut split into rounded segments with a small, even gap between them ("bone joints").
 * Segment length follows each value; the ring draws itself clockwise from the top.
 */
export function SegmentDonut({
  segments,
  size = 210,
  stroke = 24,
  gap = 7,
  children,
}: {
  segments: { value: number; color: string }[];
  size?: number;
  stroke?: number;
  gap?: number;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = size / 2;
  const total = segments.reduce((a, s) => a + Math.max(0, s.value), 0) || 1;
  const toDeg = (px: number) => (px / r) * (180 / Math.PI);
  // Round caps reach stroke/2 past each end, so pull ends in by that plus half the visible gap.
  const inset = toDeg(stroke / 2 + gap / 2);
  // Every non-zero segment gets at least a short pill; the rest share what's left in proportion.
  const minSpan = 2 * inset + 10;
  const raw = segments.map((s) => (Math.max(0, s.value) / total) * 360);
  const small = raw.filter((v) => v > 0 && v < minSpan).length;
  const bigTotal = raw.filter((v) => v >= minSpan).reduce((a, b) => a + b, 0) || 1;
  const spans = raw.map((v) => (v <= 0 ? 0 : v < minSpan ? minSpan : (v / bigTotal) * (360 - small * minSpan)));
  const starts = spans.map((_, i) => spans.slice(0, i).reduce((a, b) => a + b, 0));
  // One sweep for the whole ring, in degrees; each segment draws while the sweep passes over it.
  const sweep = useTween(360, 100, 900);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        {segments.map((s, i) => {
          const span = spans[i];
          const from = starts[i];
          if (span <= 0) return null;
          const a = from + inset;
          const b = from + span - inset;
          if (b <= a) {
            // Too short for a full segment: show a dot so small values still register.
            const p = polar(c, c, r, from + span / 2 - 90);
            return <Dot key={i} x={p.x} y={p.y} r={stroke / 2} color={s.color} at={from + span / 2} sweep={sweep} />;
          }
          return <DonutSegment key={i} d={arc(c, c, r, a - 90, b - 90)} length={(r * (b - a) * Math.PI) / 180} from={a} to={b} sweep={sweep} color={s.color} stroke={stroke} />;
        })}
      </Svg>
      {children}
    </View>
  );
}

function DonutSegment({ d, length, from, to, sweep, color, stroke }: { d: string; length: number; from: number; to: number; sweep: SharedValue<number>; color: string; stroke: number }) {
  const props = useAnimatedProps(() => {
    const k = Math.max(0, Math.min(1, (sweep.get() - from) / (to - from)));
    return { strokeDashoffset: length * (1 - k), strokeOpacity: k > 0.005 ? 1 : 0 };
  });
  return <APath d={d} strokeDasharray={[length, length]} animatedProps={props} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" />;
}

function Dot({ x, y, r, color, at, sweep }: { x: number; y: number; r: number; color: string; at: number; sweep: SharedValue<number> }) {
  const props = useAnimatedProps(() => ({ fillOpacity: sweep.get() >= at ? 1 : 0 }));
  return <ACircle cx={x} cy={y} r={r} fill={color} animatedProps={props} />;
}

/**
 * Cumulative spending against an even budget pace for the period. The gap between the two lines
 * is the useful part: under the dashed line means on track. The line draws from the first day on.
 */
export function PaceChart({ daily, budget, height = 150 }: { daily: number[]; budget: number; height?: number }) {
  const { colors } = useAppTheme();
  const { width, onLayout } = useWidth();
  const cum: number[] = [];
  daily.reduce((acc, v, i) => (cum[i] = acc + v), 0);
  const n = daily.length;
  const max = Math.max(budget, cum[n - 1] ?? 0, 1) * 1.08;
  const top = 10;
  const base = height - 6;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * width : 0);
  const y = (v: number) => base - (v / max) * (base - top);
  let d = '';
  let length = 0;
  for (let i = 0; i < n; i++) {
    d += `${i ? ' L' : 'M'} ${x(i)} ${y(cum[i])}`;
    if (i) length += Math.hypot(x(i) - x(i - 1), y(cum[i]) - y(cum[i - 1]));
  }
  const last = n - 1;
  const over = (cum[n - 1] ?? 0) > budget;
  const line = over ? colors.neg : colors.accent;
  const k = useTween(width ? 1 : 0, 150, 900);
  const area = useAnimatedProps(() => ({ fillOpacity: k.get() }));
  const end = useAnimatedProps(() => ({ opacity: k.get() > 0.97 ? 1 : 0 }));
  return (
    <View onLayout={onLayout} style={{ height }}>
      {width ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="pace-fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={line} stopOpacity={0.18} />
              <Stop offset="1" stopColor={line} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[0.25, 0.5, 0.75].map((f) => (
            <Line key={f} x1={0} x2={width} y1={top + (base - top) * f} y2={top + (base - top) * f} stroke={colors.line} strokeWidth={1} />
          ))}
          <Line x1={0} y1={y(0)} x2={width} y2={y(budget)} stroke={colors.inkFaint} strokeWidth={2} strokeDasharray="5 6" />
          <APath d={`${d} L ${x(last)} ${base} L 0 ${base} Z`} fill="url(#pace-fill)" animatedProps={area} />
          <DrawPath d={d} length={Math.max(1, length)} shown={k} stroke={line} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <ACircle cx={x(last)} cy={y(cum[last] ?? 0)} r={5} fill={colors.surface} stroke={line} strokeWidth={2.5} animatedProps={end} />
        </Svg>
      ) : null}
    </View>
  );
}
