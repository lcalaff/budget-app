import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db, type Category, type Settings, type Transaction } from './index';
import { DEFAULT_SETTINGS } from './seed';
import { monthRange } from '../lib/dates';

export function useSettings(): Settings {
  const s = useLiveQuery(() => db.settings.get('app'), []);
  return useMemo(() => ({ ...DEFAULT_SETTINGS, ...(s ?? {}) }), [s]);
}

export async function updateSettings(patch: Partial<Settings>) {
  const existing = await db.settings.get('app');
  await db.settings.put({ ...DEFAULT_SETTINGS, ...existing, ...patch, key: 'app' });
}

export function useCategories(includeArchived = false): Category[] {
  return (
    useLiveQuery(async () => {
      const all = await db.categories.orderBy('sortOrder').toArray();
      return includeArchived ? all : all.filter((c) => !c.archived);
    }, [includeArchived]) ?? []
  );
}

export function useCategoryMap(): Map<number, Category> {
  const cats = useCategories(true);
  return useMemo(() => new Map(cats.map((c) => [c.id!, c])), [cats]);
}

export function useAccounts(includeArchived = false) {
  return (
    useLiveQuery(async () => {
      const all = await db.accounts.toArray();
      return includeArchived ? all : all.filter((a) => !a.archived);
    }, [includeArchived]) ?? []
  );
}

export function useRangeTxs(from: string, to: string): Transaction[] | undefined {
  return useLiveQuery(
    () => db.transactions.where('date').between(from, to, true, true).toArray(),
    [from, to],
  );
}

export function useMonthTxs(month: string) {
  const [a, b] = monthRange(month);
  return useRangeTxs(a, b);
}

export function useLoans(includeArchived = false) {
  return (
    useLiveQuery(async () => {
      const all = await db.loans.toArray();
      return includeArchived ? all : all.filter((l) => !l.archived);
    }, [includeArchived]) ?? []
  );
}

export function useIncomeSources() {
  return useLiveQuery(() => db.incomeSources.toArray(), []) ?? [];
}

export function useOverrides() {
  return useLiveQuery(() => db.budgetOverrides.toArray(), []) ?? [];
}

export function useRules() {
  return useLiveQuery(() => db.importRules.toArray(), []) ?? [];
}

export function useRecurring() {
  return useLiveQuery(() => db.recurring.toArray(), []) ?? [];
}

export function useLoanPayments(categoryIds: number[]) {
  const key = categoryIds.join(',');
  return (
    useLiveQuery(
      () => (categoryIds.length ? db.transactions.where('categoryId').anyOf(categoryIds).toArray() : []),
      [key],
    ) ?? []
  );
}
