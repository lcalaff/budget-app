import { useState, type FormEvent } from 'react';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { updateSettings, useSettings } from '../db/hooks';
import { changePasscode, lock, removePasscode, setPasscode } from '../db/vault';
import { MIN_PASSCODE, passcodeAdvice } from '../lib/crypto';
import { useVault } from '../components/Gate';
import { Button, Card, Field, Header, Input, SectionTitle, Select } from '../components/ui';

export default function Security() {
  const { hasPasscode } = useVault();
  const s = useSettings();
  const [mode, setMode] = useState<'change' | 'remove' | null>(null);
  const [msg, setMsg] = useState('');

  if (!hasPasscode) {
    return (
      <div>
        <Header title="Passcode lock" back />
        <Card className="mb-4 flex gap-3">
          <ShieldCheck className="shrink-0 text-accent" size={24} />
          <p className="text-sm">
            Encrypts everything saved on this device and every backup you make. You'll enter the passcode each time you open the app.
          </p>
        </Card>
        <PasscodeForm key="set" action="Turn on passcode" isNew onSubmit={(_, next) => setPasscode(next)} />
      </div>
    );
  }

  return (
    <div>
      <Header title="Passcode lock" back />
      <Card className="space-y-4">
        <p className="flex items-center gap-2 font-semibold">
          <LockKeyhole size={18} className="text-accent" /> Passcode is on
        </p>
        <Field label="Lock after" hint="Time with no taps or typing, or away from the app.">
          {(id) => (
            <Select id={id} value={s.autoLockMin} onChange={(e) => updateSettings({ autoLockMin: +e.target.value })}>
              {[1, 5, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m === 60 ? '1 hour' : `${m} minute${m > 1 ? 's' : ''}`}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button className="w-full" onClick={() => lock()}>
          Lock now
        </Button>
      </Card>
      {msg && <p role="status" className="mt-3 rounded-2xl bg-accent-soft p-3 text-sm font-medium">{msg}</p>}

      <SectionTitle>Manage</SectionTitle>
      {mode === null && (
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => { setMode('change'); setMsg(''); }}>
            Change passcode
          </Button>
          <Button variant="danger" className="flex-1" onClick={() => { setMode('remove'); setMsg(''); }}>
            Turn off
          </Button>
        </div>
      )}
      {mode === 'change' && (
        <PasscodeForm
          key="change"
          action="Change passcode"
          isNew
          needsCurrent
          onCancel={() => setMode(null)}
          onSubmit={async (cur, next) => {
            await changePasscode(cur, next);
            setMode(null);
            setMsg('Passcode changed. Backups you made earlier still open with the old one.');
          }}
        />
      )}
      {mode === 'remove' && (
        <PasscodeForm key="remove" action="Turn off passcode" needsCurrent onCancel={() => setMode(null)} onSubmit={(cur) => removePasscode(cur)} />
      )}
    </div>
  );
}

function PasscodeForm({ action, isNew, needsCurrent, onSubmit, onCancel }: {
  action: string;
  isNew?: boolean;
  needsCurrent?: boolean;
  onSubmit: (current: string, next: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (needsCurrent && !current) return setError('Enter your current passcode.');
    if (isNew) {
      if (next.length < MIN_PASSCODE) return setError(`Use at least ${MIN_PASSCODE} characters.`);
      if (next !== again) return setError("The two passcodes don't match.");
      if (!understood) return setError('Tick the box to confirm you understand.');
    }
    setBusy(true);
    setError('');
    try {
      await onSubmit(current, next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        {needsCurrent && (
          <Field label="Current passcode">
            {(id) => <Input id={id} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
          </Field>
        )}
        {isNew && (
          <>
            <Field label="New passcode" hint={next ? passcodeAdvice(next) : 'Letters, numbers or a short phrase.'}>
              {(id) => <Input id={id} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
            </Field>
            <Field label="Type it again">
              {(id) => <Input id={id} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />}
            </Field>
            <label className="flex cursor-pointer gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              I understand that if I forget this passcode, nobody can recover my data or open my backups.
            </label>
          </>
        )}
        {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex gap-2">
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" className="flex-1" disabled={busy}>
            {busy ? 'Working…' : action}
          </Button>
        </div>
      </form>
    </Card>
  );
}
