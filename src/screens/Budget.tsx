import { useState } from 'react';
import { ChevronDown, Copy, RotateCw, Tags } from 'lucide-react';
import { db } from '../db';
import { useIncomeSources, useOverrides } from '../db/hooks';
import { useBudget, type BudgetRow } from '../db/useBudget';
import { STATUS_COLOR, buildOverrideMap, limitFor } from '../lib/budget';
import { currentMonth, monthLabel, shiftMonth } from '../lib/dates';
import { centsToInput, currencySymbol, formatMoney, parseMoney } from '../lib/money';
import { paydaysInMonth } from '../lib/paychecks';
import { navigate } from '../lib/router';
import { CategoryIcon } from '../components/icons';
import { Button, Card, Field, Header, IconButton, Input, MonthSwitcher, ProgressBar, SectionTitle, Segmented, Sheet, Toggle, cx } from '../components/ui';

export default function Budget() {
  const [month, setMonth] = useState(currentMonth());
  const budget = useBudget(month);
  const sources = useIncomeSources().filter((s) => s.active);
  const overrides = useOverrides();
  const [editing, setEditing] = useState<BudgetRow | null>(null);
  const [showUnbudgeted, setShowUnbudgeted] = useState(false);

  const expectedIncome = sources.reduce((s, src) => s + paydaysInMonth(src, month).length * src.netAmount, 0);
  const income = Math.max(expectedIncome, budget.totals.income);
  const budgeted = budget.rows.filter((r) => r.limit > 0 || r.rollover !== 0);
  const unbudgeted = budget.rows.filter((r) => !(r.limit > 0 || r.rollover !== 0));
  const totalLimit = budgeted.reduce((s, r) => s + r.limit, 0);
  const left = budget.budgetedTotal - budget.budgetedSpent;

  const groups = new Map<string, BudgetRow[]>();
  for (const r of budgeted) groups.set(r.cat.group, [...(groups.get(r.cat.group) ?? []), r]);

  async function copyLastMonth() {
    const prev = shiftMonth(month, -1);
    const map = buildOverrideMap(overrides);
    const rows = budget.rows.map((r) => ({ cat: r.cat, limit: limitFor(r.cat, prev, map) }));
    if (!confirm(`Set ${monthLabel(month)}'s limits to match ${monthLabel(prev)}?`)) return;
    await db.transaction('rw', db.budgetOverrides, async () => {
      for (const { cat, limit } of rows) {
        const existing = await db.budgetOverrides.where({ categoryId: cat.id!, month }).first();
        if (limit === cat.monthlyLimit) {
          if (existing) await db.budgetOverrides.delete(existing.id!);
        } else {
          await db.budgetOverrides.put({ ...(existing ?? {}), categoryId: cat.id!, month, limit });
        }
      }
    });
  }

  return (
    <div>
      <Header
        title="Budget"
        right={
          <IconButton label="Manage categories" onClick={() => navigate('settings/categories')}>
            <Tags size={20} />
          </IconButton>
        }
      />
      <MonthSwitcher month={month} onChange={setMonth} />

      <Card className="mt-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Budgeted" value={budget.budgetedTotal} />
          <Stat label="Spent" value={budget.budgetedSpent} />
          <Stat label={left >= 0 ? 'Left' : 'Over'} value={Math.abs(left)} tone={left >= 0 ? 'good' : 'bad'} />
        </div>
        {income > 0 && (
          <div className="mt-4 rounded-2xl bg-zinc-100 p-3 text-sm dark:bg-zinc-800">
            <div className="flex justify-between">
              <span className="text-zinc-500">{expectedIncome > budget.totals.income ? 'Expected income' : 'Income'}</span>
              <span className="num font-semibold">{formatMoney(income)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-zinc-500">Not yet budgeted</span>
              <span className={cx('num font-semibold', income - totalLimit < 0 && 'text-red-500')}>{formatMoney(income - totalLimit)}</span>
            </div>
          </div>
        )}
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={copyLastMonth}>
            <Copy size={16} /> Copy last month
          </Button>
          <Button variant="secondary" className="flex-1" onClick={() => setShowUnbudgeted(true)}>
            Add a budget
          </Button>
        </div>
      </Card>

      {[...groups.entries()].map(([group, rows]) => (
        <div key={group}>
          <SectionTitle>
            {group}{' '}
            <span className="num font-medium normal-case text-zinc-400">
              · {formatMoney(rows.reduce((s, r) => s + r.spent, 0))} of {formatMoney(rows.reduce((s, r) => s + r.available, 0))}
            </span>
          </SectionTitle>
          <div className="space-y-2">
            {rows.map((r) => (
              <BudgetCard key={r.cat.id} row={r} onClick={() => setEditing(r)} />
            ))}
          </div>
        </div>
      ))}

      {budgeted.length === 0 && (
        <Card className="mt-4 text-center text-sm text-zinc-500">
          No limits yet. Pick categories below and give each a monthly amount.
        </Card>
      )}

      <button
        type="button"
        onClick={() => setShowUnbudgeted((v) => !v)}
        className="mb-2 mt-6 flex w-full items-center justify-between px-1 text-sm font-semibold uppercase tracking-wide text-zinc-500"
      >
        <span>No limit ({unbudgeted.length})</span>
        <ChevronDown size={18} className={cx('transition', showUnbudgeted && 'rotate-180')} />
      </button>
      {showUnbudgeted && (
        <Card className="p-2">
          {unbudgeted.map((r) => (
            <button
              key={r.cat.id}
              type="button"
              onClick={() => setEditing(r)}
              className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-black/[0.03] dark:hover:bg-white/5"
            >
              <CategoryIcon icon={r.cat.icon} color={r.cat.color} size={34} />
              <span className="flex-1 font-medium">{r.cat.name}</span>
              {r.spent > 0 && <span className="num text-sm text-zinc-500">{formatMoney(r.spent)} spent</span>}
              <span className="text-sm font-semibold text-accent">Set</span>
            </button>
          ))}
        </Card>
      )}

      {editing && <LimitSheet row={editing} month={month} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'bad' }) {
  return (
    <div>
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className={cx('num text-lg font-bold', tone === 'good' && 'text-green-600 dark:text-green-400', tone === 'bad' && 'text-red-500')}>
        {formatMoney(value, { compact: value >= 1_000_000_00 })}
      </p>
    </div>
  );
}

function BudgetCard({ row, onClick }: { row: BudgetRow; onClick: () => void }) {
  const { cat, spent, available, remaining, rollover, status, pct } = row;
  return (
    <Card onClick={onClick}>
      <div className="flex items-center gap-3">
        <CategoryIcon icon={cat.icon} color={cat.color} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate font-semibold">{cat.name}</span>
            <span className="num shrink-0 text-sm">
              <b>{formatMoney(spent)}</b> <span className="text-zinc-500">/ {formatMoney(available)}</span>
            </span>
          </div>
          <div className="mt-2">
            <ProgressBar pct={pct} color={STATUS_COLOR[status]} />
          </div>
          <div className="mt-1.5 flex justify-between text-xs">
            <span className={cx('num font-medium', remaining < 0 ? 'text-red-500' : 'text-zinc-500')}>
              {remaining >= 0 ? `${formatMoney(remaining)} left` : `${formatMoney(-remaining)} over`}
            </span>
            {cat.rollover && rollover !== 0 && (
              <span className={cx('num inline-flex items-center gap-1', rollover < 0 ? 'text-red-500' : 'text-zinc-500')}>
                <RotateCw size={11} />
                {rollover > 0 ? '+' : '−'}
                {formatMoney(Math.abs(rollover))} rolled over
              </span>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

function LimitSheet({ row, month, onClose }: { row: BudgetRow; month: string; onClose: () => void }) {
  const { cat } = row;
  const [amount, setAmount] = useState(centsToInput(row.limit));
  const [scope, setScope] = useState<'always' | 'month'>('always');
  const [rollover, setRollover] = useState(cat.rollover);

  async function save() {
    const cents = Math.max(0, parseMoney(amount) ?? 0);
    await db.transaction('rw', db.categories, db.budgetOverrides, async () => {
      const existing = await db.budgetOverrides.where({ categoryId: cat.id!, month }).first();
      if (scope === 'always') {
        if (existing) await db.budgetOverrides.delete(existing.id!);
        await db.categories.update(cat.id!, { monthlyLimit: cents });
      } else {
        await db.budgetOverrides.put({ ...(existing ?? {}), categoryId: cat.id!, month, limit: cents });
      }
      if (rollover !== cat.rollover) {
        await db.categories.update(cat.id!, { rollover, rolloverSince: rollover ? month : undefined });
      }
    });
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${cat.name} budget`}
      footer={
        <Button className="w-full" onClick={save}>
          Save
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <CategoryIcon icon={cat.icon} color={cat.color} size={48} />
          <div className="text-sm text-zinc-500">
            Spent <b className="num text-zinc-900 dark:text-zinc-100">{formatMoney(row.spent)}</b> in {monthLabel(month)}
          </div>
        </div>
        <Field label="Monthly limit" hint="Leave empty or 0 for no limit.">
          {(id) => (
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400">{currencySymbol()}</span>
              <Input id={id} autoFocus inputMode="decimal" className="num pl-8 text-lg font-semibold" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </div>
          )}
        </Field>
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'always', label: 'Every month' },
            { value: 'month', label: `Only ${monthLabel(month, true)}` },
          ]}
        />
        <Toggle
          checked={rollover}
          onChange={setRollover}
          label="Roll over leftovers"
          description={`Unspent money carries into next month (overspending carries too). Starts from ${monthLabel(month)}.`}
        />
      </div>
    </Sheet>
  );
}
