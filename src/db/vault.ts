/**
 * Passcode lock. While a passcode is set, the only thing on disk is one AES-encrypted blob (the "vault").
 * Unlocking decrypts it into an in-memory database that the rest of the app uses as normal,
 * and every change is re-encrypted and saved straight away.
 */
import Dexie, { liveQuery, type EntityTable, type Subscription } from 'dexie';
import { IDBFactory, IDBKeyRange as MemoryKeyRange } from 'fake-indexeddb';
import { PLAIN_DB, createPlainDB, db, setDatabase } from './index';
import { BudgetDB } from './schema';
import { exportBackup, restoreBackup, type Backup } from '../lib/backup';
import { WrongPasscodeError, deriveKey, seal, unseal, type PasscodeKey, type Sealed } from '../lib/crypto';

// The in-memory database schedules its work with setImmediate; browsers without it would fall back to slow timers.
if (typeof globalThis.setImmediate === 'undefined') {
  const { port1, port2 } = new MessageChannel();
  const queue: (() => void)[] = [];
  port1.onmessage = () => queue.shift()?.();
  (globalThis as { setImmediate: unknown }).setImmediate = (fn: () => void) => {
    queue.push(fn);
    port2.postMessage(0);
  };
}

interface VaultRow extends Sealed {
  id: 'main';
  /** The tab that currently has the vault open; only that tab may write. */
  owner: string;
}

class VaultDB extends Dexie {
  vault!: EntityTable<VaultRow, 'id'>;
  constructor() {
    super('budget-vault');
    this.version(1).stores({ vault: 'id' });
  }
}

const vaultDB = new VaultDB();
const tabId = crypto.randomUUID();

export type LockState = 'loading' | 'open' | 'locked';

interface State {
  status: LockState;
  hasPasscode: boolean;
  /** Set when a change could not be written to disk. */
  saveError: string;
  /** Changes on every unlock so the UI remounts against the new database. */
  session: number;
}

let state: State = { status: 'loading', hasPasscode: false, saveError: '', session: 0 };
const listeners = new Set<() => void>();
function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export const vaultStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

let key: PasscodeKey | null = null;
let subscription: Subscription | null = null;
let saveChain: Promise<void> = Promise.resolve();
let pending: Backup | null = null;

/** The key for encrypting backups, or null when no passcode is set. */
export const currentKey = () => key;

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('budget-lock');
if (channel) {
  channel.onmessage = (e: MessageEvent) => {
    // Another tab turned the lock on/off or erased everything: start over from what's on disk.
    if (e.data === 'reload') window.location.reload();
    // Another tab unlocked the vault, so it's the one allowed to write now.
    if (e.data === 'takeover' && key) void lock();
  };
}

/** Call once at startup. */
export async function initVault() {
  if ((await vaultDB.vault.count()) > 0) {
    // Clean up if the tab was closed midway through turning the lock on or off.
    await Dexie.delete(PLAIN_DB);
    setState({ status: 'locked', hasPasscode: true });
  } else {
    setState({ status: 'open', hasPasscode: false });
  }
}

async function openMemory(data: Backup): Promise<BudgetDB> {
  const mem = new BudgetDB(`memory-${crypto.randomUUID()}`, { indexedDB: new IDBFactory(), IDBKeyRange: MemoryKeyRange });
  await restoreBackup(mem, data);
  return mem;
}

async function writeVault(k: PasscodeKey, data: Backup, { claim = false } = {}) {
  const sealed = await seal(k, data);
  await vaultDB.transaction('rw', vaultDB.vault, async () => {
    const row = await vaultDB.vault.get('main');
    if (!claim && row?.owner !== tabId) throw new Error('Budget was opened in another tab.');
    await vaultDB.vault.put({ id: 'main', owner: tabId, ...sealed });
  });
}

/** Save the newest snapshot; older ones still waiting are skipped. */
function save(snapshot: Backup): Promise<void> {
  pending = snapshot;
  saveChain = saveChain.then(async () => {
    const next = pending;
    if (!next || !key) return;
    pending = null;
    try {
      await writeVault(key, next);
      if (state.saveError) setState({ saveError: '' });
    } catch (e) {
      pending ??= next;
      setState({ saveError: e instanceof Error ? e.message : 'Unknown error' });
    }
  });
  return saveChain;
}

function startSaving(mem: BudgetDB) {
  subscription = liveQuery(() => exportBackup(mem)).subscribe({
    next: (snapshot) => void save(snapshot),
    error: (e) => setState({ saveError: String(e) }),
  });
}

/** Write out the current data and wait until it's on disk. */
export async function flush() {
  if (key) await save(await exportBackup(db));
}

export async function unlock(passcode: string) {
  const row = await vaultDB.vault.get('main');
  if (!row) return window.location.reload();
  const k = await deriveKey(passcode, row.salt, row.iterations);
  await unseal(k, row); // check the passcode before disturbing any other tab
  channel?.postMessage('takeover');
  const latest = await vaultDB.transaction('rw', vaultDB.vault, async () => {
    const r = (await vaultDB.vault.get('main'))!;
    await vaultDB.vault.put({ ...r, owner: tabId });
    return r;
  });
  const mem = await openMemory((await unseal(k, latest)) as Backup);
  key = k;
  setDatabase(mem);
  startSaving(mem);
  setState({ status: 'open', saveError: '', session: state.session + 1 });
}

let locking = false;
export async function lock() {
  if (!key || locking) return;
  locking = true;
  try {
    const mem = db;
    subscription?.unsubscribe();
    subscription = null;
    await flush();
    const row = await vaultDB.vault.get('main');
    if (state.saveError && row?.owner === tabId) {
      // Locking now would lose the unsaved change, so stay open and keep showing the warning.
      startSaving(mem);
      return;
    }
    key = null;
    pending = null;
    setState({ status: 'locked', saveError: '' });
    mem.close();
    // Let go of the decrypted data; nothing reads this empty stand-in while locked.
    setDatabase(new BudgetDB('locked', { indexedDB: new IDBFactory(), IDBKeyRange: MemoryKeyRange }));
  } finally {
    locking = false;
  }
}

export async function setPasscode(passcode: string) {
  const data = await exportBackup(db);
  const k = await deriveKey(passcode);
  await writeVault(k, data, { claim: true });
  // Prove the saved copy opens before removing the unencrypted one.
  await unseal(k, (await vaultDB.vault.get('main'))!);
  const mem = await openMemory(data);
  const plain = db;
  key = k;
  setDatabase(mem);
  startSaving(mem);
  setState({ status: 'open', hasPasscode: true, session: state.session + 1 });
  plain.close();
  channel?.postMessage('reload'); // first, so no other tab holds the old database open
  await Dexie.delete(PLAIN_DB);
}

async function checkPasscode(passcode: string) {
  await flush();
  const row = await vaultDB.vault.get('main');
  if (!row) throw new WrongPasscodeError();
  await unseal(await deriveKey(passcode, row.salt, row.iterations), row);
}

export async function changePasscode(current: string, next: string) {
  await checkPasscode(current);
  const k = await deriveKey(next);
  await saveChain;
  key = k;
  await flush();
  if (state.saveError) throw new Error(state.saveError);
}

export async function removePasscode(current: string) {
  await checkPasscode(current);
  if (state.saveError) throw new Error(state.saveError);
  const mem = db;
  const plain = createPlainDB();
  await restoreBackup(plain, await exportBackup(mem));
  subscription?.unsubscribe();
  subscription = null;
  await saveChain;
  key = null;
  await vaultDB.vault.clear();
  setDatabase(plain);
  setState({ hasPasscode: false, saveError: '', session: state.session + 1 });
  mem.close();
  channel?.postMessage('reload');
}

/** Delete everything, locked or not, and start fresh. */
export async function eraseAllData() {
  subscription?.unsubscribe();
  subscription = null;
  await saveChain;
  key = null;
  db.close();
  await vaultDB.vault.clear();
  await Dexie.delete(PLAIN_DB);
  channel?.postMessage('reload');
  window.location.hash = '';
  window.location.reload();
}
