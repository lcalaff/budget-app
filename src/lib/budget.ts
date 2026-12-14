import type { BudgetOverride, Category, Transaction } from '../db/schema';
import { monthOf, monthsBetween, shiftMonth } from './dates';

export type OverrideMap = Map<string, number>;

export function overrideKey(categoryId: number, month: string) {
  return `${categoryId}|${month}`;
}

export function buildOverrideMap(overrides: BudgetOverride[]): OverrideMap {
  return new Map(overrides.map((o) => [overrideKey(o.categoryId, o.month), o.limit]));
}

/** The limit in effect for a category in a month (override wins over the default). */
export function limitFor(cat: Category, month: string, overrides: OverrideMap): number {
  const o = overrides.get(overrideKey(cat.id!, month));
  return o ?? cat.monthlyLimit;
}

/** Net expense per category: expenses minus refunds (income logged to an expense category). */
export function spentByCategory(txs: Transaction[], categories: Category[]): Map<number, number> {
  const types = new Map(categories.map((c) => [c.id!, c.type]));
  const out = new Map<number, number>();
  for (const t of txs) {
    const type = types.get(t.categoryId);
    if (type !== 'expense') continue;
    const delta = t.kind === 'expense' ? t.amount : -t.amount;
    out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + delta);
  }
  return out;
}

export function totals(txs: Transaction[]) {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.kind === 'income') income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, net: income - expense };
}

/**
 * Money carried into `month` for a rollover category: the sum of (limit - spent)
 * over every month from `rolloverSince` up to the month before.
 * Overspending carries forward as a negative amount.
 */
export function rolloverInto(
  cat: Category,
  month: string,
  categoryTxs: Transaction[],
  overrides: OverrideMap,
): number {
  if (!cat.rollover || !cat.rolloverSince) return 0;
  const last = shiftMonth(month, -1);
  if (cat.rolloverSince > last) return 0;
  const spent = new Map<string, number>();
  for (const t of categoryTxs) {
    if (t.categoryId !== cat.id) continue;
    const m = monthOf(t.date);
    const delta = t.kind === 'expense' ? t.amount : -t.amount;
    spent.set(m, (spent.get(m) ?? 0) + delta);
  }
  let carry = 0;
  for (const m of monthsBetween(cat.rolloverSince, last)) {
    carry += limitFor(cat, m, overrides) - (spent.get(m) ?? 0);
  }
  return carry;
}

export type BudgetStatus = 'ok' | 'warn' | 'over' | 'none';

export function budgetStatus(spent: number, available: number, warnPct: number): BudgetStatus {
  if (available <= 0 && spent <= 0) return 'none';
  if (available <= 0) return 'over';
  const pct = (spent / available) * 100;
  if (pct > 100) return 'over';
  if (pct >= warnPct) return 'warn';
  return 'ok';
}

export const STATUS_COLOR: Record<BudgetStatus, string> = {
  ok: '#22c55e',
  warn: '#f59e0b',
  over: '#ef4444',
  none: '#a1a1aa',
};
