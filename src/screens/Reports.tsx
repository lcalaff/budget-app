import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useAccounts, useCategoryMap, useRangeTxs } from '../db/hooks';
import { currentMonth, monthLabel, monthOf, monthRange, monthsBetween, shiftMonth } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { transactionsToCsv } from '../lib/csvImport';
import { downloadFile } from '../lib/backup';
import { CategoryIcon } from '../components/icons';
import { Button, Card, Header, Input, SectionTitle, Segmented, cx } from '../components/ui';

type Preset = '1m' | '3m' | '6m' | '12m' | 'ytd' | 'custom';

const tooltipStyle = {
  contentStyle: { borderRadius: 16, border: 'none', boxShadow: '0 8px 24px rgba(0,0,0,.12)', fontSize: 13 },
  labelStyle: { fontWeight: 600, color: '#18181b' },
};

export default function Reports() {
  const cur = currentMonth();
  const [preset, setPreset] = useState<Preset>('6m');
  const [customFrom, setCustomFrom] = useState(shiftMonth(cur, -5));
  const [customTo, setCustomTo] = useState(cur);
  const [pieBy, setPieBy] = useState<'category' | 'group'>('category');
  const [trendCats, setTrendCats] = useState<number[] | null>(null);

  const [fromM, toM] = useMemo((): [string, string] => {
    switch (preset) {
      case '1m':
        return [cur, cur];
      case '3m':
        return [shiftMonth(cur, -2), cur];
      case '6m':
        return [shiftMonth(cur, -5), cur];
      case '12m':
        return [shiftMonth(cur, -11), cur];
      case 'ytd':
        return [cur.slice(0, 4) + '-01', cur];
      default:
        return customFrom <= customTo ? [customFrom, customTo] : [customTo, customFrom];
    }
  }, [preset, cur, customFrom, customTo]);

  const txs = useRangeTxs(monthRange(fromM)[0], monthRange(toM)[1]) ?? [];
  const cats = useCategoryMap();
  const accounts = useAccounts(true);
  const months = monthsBetween(fromM, toM);

  const data = useMemo(() => {
    const byCat = new Map<number, number>();
    const byMonth = new Map<string, { income: number; expense: number }>(months.map((m) => [m, { income: 0, expense: 0 }]));
    const catMonth = new Map<number, Map<string, number>>();
    let income = 0;
    let expense = 0;
    for (const t of txs) {
      const cat = cats.get(t.categoryId);
      const m = byMonth.get(monthOf(t.date));
      const isExpenseCat = cat?.type !== 'income';
      // Spending = expenses minus refunds in expense categories.
      if (isExpenseCat) {
        const delta = t.kind === 'expense' ? t.amount : -t.amount;
        byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + delta);
        const cm = catMonth.get(t.categoryId) ?? new Map<string, number>();
        cm.set(monthOf(t.date), (cm.get(monthOf(t.date)) ?? 0) + delta);
        catMonth.set(t.categoryId, cm);
      }
      if (t.kind === 'income') {
        income += t.amount;
        if (m) m.income += t.amount;
      } else {
        expense += t.amount;
        if (m) m.expense += t.amount;
      }
    }
    const catList = [...byCat.entries()]
      .filter(([, v]) => v > 0)
      .map(([id, v]) => ({ id, value: v, cat: cats.get(id) }))
      .sort((a, b) => b.value - a.value);
    const groupMap = new Map<string, { value: number; color: string }>();
    for (const c of catList) {
      const g = c.cat?.group ?? 'Other';
      const e = groupMap.get(g) ?? { value: 0, color: c.cat?.color ?? '#999' };
      e.value += c.value;
      groupMap.set(g, e);
    }
    const groupList = [...groupMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.value - a.value);
    const monthly = months.map((m) => {
      const v = byMonth.get(m)!;
      return { month: monthLabel(m, true), Income: v.income / 100, Spending: v.expense / 100, Net: (v.income - v.expense) / 100 };
    });
    return { catList, groupList, monthly, catMonth, income, expense };
  }, [txs, cats, months]);

  const selectedTrend = trendCats ?? data.catList.slice(0, 3).map((c) => c.id);
  const trend = months.map((m) => {
    const row: Record<string, string | number> = { month: monthLabel(m, true) };
    for (const id of selectedTrend) row[cats.get(id)?.name ?? String(id)] = (data.catMonth.get(id)?.get(m) ?? 0) / 100;
    return row;
  });

  const pieData =
    pieBy === 'category'
      ? data.catList.map((c) => ({ name: c.cat?.name ?? '?', value: c.value / 100, color: c.cat?.color ?? '#999' }))
      : data.groupList.map((g) => ({ name: g.name, value: g.value / 100, color: g.color }));
  const totalSpend = data.catList.reduce((s, c) => s + c.value, 0);
  const savingsRate = data.income > 0 ? Math.round(((data.income - data.expense) / data.income) * 100) : null;

  function exportCsv() {
    const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
    const csv = transactionsToCsv(sorted, {
      category: (id) => cats.get(id)?.name ?? '',
      account: (id) => accounts.find((a) => a.id === id)?.name ?? '',
    });
    downloadFile(`transactions_${fromM}_to_${toM}.csv`, csv, 'text/csv');
  }

  const moneyTick = (v: number) => formatMoney(Math.round(v * 100), { compact: true });
  const moneyTip = (v: unknown) => formatMoney(Math.round(Number(v) * 100));

  return (
    <div>
      <Header title="Reports" subtitle={fromM === toM ? monthLabel(fromM) : `${monthLabel(fromM, true)} – ${monthLabel(toM, true)}`} />

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {(
          [
            ['1m', 'This month'],
            ['3m', '3 months'],
            ['6m', '6 months'],
            ['12m', '12 months'],
            ['ytd', 'Year to date'],
            ['custom', 'Custom'],
          ] as [Preset, string][]
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            onClick={() => setPreset(v)}
            className={cx(
              'shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition',
              preset === v ? 'bg-accent text-white' : 'bg-white text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300',
            )}
          >
            {l}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Input type="month" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label="From month" className="bg-white dark:bg-zinc-900" />
          <Input type="month" value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label="To month" className="bg-white dark:bg-zinc-900" />
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <KPI label="Income" value={formatMoney(data.income)} tone="good" />
        <KPI label="Spending" value={formatMoney(data.expense)} />
        <KPI label="Net" value={formatMoney(data.income - data.expense)} tone={data.income - data.expense >= 0 ? 'good' : 'bad'} />
        <KPI label="Saved" value={savingsRate === null ? '—' : `${savingsRate}%`} note={`Avg spend ${formatMoney(Math.round(data.expense / months.length))}/mo`} />
      </div>

      <SectionTitle action={<Segmented value={pieBy} onChange={setPieBy} options={[{ value: 'category', label: 'Category' }, { value: 'group', label: 'Area' }]} className="w-48" />}>
        Where it went
      </SectionTitle>
      <Card>
        {pieData.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-500">No spending in this period.</p>
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-2">
            <div className="relative h-56">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="95%" paddingAngle={2} stroke="none">
                    {pieData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={moneyTip} {...tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-zinc-500">Total</span>
                <span className="num text-lg font-bold">{formatMoney(totalSpend)}</span>
              </div>
            </div>
            <div className="space-y-1.5">
              {pieData.slice(0, 8).map((d) => (
                <div key={d.name} className="flex items-center gap-2 text-sm">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: d.color }} />
                  <span className="flex-1 truncate">{d.name}</span>
                  <span className="num font-semibold">{formatMoney(Math.round(d.value * 100))}</span>
                  <span className="num w-10 text-right text-xs text-zinc-500">{Math.round(((d.value * 100) / totalSpend) * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <SectionTitle>Income vs. spending</SectionTitle>
      <Card className="h-72 pl-0">
        <ResponsiveContainer>
          <BarChart data={data.monthly} margin={{ top: 8, right: 8 }}>
            <CartesianGrid vertical={false} strokeOpacity={0.15} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} />
            <YAxis tickFormatter={moneyTick} tickLine={false} axisLine={false} fontSize={12} width={64} />
            <Tooltip formatter={moneyTip} cursor={{ fill: 'rgba(127,127,127,0.08)' }} {...tooltipStyle} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
            <Bar dataKey="Income" fill="#22c55e" radius={[6, 6, 0, 0]} />
            <Bar dataKey="Spending" fill="var(--accent)" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>

      {months.length > 1 && (
        <>
          <SectionTitle>Category trends</SectionTitle>
          <Card>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {data.catList.map(({ id, cat }) => {
                const on = selectedTrend.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTrendCats(on ? selectedTrend.filter((x) => x !== id) : [...selectedTrend, id])}
                    className={cx('rounded-full px-3 py-1 text-xs font-semibold ring-1 transition', on ? 'text-white ring-transparent' : 'text-zinc-500 ring-zinc-300 dark:ring-zinc-700')}
                    style={on ? { background: cat?.color } : undefined}
                  >
                    {cat?.name}
                  </button>
                );
              })}
            </div>
            <div className="-ml-4 h-64">
              <ResponsiveContainer>
                <LineChart data={trend} margin={{ top: 8, right: 8 }}>
                  <CartesianGrid vertical={false} strokeOpacity={0.15} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis tickFormatter={moneyTick} tickLine={false} axisLine={false} fontSize={12} width={64} />
                  <Tooltip formatter={moneyTip} {...tooltipStyle} />
                  {selectedTrend.map((id) => (
                    <Line key={id} type="monotone" dataKey={cats.get(id)?.name ?? String(id)} stroke={cats.get(id)?.color} strokeWidth={2.5} dot={{ r: 3 }} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}

      <SectionTitle>Top categories</SectionTitle>
      <Card className="p-2">
        {data.catList.length === 0 && <p className="p-4 text-center text-sm text-zinc-500">Nothing yet.</p>}
        {data.catList.map(({ id, value, cat }) => (
          <div key={id} className="flex items-center gap-3 px-2 py-2">
            <CategoryIcon icon={cat?.icon ?? 'Tag'} color={cat?.color ?? '#999'} size={34} />
            <span className="flex-1 truncate font-medium">{cat?.name}</span>
            <span className="num text-xs text-zinc-500">{formatMoney(Math.round(value / months.length))}/mo</span>
            <span className="num w-24 text-right font-semibold">{formatMoney(value)}</span>
          </div>
        ))}
      </Card>

      <div className="mt-6 flex justify-center">
        <Button variant="secondary" onClick={exportCsv} disabled={!txs.length}>
          <Download size={16} /> Export {txs.length} transactions (CSV)
        </Button>
      </div>
    </div>
  );
}

function KPI({ label, value, tone, note }: { label: string; value: string; tone?: 'good' | 'bad'; note?: string }) {
  return (
    <Card className="p-3.5">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className={cx('num truncate text-lg font-bold', tone === 'good' && 'text-green-600 dark:text-green-400', tone === 'bad' && 'text-red-500')}>{value}</p>
      {note && <p className="num truncate text-[11px] text-zinc-500">{note}</p>}
    </Card>
  );
}
