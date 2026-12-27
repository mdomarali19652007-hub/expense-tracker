import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { DEFAULT_CURRENCY } from '@/lib/currency';
import { setCurrency } from '@/lib/format';
import { DEFAULT_AI_PERSONALIZATION, normalizeAiPersonalization, restoreAiPersonalization } from '@/lib/ai-personalization';
import { parseAutomationRules } from '@/lib/automation-rules';

export type ThemePref = 'system' | 'light' | 'dark';

export type Settings = {
  name: string;
  currency: string;
  theme: ThemePref;
  /** Set at the end of onboarding; until then the app shows only the onboarding screens. */
  onboarded: boolean;
  /** Phone notification when spending passes 80% and 100% of a budget. */
  budgetAlerts: boolean;
  /** Phone notification the day before a recurring expense is due. */
  billReminders: boolean;
  /** Evening nudge to log the day's spending, skipped on days something was already logged. */
  dailyReminder: boolean;
  /** Hour of day (24h) for the daily reminder. */
  reminderHour: number;
  /** Ask for the PIN (or fingerprint) on open. The PIN itself lives in SecureStore. */
  lock: boolean;
  lockBiometric: boolean;
  /** Whether the AI may use encrypted, on-device memory between chats. */
  aiMemoryEnabled: boolean;
  /** Local adaptive spending checkups and anomaly notifications. */
  smartCheckups: boolean;
  /** Defer local notifications during the selected quiet window. */
  quietHoursEnabled: boolean;
  quietHoursStart: number;
  quietHoursEnd: number;
  /** AI activity-log retention in days. Zero means keep until manually cleared. */
  aiLogRetentionDays: 0 | 30 | 90 | 365;
  aiTone: 'friendly' | 'professional' | 'casual';
  aiDetail: 'brief' | 'balanced' | 'detailed';
  aiProactivity: 'low' | 'balanced' | 'high';
  aiCustomInstructions: string;
  aiAutomationRules: string;
  /** Days marked "Nothing spent", read with parseDays. Kept with the settings so backups carry them. */
  noSpendDays: string;
};

const DEFAULTS: Settings = {
  name: '',
  currency: DEFAULT_CURRENCY,
  theme: 'system',
  onboarded: false,
  budgetAlerts: true,
  billReminders: true,
  dailyReminder: true,
  reminderHour: 21,
  lock: false,
  lockBiometric: false,
  aiMemoryEnabled: true,
  smartCheckups: true,
  quietHoursEnabled: false,
  quietHoursStart: 22,
  quietHoursEnd: 8,
  aiLogRetentionDays: 0,
  aiTone: DEFAULT_AI_PERSONALIZATION.tone,
  aiDetail: DEFAULT_AI_PERSONALIZATION.detail,
  aiProactivity: DEFAULT_AI_PERSONALIZATION.proactivity,
  aiCustomInstructions: DEFAULT_AI_PERSONALIZATION.customInstructions,
  aiAutomationRules: '[]',
  noSpendDays: '',
};

const FLAGS = ['onboarded', 'budgetAlerts', 'billReminders', 'dailyReminder', 'lock', 'lockBiometric', 'aiMemoryEnabled', 'smartCheckups', 'quietHoursEnabled'] as const;

type SettingsValue = Settings & {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Re-reads everything from the database, after a backup is restored. */
  reload: () => Promise<void>;
};

const SettingsCtx = createContext<SettingsValue | null>(null);

/**
 * Name, currency, theme and feature toggles, saved in the `settings` table as key/value rows.
 * Renders nothing until they're read, so the first frame already has the right theme and currency.
 */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [settings, setSettings] = useState<Settings | null>(null);

  /** Reads every row of the `settings` table; also used after a backup is restored. */
  const read = useCallback(async () => {
    const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
    const next = { ...DEFAULTS };
    for (const r of rows) {
      if (r.key === 'name') next.name = r.value;
      if (r.key === 'aiAutomationRules') next.aiAutomationRules = r.value;
      if (r.key === 'currency') next.currency = r.value;
      if (r.key === 'noSpendDays') next.noSpendDays = r.value;
      if (r.key === 'reminderHour') {
        const h = Number(r.value);
        if (Number.isInteger(h) && h >= 0 && h < 24) next.reminderHour = h;
      }
      if (r.key === 'quietHoursStart' || r.key === 'quietHoursEnd') {
        const h = Number(r.value);
        if (Number.isInteger(h) && h >= 0 && h < 24) {
          if (r.key === 'quietHoursStart') next.quietHoursStart = h;
          else next.quietHoursEnd = h;
        }
      }
      if (r.key === 'aiLogRetentionDays') {
        const days = Number(r.value);
        if (days === 0 || days === 30 || days === 90 || days === 365) next.aiLogRetentionDays = days;
      }
      if (r.key === 'theme' && (r.value === 'light' || r.value === 'dark' || r.value === 'system')) next.theme = r.value;
      if ((FLAGS as readonly string[]).includes(r.key)) next[r.key as (typeof FLAGS)[number]] = r.value === 'true';
    }
    const aiPreferences = restoreAiPersonalization(rows);
    next.aiTone = aiPreferences.tone;
    next.aiDetail = aiPreferences.detail;
    next.aiProactivity = aiPreferences.proactivity;
    next.aiCustomInstructions = aiPreferences.customInstructions;
    setCurrency(next.currency);
    return next;
  }, [db]);

  useEffect(() => {
    let alive = true;
    read()
      .then((next) => { if (alive) setSettings(next); })
      .catch((e) => {
        console.warn('Could not load settings', e);
        if (alive) setSettings(DEFAULTS);
      });
    return () => {
      alive = false;
    };
  }, [read]);

  if (!settings) return null;

  const value: SettingsValue = {
    ...settings,
    reload: async () => setSettings(await read()),
    set: (key, v) => {
      const safeValue = key === 'aiCustomInstructions'
        ? normalizeAiPersonalization({ customInstructions: v }).customInstructions
        : key === 'aiTone' || key === 'aiDetail' || key === 'aiProactivity'
          ? normalizeAiPersonalization({ [key === 'aiTone' ? 'tone' : key === 'aiDetail' ? 'detail' : 'proactivity']: v })[
              key === 'aiTone' ? 'tone' : key === 'aiDetail' ? 'detail' : 'proactivity'
            ]
          : v;
      if (key === 'aiAutomationRules') {
        const parsed = parseAutomationRules(String(v));
        if (!parsed.valid) throw new Error(parsed.error);
      }
      if (key === 'currency') setCurrency(v as string);
      setSettings((s) => (s ? { ...s, [key]: safeValue } : s));
      db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, String(safeValue)).catch((e) =>
        console.warn('Could not save setting', e),
      );
    },
  };
  return <SettingsCtx.Provider value={value}>{children}</SettingsCtx.Provider>;
}

export function useSettings() {
  const v = useContext(SettingsCtx);
  if (!v) throw new Error('useSettings must be used inside SettingsProvider');
  return v;
}
