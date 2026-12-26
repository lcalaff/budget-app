import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, Car, CheckCircle2, Circle, ChevronRight, LayoutGrid, Receipt, Sparkles } from 'lucide-react';
import { db, type WidgetId } from '../db';
import { useCategoryMap, useIncomeSources, useSettings } from '../db/hooks';
import { useBudget, useLoanInfos } from '../db/useBudget';
import { currentMonth, monthLabel, prettyDate, shiftMonth, today } from '../lib/dates';
import { STATUS_COLOR } from '../lib/budget';
import { paydaysInMonth } from '../lib/paychecks';
import { nextDueDate } from '../lib/loan';
import { formatMoney } from '../lib/money';
import { navigate } from '../lib/router';
import { useBackupStatus, backUpNow } from '../lib/useBackup';
import { useEditor } from '../components/Editor';
import { CategoryIcon } from '../components/icons';
import { Button, Card, EmptyState, Header, ListRow, Money, MonthSwitcher, ProgressBar, SectionTitle } from '../components/ui';
import { TxRow } from './Activity';

type Budget = ReturnType<typeof useBudget>;

export default function Dashboard() {
  const settings = useSettings();
  const [month, setMonth] = useState(currentMonth());
  const budget = useBudget(month);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const widgets: Record<WidgetId, React.ReactNode> = {
    summary: <Summary budget={budget} />,
    paychecks: <Paychecks month={month} budget={budget} />,
    budgets: <TopBudgets budget={budget} />,
    groups: <Groups budget={budget} />,
    loans: <LoansWidget />,
    recent: <Recent />,
  };

  return (
    <div>
      <Header title={settings.name ? `${greet}, ${settings.name}` : greet} subtitle={monthLabel(month)} />
      <MonthSwitcher month={month} onChange={setMonth} />
      <BackupReminder />
      <div className="mt-4 space-y-1">
        {settings.widgets
          .filter((w) => w.visible)
          .map((w) => (
            <section key={w.id}>{widgets[w.id]}</section>
          ))}
      </div>
      <div className="mt-6 flex justify-center">
        <Button variant="ghost" onClick={() => navigate('settings')}>
          <LayoutGrid size={16} /> Customize home
        </Button>
      </div>
    </div>
  );
}

function BackupReminder() {
  const { due, label } = useBackupStatus();
  const hasData = useLiveQuery(async () => (await db.transactions.count()) >= 5, []);
  const [error, setError] = useState('');
  if (!due || !hasData) return null;
  return (
    <Card className="mt-4 flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">Time for a backup</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{error || `${label}. This device has the only copy of newer changes.`}</p>
      </div>
      <Button
        variant="secondary"
        onClick={() => backUpNow().catch((e) => setError(`Backup failed: ${e instanceof Error ? e.message : 'unknown error'}`))}
      >
        Back up
      </Button>
    </Card>
  );
}

function Summary({ budget }: { budget: Budget }) {
  const { income, expense, net } = budget.totals;
  const usedPct = budget.budgetedTotal > 0 ? (budget.budgetedSpent / budget.budgetedTotal) * 100 : 0;
  return (
    <div
      className="relative overflow-hidden rounded-[2rem] p-5 text-white shadow-lg"
      style={{ background: 'linear-gradient(135deg, var(--accent), color-mix(in oklab, var(--accent) 55%, #000))' }}
    >
      <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-16 right-16 h-32 w-32 rounded-full bg-white/5" />
      <p className="text-sm font-medium text-white/75">Left this month</p>
      <p className="num mt-1 text-4xl font-bold tracking-tight">{formatMoney(net)}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl p-3" style={{ background: 'rgba(255,255,255,0.12)' }}>
          <p className="text-xs text-white/70">Income</p>
          <p className="num text-lg font-semibold">{formatMoney(income)}</p>
        </div>
        <div className="rounded-2xl p-3" style={{ background: 'rgba(255,255,255,0.12)' }}>
          <p className="text-xs text-white/70">Spent</p>
          <p className="num text-lg font-semibold">{formatMoney(expense)}</p>
        </div>
      </div>
      {budget.budgetedTotal > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-white/80">
            <span>Budget used</span>
            <span className="num">
              {formatMoney(budget.budgetedSpent)} of {formatMoney(budget.budgetedTotal)}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-white transition-[width]" style={{ width: `${Math.min(100, usedPct)}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}

function Paychecks({ month, budget }: { month: string; budget: Budget }) {
  const sources = useIncomeSources().filter((s) => s.active);
  const openEditor = useEditor();
  if (sources.length === 0) {
    return (
      <>
        <SectionTitle>Paychecks</SectionTitle>
        <Card onClick={() => navigate('settings/income')}>
          <ListRow
            left={<CategoryIcon icon="Banknote" color="#16a34a" />}
            title="Set up your paycheck"
            subtitle="Track every-2-weeks pay and spot 3-paycheck months"
            right={<ChevronRight size={18} className="text-zinc-400" />}
          />
        </Card>
      </>
    );
  }
  const todayStr = today();
  return (
    <>
      <SectionTitle>Paychecks</SectionTitle>
      <Card className="space-y-4">
        {sources.map((s) => {
          const expected = paydaysInMonth(s, month);
          const received = budget.txs.filter((t) => t.incomeSourceId === s.id).sort((a, b) => a.date.localeCompare(b.date));
          const receivedTotal = received.reduce((sum, t) => sum + t.amount, 0);
          const nextUnpaid = expected[received.length];
          return (
            <div key={s.id}>
              <div className="flex items-center gap-3">
                <CategoryIcon icon="Banknote" color="#16a34a" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold">{s.name}</span>
                    {expected.length >= 3 && s.schedule === 'biweekly' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        <Sparkles size={11} /> 3-paycheck month
                      </span>
                    )}
                  </div>
                  <p className="num text-xs text-zinc-500">
                    {received.length} of {expected.length} received · {formatMoney(receivedTotal)}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  className="px-3 py-2"
                  onClick={() =>
                    openEditor({
                      kind: 'income',
                      incomeSourceId: s.id,
                      categoryId: s.categoryId,
                      accountId: s.accountId,
                      amount: s.netAmount,
                      gross: s.grossAmount,
                      payee: s.name,
                      date: nextUnpaid && nextUnpaid <= todayStr ? nextUnpaid : todayStr,
                    })
                  }
                >
                  <Banknote size={16} /> Log
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {expected.map((d, i) => {
                  const got = i < received.length;
                  return (
                    <span
                      key={d}
                      className={
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ' +
                        (got ? 'bg-green-500/15 text-green-700 dark:text-green-300' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800')
                      }
                    >
                      {got ? <CheckCircle2 size={13} /> : <Circle size={13} />}
                      {prettyDate(d)}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </Card>
    </>
  );
}

function TopBudgets({ budget }: { budget: Budget }) {
  const rows = budget.rows
    .filter((r) => r.available > 0)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 5);
  return (
    <>
      <SectionTitle
        action={
          <button className="text-sm font-semibold text-accent" onClick={() => navigate('budget')}>
            See all
          </button>
        }
      >
        Budgets
      </SectionTitle>
      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon={<Receipt size={24} />}
            title="No budgets set yet"
            body="Give categories like Groceries or Gas a monthly limit to see progress here."
            action={<Button onClick={() => navigate('budget')}>Set budgets</Button>}
          />
        ) : (
          <div className="space-y-4">
            {rows.map((r) => (
              <div key={r.cat.id}>
                <div className="mb-1.5 flex items-center gap-3">
                  <CategoryIcon icon={r.cat.icon} color={r.cat.color} size={34} />
                  <span className="flex-1 truncate font-medium">{r.cat.name}</span>
                  <span className="num text-sm">
                    <b>{formatMoney(r.spent)}</b>
                    <span className="text-zinc-500"> / {formatMoney(r.available)}</span>
                  </span>
                </div>
                <ProgressBar pct={r.pct} color={STATUS_COLOR[r.status]} />
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

function Groups({ budget }: { budget: Budget }) {
  const groups = new Map<string, { spent: number; limit: number; color: string; icon: string }>();
  for (const r of budget.rows) {
    const g = groups.get(r.cat.group) ?? { spent: 0, limit: 0, color: r.cat.color, icon: r.cat.icon };
    g.spent += r.spent;
    g.limit += r.available;
    groups.set(r.cat.group, g);
  }
  const list = [...groups.entries()].filter(([, g]) => g.spent > 0).sort((a, b) => b[1].spent - a[1].spent);
  const max = Math.max(1, ...list.map(([, g]) => g.spent));
  return (
    <>
      <SectionTitle>Spending by area</SectionTitle>
      <Card>
        {list.length === 0 ? (
          <p className="py-4 text-center text-sm text-zinc-500">No spending logged this month yet.</p>
        ) : (
          <div className="space-y-3">
            {list.map(([name, g]) => (
              <div key={name} className="flex items-center gap-3">
                <CategoryIcon icon={g.icon} color={g.color} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{name}</span>
                    <span className="num font-semibold">{formatMoney(g.spent)}</span>
                  </div>
                  <ProgressBar pct={(g.spent / max) * 100} color={g.color} height={6} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

function LoansWidget() {
  const infos = useLoanInfos();
  const t = today();
  return (
    <>
      <SectionTitle
        action={
          <button className="text-sm font-semibold text-accent" onClick={() => navigate('loans')}>
            {infos.length ? 'Details' : 'Add'}
          </button>
        }
      >
        Loans
      </SectionTitle>
      {infos.length === 0 ? (
        <Card onClick={() => navigate('loans')}>
          <ListRow
            left={<CategoryIcon icon="Car" color="#2563eb" />}
            title="Track your car loan"
            subtitle="See your balance, interest paid and payoff date"
            right={<ChevronRight size={18} className="text-zinc-400" />}
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {infos.map(({ loan, state, payments }) => {
            const paidPct = loan.startingBalance ? ((loan.startingBalance - state.balance) / loan.startingBalance) * 100 : 0;
            const due = nextDueDate(loan.dueDay, t);
            const paidThisMonth = payments.some((p) => p.date.slice(0, 7) === t.slice(0, 7));
            return (
              <Card key={loan.id} onClick={() => navigate(`loans/${loan.id}`)}>
                <div className="flex items-center gap-3">
                  <CategoryIcon icon="Car" color={loan.color} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{loan.name}</p>
                    <p className="text-xs text-zinc-500">
                      {state.balance <= 0
                        ? 'Paid off 🎉'
                        : paidThisMonth
                          ? `Paid this month · next due ${prettyDate(nextDueDate(loan.dueDay, shiftMonth(t.slice(0, 7), 1) + '-01'))}`
                          : `${formatMoney(loan.monthlyPayment)} due ${prettyDate(due)}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <Money cents={state.balance} className="font-bold" />
                    <p className="text-[11px] text-zinc-500">left</p>
                  </div>
                </div>
                <div className="mt-3">
                  <ProgressBar pct={paidPct} color={loan.color} />
                  <p className="num mt-1 text-right text-[11px] text-zinc-500">{Math.round(paidPct)}% paid off</p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

function Recent() {
  const txs = useLiveQuery(() => db.transactions.orderBy('date').reverse().limit(6).toArray(), []) ?? [];
  const cats = useCategoryMap();
  const openEditor = useEditor();
  return (
    <>
      <SectionTitle
        action={
          <button className="text-sm font-semibold text-accent" onClick={() => navigate('activity')}>
            See all
          </button>
        }
      >
        Recent
      </SectionTitle>
      <Card className="p-2">
        {txs.length === 0 ? (
          <EmptyState
            icon={<Car size={24} />}
            title="Nothing logged yet"
            body="Tap the + button to add your first expense or paycheck, or import a CSV from your bank."
            action={
              <Button variant="secondary" onClick={() => navigate('import')}>
                Import CSV
              </Button>
            }
          />
        ) : (
          txs.map((t) => <TxRow key={t.id} t={t} cat={cats.get(t.categoryId)} onClick={() => openEditor(t)} showDate />)
        )}
      </Card>
    </>
  );
}
