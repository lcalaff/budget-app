import { useEffect, useMemo, useState } from 'react';
import { Car, Pencil, Plus } from 'lucide-react';
import { db, type Loan } from '../db';
import { useCategories } from '../db/hooks';
import { useLoanInfos } from '../db/useBudget';
import { monthLabel, prettyDate, shortDate, today, shiftMonth } from '../lib/dates';
import { amortize, nextDueDate, paymentFor, projection } from '../lib/loan';
import { centsToInput, currencySymbol, formatMoney, parseMoney } from '../lib/money';
import { navigate } from '../lib/router';
import { useEditor } from '../components/Editor';
import { CategoryIcon, COLORS } from '../components/icons';
import { Button, Card, EmptyState, Field, Header, IconButton, Input, Money, ProgressBar, SectionTitle, Select, Sheet, cx } from '../components/ui';

export default function Loans() {
  const infos = useLoanInfos(true);
  const [editing, setEditing] = useState<Loan | 'new' | null>(null);
  return (
    <div>
      <Header
        title="Loans"
        back
        right={
          <IconButton label="Add loan" onClick={() => setEditing('new')}>
            <Plus size={22} />
          </IconButton>
        }
      />
      {infos.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Car size={24} />}
            title="No loans yet"
            body="Add your car loan (or any loan) to track the balance, interest and payoff date. Payments you log in its category count automatically."
            action={<Button onClick={() => setEditing('new')}>Add a loan</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {infos.map(({ loan, state }) => {
            const proj = projection(state.balance, loan.apr, loan.monthlyPayment, nextDueDate(loan.dueDay, today()));
            const pct = loan.startingBalance ? ((loan.startingBalance - state.balance) / loan.startingBalance) * 100 : 0;
            return (
              <Card key={loan.id} onClick={() => navigate(`loans/${loan.id}`)} className={cx(loan.archived && 'opacity-60')}>
                <div className="flex items-center gap-3">
                  <CategoryIcon icon="Car" color={loan.color} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{loan.name}</p>
                    <p className="text-xs text-zinc-500">
                      {loan.apr}% APR · {formatMoney(loan.monthlyPayment)}/mo
                      {proj.payoffDate && state.balance > 0 && ` · done ${monthLabel(proj.payoffDate.slice(0, 7), true)}`}
                    </p>
                  </div>
                  <Money cents={state.balance} className="text-lg font-bold" />
                </div>
                <div className="mt-3">
                  <ProgressBar pct={pct} color={loan.color} />
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {editing && <LoanSheet loan={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function LoanDetail({ id }: { id: number }) {
  const infos = useLoanInfos(true);
  const info = infos.find((i) => i.loan.id === id);
  const openEditor = useEditor();
  const [extra, setExtra] = useState(0);
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const t = today();
  const loan = info?.loan;
  const state = info?.state;
  const firstDue = loan ? nextDueDate(loan.dueDay, state && info!.payments.some((p) => p.date.slice(0, 7) === t.slice(0, 7)) ? shiftMonth(t.slice(0, 7), 1) + '-01' : t) : t;

  const base = useMemo(() => (loan && state ? projection(state.balance, loan.apr, loan.monthlyPayment, firstDue) : null), [loan, state, firstDue]);
  const withExtra = useMemo(
    () => (loan && state ? projection(state.balance, loan.apr, loan.monthlyPayment + extra, firstDue) : null),
    [loan, state, extra, firstDue],
  );
  const schedule = useMemo(
    () => (loan && state ? amortize(state.balance, loan.apr, loan.monthlyPayment + extra, firstDue) : []),
    [loan, state, extra, firstDue],
  );

  if (!info || !loan || !state || !base || !withExtra) {
    return (
      <div>
        <Header title="Loan" back />
        <Card>Loading…</Card>
      </div>
    );
  }

  const pct = loan.startingBalance ? ((loan.startingBalance - state.balance) / loan.startingBalance) * 100 : 0;
  const monthsSaved = Number.isFinite(base.months) && Number.isFinite(withExtra.months) ? base.months - withExtra.months : 0;
  const interestSaved = Number.isFinite(base.interest) && Number.isFinite(withExtra.interest) ? base.interest - withExtra.interest : 0;

  return (
    <div>
      <Header
        title={loan.name}
        subtitle={loan.lender || undefined}
        back
        right={
          <IconButton label="Edit loan" onClick={() => setEditing(true)}>
            <Pencil size={18} />
          </IconButton>
        }
      />

      <div
        className="rounded-[2rem] p-5 text-white shadow-lg"
        style={{ background: `linear-gradient(135deg, ${loan.color}, color-mix(in oklab, ${loan.color} 55%, #000))` }}
      >
        <p className="text-sm text-white/75">Balance left</p>
        <p className="num text-4xl font-bold">{formatMoney(state.balance)}</p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <p className="num mt-1.5 text-xs text-white/80">
          {Math.round(pct)}% of {formatMoney(loan.startingBalance)} paid since {shortDate(loan.startDate)}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <MiniStat label="Principal paid" value={formatMoney(state.principalPaid)} />
        <MiniStat label="Interest paid" value={formatMoney(state.interestPaid)} />
        <MiniStat
          label="Payoff date"
          value={state.balance <= 0 ? 'Paid off' : base.payoffDate ? monthLabel(base.payoffDate.slice(0, 7)) : 'Never'}
          note={state.balance > 0 && Number.isFinite(base.months) ? `${base.months} payments left` : !Number.isFinite(base.months) ? 'Payment is below the interest' : undefined}
        />
        <MiniStat label="Interest still to pay" value={Number.isFinite(base.interest) ? formatMoney(base.interest) : '—'} />
      </div>

      <Button
        className="mt-3 w-full"
        onClick={() => openEditor({ kind: 'expense', categoryId: loan.categoryId, loanId: loan.id, amount: loan.monthlyPayment, payee: loan.lender || loan.name })}
      >
        Log a payment
      </Button>

      {state.balance > 0 && (
        <>
          <SectionTitle>What if I pay extra?</SectionTitle>
          <Card>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-zinc-500">Extra each month</span>
              <span className="num text-xl font-bold">{formatMoney(extra)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(50000, Math.round(loan.monthlyPayment / 2500) * 2500)}
              step={2500}
              value={extra}
              onChange={(e) => setExtra(+e.target.value)}
              className="mt-2 w-full accent-[var(--accent)]"
              aria-label="Extra payment per month"
            />
            {extra > 0 && withExtra.payoffDate && (
              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-2xl bg-green-500/10 p-3">
                  <p className="text-xs text-zinc-500">Paid off</p>
                  <p className="font-bold text-green-700 dark:text-green-300">
                    {monthsSaved} month{monthsSaved === 1 ? '' : 's'} sooner
                  </p>
                  <p className="text-xs text-zinc-500">{monthLabel(withExtra.payoffDate.slice(0, 7))}</p>
                </div>
                <div className="rounded-2xl bg-green-500/10 p-3">
                  <p className="text-xs text-zinc-500">Interest saved</p>
                  <p className="num font-bold text-green-700 dark:text-green-300">{formatMoney(interestSaved)}</p>
                </div>
              </div>
            )}
          </Card>

          <SectionTitle>Payment schedule</SectionTitle>
          <Card className="overflow-x-auto p-0">
            <table className="num w-full text-sm">
              <thead className="text-left text-xs text-zinc-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-2 py-2 text-right font-medium">Payment</th>
                  <th className="px-2 py-2 text-right font-medium">Interest</th>
                  <th className="px-4 py-2 text-right font-medium">Balance</th>
                </tr>
              </thead>
              <tbody>
                {(showAll ? schedule : schedule.slice(0, 12)).map((r) => (
                  <tr key={r.n} className="border-t border-black/5 dark:border-white/5">
                    <td className="px-4 py-2">{monthLabel(r.date.slice(0, 7), true)}</td>
                    <td className="px-2 py-2 text-right">{formatMoney(r.payment)}</td>
                    <td className="px-2 py-2 text-right text-zinc-500">{formatMoney(r.interest)}</td>
                    <td className="px-4 py-2 text-right font-medium">{formatMoney(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {schedule.length > 12 && (
              <button className="w-full py-3 text-sm font-semibold text-accent" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show less' : `Show all ${schedule.length} payments`}
              </button>
            )}
          </Card>
        </>
      )}

      <SectionTitle>Payments logged</SectionTitle>
      <Card className="p-2">
        {state.history.length === 0 ? (
          <p className="p-4 text-center text-sm text-zinc-500">No payments logged yet. Expenses in this loan’s category count as payments.</p>
        ) : (
          [...state.history].reverse().map((h) => {
            const tx = info.payments.find((p) => p.id === h.txId);
            return (
              <button
                key={h.n}
                type="button"
                onClick={() => tx && openEditor(tx)}
                className="flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left text-sm hover:bg-black/[0.03] dark:hover:bg-white/5"
              >
                <span>
                  <span className="font-medium">{prettyDate(h.date)}</span>
                  <span className="num block text-xs text-zinc-500">
                    {formatMoney(h.principal)} principal · {formatMoney(h.interest)} interest
                  </span>
                </span>
                <span className="num font-semibold">{formatMoney(h.payment)}</span>
              </button>
            );
          })
        )}
      </Card>

      {editing && <LoanSheet loan={loan} onClose={() => setEditing(false)} />}
    </div>
  );
}

function MiniStat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-3.5">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="num font-bold">{value}</p>
      {note && <p className="text-[11px] text-zinc-500">{note}</p>}
    </Card>
  );
}

function LoanSheet({ loan, onClose }: { loan?: Loan; onClose: () => void }) {
  const categories = useCategories().filter((c) => c.type === 'expense');
  const defaultCat = categories.find((c) => c.name === 'Car Payment')?.id ?? categories[0]?.id;
  const [name, setName] = useState(loan?.name ?? 'Car loan');
  const [lender, setLender] = useState(loan?.lender ?? '');
  const [balance, setBalance] = useState(centsToInput(loan?.startingBalance ?? 0));
  const [apr, setApr] = useState(loan ? String(loan.apr) : '');
  const [payment, setPayment] = useState(centsToInput(loan?.monthlyPayment ?? 0));
  const [termMonths, setTermMonths] = useState('');
  const [dueDay, setDueDay] = useState(String(loan?.dueDay ?? 15));
  const [startDate, setStartDate] = useState(loan?.startDate ?? today());
  const [categoryId, setCategoryId] = useState<number | undefined>(loan?.categoryId ?? defaultCat);
  const [color, setColor] = useState(loan?.color ?? '#2563eb');
  const [archived, setArchived] = useState(loan?.archived ?? false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (categoryId === undefined && defaultCat !== undefined) setCategoryId(defaultCat);
  }, [categoryId, defaultCat]);

  function calcPayment() {
    const b = parseMoney(balance);
    const n = parseInt(termMonths);
    if (b && n > 0) setPayment(centsToInput(paymentFor(b, parseFloat(apr) || 0, n)));
  }

  async function save() {
    const b = parseMoney(balance);
    const p = parseMoney(payment);
    const rate = parseFloat(apr);
    if (!name.trim()) return setError('Give the loan a name.');
    if (!b || b <= 0) return setError('Enter how much you owe.');
    if (!Number.isFinite(rate) || rate < 0) return setError('Enter the interest rate (APR), e.g. 6.9.');
    if (!p || p <= 0) return setError('Enter the monthly payment.');
    if (categoryId === undefined) return setError('Pick the category you log payments in.');
    const day = Math.min(31, Math.max(1, parseInt(dueDay) || 1));
    await db.loans.put({
      ...(loan?.id ? { id: loan.id } : {}),
      name: name.trim(),
      lender: lender.trim(),
      startingBalance: b,
      apr: rate,
      monthlyPayment: p,
      dueDay: day,
      startDate,
      categoryId,
      color,
      archived,
    });
    onClose();
  }

  async function remove() {
    if (!loan?.id) return;
    if (!confirm(`Delete "${loan.name}"? Your logged payments stay in your transactions.`)) return;
    await db.transactions.where('loanId').equals(loan.id).modify({ loanId: undefined });
    await db.recurring.filter((r) => r.loanId === loan.id).modify({ loanId: undefined });
    await db.loans.delete(loan.id);
    onClose();
    navigate('loans');
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={loan ? 'Edit loan' : 'Add a loan'}
      footer={
        <div className="flex gap-2">
          {loan && (
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          )}
          <Button className="flex-1" onClick={save}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Lender">{(id) => <Input id={id} value={lender} onChange={(e) => setLender(e.target.value)} placeholder="Optional" />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Amount owed (${currencySymbol()})`} hint="What you owe on the date below">
            {(id) => <Input id={id} inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="18500" />}
          </Field>
          <Field label="As of">{(id) => <Input id={id} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="APR (%)">{(id) => <Input id={id} inputMode="decimal" value={apr} onChange={(e) => setApr(e.target.value)} placeholder="6.9" />}</Field>
          <Field label="Due day of month">{(id) => <Input id={id} inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />}</Field>
        </div>
        <Field label={`Monthly payment (${currencySymbol()})`}>
          {(id) => <Input id={id} inputMode="decimal" value={payment} onChange={(e) => setPayment(e.target.value)} placeholder="450" />}
        </Field>
        <div className="flex items-center gap-2 rounded-2xl bg-zinc-100 p-2 pl-3 text-sm dark:bg-zinc-800">
          <span className="flex-1 text-zinc-500">Don’t know it? Months left:</span>
          <Input aria-label="Months left" inputMode="numeric" value={termMonths} onChange={(e) => setTermMonths(e.target.value)} placeholder="60" className="w-20 bg-white py-2 dark:bg-zinc-900" />
          <Button variant="secondary" onClick={calcPayment} title="Calculate payment from months left">
            Calculate
          </Button>
        </div>
        <Field label="Payments are logged in" hint="Expenses in this category count toward the loan.">
          {(id) => (
            <Select id={id} value={categoryId ?? ''} onChange={(e) => setCategoryId(+e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div>
          <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Color</p>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setColor(c)}
                className={cx('h-8 w-8 rounded-full ring-offset-2 dark:ring-offset-zinc-900', color === c && 'ring-2 ring-zinc-900 dark:ring-white')}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
        {loan && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Hide from home (archived)
          </label>
        )}
        {error && <p className="rounded-2xl bg-red-500/10 p-3 text-sm font-medium text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}
