import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { useSettings } from '@/state/settings';

export type Mode = 'light' | 'dark';

type Gradient = readonly [string, string, ...string[]];

export type Palette = {
  bg: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  inkSoft: string;
  inkFaint: string;
  line: string;
  accent: string;
  accentInk: string;
  pos: string;
  neg: string;
  hero: Gradient;
  heroTile: string;
  heroTileBorder: string;
  addButton: Gradient;
  addInk: string;
  tabBar: string;
  tabActive: string;
  tabActiveInk: string;
  tabIdle: string;
};

// Steel navy, graphite and brushed aluminium. Category pastels stay as they are.
export const palettes: Record<Mode, Palette> = {
  light: {
    bg: '#ECEDF0',
    surface: '#FFFFFF',
    surfaceAlt: '#F3F4F6',
    ink: '#151A23',
    inkSoft: '#667080',
    inkFaint: '#A2A9B5',
    line: '#DEE1E7',
    accent: '#24324D',
    accentInk: '#FFFFFF',
    pos: '#1E9E63',
    neg: '#D9434A',
    hero: ['#3B4A66', '#1E2738', '#0F141D'],
    heroTile: 'rgba(255,255,255,0.07)',
    heroTileBorder: 'rgba(255,255,255,0.08)',
    addButton: ['#3B4A66', '#151C2A'],
    addInk: '#FFFFFF',
    tabBar: '#151A23',
    tabActive: '#E4E8EE',
    tabActiveInk: '#151A23',
    tabIdle: 'rgba(228,232,238,0.55)',
  },
  dark: {
    bg: '#0B0D11',
    surface: '#15181E',
    surfaceAlt: '#1C2028',
    ink: '#E8EBF0',
    inkSoft: '#8A92A0',
    inkFaint: '#565D6A',
    line: '#262B34',
    accent: '#B4BECD',
    accentInk: '#0B0D11',
    pos: '#3CCB86',
    neg: '#F0646B',
    hero: ['#34405A', '#1A2131', '#0D1118'],
    heroTile: 'rgba(255,255,255,0.06)',
    heroTileBorder: 'rgba(255,255,255,0.09)',
    addButton: ['#EEF1F5', '#9EA8B8'],
    addInk: '#0B0D11',
    tabBar: '#1A1E26',
    tabActive: '#E8EBF0',
    tabActiveInk: '#0B0D11',
    tabIdle: 'rgba(232,235,240,0.5)',
  },
};

/**
 * Budget usage → bar colour. The whole bar takes one colour, blended smoothly:
 * green up to 40% used, yellow by 52%, fully red from 67% (about a third left) and beyond.
 */
export const BUDGET_STOPS = { green: 0.4, yellow: 0.52, red: 0.67 } as const;

const GREEN = [148, 55, 42];
const YELLOW = [42, 90, 52];
const RED = [357, 72, 56];

export function budgetColor(used: number) {
  const { green, yellow, red } = BUDGET_STOPS;
  const mix = (a: number[], b: number[], t: number) => {
    // Walk hue the short way round (42° → -3°) so yellow → red never passes through purple.
    const bh = b[0] > 300 ? b[0] - 360 : b[0];
    const h = a[0] + (bh - a[0]) * t;
    return `hsl(${Math.round((h + 360) % 360)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}%, ${Math.round(a[2] + (b[2] - a[2]) * t)}%)`;
  };
  if (used <= green) return mix(GREEN, GREEN, 0);
  if (used <= yellow) return mix(GREEN, YELLOW, (used - green) / (yellow - green));
  if (used <= red) return mix(YELLOW, RED, (used - yellow) / (red - yellow));
  return mix(RED, RED, 0);
}

export const F = {
  display: 'BricolageGrotesque_700BoldTaka',
  displayX: 'BricolageGrotesque_800ExtraBoldTaka',
  body: 'Manrope_500MediumTaka',
  bodySemi: 'Manrope_600SemiBoldTaka',
  bodyBold: 'Manrope_700BoldTaka',
} as const;

type ThemeValue = { mode: Mode; colors: Palette; toggle: () => void };

const ThemeCtx = createContext<ThemeValue | null>(null);

/** Follows the saved theme setting; "system" tracks the phone's light/dark mode. */
export function AppThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const { theme, set } = useSettings();
  const mode: Mode = theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : theme;
  const value: ThemeValue = {
    mode,
    colors: palettes[mode],
    toggle: () => set('theme', mode === 'light' ? 'dark' : 'light'),
  };
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useAppTheme() {
  const v = useContext(ThemeCtx);
  if (!v) throw new Error('useAppTheme must be used inside AppThemeProvider');
  return v;
}
