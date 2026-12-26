import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { useSettings } from '../db/hooks';
import { eraseAllData, initVault, lock, unlock, vaultStore } from '../db/vault';
import { applyLook, savedLook } from '../lib/look';
import { Button, Field, Input } from './ui';

export const useVault = () => useSyncExternalStore(vaultStore.subscribe, vaultStore.get);

let started: Promise<void> | undefined;

/** Shows the lock screen until the data is available, then the app. */
export function Gate({ children }: { children: ReactNode }) {
  const { status, session, saveError } = useVault();
  const [failed, setFailed] = useState('');
  useEffect(() => {
    applyLook(savedLook());
    started ??= initVault();
    started.catch((e) => setFailed(e instanceof Error ? e.message : String(e)));
  }, []);

  if (failed) {
    return <p className="p-8 text-center text-sm">Your data couldn't be opened ({failed}). Close other Budget tabs and reload. Private browsing can also cause this.</p>;
  }
  if (status === 'loading') return null;
  if (status === 'locked') return <LockScreen />;
  return (
    <div key={session}>
      {saveError && (
        <p role="alert" className="sticky top-0 z-50 bg-red-600 px-4 py-2 text-center text-sm font-medium text-white">
          Your latest change isn't saved: {saveError} Keep this page open and make a backup.
        </p>
      )}
      <AutoLock />
      {children}
    </div>
  );
}

/** Locks after a stretch with no taps or typing, including time spent in the background. */
function AutoLock() {
  const { hasPasscode } = useVault();
  const { autoLockMin } = useSettings();
  useEffect(() => {
    if (!hasPasscode) return;
    let last = Date.now();
    // Phones pause timers in the background, so the elapsed time is also checked on return, before counting the tap.
    const check = () => {
      if (Date.now() - last < autoLockMin * 60_000) return false;
      void lock();
      return true;
    };
    const active = () => {
      if (!check()) last = Date.now();
    };
    const timer = setInterval(check, 5000);
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach((e) => window.addEventListener(e, active, { passive: true }));
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, active));
      document.removeEventListener('visibilitychange', check);
    };
  }, [hasPasscode, autoLockMin]);
  return null;
}

function LockScreen() {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!passcode || busy) return;
    setBusy(true);
    setError('');
    try {
      await unlock(passcode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock.');
      setPasscode('');
      setBusy(false);
    }
  }

  async function forgot() {
    const answer = prompt(
      "Your passcode can't be reset or recovered. The only way back in is to erase everything on this device and start over (you can then restore a backup if you know its passcode). Type DELETE to erase.",
    );
    if (answer === 'DELETE') await eraseAllData();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-[1.75rem] bg-accent text-white shadow-lg shadow-accent/30">
        <Lock size={34} />
      </div>
      <h1 className="text-center text-2xl font-bold tracking-tight">Budget is locked</h1>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="Passcode">
          {(id) => (
            <Input id={id} type="password" autoComplete="current-password" autoFocus value={passcode} onChange={(e) => setPasscode(e.target.value)} />
          )}
        </Field>
        {error && <p role="alert" className="px-1 text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
        <Button type="submit" className="w-full py-3" disabled={!passcode || busy}>
          {busy ? 'Unlocking…' : 'Unlock'}
        </Button>
      </form>
      <Button variant="ghost" className="mt-3" onClick={forgot}>
        Forgot passcode?
      </Button>
    </main>
  );
}
