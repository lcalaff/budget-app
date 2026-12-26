import { BudgetDB } from './schema';
import { DEFAULT_SETTINGS, SEED_CATEGORIES } from './seed';

export * from './schema';

export const PLAIN_DB = 'budget-app';

export function createPlainDB() {
  const plain = new BudgetDB(PLAIN_DB);
  // Runs once, when the database is first created (and again after "erase all data").
  plain.on('populate', async (tx) => {
    await tx.table('categories').bulkAdd(SEED_CATEGORIES);
    const accountId = await tx.table('accounts').add({
      name: 'Checking',
      type: 'checking',
      startingBalance: 0,
      archived: false,
    });
    await tx.table('settings').add({ ...DEFAULT_SETTINGS, defaultAccountId: accountId });
  });
  return plain;
}

/**
 * The database the app is using right now. With no passcode it's the on-disk one;
 * with a passcode it's an in-memory copy that vault.ts saves encrypted.
 * Always use it as `db` inside functions, never copy it at module level, since it can be swapped.
 */
export let db: BudgetDB = createPlainDB();

export function setDatabase(next: BudgetDB) {
  db = next;
}
