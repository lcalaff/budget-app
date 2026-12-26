import { useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, Banknote, Car, ChevronRight, Download, Eye, EyeOff, FileUp, Landmark, LockKeyhole, Monitor, Moon, Repeat, Sun, Tags, Trash2, Upload, Wand2,
} from 'lucide-react';
import { db, type WidgetId } from '../db';
import { eraseAllData } from '../db/vault';
import { updateSettings, useAccounts, useSettings } from '../db/hooks';
import { DEFAULT_WIDGETS } from '../db/seed';
import { decryptBackup, isEncryptedBackup, restoreBackup, validateBackup, type EncryptedBackup } from '../lib/backup';
import { backUpNow, useBackupStatus } from '../lib/useBackup';
import { navigate } from '../lib/router';
import { ACCENTS } from '../components/icons';
import { useVault } from '../components/Gate';
import { Button, Card, Field, Header, IconButton, Input, ListRow, SectionTitle, Segmented, Select, Sheet, cx } from '../components/ui';

const WIDGET_LABEL: Record<WidgetId, string> = {
  summary: 'Monthly summary',
  paychecks: 'Paychecks',
  budgets: 'Top budgets',
  groups: 'Spending by area',
  loans: 'Loans',
  recent: 'Recent transactions',
};

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'MXN', 'JPY', 'INR', 'CHF', 'SEK', 'BRL', 'ZAR'];

export default function Settings() {
  const s = useSettings();
  const accounts = useAccounts();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [locked, setLocked] = useState<EncryptedBackup | null>(null);
  const { hasPasscode } = useVault();
  const backupStatus = useBackupStatus();

  // Keep any widgets added in newer versions.
  const widgets = [...s.widgets, ...DEFAULT_WIDGETS.filter((d) => !s.widgets.some((w) => w.id === d.id))];

  function moveWidget(i: number, dir: -1 | 1) {
    const next = [...widgets];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    updateSettings({ widgets: next });
  }

  async function backup() {
    try {
      if (!(await backUpNow())) return;
      setMsg(
        hasPasscode
          ? 'Encrypted backup saved. It opens only with your current passcode.'
          : 'Backup saved. Anyone who gets this file can read it, so keep it somewhere private or turn on the passcode lock.',
      );
    } catch (e) {
      setMsg(e instanceof Error ? `Backup failed: ${e.message}` : 'Backup failed.');
    }
  }

  async function restore(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (isEncryptedBackup(data)) setLocked(data);
      else await applyRestore(data);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not read that file.');
    }
  }

  async function applyRestore(data: unknown) {
    const b = validateBackup(data);
    if (!confirm('Restoring replaces ALL current data in this app with the backup. Continue?')) return;
    await restoreBackup(db, b);
    await updateSettings({ lastBackupAt: b.exportedAt });
    setMsg('Backup restored.');
  }

  async function erase() {
    const answer = prompt('This permanently deletes every transaction, budget, loan and setting in this browser. Type DELETE to confirm.');
    if (answer !== 'DELETE') return;
    await eraseAllData();
  }

  return (
    <div>
      <Header title="Settings" back />

      <SectionTitle>You</SectionTitle>
      <Card>
        <Field label="Your first name" hint="Used for the greeting on Home.">
          {(id) => <Input id={id} value={s.name} onChange={(e) => updateSettings({ name: e.target.value })} placeholder="Optional" />}
        </Field>
      </Card>

      <SectionTitle>Look &amp; feel</SectionTitle>
      <Card className="space-y-4">
        <Segmented
          value={s.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[
            { value: 'light', label: <span className="inline-flex items-center gap-1.5"><Sun size={15} /> Light</span> },
            { value: 'dark', label: <span className="inline-flex items-center gap-1.5"><Moon size={15} /> Dark</span> },
            { value: 'system', label: <span className="inline-flex items-center gap-1.5"><Monitor size={15} /> Auto</span> },
          ]}
        />
        <div>
          <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Accent color</p>
          <div className="flex flex-wrap items-center gap-2.5">
            {ACCENTS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Accent ${c}`}
                onClick={() => updateSettings({ accent: c })}
                className={cx('h-9 w-9 rounded-full ring-offset-2 transition dark:ring-offset-zinc-900', s.accent === c && 'ring-2 ring-zinc-900 dark:ring-white')}
                style={{ background: c }}
              />
            ))}
            <label className="relative h-9 w-9 cursor-pointer overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" title="Custom color">
              <input type="color" value={s.accent} onChange={(e) => updateSettings({ accent: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Custom accent color" />
            </label>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Currency">
            {(id) => (
              <Select id={id} value={s.currency} onChange={(e) => updateSettings({ currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Warn me at" hint="Budget bars turn amber">
            {(id) => (
              <Select id={id} value={s.warnPct} onChange={(e) => updateSettings({ warnPct: +e.target.value })}>
                {[50, 60, 70, 75, 80, 85, 90, 95].map((p) => (
                  <option key={p} value={p}>
                    {p}% used
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Default account for new transactions">
          {(id) => (
            <Select id={id} value={s.defaultAccountId ?? ''} onChange={(e) => updateSettings({ defaultAccountId: e.target.value ? +e.target.value : undefined })}>
              <option value="">None</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </Card>

      <SectionTitle>Home screen</SectionTitle>
      <Card className="p-2">
        {widgets.map((w, i) => (
          <div key={w.id} className="flex items-center gap-1 px-2 py-1">
            <span className={cx('flex-1 font-medium', !w.visible && 'text-zinc-400 line-through')}>{WIDGET_LABEL[w.id]}</span>
            <IconButton label="Move up" onClick={() => moveWidget(i, -1)}>
              <ArrowUp size={17} />
            </IconButton>
            <IconButton label="Move down" onClick={() => moveWidget(i, 1)}>
              <ArrowDown size={17} />
            </IconButton>
            <IconButton
              label={w.visible ? 'Hide' : 'Show'}
              onClick={() => updateSettings({ widgets: widgets.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)) })}
            >
              {w.visible ? <Eye size={17} /> : <EyeOff size={17} />}
            </IconButton>
          </div>
        ))}
      </Card>

      <SectionTitle>Set up</SectionTitle>
      <Card className="p-2">
        <NavRow icon={<Tags size={20} />} title="Categories" subtitle="Add, rename, recolor, group, merge" to="settings/categories" />
        <NavRow icon={<Banknote size={20} />} title="Paychecks & income" subtitle="Pay schedule and take-home amount" to="settings/income" />
        <NavRow icon={<Repeat size={20} />} title="Recurring expenses" subtitle="Change, pause or stop repeating payments" to="settings/recurring" />
        <NavRow icon={<Car size={20} />} title="Loans" subtitle="Car loan balance and payoff" to="loans" />
        <NavRow icon={<Landmark size={20} />} title="Accounts" subtitle="Checking, savings, credit cards, cash" to="settings/accounts" />
        <NavRow icon={<Wand2 size={20} />} title="Auto-categorize rules" subtitle="Used when importing bank CSVs" to="settings/rules" />
      </Card>

      <SectionTitle>Your data</SectionTitle>
      <Card className="p-2">
        <NavRow
          icon={<LockKeyhole size={20} />}
          title="Passcode lock"
          subtitle={hasPasscode ? 'On · data and backups are encrypted' : 'Off · encrypt your data and backups'}
          to="settings/security"
        />
        <NavRow icon={<FileUp size={20} />} title="Import bank CSV" subtitle="Add transactions from a bank or card export" to="import" />
        <ListRow left={<RowIcon><Download size={20} /></RowIcon>} title="Back up everything" subtitle={`${backupStatus.label} · ${hasPasscode ? 'encrypted file' : 'readable file'}`} onClick={backup} />
        <ListRow left={<RowIcon><Upload size={20} /></RowIcon>} title="Restore from backup" subtitle="Replaces the data on this device" onClick={() => fileRef.current?.click()} />
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) restore(f);
            e.target.value = '';
          }}
        />
        <div className="px-2 pb-2 pt-1">
          <Field label="Remind me to back up">
            {(id) => (
              <Select id={id} value={s.backupReminderDays} onChange={(e) => updateSettings({ backupReminderDays: +e.target.value })}>
                <option value={7}>Every week</option>
                <option value={14}>Every 2 weeks</option>
                <option value={30}>Every month</option>
                <option value={0}>Never</option>
              </Select>
            )}
          </Field>
        </div>
      </Card>
      {locked && (
        <UnlockBackup
          backup={locked}
          onClose={() => setLocked(null)}
          onOpened={async (data) => {
            setLocked(null);
            await applyRestore(data);
          }}
        />
      )}
      {msg && <p className="mt-2 rounded-2xl bg-accent-soft p-3 text-sm font-medium">{msg}</p>}

      <p className="mt-4 px-2 text-xs text-zinc-500">
        Your data is stored only in this browser on this device. Nothing is uploaded. Use backups to move it between your phone and computer.
      </p>

      <div className="mt-6 flex justify-center">
        <Button variant="danger" onClick={erase}>
          <Trash2 size={16} /> Erase all data
        </Button>
      </div>
    </div>
  );
}

function UnlockBackup({ backup, onClose, onOpened }: { backup: EncryptedBackup; onClose: () => void; onOpened: (data: unknown) => Promise<void> }) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onOpened(await decryptBackup(backup, passcode));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that backup.');
      setBusy(false);
    }
  }
  return (
    <Sheet open onClose={onClose} title="Unlock this backup">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Passcode" hint="The passcode you were using when you made this backup.">
          {(id) => <Input id={id} type="password" autoComplete="off" autoFocus value={passcode} onChange={(e) => setPasscode(e.target.value)} />}
        </Field>
        {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
        <Button type="submit" className="w-full" disabled={!passcode || busy}>
          {busy ? 'Opening…' : 'Open backup'}
        </Button>
      </form>
    </Sheet>
  );
}

function RowIcon({ children }: { children: React.ReactNode }) {
  return <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent">{children}</span>;
}

function NavRow({ icon, title, subtitle, to }: { icon: React.ReactNode; title: string; subtitle: string; to: string }) {
  return (
    <ListRow
      left={<RowIcon>{icon}</RowIcon>}
      title={title}
      subtitle={subtitle}
      right={<ChevronRight size={18} className="text-zinc-400" />}
      onClick={() => navigate(to)}
    />
  );
}
