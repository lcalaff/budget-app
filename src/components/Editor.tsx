import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { addDays } from 'date-fns';
import { Trash2, Info, Repeat } from 'lucide-react';
import { db, type Frequency, type Kind, type Transaction } from '../db';
import { useAccounts, useCategories, useIncomeSources, useLoans, useSettings } from '../db/hooks';
import { fromISODate, shortDate, toISODate, today } from '../lib/dates';
import { centsToInput, currencySymbol, formatMoney, parseMoney } from '../lib/money';
import { FREQUENCY_LABEL, MAX_CATCH_UP, dueDates, nextOnOrAfter, postDue } from '../lib/recurring';
import { navigate } from '../lib/router';
import { CategoryIcon } from './icons';
import { Button, Field, Input, Segmented, Select, Sheet, cx } from './ui';

type Init = Partial<Transaction>;

const EditorCtx = createContext<(init?: Init) => void>(() => {});

export function useEditor() {
  return useContext(EditorCtx);
}

export function EditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; init: Init; key: number }>({ open: false, init: {}, key: 0 });
  const open = useCallback((init: Init = {}) => setState((s) => ({ open: true, init, key: s.key + 1 })), []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  return (
    <EditorCtx.Provider value={open}>
      {children}
      {state.open && <EditorSheet key={state.key} init={state.init} onClose={close} />}
    </EditorCtx.Provider>
  );
}

function EditorSheet({ init, onClose }: { init: Init; onClose: () => void }) {
  const settings = useSettings();
  const categories = useCategories();
  const accounts = useAccounts();
  const loans = useLoans();
  const sources = useIncomeSources();
  const editing = init.id !== undefined;

  const [kind, setKind] = useState<Kind>(init.kind ?? 'expense');
  const [amount, setAmount] = useState(centsToInput(init.amount ?? 0));
  const [categoryId, setCategoryId] = useState<number | undefined>(init.categoryId);
  const [date, setDate] = useState(init.date ?? today());
  const [payee, setPayee] = useState(init.payee ?? '');
  const [accountId, setAccountId] = useState<number | undefined>(init.accountId ?? settings.defaultAccountId);
  const [note, setNote] = useState(init.note ?? '');
  const [tags, setTags] = useState((init.tags ?? []).join(', '));
  const [incomeSourceId, setIncomeSourceId] = useState<number | undefined>(init.incomeSourceId);
  const [gross, setGross] = useState(centsToInput(init.gross ?? 0));
  const [loanId, setLoanId] = useState<number | undefined>(init.loanId);
  const [repeat, setRepeat] = useState<Frequency | ''>('');
  const [error, setError] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (accountId === undefined && settings.defaultAccountId) setAccountId(settings.defaultAccountId);
  }, [settings.defaultAccountId, accountId]);

  const [recentPayees, setRecentPayees] = useState<string[]>([]);
  useEffect(() => {
    db.transactions
      .orderBy('date')
      .reverse()
      .limit(400)
      .toArray()
      .then((txs) => setRecentPayees([...new Set(txs.map((t) => t.payee).filter(Boolean))].slice(0, 60)));
  }, []);

  const visibleCats = categories.filter((c) => c.type === kind || c.id === categoryId);
  // Refunds: income logged to an expense category is allowed, but show income categories first.
  const cat = categories.find((c) => c.id === categoryId);
  const catLoans = loans.filter((l) => l.categoryId === categoryId);

  // Auto-link loan when the chosen category belongs to exactly one loan.
  useEffect(() => {
    if (catLoans.length === 1 && kind === 'expense') setLoanId(catLoans[0].id);
    else if (!catLoans.some((l) => l.id === loanId)) setLoanId(undefined);
  }, [categoryId, kind, catLoans.length]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickSource(id: number | undefined) {
    setIncomeSourceId(id);
    const s = sources.find((x) => x.id === id);
    if (s) {
      if (!amount) setAmount(centsToInput(s.netAmount));
      if (!gross && s.grossAmount) setGross(centsToInput(s.grossAmount));
      setCategoryId(s.categoryId);
      if (!payee) setPayee(s.name);
      if (s.accountId) setAccountId(s.accountId);
    }
  }

  async function onPayeeBlur() {
    if (categoryId !== undefined || !payee.trim()) return;
    const last = await db.transactions.filter((t) => t.payee.toLowerCase() === payee.trim().toLowerCase()).last();
    if (last) {
      setCategoryId(last.categoryId);
      setKind(last.kind);
    }
  }

  const repeating = !editing && kind === 'expense' && repeat !== '';
  const pastDates = repeating && date ? dueDates({ frequency: repeat, anchorDate: date, nextDate: date }, today(), MAX_CATCH_UP + 1) : [];

  function repeatHint() {
    if (!repeating || !date) return undefined;
    if (pastDates.length > MAX_CATCH_UP) return `This would add more than ${MAX_CATCH_UP} past payments. Pick a later start date.`;
    const next = shortDate(nextOnOrAfter({ frequency: repeat, anchorDate: date }, pastDates.length ? tomorrow() : date));
    if (pastDates.length === 0) return `First payment is added on ${next}.`;
    if (pastDates.length === 1) return `Adds this one now. Next: ${next}.`;
    return `Adds ${pastDates.length} payments up to today. Next: ${next}.`;
  }

  async function save(addAnother: boolean) {
    const cents = parseMoney(amount);
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.');
    if (categoryId === undefined) return setError('Pick a category.');
    if (repeating) {
      if (!date) return setError('Pick a date.');
      if (pastDates.length > MAX_CATCH_UP) return setError(`That start date would add more than ${MAX_CATCH_UP} past payments. Pick a later one.`);
    }
    const t: Transaction = {
      ...(editing ? { id: init.id } : {}),
      date,
      amount: Math.abs(cents),
      kind,
      categoryId,
      accountId,
      payee: payee.trim(),
      note: note.trim(),
      tags: tags.split(',').map((s) => s.trim()).filter(Boolean),
      loanId: kind === 'expense' ? loanId : undefined,
      incomeSourceId: kind === 'income' ? incomeSourceId : undefined,
      gross: kind === 'income' ? (parseMoney(gross) ?? undefined) || undefined : undefined,
      importBatchId: init.importBatchId,
      recurringId: init.recurringId,
      createdAt: init.createdAt ?? Date.now(),
    };
    if (repeating) {
      const { amount, categoryId, accountId, payee, note, tags, loanId } = t;
      await db.transaction('rw', db.transactions, db.recurring, async () => {
        await db.recurring.add({ amount, categoryId, accountId, payee, note, tags, loanId, frequency: repeat, anchorDate: date, nextDate: date, active: true });
        // Logs this payment now, unless it's dated in the future.
        await postDue(db, today());
      });
    } else await db.transactions.put(t);
    if (addAnother) {
      setAmount('');
      setPayee('');
      setNote('');
      setRepeat('');
      setError('');
      setSavedCount((n) => n + 1);
      amountRef.current?.focus();
    } else onClose();
  }

  async function remove() {
    if (!editing) return;
    if (!confirm('Delete this transaction?')) return;
    await db.transactions.delete(init.id!);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? 'Edit transaction' : kind === 'income' ? 'Add income' : 'Add expense'}
      footer={
        <div className="flex gap-2">
          {editing ? (
            <Button variant="danger" onClick={remove} aria-label="Delete">
              <Trash2 size={18} />
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => save(true)}>
              Save &amp; add another
            </Button>
          )}
          <Button className="flex-1" onClick={() => save(false)}>
            Save
          </Button>
        </div>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k);
            if (cat && cat.type !== k) setCategoryId(undefined);
          }}
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
        />

        <div className="flex items-baseline justify-center gap-1 py-2">
          <span className={cx('text-3xl font-semibold', kind === 'income' ? 'text-green-600' : 'text-zinc-400')}>
            {currencySymbol()}
          </span>
          <input
            ref={amountRef}
            autoFocus={!editing}
            inputMode="decimal"
            aria-label="Amount"
            placeholder="0.00"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value.replace(/[^0-9.,]/g, ''));
              setError('');
            }}
            className="num w-48 bg-transparent text-center text-5xl font-bold tracking-tight outline-none placeholder:text-zinc-300 dark:placeholder:text-zinc-700"
          />
        </div>
        {savedCount > 0 && <p className="text-center text-xs font-medium text-green-600">Saved {savedCount} — add the next one</p>}

        {kind === 'income' && sources.length > 0 && (
          <Field label="Paycheck from">
            {(id) => (
              <Select id={id} value={incomeSourceId ?? ''} onChange={(e) => pickSource(e.target.value ? +e.target.value : undefined)}>
                <option value="">Not a paycheck</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {formatMoney(s.netAmount)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Category</span>
            <button
              type="button"
              className="text-xs font-semibold text-accent"
              onClick={() => {
                onClose();
                navigate('settings/categories');
              }}
            >
              Edit categories
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Category">
            {visibleCats.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={c.id === categoryId}
                onClick={() => {
                  setCategoryId(c.id);
                  setError('');
                }}
                className={cx(
                  'flex flex-col items-center gap-1 rounded-2xl p-2 ring-2 transition',
                  c.id === categoryId ? 'bg-accent-soft ring-accent' : 'ring-transparent hover:bg-black/[0.03] dark:hover:bg-white/5',
                )}
              >
                <CategoryIcon icon={c.icon} color={c.color} size={38} />
                <span className="line-clamp-2 text-center text-[11px] font-medium leading-tight">{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        {catLoans.length > 0 && kind === 'expense' && (
          <div className="flex items-start gap-2 rounded-2xl bg-blue-500/10 p-3 text-sm text-blue-700 dark:text-blue-300">
            <Info size={16} className="mt-0.5 shrink-0" />
            <div className="flex-1">
              {catLoans.length === 1 ? (
                <>This payment will count toward <b>{catLoans[0].name}</b>.</>
              ) : (
                <Select value={loanId ?? ''} onChange={(e) => setLoanId(e.target.value ? +e.target.value : undefined)} aria-label="Loan">
                  <option value="">Not a loan payment</option>
                  {catLoans.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
          <Field label="Account">
            {(id) => (
              <Select id={id} value={accountId ?? ''} onChange={(e) => setAccountId(e.target.value ? +e.target.value : undefined)}>
                <option value="">None</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        {!editing && kind === 'expense' && (
          <Field label="Repeat" hint={repeatHint()}>
            {(id) => (
              <Select id={id} value={repeat} onChange={(e) => setRepeat(e.target.value as Frequency | '')}>
                <option value="">Never</option>
                {Object.entries(FREQUENCY_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {editing && init.recurringId !== undefined && (
          <div className="flex items-start gap-2 rounded-2xl bg-accent-soft p-3 text-sm">
            <Repeat size={16} className="mt-0.5 shrink-0" />
            <p className="flex-1">
              Added by a recurring expense. Changes here affect only this payment.{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  onClose();
                  navigate('settings/recurring');
                }}
              >
                Edit future payments
              </button>
            </p>
          </div>
        )}

        <Field label={kind === 'income' ? 'From' : 'Payee / store'}>
          {(id) => (
            <>
              <Input id={id} list="payees" value={payee} onChange={(e) => setPayee(e.target.value)} onBlur={onPayeeBlur} placeholder="e.g. Trader Joe's" />
              <datalist id="payees">
                {recentPayees.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </>
          )}
        </Field>

        {kind === 'income' && (incomeSourceId !== undefined || gross) && (
          <Field label="Gross pay (before taxes)" hint={grossHint(amount, gross)}>
            {(id) => <Input id={id} inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value)} placeholder="Optional" />}
          </Field>
        )}

        <Field label="Note">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />}</Field>
        <Field label="Tags" hint="Separate with commas, e.g. vacation, work">
          {(id) => <Input id={id} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Optional" />}
        </Field>

        {error && <p className="rounded-2xl bg-red-500/10 p-3 text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

function tomorrow() {
  return toISODate(addDays(fromISODate(today()), 1));
}

function grossHint(net: string, gross: string) {
  const n = parseMoney(net);
  const g = parseMoney(gross);
  if (!n || !g || g < n) return undefined;
  return `Taxes & deductions: ${formatMoney(g - n)} (${Math.round(((g - n) / g) * 100)}%)`;
}
