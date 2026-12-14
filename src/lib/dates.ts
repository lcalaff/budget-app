import { addMonths as dfAddMonths, format, isValid, parseISO, lastDayOfMonth } from 'date-fns';

/** Today as yyyy-MM-dd in local time. */
export function today(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function toISODate(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

export function fromISODate(s: string): Date {
  return parseISO(s);
}

/** yyyy-MM for a yyyy-MM-dd date. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function currentMonth(): string {
  return monthOf(today());
}

export function shiftMonth(month: string, n: number): string {
  return format(dfAddMonths(parseISO(month + '-01'), n), 'yyyy-MM');
}

/** [first day, last day] of a month, as yyyy-MM-dd. */
export function monthRange(month: string): [string, string] {
  const start = parseISO(month + '-01');
  return [month + '-01', format(lastDayOfMonth(start), 'yyyy-MM-dd')];
}

export function monthLabel(month: string, short = false): string {
  return safeFormat(month + '-01', short ? 'MMM yy' : 'MMMM yyyy');
}

/** Inclusive list of months from a to b (yyyy-MM). */
export function monthsBetween(a: string, b: string): string[] {
  const out: string[] = [];
  let m = a;
  let guard = 0;
  while (m <= b && guard++ < 1200) {
    out.push(m);
    m = shiftMonth(m, 1);
  }
  return out;
}

function safeFormat(date: string, pattern: string): string {
  const d = parseISO(date);
  return isValid(d) ? format(d, pattern) : date || 'No date';
}

export function prettyDate(date: string): string {
  return safeFormat(date, 'EEE, MMM d');
}

export function shortDate(date: string): string {
  return safeFormat(date, 'MMM d, yyyy');
}
