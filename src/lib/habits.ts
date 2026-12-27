import { money } from './format';
import { addDays, between, byCategory, startOfDay, startOfMonth, sum, type Tx } from './stats';

/** Entries a schedule made by itself (see processDueRecurring). They say nothing about what someone logs. */
const automatic = (t: Tx) => t.id.startsWith('rec-');

/** Rounded, so adding up decimals can't leave a stray 0.0000001. */
const cents = (n: number) => Math.round(n * 100) / 100;
/** Shows the small units only when there are some, as budget warnings do. */
const short = (n: number) => money(n, { cents: !Number.isInteger(n) });

export type Usual = Pick<Tx, 'title' | 'amount' | 'category' | 'method' | 'accountId'>;

/** Expenses logged at least twice in the last 60 days with the same name, category and amount. */
export function usualExpenses(txs: Tx[], now: Date, max = 4): Usual[] {
  const recent = between(txs, addDays(startOfDay(now), -60), addDays(startOfDay(now), 1));
  const groups = new Map<string, { last: Tx; count: number }>();
  for (const t of recent) {
    if (t.type !== 'expense' || automatic(t)) continue;
    const id = `${t.title.trim().toLowerCase()}|${t.category}|${t.amount}`;
    const g = groups.get(id);
    if (!g) groups.set(id, { last: t, count: 1 });
    else {
      g.count += 1;
      if (t.date > g.last.date) g.last = t;
    }
  }
  return [...groups.values()]
    .filter((g) => g.count >= 2)
    .sort((a, b) => b.count - a.count || b.last.date.localeCompare(a.last.date))
    .slice(0, max)
    .map(({ last }) => ({ title: last.title.trim(), amount: last.amount, category: last.category, method: last.method, accountId: last.accountId }));
}

/** The one useful fact to show after saving `tx`. `txs` already includes it. Null when nothing fits. */
export function savedLine(tx: Tx, txs: Tx[], { limit, budget, label, now }: { limit: number; budget: number; label: string; now: Date }) {
  const today = startOfDay(now);
  const tonight = addDays(today, 1);
  const month = between(txs, startOfMonth(now), tonight);
  if (!month.some((t) => t.id === tx.id)) return null;
  if (tx.type === 'income') return `${short(cents(sum(month, 'income')))} received this month`;
  if (tx.type !== 'expense') return null;
  const left = (of: number, spent: number) => cents(of - spent);
  if (limit > 0) {
    const n = left(limit, byCategory(month)[tx.category] ?? 0);
    return n > 0 ? `${short(n)} left for ${label} this month` : n < 0 ? `${label} is ${short(-n)} over its limit` : `${label} has reached its limit`;
  }
  if (budget > 0) {
    const n = left(budget, sum(month));
    return n < 0 ? `You’re ${short(-n)} over this month’s budget` : `${short(n)} left in your budget this month`;
  }
  return new Date(tx.date) >= today ? `${short(cents(sum(between(txs, today, tonight))))} spent today` : null;
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Days marked "Nothing spent", saved as one line of dates. Anything that isn't a real date is dropped. */
export function parseDays(text: string): string[] {
  const real = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && dayKey(new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8)))) === s;
  return [...new Set(text.split(',').filter(real))].sort();
}
export const markDay = (text: string, day: Date) => parseDays(`${text},${dayKey(day)}`).join(',');
export const unmarkDay = (text: string, day: Date) => parseDays(text).filter((d) => d !== dayKey(day)).join(',');

/** Days with something logged by hand, up to today, plus the ones marked as no-spend. */
export function loggedDays(txs: Tx[], noSpend: string, now: Date) {
  const today = dayKey(now);
  const byHand = txs.filter((t) => t.type !== 'transfer' && !automatic(t)).map((t) => dayKey(new Date(t.date)));
  return new Set([...byHand, ...parseDays(noSpend)].filter((d) => d <= today));
}

/** Marked no-spend days that stayed that way: no expense at all, automatic ones included. */
export function noSpendDays(txs: Tx[], noSpend: string) {
  const spent = new Set(txs.filter((t) => t.type === 'expense').map((t) => dayKey(new Date(t.date))));
  return parseDays(noSpend).filter((d) => !spent.has(d));
}

/** Days in a row that can be missed before a streak starts over. */
const GRACE = 2;

export type Streak = {
  /** Logged days in the current run. Missed days inside it don't count, but don't end it either. */
  days: number;
  today: 'open' | 'logged' | 'nospend';
  /** The last seven days, oldest first. */
  week: boolean[];
};

export function streak(txs: Tx[], noSpend: string, now: Date): Streak {
  const logged = loggedDays(txs, noSpend, now);
  const has = (ago: number) => logged.has(dayKey(addDays(now, -ago)));
  let days = has(0) ? 1 : 0;
  for (let ago = 1, missed = 0; missed <= GRACE; ago++) {
    if (has(ago)) {
      days += 1;
      missed = 0;
    } else missed += 1;
  }
  const today = !has(0) ? 'open' : noSpendDays(txs, noSpend).includes(dayKey(now)) ? 'nospend' : 'logged';
  return { days, today, week: Array.from({ length: 7 }, (_, i) => has(6 - i)) };
}
