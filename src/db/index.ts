import { BudgetDB } from './schema';
import { DEFAULT_SETTINGS, SEED_CATEGORIES } from './seed';

export * from './schema';

export const db = new BudgetDB();

// Runs once, when the database is first created (and again after "erase all data").
db.on('populate', async (tx) => {
  await tx.table('categories').bulkAdd(SEED_CATEGORIES);
  const accountId = await tx.table('accounts').add({
    name: 'Checking',
    type: 'checking',
    startingBalance: 0,
    archived: false,
  });
  await tx.table('settings').add({ ...DEFAULT_SETTINGS, defaultAccountId: accountId });
});

export async function eraseAllData() {
  db.close();
  await db.delete();
  await db.open();
}
