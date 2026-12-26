import { useState } from 'react';
import { Repeat } from 'lucide-react';
import { db, type Frequency, type Recurring as RecurringExpense } from '../db';
import { useAccounts, useCategories, useCategoryMap, useRecurring } from '../db/hooks';
import { shortDate, today } from '../lib/dates';
import { centsToInput, formatMoney, parseMoney } from '../lib/money';
import { FREQUENCY_LABEL, nextOnOrAfter } from '../lib/recurring';
import { CategoryIcon } from '../components/icons';
import { useEditor } from '../components/Editor';
import { Button, Card, EmptyState, Field, Header, Input, ListRow, Select, Sheet, Toggle } from '../components/ui';

export default function Recurring() {
  const items = useRecurring();
  const cats = useCategoryMap();
  const openEditor = useEditor();
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const sorted = [...items].sort((a, b) => Number(b.active) - Number(a.active) || a.nextDate.localeCompare(b.nextDate));

  return (
    <div>
      <Header title="Recurring expenses" back />
      <Card className={sorted.length ? 'p-2' : ''}>
        {sorted.length === 0 ? (
          <EmptyState
            icon={<Repeat size={24} />}
            title="No recurring expenses yet"
            body="When you add an expense, set Repeat to have it logged for you each time it's due."
            action={<Button onClick={() => openEditor({ kind: 'expense' })}>Add expense</Button>}
          />
        ) : (
          sorted.map((r) => {
            const cat = cats.get(r.categoryId);
            return (
              <ListRow
                key={r.id}
                left={<CategoryIcon icon={cat?.icon ?? 'Tag'} color={cat?.color ?? '#71717a'} />}
                title={r.payee || cat?.name || 'Expense'}
                subtitle={`${FREQUENCY_LABEL[r.frequency]} · ${r.active ? `Next ${r.frequency === 'yearly' ? shortDate(r.nextDate) : shortDate(r.nextDate).split(',')[0]}` : 'Paused'}`}
                right={<span className="num font-semibold">{formatMoney(r.amount)}</span>}
                onClick={() => setEditing(r)}
              />
            );
          })
        )}
      </Card>
      <p className="mt-3 px-2 text-xs text-zinc-500 dark:text-zinc-400">
        Payments are added when you open the app on or after the due date. The app only records them; it never moves money.
      </p>
      {editing && <RecurringSheet item={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RecurringSheet({ item, onClose }: { item: RecurringExpense; onClose: () => void }) {
  const categories = useCategories(true).filter((c) => (c.type === 'expense' && !c.archived) || c.id === item.categoryId);
  const accounts = useAccounts(true).filter((a) => !a.archived || a.id === item.accountId);
  const [amount, setAmount] = useState(centsToInput(item.amount));
  const [payee, setPayee] = useState(item.payee);
  const [categoryId, setCategoryId] = useState(item.categoryId);
  const [accountId, setAccountId] = useState(item.accountId);
  const [frequency, setFrequency] = useState<Frequency>(item.frequency);
  const [nextDate, setNextDate] = useState(item.nextDate);
  const [active, setActive] = useState(item.active);
  const [error, setError] = useState('');

  function toggleActive(on: boolean) {
    setActive(on);
    // Payments missed while paused are skipped, not caught up.
    if (on && nextDate < today()) setNextDate(nextOnOrAfter(item, today()));
  }

  async function save() {
    const cents = parseMoney(amount);
    if (!cents || cents <= 0) return setError('Enter an amount greater than zero.');
    const dateChanged = nextDate !== item.nextDate;
    if (dateChanged && !(nextDate >= today())) return setError('Pick a next payment date of today or later.');
    const changes: Partial<RecurringExpense> = { amount: cents, payee: payee.trim(), categoryId, accountId, frequency, active };
    // A loan link only makes sense in the category it was made for.
    if (categoryId !== item.categoryId) changes.loanId = undefined;
    // Only touch the schedule when it was edited, so a payment logged meanwhile isn't logged again.
    if (dateChanged) changes.nextDate = nextDate;
    if (frequency !== item.frequency || (dateChanged && nextOnOrAfter(item, nextDate) !== nextDate)) changes.anchorDate = nextDate;
    await db.recurring.update(item.id!, changes);
    onClose();
  }

  async function remove() {
    if (!confirm(`Stop and delete "${payee || 'this recurring expense'}"? Payments already logged stay in your transactions.`)) return;
    await db.transaction('rw', db.transactions, db.recurring, async () => {
      await db.transactions.filter((t) => t.recurringId === item.id).modify({ recurringId: undefined });
      await db.recurring.delete(item.id!);
    });
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit recurring expense"
      footer={
        <div className="flex gap-2">
          <Button variant="danger" onClick={remove}>
            Delete
          </Button>
          <Button className="flex-1" onClick={save}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="px-1 text-sm text-zinc-500 dark:text-zinc-400">Changes apply to future payments. Ones already logged stay as they are.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount">{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          <Field label="Payee / store">{(id) => <Input id={id} value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Optional" />}</Field>
          <Field label="Category">
            {(id) => (
              <Select id={id} value={categoryId} onChange={(e) => setCategoryId(+e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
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
          <Field label="Repeat">
            {(id) => (
              <Select id={id} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
                {Object.entries(FREQUENCY_LABEL).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Next payment">
            {(id) => <Input id={id} type="date" min={today()} disabled={!active} value={nextDate} onChange={(e) => setNextDate(e.target.value)} />}
          </Field>
        </div>
        <Toggle checked={active} onChange={toggleActive} label="Active" description="Turn off to pause. Payments missed while paused aren't added." />
        {error && <p role="alert" className="rounded-2xl bg-red-500/10 p-3 text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </Sheet>
  );
}
