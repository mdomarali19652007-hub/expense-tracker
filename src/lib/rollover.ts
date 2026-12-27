import { startOfMonth, type Tx } from './stats';

/**
 * Carrying unused budget into the next month. Only the choice and each month's budget are saved;
 * the amount is worked out from the transactions, so fixing an old entry fixes the carry-over too.
 */
export type Rollover = {
  on: boolean;
  /** First month ("2026-12") whose leftover counts: the month it was switched on. */
  since: string;
  /** The monthly budget as it stood in each month it was set or changed. */
  budgets: Record<string, number>;
  /** Month it was switched off, so an accidental tap can be undone without losing the carry-over. */
  offIn?: string;
};

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export const startRollover = (budget: number, now = new Date()): Rollover => ({ on: true, since: keyOf(now), budgets: { [keyOf(now)]: budget } });

export function switchRollover(r: Rollover | null, on: boolean, budget: number, now = new Date()): Rollover | null {
  const month = keyOf(now);
  if (!on) return r && { ...r, on: false, offIn: month };
  if (r?.on) return r;
  if (r?.offIn === month) return { on: true, since: r.since, budgets: { ...r.budgets, [month]: budget } };
  return startRollover(budget, now);
}

/** Notes a new budget from this month on; earlier months keep the one they had. */
export const withBudget = (r: Rollover, budget: number, now = new Date()): Rollover => ({ ...r, budgets: { ...r.budgets, [keyOf(now)]: budget } });

/** Unused budget from earlier months. Never negative: overspending doesn't shrink the next month. */
export function carriedInto(r: Rollover | null, txs: Tx[], now = new Date()): number {
  if (!r?.on) return 0;
  const spent: Record<string, number> = {};
  for (const t of txs) {
    if (t.type !== 'expense') continue;
    const k = keyOf(new Date(t.date));
    spent[k] = (spent[k] ?? 0) + t.amount;
  }
  const [year, month] = r.since.split('-').map(Number);
  let budget = r.budgets[r.since] ?? 0;
  let carried = 0;
  for (let d = new Date(year, month - 1, 1); d < startOfMonth(now); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const k = keyOf(d);
    budget = r.budgets[k] ?? budget;
    carried = Math.max(0, carried + budget - (spent[k] ?? 0));
  }
  // Without a budget this month there is nothing to add the leftover to.
  if (!(r.budgets[keyOf(now)] ?? budget)) return 0;
  return Math.round(carried * 100) / 100;
}

/** Reads the saved row; anything malformed counts as never switched on. */
export function parseRollover(text: string | undefined): Rollover | null {
  if (!text) return null;
  try {
    const r = JSON.parse(text) as Partial<Rollover> | null;
    if (!r || typeof r.since !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(r.since) || !r.budgets || typeof r.budgets !== 'object') return null;
    const budgets = Object.fromEntries(Object.entries(r.budgets).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)));
    return { on: r.on === true, since: r.since, budgets, ...(typeof r.offIn === 'string' ? { offIn: r.offIn } : {}) };
  } catch {
    return null;
  }
}
