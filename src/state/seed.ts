import type { CategoryId, ExpenseCategoryId, TxType } from '@/lib/categories';
import type { Method, Tx } from '@/lib/stats';

const NOTES: Record<string, string> = {
  'Shwapno': 'Weekly groceries',
  'Meena Bazar': 'Weekly groceries',
  'Salary · Northwind': 'Monthly salary',
  'Freelance · Logo project': 'Logo + brand kit for a local café',
  'Gym membership': 'Monthly plan, renews automatically',
  'House rent': 'Paid to the landlord by bKash',
};

// Deterministic PRNG so the demo data looks the same on every launch.
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** About two months of believable history, always ending today. */
export function buildSeed(now = new Date()): Tx[] {
  const rnd = mulberry32(20261214);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const out: Tx[] = [];

  const push = (
    ago: number,
    hour: number,
    title: string,
    amount: number,
    category: CategoryId,
    type: TxType = 'expense',
  ) => {
    const d = new Date(now);
    d.setDate(d.getDate() - ago);
    d.setHours(hour, Math.floor(rnd() * 59), 0, 0);
    if (d > now) d.setTime(now.getTime() - (out.length % 5 + 1) * 23 * 60000);
    const method: Method =
      type === 'income' || category === 'bills' ? 'bank' : category === 'food' && rnd() < 0.2 ? 'cash' : 'card';
    out.push({
      id: `seed-${out.length}`,
      title,
      amount: Math.round(amount), // whole taka
      category,
      type,
      date: d.toISOString(),
      method,
      note: NOTES[title],
    });
  };

  for (let ago = 0; ago < 62; ago++) {
    const d = new Date(now);
    d.setDate(d.getDate() - ago);
    const dom = d.getDate();
    const dow = d.getDay();

    if (dom === 1) push(ago, 9, 'Salary · Northwind', 85000, 'salary', 'income');
    if (dom === 12 || dom === 26)
      push(ago, 16, 'Freelance · Logo project', 8000 + Math.round(rnd() * 12000), 'freelance', 'income');
    if (dom === 2) push(ago, 10, 'House rent', 22000, 'bills');
    if (dom === 3) push(ago, 7, 'Gym membership', 2500, 'health');
    if (dom === 5) push(ago, 10, 'DESCO electricity', 1450 + Math.round(rnd() * 600), 'bills');
    if (dom === 7) push(ago, 17, 'Coaching fee', 2500, 'education');
    if (dom === 8) push(ago, 20, 'Netflix', 1100, 'fun');
    if (dom === 10) push(ago, 11, 'Home internet', 1200, 'bills');
    if (dom === 15) push(ago, 8, 'Spotify Premium', 299, 'fun');
    if (dom === 18) push(ago, 9, 'Grameenphone recharge', 500, 'bills');

    const daily: [number, number, string[], number, number, ExpenseCategoryId][] = [
      [0.7, 8, ['North End Coffee', 'Tong er cha', 'Gloria Jean’s'], 60, 340, 'food'],
      [0.35, 13, ['Kacchi Bhai', 'Sultan’s Dine', 'Takeout', 'Foodpanda order'], 250, 600, 'food'],
      [0.12, 18, ['Shwapno', 'Meena Bazar'], 1800, 2600, 'food'],
      [0.4, 9, ['Pathao ride', 'Uber', 'CNG auto', 'Rickshaw'], 60, 420, 'transport'],
      [0.08, 15, ['Daraz', 'Aarong', 'Yellow', 'Bashundhara City'], 900, 5500, 'shopping'],
      [0.05, 17, ['Lazz Pharma', 'Doctor visit'], 300, 1200, 'health'],
    ];
    for (const [p, hour, names, min, span, cat] of daily) {
      if (rnd() < p) push(ago, hour, pick(names), min + rnd() * span, cat);
    }
    if ((dow === 5 || dow === 6) && rnd() < 0.45)
      push(ago, 21, pick(['Star Cineplex', 'Bowling at Jamuna', 'Steam', 'Dinner out']), 400 + rnd() * 1400, 'fun');
  }

  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export const SEED_BUDGETS: Record<ExpenseCategoryId, number> = {
  food: 20000,
  transport: 7000,
  shopping: 10000,
  bills: 28000,
  education: 3000,
  fun: 4000,
  health: 5000,
  other: 2000,
};
