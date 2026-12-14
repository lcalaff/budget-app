import { useEffect, useState } from 'react';
import { Banknote, Plus } from 'lucide-react';
import { db, type IncomeSource, type PaySchedule } from '../db';
import { useAccounts, useCategories, useIncomeSources, useMonthTxs } from '../db/hooks';
import { currentMonth, prettyDate, today, monthLabel, shiftMonth } from '../lib/dates';
import { centsToInput, formatMoney, parseMoney } from '../lib/money';
import { SCHEDULE_LABEL, monthlyAverage, nextPaydays, paydaysInMonth } from '../lib/paychecks';
import { CategoryIcon } from '../components/icons';
import { Button, Card, EmptyState, Field, Header, IconButton, Input, SectionTitle, Select, Sheet, Toggle } from '../components/ui';

export default function Income() {
  const sources = useIncomeSources();
  const [editing, setEditing] = useState<IncomeSource | 'new' | null>(null);
  const month = currentMonth();
  const txs = useMonthTxs(month) ?? [];

  // Upcoming 3-paycheck months in the next year, for biweekly sources.
  const threeMonths = sources
    .filter((s) => s.active && s.schedule === 'biweekly')
    .flatMap((s) =>
      Array.from({ length: 12 }, (_, i) => shiftMonth(month, i))
        .filter((m) => paydaysInMonth(s, m).length >= 3)
        .map((m) => ({ s, m })),
    );

  return (
    <div>
      <Header
        title="Paychecks & income"
        back
        right={
          <IconButton label="Add income source" onClick={() => setEditing('new')}>
            <Plus size={22} />
          </IconButton>
        }
      />
      {sources.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Banknote size={24} />}
            title="Add your paycheck"
            body="Tell the app how much you take home and when you get paid. It will show expected paydays and flag months with 3 paychecks."
            action={<Button onClick={() => setEditing('new')}>Add paycheck</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {sources.map((s) => {
            const received = txs.filter((t) => t.incomeSourceId === s.id);
            return (
              <Card key={s.id} onClick={() => setEditing(s)} className={s.active ? '' : 'opacity-60'}>
                <div className="flex items-center gap-3">
                  <CategoryIcon icon="Banknote" color="#16a34a" size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{s.name}</p>
                    <p className="text-xs text-zinc-500">
                      {SCHEDULE_LABEL[s.schedule]} · {formatMoney(s.netAmount)} take-home
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="num font-bold">{formatMoney(monthlyAverage(s))}</p>
                    <p className="text-[11px] text-zinc-500">avg / month</p>
                  </div>
                </div>
                {s.active && (
                  <div className="mt-3 text-xs text-zinc-500">
                    This month: {received.length} of {paydaysInMonth(s, month).length} received · Next:{' '}
                    {nextPaydays(s, today(), 3).map(prettyDate).join(', ')}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {threeMonths.length > 0 && (
        <>
          <SectionTitle>3-paycheck months ahead</SectionTitle>
          <Card>
            <p className="mb-2 text-sm text-zinc-500">
              Paid every 2 weeks, you get 26 checks a year, so two months have an extra one. Great for savings or paying down the car loan.
            </p>
            <div className="flex flex-wrap gap-2">
              {threeMonths.map(({ s, m }) => (
                <span key={s.id + m} className="rounded-full bg-amber-400/20 px-3 py-1 text-sm font-semibold text-amber-700 dark:text-amber-300">
                  {monthLabel(m)}
                  {sources.length > 1 ? ` · ${s.name}` : ''}
                </span>
              ))}
            </div>
          </Card>
        </>
      )}

      {editing && <SourceSheet source={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SourceSheet({ source, onClose }: { source?: IncomeSource; onClose: () => void }) {
  const categories = useCategories().filter((c) => c.type === 'income');
  const accounts = useAccounts();
  const [name, setName] = useState(source?.name ?? 'Paycheck');
  const [net, setNet] = useState(centsToInput(source?.netAmount ?? 0));
  const [gross, setGross] = useState(centsToInput(source?.grossAmount ?? 0));
  const [schedule, setSchedule] = useState<PaySchedule>(source?.schedule ?? 'biweekly');
  const [anchor, setAnchor] = useState(source?.anchorDate ?? today());
  const [d1, setD1] = useState(String(source?.semimonthlyDays?.[0] ?? 1));
  const [d2, setD2] = useState(String(source?.semimonthlyDays?.[1] ?? 15));
  const [categoryId, setCategoryId] = useState<number | undefined>(source?.categoryId ?? categories[0]?.id);
  const [accountId, setAccountId] = useState<number | undefined>(source?.accountId ?? accounts[0]?.id);
  const [active, setActive] = useState(source?.active ?? true);
  const [error, setError] = useState('');

  // Lists load asynchronously; fill defaults once they arrive.
  useEffect(() => {
    if (categoryId === undefined && categories[0]) setCategoryId(categories[0].id);
  }, [categories, categoryId]);
  useEffect(() => {
    if (!source && accountId === undefined && accounts[0]) setAccountId(accounts[0].id);
  }, [accounts, accountId, source]);

  const preview: IncomeSource = {
    name, netAmount: 0, schedule, anchorDate: anchor, categoryId: 0, active: true,
    semimonthlyDays: [+d1 || 1, +d2 || 15],
  };

  async function save() {
    const n = parseMoney(net);
    if (!name.trim()) return setError('Name it, e.g. "Acme paycheck".');
    if (!n || n <= 0) return setError('Enter your usual take-home amount.');
    if (!anchor) return setError('Pick a recent payday.');
    if (categoryId === undefined) return setError('Pick an income category.');
    await db.incomeSources.put({
      ...(source?.id ? { id: source.id } : {}),
      name: name.trim(),
      netAmount: n,
      grossAmount: parseMoney(gross) || undefined,
      schedule,
      anchorDate: anchor,
      semimonthlyDays: schedule === 'semimonthly' ? [+d1 || 1, +d2 || 15] : undefined,
      categoryId,
      accountId,
      active,
    });
    onClose();
  }

  async function remove() {
    if (!source?.id || !confirm(`Delete "${source.name}"? Logged paychecks stay in your transactions.`)) return;
    await db.transactions.where('incomeSourceId').equals(source.id).modify({ incomeSourceId: undefined });
    await db.incomeSources.delete(source.id);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={source ? 'Edit income' : 'Add paycheck'}
      footer={
        <div className="flex gap-2">
          {source && (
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
        <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme paycheck" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Take-home (net)">{(id) => <Input id={id} inputMode="decimal" value={net} onChange={(e) => setNet(e.target.value)} placeholder="2100" />}</Field>
          <Field label="Gross (optional)">{(id) => <Input id={id} inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value)} placeholder="2800" />}</Field>
        </div>
        <Field label="How often">
          {(id) => (
            <Select id={id} value={schedule} onChange={(e) => setSchedule(e.target.value as PaySchedule)}>
              {(Object.keys(SCHEDULE_LABEL) as PaySchedule[]).map((k) => (
                <option key={k} value={k}>
                  {SCHEDULE_LABEL[k]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {schedule === 'semimonthly' ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="First payday">{(id) => <Input id={id} inputMode="numeric" value={d1} onChange={(e) => setD1(e.target.value)} />}</Field>
            <Field label="Second payday">{(id) => <Input id={id} inputMode="numeric" value={d2} onChange={(e) => setD2(e.target.value)} />}</Field>
          </div>
        ) : (
          <Field label="A recent payday" hint="Any real payday works; the rest are calculated from it.">
            {(id) => <Input id={id} type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} />}
          </Field>
        )}
        {anchor && (
          <p className="rounded-2xl bg-green-500/10 p-3 text-sm text-green-800 dark:text-green-300">
            Next paydays: {nextPaydays(preview, today(), 4).map(prettyDate).join(' · ')}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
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
          <Field label="Deposited to">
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
        <Toggle checked={active} onChange={setActive} label="Active" description="Turn off if you no longer get this paycheck." />
        {error && <p className="rounded-2xl bg-red-500/10 p-3 text-sm font-medium text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}
