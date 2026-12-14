import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, Search, SlidersHorizontal, Square, Trash2, Upload, X, Inbox } from 'lucide-react';
import { db, type Category, type Kind, type Transaction } from '../db';
import { useAccounts, useCategories, useCategoryMap, useMonthTxs } from '../db/hooks';
import { currentMonth, monthRange, prettyDate, today } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { navigate } from '../lib/router';
import { totals } from '../lib/budget';
import { useEditor } from '../components/Editor';
import { CategoryIcon } from '../components/icons';
import { Button, Card, EmptyState, Header, IconButton, Input, MonthSwitcher, Segmented, Select, cx } from '../components/ui';

export function TxRow({
  t,
  cat,
  onClick,
  showDate,
  selectable,
  selected,
}: {
  t: Transaction;
  cat?: Category;
  onClick: () => void;
  showDate?: boolean;
  selectable?: boolean;
  selected?: boolean;
}) {
  const sub = [cat?.name ?? 'Uncategorized', showDate ? prettyDate(t.date) : '', t.note, t.tags.length ? '#' + t.tags.join(' #') : '']
    .filter(Boolean)
    .join(' · ');
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-black/[0.03] dark:hover:bg-white/5',
        selected && 'bg-accent-soft',
      )}
    >
      {selectable &&
        (selected ? <CheckSquare size={20} className="shrink-0 text-accent" /> : <Square size={20} className="shrink-0 text-zinc-400" />)}
      <CategoryIcon icon={cat?.icon ?? 'Tag'} color={cat?.color ?? '#78716c'} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{t.payee || cat?.name || 'Transaction'}</div>
        <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{sub}</div>
      </div>
      <span className={cx('num shrink-0 font-semibold', t.kind === 'income' && 'text-green-600 dark:text-green-400')}>
        {t.kind === 'income' ? '+' : '−'}
        {formatMoney(t.amount)}
      </span>
    </button>
  );
}

export default function Activity() {
  const [month, setMonth] = useState(currentMonth());
  const txs = useMonthTxs(month);
  const cats = useCategoryMap();
  const categories = useCategories();
  const accounts = useAccounts();
  const openEditor = useEditor();

  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | Kind>('all');
  const [catFilter, setCatFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (txs ?? [])
      .filter((t) => kind === 'all' || t.kind === kind)
      .filter((t) => !catFilter || String(t.categoryId) === catFilter)
      .filter((t) => !accountFilter || String(t.accountId ?? '') === accountFilter)
      .filter((t) => !day || t.date === day)
      .filter((t) => {
        if (!q) return true;
        const c = cats.get(t.categoryId)?.name ?? '';
        return [t.payee, t.note, c, t.tags.join(' '), (t.amount / 100).toFixed(2)].some((f) => f.toLowerCase().includes(q));
      })
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  }, [txs, kind, catFilter, accountFilter, day, query, cats]);

  const byDate = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of filtered) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m.entries()];
  }, [filtered]);

  const sum = totals(filtered);
  const daySpend = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of txs ?? []) if (t.kind === 'expense') m.set(t.date, (m.get(t.date) ?? 0) + t.amount);
    return m;
  }, [txs]);

  const [start, end] = monthRange(month);
  const days: string[] = [];
  for (let d = +start.slice(8); d <= +end.slice(8); d++) days.push(`${month}-${String(d).padStart(2, '0')}`);
  const maxDay = Math.max(1, ...daySpend.values());
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Start the day strip at today (or the last day for past months).
    const strip = stripRef.current;
    if (!strip) return;
    const t = today();
    const target = strip.querySelector<HTMLElement>(`[data-day="${t.startsWith(month) ? t : end}"]`);
    if (target) strip.scrollLeft = target.offsetLeft - strip.clientWidth / 2 + target.clientWidth / 2;
  }, [month, end]);
  const activeFilters = (kind !== 'all' ? 1 : 0) + (catFilter ? 1 : 0) + (accountFilter ? 1 : 0);

  function toggle(id: number) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function bulkRecategorize(categoryId: number) {
    await db.transactions.where('id').anyOf([...selected]).modify({ categoryId });
    setSelected(new Set());
    setSelecting(false);
  }

  async function bulkDelete() {
    if (!confirm(`Delete ${selected.size} transaction${selected.size === 1 ? '' : 's'}?`)) return;
    await db.transactions.bulkDelete([...selected]);
    setSelected(new Set());
    setSelecting(false);
  }

  return (
    <div>
      <Header
        title="Activity"
        right={
          <IconButton label="Import CSV" onClick={() => navigate('import')}>
            <Upload size={20} />
          </IconButton>
        }
      />
      <MonthSwitcher
        month={month}
        onChange={(m) => {
          setMonth(m);
          setDay(null);
        }}
      />

      {/* Day strip: bar height shows how much was spent that day. Tap to filter. */}
      <div ref={stripRef} className="no-scrollbar relative -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {days.map((d) => {
          const spend = daySpend.get(d) ?? 0;
          const active = d === day;
          return (
            <button
              key={d}
              data-day={d}
              type="button"
              onClick={() => setDay(active ? null : d)}
              className={cx(
                'flex w-11 shrink-0 flex-col items-center gap-1 rounded-2xl py-2 transition',
                active ? 'bg-accent text-white' : 'bg-white hover:bg-zinc-50 dark:bg-zinc-900 dark:hover:bg-zinc-800',
              )}
              title={spend ? formatMoney(spend) : 'No spending'}
            >
              <span className={cx('text-[10px] font-semibold uppercase', active ? 'text-white/80' : 'text-zinc-400')}>
                {new Date(d + 'T00:00').toLocaleDateString(undefined, { weekday: 'narrow' })}
              </span>
              <span className="text-sm font-bold">{+d.slice(8)}</span>
              <span className="flex h-5 items-end">
                <span
                  className={cx('w-1.5 rounded-full', active ? 'bg-white' : 'bg-accent')}
                  style={{ height: spend ? Math.max(3, (spend / maxDay) * 20) : 0 }}
                />
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex gap-2">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search payee, note, tag, amount" className="bg-white pl-10 dark:bg-zinc-900" aria-label="Search" />
        </div>
        <Button variant={showFilters || activeFilters ? 'secondary' : 'ghost'} onClick={() => setShowFilters((v) => !v)} aria-label="Filters">
          <SlidersHorizontal size={18} />
          {activeFilters > 0 && <span className="num">{activeFilters}</span>}
        </Button>
      </div>

      {showFilters && (
        <Card className="mt-2 space-y-3">
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: 'All' },
              { value: 'expense', label: 'Expenses' },
              { value: 'income', label: 'Income' },
            ]}
          />
          <div className="grid grid-cols-2 gap-2">
            <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="Category filter">
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} aria-label="Account filter">
              <option value="">All accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
          {activeFilters > 0 && (
            <Button
              variant="ghost"
              onClick={() => {
                setKind('all');
                setCatFilter('');
                setAccountFilter('');
              }}
            >
              <X size={16} /> Clear filters
            </Button>
          )}
        </Card>
      )}

      <div className="mt-3 flex items-center justify-between px-1 text-sm">
        <span className="text-zinc-500">
          {filtered.length} item{filtered.length === 1 ? '' : 's'} ·{' '}
          <span className="num text-green-600 dark:text-green-400">+{formatMoney(sum.income)}</span>{' '}
          <span className="num">−{formatMoney(sum.expense)}</span>
        </span>
        {filtered.length > 0 && (
          <button
            className="font-semibold text-accent"
            onClick={() => {
              setSelecting((v) => !v);
              setSelected(new Set());
            }}
          >
            {selecting ? 'Done' : 'Select'}
          </button>
        )}
      </div>

      {txs !== undefined && filtered.length === 0 ? (
        <Card className="mt-2">
          <EmptyState
            icon={<Inbox size={24} />}
            title={txs.length ? 'No matches' : 'No transactions this month'}
            body={txs.length ? 'Try a different search or clear the filters.' : 'Tap + to add one, or import your bank’s CSV.'}
            action={!txs.length && <Button onClick={() => openEditor()}>Add transaction</Button>}
          />
        </Card>
      ) : (
        <div className="mt-2 space-y-3">
          {byDate.map(([date, list]) => {
            const dayTotal = totals(list);
            return (
              <Card key={date} className="p-2">
                <div className="flex justify-between px-2 pb-1 pt-1 text-xs font-semibold text-zinc-500">
                  <span>{prettyDate(date)}</span>
                  <span className="num">{dayTotal.net >= 0 ? '+' : '−'}{formatMoney(Math.abs(dayTotal.net))}</span>
                </div>
                {list.map((t) => (
                  <TxRow
                    key={t.id}
                    t={t}
                    cat={cats.get(t.categoryId)}
                    selectable={selecting}
                    selected={selected.has(t.id!)}
                    onClick={() => (selecting ? toggle(t.id!) : openEditor(t))}
                  />
                ))}
              </Card>
            );
          })}
        </div>
      )}

      {selecting && selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-24 z-30 mx-auto flex max-w-md items-center gap-2 rounded-3xl bg-zinc-900 p-2 pl-4 text-white shadow-2xl dark:bg-zinc-800">
          <span className="text-sm font-semibold">{selected.size} selected</span>
          <Select
            className="flex-1 bg-white/10 py-2 text-sm text-white dark:bg-white/10"
            value=""
            onChange={(e) => e.target.value && bulkRecategorize(+e.target.value)}
            aria-label="Move to category"
          >
            <option value="">Move to category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id} className="text-zinc-900">
                {c.name}
              </option>
            ))}
          </Select>
          <IconButton label="Delete selected" onClick={bulkDelete} className="text-red-400 hover:bg-white/10">
            <Trash2 size={18} />
          </IconButton>
        </div>
      )}
    </div>
  );
}
