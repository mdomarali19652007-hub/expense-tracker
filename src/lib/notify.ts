import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { categoryOf, keepsName } from './categories';
import { billTitle, budgetTitle, dailyReminder } from '@/lib/copy';
import { money } from './format';
import type { RecurringRule } from './stats';

/** Local notifications only exist in the phone app; on web every call here is a no-op. */
export const notificationsSupported = Platform.OS !== 'web';

const CHANNEL = 'reminders';
let handlerSet = false;

function setHandler() {
  if (handlerSet || !notificationsSupported) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/**
 * True when the app may post notifications. With `ask`, shows the system prompt if it still can.
 * Android 13+ only offers the prompt once a channel exists, so the channel is made first.
 */
export async function notificationPermission(ask: boolean) {
  if (!notificationsSupported) return false;
  setHandler();
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Budgets and bills',
        // eslint-plugin-import can't see this enum through the package's re-exports; TypeScript can.
        // eslint-disable-next-line import/namespace
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!ask || !current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch (e) {
    console.warn('Notification permission failed', e);
    return false;
  }
}

export type NotifyKind = 'budget' | 'bill' | 'daily' | 'app_update';

/** Where tapping each kind of notification lands. */
export const NOTIFY_ROUTE: Record<NotifyKind, '/budgets' | '/recurring' | '/add' | '/update'> = {
  budget: '/budgets',
  bill: '/recurring',
  daily: '/add',
  app_update: '/update',
};

/** Posts an update notice only when Android notification permission is already granted. */
export async function notifyAppUpdate(buildNumber: number) {
  if (!(await notificationPermission(false))) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('app-updates', {
      name: 'App updates',
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Tally update available',
      body: `Build ${buildNumber} is ready. Open Tally to download and install it.`,
      data: { kind: 'app_update', buildNumber },
    },
    trigger: Platform.OS === 'android' ? { channelId: 'app-updates' } : null,
  });
  return true;
}

async function cancelKind(kind: NotifyKind) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as { kind?: string } | null)?.kind === kind)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/**
 * Replaces the daily reminders with one a day for the next week at `hour`. Today is skipped when
 * something was already logged or the hour has passed, so it only nudges on days that need it.
 * Re-run whenever transactions change; a week ahead covers days the app isn't opened.
 */
export async function scheduleDailyReminders(enabled: boolean, hour: number, loggedToday: boolean) {
  if (!notificationsSupported) return;
  await cancelKind('daily');
  if (!enabled) return;
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour);
    if (i === 0 && (loggedToday || at.getTime() <= now.getTime())) continue;
    await Notifications.scheduleNotificationAsync({
      content: { ...dailyReminder(at), data: { kind: 'daily' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}

/** Posts a notification right away. */
export async function notifyNow(title: string, body: string) {
  if (!notificationsSupported) return;
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { kind: 'budget' } },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
  });
}

/** The budget thresholds that `spent` has crossed against `limit`: 80 and/or 100. */
export function crossed(spent: number, limit: number): (80 | 100)[] {
  if (limit <= 0) return [];
  const r = spent / limit;
  return r >= 1 ? [80, 100] : r >= 0.8 ? [80] : [];
}

export function budgetAlertText(id: string | 'total', level: 80 | 100, spent: number, limit: number, month: string) {
  const title = budgetTitle(id, id === 'total' ? '' : categoryOf(id).label, level, keepsName(id), id + month);
  const name = id === 'total' ? 'your monthly budget' : `your ${categoryOf(id).label} budget`;
  return level === 100
    ? { title, body: `You’ve spent ${money(spent, { cents: false })} of ${name} (${money(limit, { cents: false })}). It resets next month.` }
    : { title, body: `${money(limit - spent, { cents: false })} left in ${name} this month.` };
}

/**
 * Replaces every scheduled bill reminder with one per active recurring expense:
 * 9am the day before it is due, or 9am on the day if that has already passed.
 */
export async function scheduleBillReminders(rules: RecurringRule[], enabled: boolean) {
  if (!notificationsSupported) return;
  await cancelKind('bill');
  if (!enabled) return;

  const now = Date.now();
  for (const r of rules) {
    if (!r.active || r.type !== 'expense') continue;
    const due = new Date(r.nextDate);
    const dayBefore = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, 9);
    const onDay = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 9);
    const at = dayBefore.getTime() > now ? dayBefore : onDay.getTime() > now ? onDay : null;
    if (!at) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: billTitle(r.title, at === dayBefore ? 'tomorrow' : 'today', r.category !== 'health', r.id + r.nextDate),
        body: `${money(r.amount)}. Tally will log it for you.`,
        data: { kind: 'bill', ruleId: r.id },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}
