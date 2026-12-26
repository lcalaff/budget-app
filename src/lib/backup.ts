import { TABLES, type BudgetDB } from '../db/schema';
import { deriveKey, fromBase64, seal, toBase64, unseal, type PasscodeKey } from './crypto';

export const BACKUP_FORMAT = 'budget-app-backup';
export const ENCRYPTED_FORMAT = 'budget-app-backup-encrypted';
/** 2 added recurring expenses. Raise it when an older app would lose data by opening a newer file. */
export const BACKUP_VERSION = 2;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tables: Record<string, unknown[]>;
}

/** Same contents as a Backup, but unreadable without the passcode. */
export interface EncryptedBackup {
  format: typeof ENCRYPTED_FORMAT;
  version: number;
  exportedAt: string;
  salt: string;
  iterations: number;
  iv: string;
  data: string;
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

export async function encryptBackup(b: Backup, key: PasscodeKey): Promise<EncryptedBackup> {
  const s = await seal(key, b);
  return {
    format: ENCRYPTED_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: b.exportedAt,
    salt: toBase64(s.salt),
    iterations: s.iterations,
    iv: toBase64(s.iv),
    data: toBase64(s.data),
  };
}

export function isEncryptedBackup(data: unknown): data is EncryptedBackup {
  return (data as EncryptedBackup | null)?.format === ENCRYPTED_FORMAT;
}

/** Throws WrongPasscodeError when the passcode doesn't fit. */
export async function decryptBackup(e: EncryptedBackup, passcode: string): Promise<Backup> {
  if (e.version > BACKUP_VERSION) throw new Error('This backup was made by a newer version of the app.');
  if (!(e.iterations > 0 && e.iterations <= 10_000_000)) throw new Error('This backup file is damaged.');
  const key = await deriveKey(passcode, fromBase64(e.salt), e.iterations);
  return validateBackup(await unseal(key, { iv: fromBase64(e.iv), data: fromBase64(e.data).buffer }));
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

/**
 * Save a file: the share sheet on phones (Files, iCloud, Drive…), a download elsewhere.
 * Resolves false if the person cancelled the share sheet.
 */
export async function saveFile(filename: string, content: string, type: string): Promise<boolean> {
  const file = new File([content], filename, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Sharing isn't allowed here; fall back to a download.
    }
  }
  downloadFile(filename, content, type);
  return true;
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
