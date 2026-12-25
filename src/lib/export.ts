import { categoryOf } from './categories';
import { currencyCode, money, monthLong } from './format';
import { byCategory, sum, type Account, type Tx } from './stats';

export type Range = { key: string; label: string; start: Date | null; end: Date };

/** The ranges the export screen offers. `month` adds that month first, for exports from Reports. */
export function exportRanges(now = new Date(), month?: Date): Range[] {
  const m = (offset: number) => new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const named = (start: Date): Range => ({
    key: `m-${start.getFullYear()}-${start.getMonth()}`,
    label: `${monthLong(start)} ${start.getFullYear()}`,
    start,
    end: new Date(start.getFullYear(), start.getMonth() + 1, 1),
  });
  const ranges: Range[] = [
    { ...named(m(0)), label: 'This month' },
    { ...named(m(-1)), label: 'Last month' },
    { key: '3m', label: 'Last 3 months', start: m(-2), end: m(1) },
    { key: 'all', label: 'All time', start: null, end: m(1) },
  ];
  if (month && !ranges.some((r) => r.key === named(month).key)) ranges.unshift(named(month));
  return ranges;
}

export const inRange = (txs: Tx[], r: Range) =>
  txs.filter((t) => {
    const d = new Date(t.date);
    return (!r.start || d >= r.start) && d < r.end;
  });

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Quotes a CSV cell when it holds a comma, quote or line break, and defuses spreadsheet formulas. */
function cell(v: string | number | undefined) {
  let s = v === undefined ? '' : String(v);
  if (/^[=+\-@]/.test(s) && typeof v === 'string') s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Oldest first, one row per transaction. Starts with a BOM so Excel reads ৳ and Bangla text correctly. */
export function toCsv(txs: Tx[], accounts: Account[]) {
  const acc = (id?: string) => accounts.find((a) => a.id === id)?.name ?? '';
  const head = ['Date', 'Type', 'Title', 'Category', `Amount (${currencyCode()})`, 'Account', 'To account', 'Note'];
  const rows = [...txs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) =>
      [
        isoDay(new Date(t.date)),
        t.type,
        t.title,
        t.type === 'transfer' ? '' : categoryOf(t.category).label,
        // Spending is negative so a SUM over the column gives the net.
        (t.type === 'expense' ? -t.amount : t.amount).toFixed(2),
        acc(t.accountId),
        acc(t.toAccountId),
        t.note,
      ]
        .map(cell)
        .join(','),
    );
  return `﻿${[head.join(','), ...rows].join('\r\n')}\r\n`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A printable A4 statement: totals, spending by category, then every transaction. */
export function toHtml(txs: Tx[], accounts: Account[], range: Range, name: string) {
  const income = sum(txs, 'income');
  const expense = sum(txs, 'expense');
  const cats = Object.entries(byCategory(txs))
    .filter(([, v]) => (v ?? 0) > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const acc = (id?: string) => accounts.find((a) => a.id === id)?.name ?? '';
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const period = range.start ? `${isoDay(range.start)} to ${isoDay(new Date(range.end.getTime() - 86_400_000))}` : 'All transactions';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  @page { margin: 18mm 14mm; }
  body { font-family: -apple-system, Roboto, 'Noto Sans', 'Noto Sans Bengali', sans-serif; color: #151A23; font-size: 11px; }
  h1 { font-size: 22px; margin: 0; } .sub { color: #6B7280; margin: 4px 0 18px; }
  .tiles { display: flex; gap: 10px; margin-bottom: 18px; }
  .tile { flex: 1; border: 1px solid #E5E7EB; border-radius: 10px; padding: 10px 12px; }
  .tile b { display: block; font-size: 16px; margin-top: 4px; }
  h2 { font-size: 13px; margin: 18px 0 6px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; color: #6B7280; font-weight: 600; border-bottom: 1px solid #D1D5DB; padding: 6px 4px; }
  td { border-bottom: 1px solid #F0F1F3; padding: 5px 4px; vertical-align: top; }
  td.n, th.n { text-align: right; white-space: nowrap; } .in { color: #17985A; } .muted { color: #6B7280; }
  </style></head><body>
  <h1>${esc(range.label)} statement</h1>
  <div class="sub">${esc(name ? `${name} · ` : '')}${period} · ${txs.length} transactions · ${currencyCode()}</div>
  <div class="tiles">
    <div class="tile">Money in<b class="in">${money(income)}</b></div>
    <div class="tile">Money out<b>${money(expense)}</b></div>
    <div class="tile">${income - expense >= 0 ? 'Kept' : 'Overspent'}<b>${money(Math.abs(income - expense))}</b></div>
  </div>
  ${
    cats.length
      ? `<h2>Spending by category</h2><table><tr><th>Category</th><th class="n">Spent</th><th class="n">Share</th></tr>${cats
          .map(([id, v]) => `<tr><td>${esc(categoryOf(id).label)}</td><td class="n">${money(v ?? 0)}</td><td class="n">${Math.round(((v ?? 0) / expense) * 100)}%</td></tr>`)
          .join('')}</table>`
      : ''
  }
  <h2>Transactions</h2>
  <table><tr><th>Date</th><th>Title</th><th>Category</th><th>Account</th><th class="n">Amount</th></tr>${sorted
    .map((t) => {
      const transfer = t.type === 'transfer';
      const amount = transfer ? money(t.amount) : money(t.type === 'income' ? t.amount : -t.amount, { sign: true });
      return `<tr><td>${isoDay(new Date(t.date))}</td><td>${esc(t.title)}${t.note ? `<div class="muted">${esc(t.note)}</div>` : ''}</td><td>${
        transfer ? 'Transfer' : esc(categoryOf(t.category).label)
      }</td><td>${esc(transfer ? `${acc(t.accountId)} → ${acc(t.toAccountId)}` : acc(t.accountId))}</td><td class="n ${t.type === 'income' ? 'in' : ''}">${amount}</td></tr>`;
    })
    .join('')}</table>
  <p class="muted" style="margin-top:18px">Made with Tally on ${isoDay(new Date())}.</p>
  </body></html>`;
}

export const exportFileName = (range: Range, ext: 'csv' | 'pdf') =>
  `tally-${range.key === 'all' ? 'all-time' : range.key === '3m' ? 'last-3-months' : range.start ? `${range.start.getFullYear()}-${pad(range.start.getMonth() + 1)}` : 'export'}.${ext}`;
