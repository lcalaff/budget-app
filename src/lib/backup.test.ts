import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BudgetDB } from '../db/schema';
import { exportBackup, restoreBackup, validateBackup } from './backup';

describe('backup', () => {
  it('round-trips every table', async () => {
    const a = new BudgetDB('test-a');
    await a.categories.add({ name: 'Gas', icon: 'Fuel', color: '#f00', group: 'Car', type: 'expense', monthlyLimit: 18000, rollover: false, archived: false, sortOrder: 0 });
    await a.transactions.add({ date: '2026-12-01', amount: 4200, kind: 'expense', categoryId: 1, payee: 'Shell', note: '', tags: ['road trip'], createdAt: 1 });
    await a.budgetOverrides.add({ categoryId: 1, month: '2026-12', limit: 20000 });
    const backup = JSON.parse(JSON.stringify(await exportBackup(a)));

    const b = new BudgetDB('test-b');
    await b.transactions.add({ date: '2020-01-01', amount: 1, kind: 'expense', categoryId: 9, payee: 'old', note: '', tags: [], createdAt: 0 });
    await restoreBackup(b, backup);
    expect(await b.transactions.toArray()).toEqual(await a.transactions.toArray());
    expect(await b.categories.count()).toBe(1);
    expect(await b.budgetOverrides.where({ categoryId: 1, month: '2026-12' }).first()).toMatchObject({ limit: 20000 });
  });

  it('rejects files that are not backups', () => {
    expect(() => validateBackup({ hello: 1 })).toThrow(/isn't a Budget backup/);
    expect(() => validateBackup({ format: 'budget-app-backup', version: 99, tables: {} })).toThrow(/newer version/);
  });
});
