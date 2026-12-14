import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db, type Category, type Loan, type Transaction } from './index';
import { useCategories, useLoans, useMonthTxs, useOverrides, useSettings } from './hooks';
import { budgetStatus, buildOverrideMap, limitFor, rolloverInto, spentByCategory, totals, type BudgetStatus } from '../lib/budget';
import { monthRange, shiftMonth } from '../lib/dates';
import { loanState, paymentsForLoan, type LoanState } from '../lib/loan';

export interface BudgetRow {
  cat: Category;
  limit: number;
  rollover: number;
  /** limit + rollover */
  available: number;
  spent: number;
  remaining: number;
  pct: number;
  status: BudgetStatus;
}

export function useBudget(month: string) {
  const settings = useSettings();
  const categories = useCategories();
  const overrides = useOverrides();
  const txs = useMonthTxs(month);

  const rolloverCats = categories.filter((c) => c.rollover && c.rolloverSince && c.rolloverSince < month);
  const since = rolloverCats.reduce((m, c) => (c.rolloverSince! < m ? c.rolloverSince! : m), month);
  const prevEnd = monthRange(shiftMonth(month, -1))[1];
  const rolloverKey = rolloverCats.map((c) => c.id).join(',');
  const rolloverTxs =
    useLiveQuery(
      () =>
        rolloverCats.length
          ? db.transactions
              .where('date')
              .between(since + '-01', prevEnd, true, true)
              .filter((t) => rolloverCats.some((c) => c.id === t.categoryId))
              .toArray()
          : ([] as Transaction[]),
      [rolloverKey, since, prevEnd],
    ) ?? [];

  return useMemo(() => {
    const map = buildOverrideMap(overrides);
    const spent = spentByCategory(txs ?? [], categories);
    const rows: BudgetRow[] = categories
      .filter((c) => c.type === 'expense')
      .map((cat) => {
        const limit = limitFor(cat, month, map);
        const rollover = rolloverInto(cat, month, rolloverTxs, map);
        const available = limit + rollover;
        const s = spent.get(cat.id!) ?? 0;
        return {
          cat,
          limit,
          rollover,
          available,
          spent: s,
          remaining: available - s,
          pct: available > 0 ? (s / available) * 100 : s > 0 ? 100 : 0,
          status: budgetStatus(s, available, settings.warnPct),
        };
      });
    const budgeted = rows.filter((r) => r.limit > 0 || r.rollover !== 0);
    const t = totals(txs ?? []);
    return {
      loading: txs === undefined,
      txs: txs ?? [],
      rows,
      totals: t,
      budgetedTotal: budgeted.reduce((s, r) => s + r.available, 0),
      budgetedSpent: budgeted.reduce((s, r) => s + r.spent, 0),
      warnPct: settings.warnPct,
    };
  }, [overrides, txs, categories, month, rolloverTxs, settings.warnPct]);
}

export interface LoanInfo {
  loan: Loan;
  state: LoanState;
  payments: Transaction[];
}

export function useLoanInfos(includeArchived = false): LoanInfo[] {
  const loans = useLoans(includeArchived);
  const catIds = [...new Set(loans.map((l) => l.categoryId))];
  const key = catIds.join(',') + '|' + loans.map((l) => l.id).join(',');
  const txs =
    useLiveQuery(
      () =>
        db.transactions
          .filter((t) => (t.loanId !== undefined && loans.some((l) => l.id === t.loanId)) || catIds.includes(t.categoryId))
          .toArray(),
      [key],
    ) ?? [];
  return useMemo(
    () =>
      loans.map((loan) => {
        const payments = paymentsForLoan(loan, txs, loans);
        return { loan, payments, state: loanState(loan, payments) };
      }),
    [loans, txs],
  );
}
