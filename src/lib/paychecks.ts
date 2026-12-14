import { addDays, addMonths, differenceInCalendarDays, getDaysInMonth, parseISO } from 'date-fns';
import type { IncomeSource } from '../db/schema';
import { monthRange, toISODate } from './dates';

function clampDay(year: number, month0: number, day: number): Date {
  const max = getDaysInMonth(new Date(year, month0, 1));
  return new Date(year, month0, Math.min(day, max));
}

/** Expected paydays for a source between two dates (inclusive), as yyyy-MM-dd. */
export function expectedPaydays(
  source: Pick<IncomeSource, 'schedule' | 'anchorDate' | 'semimonthlyDays'>,
  from: string,
  to: string,
): string[] {
  const start = parseISO(from);
  const end = parseISO(to);
  const anchor = parseISO(source.anchorDate);
  const out: string[] = [];

  if (source.schedule === 'weekly' || source.schedule === 'biweekly') {
    const step = source.schedule === 'weekly' ? 7 : 14;
    const offset = differenceInCalendarDays(start, anchor);
    // first k with anchor + k*step >= start
    const k = Math.ceil(offset / step);
    let d = addDays(anchor, k * step);
    while (d <= end) {
      out.push(toISODate(d));
      d = addDays(d, step);
    }
    return out;
  }

  // Monthly / semimonthly: walk month by month.
  let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cursor <= end) {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const days =
      source.schedule === 'semimonthly'
        ? (source.semimonthlyDays ?? [1, 15])
        : [anchor.getDate()];
    for (const day of days) {
      const d = clampDay(y, m, day);
      if (d >= start && d <= end) out.push(toISODate(d));
    }
    cursor = addMonths(cursor, 1);
  }
  return out.sort();
}

export function paydaysInMonth(source: IncomeSource, month: string): string[] {
  const [a, b] = monthRange(month);
  return expectedPaydays(source, a, b);
}

/** Next n paydays on or after `from`. */
export function nextPaydays(source: IncomeSource, from: string, n: number): string[] {
  const end = toISODate(addDays(parseISO(from), 400));
  return expectedPaydays(source, from, end).slice(0, n);
}

/** Paychecks per year for the schedule. */
export function checksPerYear(schedule: IncomeSource['schedule']): number {
  return { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 }[schedule];
}

/** Average monthly take-home from a source. */
export function monthlyAverage(source: IncomeSource): number {
  return Math.round((source.netAmount * checksPerYear(source.schedule)) / 12);
}

export const SCHEDULE_LABEL: Record<IncomeSource['schedule'], string> = {
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
  semimonthly: 'Twice a month',
  monthly: 'Monthly',
};
