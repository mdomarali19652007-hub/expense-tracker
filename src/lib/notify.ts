import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { categoryOf, keepsName } from './categories';
import { billTitle, budgetTitle, dailyReminder } from '@/lib/copy';
import { money } from './format';
import type { RecurringRule } from './stats';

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

/** True when the app may post notifications. With ask=true, request permission when possible. */
export async function notificationPermission(ask: boolean) {
  if (!notificationsSupported) return false;
  setHandler();
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Budgets, bills and checkups',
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

export type NotifyKind = 'budget' | 'bill' | 'daily' | 'app_update' | 'checkup';
export type QuietHours = { enabled: boolean; start: number; end: number };

export const NOTIFY_ROUTE: Record<NotifyKind, '/budgets' | '/recurring' | '/add' | '/update' | '/insights'> = {
  budget: '/budgets',
  bill: '/recurring',
  daily: '/add',
  app_update: '/update',
  checkup: '/insights',
};

/** Moves a notification scheduled during quiet hours to the next quiet-hours end. */
export function deferUntilQuietHoursEnd(at: Date, quiet?: QuietHours) {
  if (!quiet?.enabled || quiet.start === quiet.end) return at;
  const hour = at.getHours() + at.getMinutes() / 60;
  const isQuiet = quiet.start < quiet.end
    ? hour >= quiet.start && hour < quiet.end
    : hour >= quiet.start || hour < quiet.end;
  if (!isQuiet) return at;

  const next = new Date(at);
  next.setHours(quiet.end, 0, 0, 0);
  if (next.getTime() <= at.getTime()) next.setDate(next.getDate() + 1);
  return next;
}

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
      body: 'Build ' + buildNumber + ' is ready. Open Tally to download and install it.',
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

/** Replace the daily reminder series. Quiet hours defer each scheduled reminder to the next allowed time. */
export async function scheduleDailyReminders(enabled: boolean, hour: number, loggedToday: boolean, quiet?: QuietHours) {
  if (!notificationsSupported) return;
  await cancelKind('daily');
  if (!enabled) return;
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour);
    if (i === 0 && (loggedToday || candidate.getTime() <= now.getTime())) continue;
    const at = deferUntilQuietHoursEnd(candidate, quiet);
    if (at.getTime() <= now.getTime()) continue;
    await Notifications.scheduleNotificationAsync({
      content: { ...dailyReminder(at), data: { kind: 'daily' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}

/** Posts now, or at the end of quiet hours. */
export async function notifyNow(title: string, body: string, kind: NotifyKind = 'budget', quiet?: QuietHours) {
  if (!notificationsSupported) return;
  const now = new Date();
  const at = deferUntilQuietHoursEnd(now, quiet);
  const trigger = at.getTime() > now.getTime()
    ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL }
    : Platform.OS === 'android' ? { channelId: CHANNEL } : null;
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { kind } },
    trigger,
  });
}

/** The budget thresholds that spent has crossed against limit: 80 and/or 100. */
export function crossed(spent: number, limit: number): (80 | 100)[] {
  if (limit <= 0) return [];
  const ratio = spent / limit;
  return ratio >= 1 ? [80, 100] : ratio >= 0.8 ? [80] : [];
}

export function budgetAlertText(id: string | 'total', level: 80 | 100, spent: number, limit: number, month: string) {
  const title = budgetTitle(id, id === 'total' ? '' : categoryOf(id).label, level, keepsName(id), id + month);
  const name = id === 'total' ? 'your monthly budget' : 'your ' + categoryOf(id).label + ' budget';
  return level === 100
    ? { title, body: 'You’ve spent ' + money(spent, { cents: false }) + ' of ' + name + ' (' + money(limit, { cents: false }) + '). It resets next month.' }
    : { title, body: money(limit - spent, { cents: false }) + ' left in ' + name + ' this month.' };
}

/** Replace scheduled bill reminders with one per active recurring expense. */
export async function scheduleBillReminders(rules: RecurringRule[], enabled: boolean, quiet?: QuietHours) {
  if (!notificationsSupported) return;
  await cancelKind('bill');
  if (!enabled) return;

  const now = Date.now();
  for (const rule of rules) {
    if (!rule.active || rule.type !== 'expense') continue;
    const due = new Date(rule.nextDate);
    const dayBefore = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, 9);
    const onDay = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 9);
    const candidate = dayBefore.getTime() > now ? dayBefore : onDay.getTime() > now ? onDay : null;
    if (!candidate) continue;
    const label = candidate.getTime() === dayBefore.getTime() ? 'tomorrow' : 'today';
    const at = deferUntilQuietHoursEnd(candidate, quiet);
    if (at.getTime() <= now) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: billTitle(rule.title, label, rule.category !== 'health', rule.id + rule.nextDate),
        data: { kind: 'bill', ruleId: rule.id },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}