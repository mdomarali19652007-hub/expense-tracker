import { currencyInfo, DEFAULT_CURRENCY, type CurrencyInfo } from './currency';

// The active currency. Settings calls setCurrency() on load and on change; the app re-renders
// its tree when it changes, so every amount picks up the new symbol.
let active: CurrencyInfo = currencyInfo(DEFAULT_CURRENCY);

export function setCurrency(code: string) {
  active = currencyInfo(code);
}

export const currencySymbol = () => active.symbol;
export const currencyDecimals = () => active.decimals;
export const currencyCode = () => active.code;

/** Whole part with thousands separators, and the minor units ("" for currencies without them). */
export function splitMoney(n: number) {
  const [whole, cents = ''] = Math.abs(n).toFixed(active.decimals).split('.');
  return { whole: whole.replace(/\B(?=(\d{3})+(?!\d))/g, ','), cents };
}

export function money(n: number, opts: { sign?: boolean; cents?: boolean } = {}) {
  const { whole, cents } = splitMoney(n);
  const sign = opts.sign ? (n < 0 ? '-' : '+') : n < 0 ? '-' : '';
  const tail = opts.cents === false || !cents ? '' : `.${cents}`;
  return `${sign}${active.symbol}${whole}${tail}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const weekdayShort = (d: Date) => DAYS[d.getDay()];
export const monthLong = (d: Date) => MONTHS_LONG[d.getMonth()];

export function dayLabel(d: Date, now = new Date()) {
  const a = new Date(d).setHours(0, 0, 0, 0);
  const b = new Date(now).setHours(0, 0, 0, 0);
  const diff = Math.round((b - a) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function timeLabel(d: Date) {
  const h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, "0");
  return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? "AM" : "PM"}`;
}

/** "Oct 13" — or "Oct 13, 2025" when not this year. */
export function shortDate(d: Date, now = new Date()) {
  const base = `${MONTHS_LONG[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
  return d.getFullYear() === now.getFullYear()
    ? base
    : `${base}, ${d.getFullYear()}`;
}

const DAYS_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function fullDate(d: Date) {
  return `${DAYS_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

export function methodLabel(
  method: "card" | "cash" | "bank",
  type: "expense" | "income",
) {
  if (method === "card") return "Visa debit •••• 4821";
  if (method === "cash") return "Cash";
  return type === "income"
    ? "Checking account •••• 0917"
    : "Bank transfer •••• 0917";
}

/** Short, stable reference code derived from the transaction id. */
export function txRef(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++)
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return `TLY-${(h >>> 0).toString(36).toUpperCase().padStart(7, "0")}`;
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h < 5) return "Still up";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}
