import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BudgetDB } from '../db/schema';
import { decryptBackup, encryptBackup, exportBackup, isEncryptedBackup, restoreBackup, validateBackup } from './backup';
import { WrongPasscodeError, deriveKey } from './crypto';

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

  it('encrypts backups so only the right passcode opens them', async () => {
    const a = new BudgetDB('test-c');
    await a.transactions.add({ date: '2026-12-01', amount: 4200, kind: 'expense', categoryId: 1, payee: 'Café Ünique', note: '', tags: [], createdAt: 1 });
    const plain = await exportBackup(a);
    const text = JSON.stringify(await encryptBackup(plain, await deriveKey('correct horse')));
    expect(text).not.toMatch(/Café|transactions|4200/);
    const file = JSON.parse(text);
    expect(isEncryptedBackup(file)).toBe(true);
    expect(await decryptBackup(file, 'correct horse')).toEqual(plain);
    await expect(decryptBackup(file, 'wrong horse')).rejects.toThrow(WrongPasscodeError);
    const tampered = { ...file, data: (file.data[0] === 'A' ? 'B' : 'A') + file.data.slice(1) };
    await expect(decryptBackup(tampered, 'correct horse')).rejects.toThrow(WrongPasscodeError);
  });

  it('rejects files that are not backups', () => {
    expect(() => validateBackup({ hello: 1 })).toThrow(/isn't a Budget backup/);
    expect(() => validateBackup({ format: 'budget-app-backup', version: 99, tables: {} })).toThrow(/newer version/);
  });
});
