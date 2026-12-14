let currency = 'USD';
let formatter = makeFormatter('USD');
let compactFormatter = makeFormatter('USD', true);

function makeFormatter(code: string, compact = false) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: code,
    ...(compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
  });
}

export function setCurrency(code: string) {
  if (code === currency) return;
  currency = code;
  formatter = makeFormatter(code);
  compactFormatter = makeFormatter(code, true);
}

export function getCurrency() {
  return currency;
}

/** Format integer cents as currency, e.g. 123456 -> "$1,234.56". */
export function formatMoney(cents: number, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const f = opts.compact ? compactFormatter : formatter;
  const s = f.format(Math.abs(cents) / 100);
  if (cents < 0) return '−' + s;
  if (opts.sign && cents > 0) return '+' + s;
  return s;
}

/** The currency symbol on its own, e.g. "$". */
export function currencySymbol(): string {
  const part = formatter.formatToParts(0).find((p) => p.type === 'currency');
  return part?.value ?? currency;
}

/**
 * Parse user or bank text into integer cents.
 * Handles "$1,234.56", "-12.5", "(45.00)", "1.234,56" is NOT supported (dot decimal only).
 * Returns null when the text has no number.
 */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : null;
  let s = input.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    negative = true;
    s = s.slice(0, -1);
  }
  if (s.includes('-') || s.includes('−')) negative = true;
  s = s.replace(/[^0-9.]/g, '');
  if (!s || s === '.') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const cents = Math.round(n * 100);
  return negative ? -cents : cents;
}

/** Cents -> plain editable string, e.g. 123456 -> "1234.56". */
export function centsToInput(cents: number): string {
  if (!cents) return '';
  return (cents / 100).toFixed(2).replace(/\.00$/, '');
}
