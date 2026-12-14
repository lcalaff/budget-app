import { TABLES, type BudgetDB } from '../db/schema';

export const BACKUP_FORMAT = 'budget-app-backup';
export const BACKUP_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tables: Record<string, unknown[]>;
}

export async function exportBackup(db: BudgetDB): Promise<Backup> {
  const tables: Record<string, unknown[]> = {};
  for (const name of TABLES) tables[name] = await db.table(name).toArray();
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tables };
}

export function validateBackup(data: unknown): Backup {
  const b = data as Backup;
  if (!b || b.format !== BACKUP_FORMAT || typeof b.tables !== 'object') {
    throw new Error("This file isn't a Budget backup.");
  }
  if (b.version > BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  for (const name of TABLES) {
    if (b.tables[name] !== undefined && !Array.isArray(b.tables[name])) {
      throw new Error(`Backup table "${name}" is damaged.`);
    }
  }
  return b;
}

/** Replace everything in the database with the backup's contents. */
export async function restoreBackup(db: BudgetDB, data: unknown) {
  const b = validateBackup(data);
  await db.transaction('rw', TABLES.map((n) => db.table(n)), async () => {
    for (const name of TABLES) {
      const t = db.table(name);
      await t.clear();
      const rows = b.tables[name];
      if (rows?.length) await t.bulkAdd(rows);
    }
  });
}

export function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
