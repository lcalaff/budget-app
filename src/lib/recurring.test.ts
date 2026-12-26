import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BudgetDB, type Recurring } from '../db/schema';
import { exportBackup, restoreBackup } from './backup';
import { findDuplicates, type Draft } from './csvImport';
import { dueDates, nextAfter, nextOnOrAfter, postDue } from './recurring';

const rent = (p: Partial<Recurring> = {}): Recurring => ({
  amount: 150000, categoryId: 1, payee: 'Rent', note: '', tags: [], frequency: 'monthly',
  anchorDate: '2026-01-31', nextDate: '2026-01-31', active: true, ...p,
});

describe('recurring schedule', () => {
  it('keeps the 31st through short months', () => {
    expect(dueDates(rent(), '2026-05-01')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });
  it('steps weekly, every two weeks and yearly', () => {
    expect(nextAfter({ frequency: 'weekly', anchorDate: '2026-12-26' }, '2026-12-26')).toBe('2027-01-02');
    expect(nextAfter({ frequency: 'biweekly', anchorDate: '2026-03-01' }, '2026-03-14')).toBe('2026-03-15');
    expect(nextAfter({ frequency: 'yearly', anchorDate: '2024-02-29' }, '2024-02-29')).toBe('2025-02-28');
    expect(nextAfter({ frequency: 'yearly', anchorDate: '2024-02-29' }, '2027-02-28')).toBe('2028-02-29');
  });
  it('finds the next date on or after a day', () => {
    const r = { frequency: 'monthly' as const, anchorDate: '2026-01-15' };
    expect(nextOnOrAfter(r, '2025-06-01')).toBe('2026-01-15');
    expect(nextOnOrAfter(r, '2026-04-15')).toBe('2026-04-15');
    expect(nextOnOrAfter(r, '2026-04-16')).toBe('2026-05-15');
  });
  it('gives nothing for future or broken dates and respects the cap', () => {
    expect(dueDates(rent({ nextDate: '2027-01-31' }), '2026-12-26')).toEqual([]);
    expect(dueDates(rent({ nextDate: '' }), '2026-12-26')).toEqual([]);
    expect(dueDates(rent({ frequency: 'weekly', anchorDate: '1926-01-01', nextDate: '1926-01-01' }), '2026-12-26', 61)).toHaveLength(61);
  });
});

describe('logging due payments', () => {
  it('catches up once, even when called twice at the same time', async () => {
    const db = new BudgetDB('rec-a');
    const id = await db.recurring.add(rent({ loanId: 7, accountId: 2 }));
    await db.recurring.add(rent({ payee: 'Paused', active: false }));
    expect(await Promise.all([postDue(db, '2026-03-31'), postDue(db, '2026-03-31')])).toEqual([3, 0]);
    const txs = await db.transactions.toArray();
    expect(txs.map((t) => t.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(txs[0]).toMatchObject({ amount: 150000, kind: 'expense', payee: 'Rent', loanId: 7, accountId: 2, recurringId: id });
    expect((await db.recurring.get(id))!.nextDate).toBe('2026-04-30');
    await db.transactions.clear(); // deleting a logged payment doesn't bring it back
    expect(await postDue(db, '2026-04-29')).toBe(0);
  });

  it('survives backup and restore, and accepts backups from before recurring existed', async () => {
    const a = new BudgetDB('rec-b');
    await a.recurring.add(rent());
    const backup = JSON.parse(JSON.stringify(await exportBackup(a)));
    const b = new BudgetDB('rec-c');
    await restoreBackup(b, backup);
    expect(await b.recurring.toArray()).toEqual(await a.recurring.toArray());
    delete backup.tables.recurring;
    await restoreBackup(b, { ...backup, version: 1 });
    expect(await b.recurring.count()).toBe(0);
  });

  it('upgrades an existing database without losing anything', async () => {
    const { default: Dexie } = await import('dexie');
    const old = new Dexie('rec-old');
    old.version(1).stores({
      categories: '++id, group, type, sortOrder', accounts: '++id',
      transactions: '++id, date, categoryId, accountId, kind, loanId, incomeSourceId, importBatchId',
      incomeSources: '++id', loans: '++id, categoryId', budgetOverrides: '++id, &[categoryId+month], month', importRules: '++id', settings: 'key',
    });
    await old.table('transactions').add({ date: '2026-12-01', amount: 4200, payee: 'Shell' });
    old.close();
    const now = new BudgetDB('rec-old');
    expect(await now.transactions.toArray()).toMatchObject([{ amount: 4200, payee: 'Shell' }]);
    expect(await now.recurring.count()).toBe(0);
  });
});

describe('importing a payment that was logged automatically', () => {
  const draft = (row: number, date: string, amount = 1599): Draft => ({ row, date, amount, kind: 'expense', description: 'NETFLIX' }) as Draft;
  const logged = { date: '2026-12-26', amount: 1599, kind: 'expense' as const, recurringId: 1 };
  it('flags it when the bank posts a few days off', () => {
    expect([...findDuplicates([draft(0, '2026-12-29')], [logged])]).toEqual([0]);
    expect([...findDuplicates([draft(0, '2026-12-31')], [logged])]).toEqual([]);
    expect([...findDuplicates([draft(0, '2026-12-28', 1699)], [logged])]).toEqual([]);
  });
  it('flags only one row per payment, preferring the closest date', () => {
    expect([...findDuplicates([draft(0, '2026-12-23'), draft(1, '2026-12-27')], [logged])]).toEqual([1]);
    expect([...findDuplicates([draft(0, '2026-12-26'), draft(1, '2026-12-27')], [logged])]).toEqual([0]);
  });
  it('still needs the exact date for expenses added by hand', () => {
    expect([...findDuplicates([draft(0, '2026-12-27')], [{ ...logged, recurringId: undefined }])]).toEqual([]);
  });
});
