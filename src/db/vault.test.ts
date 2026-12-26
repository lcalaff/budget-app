import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import * as current from './index';
import { changePasscode, flush, initVault, lock, removePasscode, setPasscode, unlock, vaultStore } from './vault';

const tx = (payee: string) => ({ date: '2026-12-01', amount: 4200, kind: 'expense' as const, categoryId: 1, payee, note: '', tags: [], createdAt: 1 });
const payees = async () => (await current.db.transactions.toArray()).map((t) => t.payee);
const rawVault = async () => {
  const d = await new Dexie('budget-vault').open();
  const row = await d.table('vault').get('main');
  d.close();
  return row;
};

describe('passcode vault', () => {
  it('encrypts on disk, saves changes, and gives everything back', async () => {
    await initVault();
    expect(vaultStore.get()).toMatchObject({ status: 'open', hasPasscode: false });
    await current.db.transactions.add(tx('Before lock'));

    await setPasscode('first pass');
    expect(await Dexie.exists('budget-app')).toBe(false);
    expect(await payees()).toEqual(['Before lock']);
    expect(new TextDecoder().decode((await rawVault()).data)).not.toContain('Before lock');

    // An ordinary write is saved on its own, with no explicit flush.
    const before = (await rawVault()).iv;
    await current.db.transactions.add(tx('While unlocked'));
    await expect.poll(async () => (await rawVault()).iv).not.toEqual(before);

    await lock();
    expect(vaultStore.get().status).toBe('locked');
    expect(await payees()).toEqual([]);
    await expect(unlock('nope nope')).rejects.toThrow('Wrong passcode');
    expect(vaultStore.get().status).toBe('locked');
    await unlock('first pass');
    expect(await payees()).toEqual(['Before lock', 'While unlocked']);

    await expect(changePasscode('nope nope', 'second pass')).rejects.toThrow('Wrong passcode');
    await changePasscode('first pass', 'second pass');
    await lock();
    await expect(unlock('first pass')).rejects.toThrow('Wrong passcode');
    await unlock('second pass');

    // Ids keep counting up after a reload from the vault.
    const id = await current.db.transactions.add(tx('Third'));
    expect(id).toBe(3);

    await removePasscode('second pass');
    expect(vaultStore.get()).toMatchObject({ status: 'open', hasPasscode: false });
    expect(await rawVault()).toBeUndefined();
    expect(await Dexie.exists('budget-app')).toBe(true);
    expect(await payees()).toEqual(['Before lock', 'While unlocked', 'Third']);
    expect(await current.db.categories.count()).toBe(18);
  });

  it('refuses to overwrite a vault another tab has taken over', async () => {
    await setPasscode('third pass');
    const d = await new Dexie('budget-vault').open();
    await d.table('vault').update('main', { owner: 'other-tab' });
    const theirs = (await rawVault()).iv;
    await current.db.transactions.add(tx('Stale tab'));
    await flush();
    expect(vaultStore.get().saveError).toMatch(/another tab/);
    expect((await rawVault()).iv).toEqual(theirs);
    await lock();
    expect(vaultStore.get().status).toBe('locked');
    d.close();
  });
});
