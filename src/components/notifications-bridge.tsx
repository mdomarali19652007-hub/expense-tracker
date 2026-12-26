import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppState } from 'react-native';
import { useEffect, useRef } from 'react';

import { getUpdateToNotify, markUpdateNotified } from '@/lib/app-updates';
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
} from '@/lib/notify';
import { addDays, between, byCategory, startOfDay, startOfMonth, sum } from '@/lib/stats';
import { useSettings } from '@/state/settings';
import { carriedInto } from '@/lib/rollover';
import { useNow } from '@/lib/use-now';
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
  const { loaded, txs, budgets, monthlyBudget, rollover, recurringRules } = useStore();
  const { onboarded, budgetAlerts, billReminders, dailyReminder, reminderHour } = useSettings();
  // Show the system prompt at most once per launch; Settings can ask again.
  const asked = useRef(false);
  // Runs one job at a time, so two quick saves can't both send the same alert.
  const queue = useRef(Promise.resolve());

  const allowed = async () => {
    const ok = await notificationPermission(!asked.current);
    asked.current = true;
    return ok;
  };

  // Taps, including the one that launched the app from a closed state.
  useEffect(() => {
    if (!notificationsSupported || !onboarded) return;
    const open = (n: Notifications.Notification) => {
      const kind = (n.request.content.data as { kind?: NotifyKind } | null)?.kind;
      if (kind && kind in NOTIFY_ROUTE) router.push(NOTIFY_ROUTE[kind]);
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

  const today = startOfDay(useNow()).getTime();
  const loggedToday = txs.some((t) => new Date(t.date).getTime() >= today && t.type !== 'transfer');
  useEffect(() => {
    if (!notificationsSupported || !loaded || !onboarded) return;
    queue.current = queue.current
      .then(async () => scheduleDailyReminders(dailyReminder && (await allowed()), reminderHour, loggedToday))
      .catch((e) => console.warn('Could not schedule daily reminders', e));
  }, [loaded, onboarded, dailyReminder, reminderHour, loggedToday]);

  useEffect(() => {
    if (!notificationsSupported || !loaded || !onboarded) return;
    const due = recurringRules.some((r) => r.active && r.type === 'expense');
    queue.current = queue.current
      .then(async () => scheduleBillReminders(recurringRules, billReminders && due && (await allowed())))
      .catch((e) => console.warn('Could not schedule bill reminders', e));
  }, [loaded, onboarded, recurringRules, billReminders]);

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
          await notifyNow('A few budgets want a word 👀', `${show.length} of them passed 80% this month.`);
          return;
        }
        for (const h of show) {
          const { title, body } = budgetAlertText(h.id, h.level, h.spent, h.limit, month);
          await notifyNow(title, body);
        }
      })
      .catch((e) => console.warn('Could not send budget alert', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, onboarded, budgetAlerts, txs, budgets, monthlyBudget, rollover]);

  return null;
}
