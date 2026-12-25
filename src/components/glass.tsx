import type { ViewStyle } from 'react-native';

/*
 * Keep glass cheap. Android redraws everything on screen for every frame of a scroll, and each
 * blurred shadow is a separate masked shape:
 * - edges here are crisp lines with no blur;
 * - a piece with a soft shadow goes in a `renderToHardwareTextureAndroid` view, which draws it once
 *   and then only moves the picture. It needs `collapsable={false}`, or Android lifts its contents out
 *   of it, and it clips to its bounds, so leave HALO around the piece;
 * - no live blur of the page behind: expo-blur's Android layer is as big as the whole page, so the
 *   page is drawn twice and blurred in full on every frame.
 */

/** Room a cached view needs around a piece for `glassShadow` to fit. */
export const HALO = 40;

/**
 * The light on a piece of glass: a bright line where it catches light from above, and a hairline
 * all round. Drawn as inset shadows, so it follows any size and corner exactly (an SVG outline
 * gets cut off at fractional widths).
 */
export function glassRim(dark: boolean, strength = 1): string {
  const w = (a: number) => `rgba(255,255,255,${Math.min(1, a * strength).toFixed(3)})`;
  return dark
    ? `inset 0px 1px 0px ${w(0.24)}, inset 0px 0px 0px 0.75px ${w(0.12)}`
    : `inset 0px 1.5px 0px ${w(1)}, inset 0px 0px 0px 0.75px rgba(21,26,35,0.07)`;
}

/** A soft shadow that lifts floating glass off the page. It never shows through the glass itself. */
export const glassShadow = (dark: boolean) => (dark ? '0px 10px 28px rgba(0,0,0,0.5)' : '0px 10px 28px rgba(21,26,35,0.16)');

/** Sheen from top to bottom, like a curved surface catching light. */
export const glassSheen = (top: number, bottom: number): ViewStyle => ({
  backgroundImage: `linear-gradient(180deg, rgba(255,255,255,${top}) 0%, rgba(255,255,255,${bottom}) 100%)`,
});
