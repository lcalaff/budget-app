import { differenceInCalendarDays } from 'date-fns';
import { db } from '../db';
import { updateSettings, useSettings } from '../db/hooks';
import { currentKey } from '../db/vault';
import { encryptBackup, exportBackup, saveFile } from './backup';
import { today } from './dates';

/** Save a backup file, encrypted when a passcode is set. Resolves false if cancelled. */
export async function backUpNow(): Promise<boolean> {
  const data = await exportBackup(db);
  const key = currentKey();
  const content = JSON.stringify(key ? await encryptBackup(data, key) : data);
  const saved = await saveFile(`budget-backup-${today()}${key ? '-locked' : ''}.json`, content, 'application/json');
  if (saved) await updateSettings({ lastBackupAt: data.exportedAt });
  return saved;
}

export function useBackupStatus() {
  const { lastBackupAt, backupReminderDays } = useSettings();
  const days = lastBackupAt ? differenceInCalendarDays(new Date(), new Date(lastBackupAt)) : undefined;
  const label = days === undefined ? 'Never backed up' : days <= 0 ? 'Last backup: today' : days === 1 ? 'Last backup: yesterday' : `Last backup: ${days} days ago`;
  return { label, due: backupReminderDays > 0 && (days === undefined || days >= backupReminderDays) };
}
