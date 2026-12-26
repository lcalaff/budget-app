import { addDays, addMonths, addYears, differenceInCalendarDays, differenceInCalendarMonths, isValid, parseISO } from 'date-fns';
import type { BudgetDB, Frequency, Recurring } from '../db/schema';
import { toISODate } from './dates';

type Rule = Pick<Recurring, 'frequency' | 'anchorDate'>;

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

/** Most past payments a new recurring expense may add at once; more than this is almost certainly a mistyped date. */
export const MAX_CATCH_UP = 60;

/** The nth date, always counted from the anchor so the 31st goes Jan 31, Feb 28, Mar 31. */
function nth(anchor: Date, frequency: Frequency, n: number): Date {
  switch (frequency) {
    case 'weekly':
      return addDays(anchor, n * 7);
    case 'biweekly':
      return addDays(anchor, n * 14);
    case 'monthly':
      return addMonths(anchor, n);
    case 'yearly':
      return addYears(anchor, n);
  }
}

/** First scheduled date on or after `from`, never before the anchor. */
export function nextOnOrAfter(rule: Rule, from: string): string {
  const anchor = parseISO(rule.anchorDate);
  const start = parseISO(from);
  const days = differenceInCalendarDays(start, anchor);
  if (days <= 0) return rule.anchorDate;
  const months = differenceInCalendarMonths(start, anchor);
  let n = { weekly: Math.floor(days / 7), biweekly: Math.floor(days / 14), monthly: months, yearly: Math.floor(months / 12) }[rule.frequency];
  while (toISODate(nth(anchor, rule.frequency, n)) < from) n++;
  return toISODate(nth(anchor, rule.frequency, n));
}

export function nextAfter(rule: Rule, date: string): string {
  return nextOnOrAfter(rule, toISODate(addDays(parseISO(date), 1)));
}

/** Dates from `nextDate` through `through` that still need logging, oldest first. Stops at `max`. */
export function dueDates(r: Rule & Pick<Recurring, 'nextDate'>, through: string, max = Infinity): string[] {
  const out: string[] = [];
  if (!isValid(parseISO(r.nextDate)) || !isValid(parseISO(r.anchorDate))) return out;
  for (let d = r.nextDate; d <= through && out.length < max; d = nextAfter(r, d)) out.push(d);
  return out;
}

/**
 * Log every recurring expense that has come due. Safe to call at any time, from any tab:
 * the payments and the moved-on `nextDate` are saved together, so nothing is logged twice.
 */
export async function postDue(db: BudgetDB, today: string): Promise<number> {
  return db.transaction('rw', db.transactions, db.recurring, async () => {
    let count = 0;
    for (const r of await db.recurring.toArray()) {
      if (!r.active) continue;
      const dates = dueDates(r, today);
      if (!dates.length) continue;
      await db.transactions.bulkAdd(
        dates.map((date) => ({
          date,
          amount: r.amount,
          kind: 'expense' as const,
          categoryId: r.categoryId,
          accountId: r.accountId,
          payee: r.payee,
          note: r.note,
          tags: r.tags,
          loanId: r.loanId,
          recurringId: r.id,
          createdAt: Date.now(),
        })),
      );
      await db.recurring.update(r.id!, { nextDate: nextAfter(r, dates.at(-1)!) });
      count += dates.length;
    }
    return count;
  });
}
