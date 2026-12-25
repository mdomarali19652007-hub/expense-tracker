/** Currencies offered in Settings. Symbols and decimals come from Intl, not from this list. */
export const CURRENCIES: { code: string; name: string }[] = [
  { code: 'BDT', name: 'Bangladeshi taka' },
  { code: 'USD', name: 'US dollar' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British pound' },
  { code: 'INR', name: 'Indian rupee' },
  { code: 'PKR', name: 'Pakistani rupee' },
  { code: 'JPY', name: 'Japanese yen' },
  { code: 'CNY', name: 'Chinese yuan' },
  { code: 'KRW', name: 'South Korean won' },
  { code: 'AUD', name: 'Australian dollar' },
  { code: 'CAD', name: 'Canadian dollar' },
  { code: 'CHF', name: 'Swiss franc' },
  { code: 'SGD', name: 'Singapore dollar' },
  { code: 'AED', name: 'UAE dirham' },
  { code: 'SAR', name: 'Saudi riyal' },
  { code: 'TRY', name: 'Turkish lira' },
  { code: 'BRL', name: 'Brazilian real' },
  { code: 'MXN', name: 'Mexican peso' },
  { code: 'ZAR', name: 'South African rand' },
  { code: 'NGN', name: 'Nigerian naira' },
];

export const DEFAULT_CURRENCY = 'BDT';

/**
 * Overrides for the phone's Intl data. Hermes builds differ: some return "BDT" or "Tk" for the
 * taka, and the app fonts carry a ৳ glyph so it renders in-family. Poisha are out of everyday
 * use, so taka amounts show whole.
 */
const PINNED: Record<string, { symbol: string; decimals: number }> = { BDT: { symbol: '৳', decimals: 0 } };

export type CurrencyInfo = { code: string; symbol: string; decimals: number };

/** Narrow symbol ("$", "€", "৳") and minor-unit digits for a currency code. */
export function currencyInfo(code: string): CurrencyInfo {
  const pinned = PINNED[code];
  if (pinned) return { code, ...pinned };
  try {
    const f = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' });
    const symbol = f.formatToParts(0).find((p) => p.type === 'currency')?.value ?? code;
    const decimals = f.resolvedOptions().maximumFractionDigits ?? 2;
    return { code, symbol, decimals };
  } catch {
    // Older Intl builds without narrowSymbol or formatToParts: show the code itself.
    return { code, symbol: `${code} `, decimals: 2 };
  }
}
