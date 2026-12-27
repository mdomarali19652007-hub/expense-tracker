import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppState } from 'react-native';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { getUpdateToNotify, markUpdateNotified } from '@/lib/app-updates';
import { findFinancialCheckup } from '@/lib/checkups';
import { expenseCategories } from '@/lib/categories';
import {
  budgetAlertText,
  crossed,
  NOTIFY_ROUTE,
  notificationPermission,
  notificationsSupported,
  notifyAppUpdate,
  notifyNow,
  scheduleBillReminders,
  scheduleDailyReminders,
  type NotifyKind,
  type QuietHours,
} from '@/lib/notify';
import { addDays, between, byCategory, startOfDay, startOfMonth, sum } from '@/lib/stats';
import { dayKey, parseDays } from '@/lib/habits';
import { carriedInto } from '@/lib/rollover';
import { useNow } from '@/lib/use-now';
import { useSettings } from '@/state/settings';
import { useStore } from '@/state/store';

type Sent = { month: string; keys: string[] };
type Hit = { key: string; id: string; level: 80 | 100; spent: number; limit: number };
/**
 * Renders nothing. Keeps phone notifications in step with the data:
 * budget alerts the first time a budget passes 80% or 100% in a month,
 * a reminder the day before each recurring expense, and an evening nudge on days with nothing logged.
 * Tapping a notification opens the screen it is about.
 */
export function NotificationsBridge() {
  const db = useSQLiteContext();
  const { onboarded, budgetAlerts, billReminders, dailyReminder, reminderHour, smartCheckups, quietHoursEnabled, quietHoursStart, quietHoursEnd, noSpendDays } = useSettings();
  const { loaded, txs, budgets, monthlyBudget, rollover, recurringRules } = useStore();
  // Show the system prompt at most once per launch; Settings can ask again.
  const asked = useRef(false);
  const queue = useRef(Promise.resolve());
  const quietHours = useMemo<QuietHours>(
    () => ({ enabled: quietHoursEnabled, start: quietHoursStart, end: quietHoursEnd }),
    [quietHoursEnabled, quietHoursStart, quietHoursEnd],
  );

  // Not on the first visit: by the third entry it's clear what the reminders are for.
  const settledIn = txs.length >= 3;
  const allowed = useCallback(async () => {
    const ask = settledIn && !asked.current;
    if (ask) asked.current = true;
    return notificationPermission(ask);
  }, [settledIn]);

  // Taps, including the one that launched the app from a closed state.
  useEffect(() => {
    if (!notificationsSupported || !onboarded) return;
    const open = (n: Notifications.Notification) => {
      const kind = (n.request.content.data as { kind?: NotifyKind } | null)?.kind;
      if (kind && kind in NOTIFY_ROUTE) router.push(NOTIFY_ROUTE[kind] as never);
      Notifications.clearLastNotificationResponse();
    };
    const last = Notifications.getLastNotificationResponse();
    if (last?.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) open(last.notification);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      if (r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) open(r.notification);
    });
    return () => sub.remove();
  }, [onboarded]);

  // GitHub Releases is checked on launch/resume and hourly while Tally stays open.
  // The secure-store throttle limits network checks to one per six hours.
  useEffect(() => {
    if (!notificationsSupported || !loaded || !onboarded) return;
    let alive = true;
    let checking = false;
    const check = async () => {
      if (!alive || checking) return;
      checking = true;
      try {
        const update = await getUpdateToNotify();
        if (!update || !alive) return;
        const posted = await notifyAppUpdate(update.buildNumber);
        if (posted && alive) await markUpdateNotified(update.androidVersionCode);
      } catch (e) {
        console.warn('Could not check for Tally updates', e);
      } finally {
        checking = false;
      }
    };
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    const interval = setInterval(() => void check(), 60 * 60 * 1000);
    return () => {
      alive = false;
      sub.remove();
      clearInterval(interval);
    };
  }, [loaded, onboarded]);

  const now = useNow();
  const today = startOfDay(now).getTime();
  const loggedToday = parseDays(noSpendDays).includes(dayKey(now)) || txs.some((t) => new Date(t.date).getTime() >= today && t.type !== 'transfer');
  useEffect(() => {
    if (!notificationsSupported || !loaded || !onboarded) return;
    queue.current = queue.current
      .then(async () => scheduleDailyReminders(dailyReminder && (await allowed()), reminderHour, loggedToday, quietHours))
      .catch((e) => console.warn('Could not schedule daily reminders', e));
  }, [loaded, onboarded, dailyReminder, reminderHour, loggedToday, quietHours, allowed]);

  useEffect(() => {
    if (!notificationsSupported || !loaded || !onboarded) return;
    const due = recurringRules.some((r) => r.active && r.type === 'expense');
    queue.current = queue.current
      .then(async () => scheduleBillReminders(recurringRules, billReminders && due && (await allowed()), quietHours))
      .catch((e) => console.warn('Could not schedule bill reminders', e));
  }, [loaded, onboarded, recurringRules, billReminders, quietHours, allowed]);

  useEffect(() => {
    if (!notificationsSupported || !loaded || !onboarded || !budgetAlerts) return;
    const now = new Date();
    const monthTx = between(txs, startOfMonth(now), addDays(startOfDay(now), 1));
    const by = byCategory(monthTx);
    const hits: Hit[] = [];
    for (const c of expenseCategories()) {
      const limit = budgets[c.id] ?? 0;
      const spent = by[c.id] ?? 0;
      for (const level of crossed(spent, limit)) hits.push({ key: `${c.id}:${level}`, id: c.id, level, spent, limit });
    }
    const total = monthlyBudget + carriedInto(rollover, txs, now);
    const spentAll = sum(monthTx, 'expense');
    for (const level of crossed(spentAll, total)) hits.push({ key: `total:${level}`, id: 'total', level, spent: spentAll, limit: total });
    if (!hits.length) return;

    const month = `${now.getFullYear()}-${now.getMonth() + 1}`;
    queue.current = queue.current
      .then(async () => {
        const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'alertsSent');
        let sent: Sent = { month, keys: [] };
        try {
          if (row) sent = JSON.parse(row.value) as Sent;
        } catch {}
        if (sent.month !== month) sent = { month, keys: [] };
        const fresh = hits.filter((h) => !sent.keys.includes(h.key));
        if (!fresh.length) return;
        sent.keys.push(...fresh.map((h) => h.key));
        await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'alertsSent', JSON.stringify(sent));
        if (!(await allowed())) return;
        // Passing 100% in one go says enough; skip its 80% alert.
        const show = fresh.filter((h) => !(h.level === 80 && fresh.some((o) => o.id === h.id && o.level === 100)));
        if (show.length > 3) {
          await notifyNow('A few budgets want a word 👀', `${show.length} of them passed 80% this month.`, 'budget', quietHours);
          return;
        }
        for (const h of show) {
          const { title, body } = budgetAlertText(h.id, h.level, h.spent, h.limit, month);
          await notifyNow(title, body, 'budget', quietHours);
        }
      })
      .catch((e) => console.warn('Could not send budget alert', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, onboarded, budgetAlerts, txs, budgets, monthlyBudget, rollover, allowed]);

  useEffect(() => {
    if (!notificationsSupported || !loaded || !onboarded || !smartCheckups) return;
    let active = true;
    const check = async () => {
      try {
        const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'smartCheckupState');
        let history: { lastCheckedAt: number; lastNotifiedAt: number; fingerprint: string } = {
          lastCheckedAt: 0,
          lastNotifiedAt: 0,
          fingerprint: '',
        };
        try {
          if (row) history = { ...history, ...(JSON.parse(row.value) as Partial<typeof history>) };
        } catch {
          // A damaged checkup throttle is safe to reset; transaction data is not affected.
        }

        const now = Date.now();
        const recentCount = txs.filter((tx) => tx.type === 'expense' && now - new Date(tx.date).getTime() <= 7 * 86400000).length;
        const interval = recentCount >= 12 ? 12 * 3600000 : recentCount >= 4 ? 24 * 3600000 : 72 * 3600000;
        if (now - history.lastCheckedAt < interval) return;

        const budgetWithRollover = monthlyBudget + carriedInto(rollover, txs, new Date(now));
        const signal = findFinancialCheckup(txs, budgetWithRollover, new Date(now));
        const notificationCooldown = signal?.severity === 'high' ? 24 * 3600000 : 48 * 3600000;
        const mayNotify = !!signal
          && signal.fingerprint !== history.fingerprint
          && now - history.lastNotifiedAt >= notificationCooldown
          && await notificationPermission(false);

        if (mayNotify && signal && active) {
          await notifyNow(signal.title, signal.body, 'checkup', quietHours);
          history.lastNotifiedAt = now;
          history.fingerprint = signal.fingerprint;
        }
        history.lastCheckedAt = now;
        if (active) {
          await db.runAsync(
            'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
            'smartCheckupState',
            JSON.stringify(history),
          );
        }
      } catch (e) {
        console.warn('Could not evaluate local financial checkup', e);
      }
    };

    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [db, loaded, onboarded, smartCheckups, txs, monthlyBudget, rollover, quietHours]);

  return null;
}
