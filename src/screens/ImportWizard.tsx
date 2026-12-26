import { useMemo, useState } from 'react';
import { addDays } from 'date-fns';
import { CheckCircle2, FileUp, Undo2 } from 'lucide-react';
import { db, type Transaction } from '../db';
import { useAccounts, useCategories, useRules, useSettings } from '../db/hooks';
import {
  RECURRING_SLACK_DAYS, findDuplicates, guessMapping, guessPayee, matchRule, parseCsv, suggestCategory, toDrafts,
  type AmountMode, type DateFormat, type Draft, type Mapping, type ParsedCsv,
} from '../lib/csvImport';
import { formatMoney } from '../lib/money';
import { navigate } from '../lib/router';
import { fromISODate, shortDate, toISODate } from '../lib/dates';
import { Button, Card, Field, Header, Input, SectionTitle, Select, Toggle, cx } from '../components/ui';

interface ReviewRow extends Draft {
  include: boolean;
  duplicate: boolean;
  categoryId: number | undefined;
  payee: string;
  changed: boolean;
}

export default function ImportWizard() {
  const [step, setStep] = useState<'pick' | 'map' | 'review' | 'done'>('pick');
  const [csv, setCsv] = useState<ParsedCsv | null>(null);
  const [fileName, setFileName] = useState('');
  const [map, setMap] = useState<Mapping | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [makeRules, setMakeRules] = useState(true);
  const [result, setResult] = useState<{ batch: string; count: number; rules: number } | null>(null);
  const [error, setError] = useState('');
  const settings = useSettings();
  const [accountId, setAccountId] = useState<number | undefined>(undefined);
  const accounts = useAccounts();
  const categories = useCategories();
  const rules = useRules();

  async function onFile(f: File) {
    setError('');
    const text = await f.text();
    const parsed = parseCsv(text);
    if (parsed.rows.length === 0) return setError('No rows found in that file.');
    setCsv(parsed);
    setFileName(f.name);
    setMap(guessMapping(parsed.headers));
    setAccountId(settings.defaultAccountId);
    setStep('map');
  }

  const preview = useMemo(() => (csv && map ? toDrafts(csv, map) : []), [csv, map]);
  const bad = preview.filter((d) => d.error).length;

  async function toReview() {
    const good = preview.filter((d) => !d.error);
    if (good.length === 0) return setError('None of the rows could be read. Check the column choices and date format.');
    const dates = good.map((d) => d.date).sort();
    const pad = (d: string, n: number) => toISODate(addDays(fromISODate(d), n));
    const existing = await db.transactions
      .where('date')
      .between(pad(dates[0], -RECURRING_SLACK_DAYS), pad(dates.at(-1)!, RECURRING_SLACK_DAYS), true, true)
      .toArray();
    const dupes = findDuplicates(good, existing);
    // Learn from history: payee -> most recent category.
    const history = await db.transactions.orderBy('date').toArray();
    const byPayee = new Map<string, number>();
    for (const t of history) if (t.payee) byPayee.set(t.payee.toLowerCase(), t.categoryId);
    setRows(
      good.map((d) => {
        const rule = matchRule(d.description, rules);
        const payee = rule?.payee || guessPayee(d.description);
        const hint = suggestCategory(d.description, payee, d.kind, rules, byPayee, categories);
        const duplicate = dupes.has(d.row);
        return { ...d, include: !duplicate, duplicate, categoryId: hint?.categoryId, payee, changed: false };
      }),
    );
    setStep('review');
  }

  function update(i: number, patch: Partial<ReviewRow>) {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  async function doImport() {
    const chosen = rows.filter((r) => r.include && r.categoryId !== undefined);
    const batch = `import-${Date.now()}`;
    const now = Date.now();
    const txs: Transaction[] = chosen.map((r, i) => ({
      date: r.date,
      amount: r.amount,
      kind: r.kind,
      categoryId: r.categoryId!,
      accountId,
      payee: r.payee,
      note: r.description !== r.payee ? r.description : '',
      tags: [],
      importBatchId: batch,
      createdAt: now + i,
    }));
    let newRules = 0;
    await db.transaction('rw', db.transactions, db.importRules, async () => {
      await db.transactions.bulkAdd(txs);
      if (makeRules) {
        const seen = new Set(rules.map((r) => r.match.toLowerCase()));
        for (const r of chosen.filter((x) => x.changed && x.payee)) {
          const key = r.payee.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          await db.importRules.add({ match: r.payee, categoryId: r.categoryId!, payee: r.payee });
          newRules++;
        }
      }
    });
    setResult({ batch, count: txs.length, rules: newRules });
    setStep('done');
  }

  async function undo() {
    if (!result) return;
    await db.transactions.where('importBatchId').equals(result.batch).delete();
    setResult({ ...result, count: 0 });
  }

  const colOptions = (allowNone: boolean) => (
    <>
      {allowNone && <option value={-1}>— none —</option>}
      {csv?.headers.map((h, i) => (
        <option key={i} value={i}>
          {h || `Column ${i + 1}`} {csv.rows[0]?.[i] ? `(e.g. ${csv.rows[0][i].slice(0, 24)})` : ''}
        </option>
      ))}
    </>
  );

  return (
    <div>
      <Header title="Import CSV" back />

      {step === 'pick' && (
        <Card>
          <label className="flex cursor-pointer flex-col items-center rounded-3xl border-2 border-dashed border-zinc-300 px-6 py-12 text-center transition hover:border-accent dark:border-zinc-700">
            <FileUp size={36} className="mb-3 text-accent" />
            <span className="font-semibold">Choose a CSV file</span>
            <span className="mt-1 max-w-xs text-sm text-zinc-500">
              Download transactions from your bank or card website as CSV, then pick the file here. Nothing leaves your device.
            </span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          {error && <p className="mt-3 text-sm font-medium text-red-600">{error}</p>}
        </Card>
      )}

      {step === 'map' && csv && map && (
        <>
          <Card className="space-y-4">
            <p className="text-sm text-zinc-500">
              <b className="text-zinc-900 dark:text-zinc-100">{fileName}</b> · {csv.rows.length} rows. Match the columns:
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Date column">
                {(id) => (
                  <Select id={id} value={map.date} onChange={(e) => setMap({ ...map, date: +e.target.value })}>
                    {colOptions(false)}
                  </Select>
                )}
              </Field>
              <Field label="Date format">
                {(id) => (
                  <Select id={id} value={map.dateFormat} onChange={(e) => setMap({ ...map, dateFormat: e.target.value as DateFormat })}>
                    <option value="auto">Automatic (US month/day)</option>
                    <option value="MDY">MM/DD/YYYY</option>
                    <option value="DMY">DD/MM/YYYY</option>
                    <option value="YMD">YYYY-MM-DD</option>
                  </Select>
                )}
              </Field>
              <Field label="Description column">
                {(id) => (
                  <Select id={id} value={map.description} onChange={(e) => setMap({ ...map, description: +e.target.value })}>
                    {colOptions(false)}
                  </Select>
                )}
              </Field>
              <Field label="Amounts are…">
                {(id) => (
                  <Select id={id} value={map.amountMode} onChange={(e) => setMap({ ...map, amountMode: e.target.value as AmountMode })}>
                    <option value="single-negative-expense">One column, spending is negative</option>
                    <option value="single-positive-expense">One column, spending is positive</option>
                    <option value="split">Separate debit &amp; credit columns</option>
                  </Select>
                )}
              </Field>
              {map.amountMode === 'split' ? (
                <>
                  <Field label="Debit (money out)">
                    {(id) => (
                      <Select id={id} value={map.debit} onChange={(e) => setMap({ ...map, debit: +e.target.value })}>
                        {colOptions(true)}
                      </Select>
                    )}
                  </Field>
                  <Field label="Credit (money in)">
                    {(id) => (
                      <Select id={id} value={map.credit} onChange={(e) => setMap({ ...map, credit: +e.target.value })}>
                        {colOptions(true)}
                      </Select>
                    )}
                  </Field>
                </>
              ) : (
                <Field label="Amount column">
                  {(id) => (
                    <Select id={id} value={map.amount} onChange={(e) => setMap({ ...map, amount: +e.target.value })}>
                      {colOptions(true)}
                    </Select>
                  )}
                </Field>
              )}
              <Field label="Into account">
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
          </Card>

          <SectionTitle>Preview</SectionTitle>
          <Card className="p-2">
            {preview.slice(0, 6).map((d) => (
              <div key={d.row} className="flex items-center justify-between gap-3 px-2 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{d.description || '(no description)'}</p>
                  <p className={cx('text-xs', d.error ? 'text-red-500' : 'text-zinc-500')}>{d.error ?? shortDate(d.date)}</p>
                </div>
                {!d.error && (
                  <span className={cx('num shrink-0 font-semibold', d.kind === 'income' && 'text-green-600')}>
                    {d.kind === 'income' ? '+' : '−'}
                    {formatMoney(d.amount)}
                  </span>
                )}
              </div>
            ))}
          </Card>
          {bad > 0 && <p className="mt-2 px-1 text-sm text-amber-600">{bad} row(s) can’t be read and will be skipped.</p>}
          <p className="mt-2 px-1 text-xs text-zinc-500">Check that purchases show “−” and paychecks/refunds show “+”. If they’re flipped, change “Amounts are…”.</p>
          {error && <p className="mt-2 text-sm font-medium text-red-600">{error}</p>}
          <div className="mt-4 flex gap-2">
            <Button variant="ghost" onClick={() => setStep('pick')}>
              Back
            </Button>
            <Button className="flex-1" onClick={toReview}>
              Next: review categories
            </Button>
          </div>
        </>
      )}

      {step === 'review' && (
        <>
          <Card className="space-y-2">
            <p className="text-sm">
              <b>{rows.filter((r) => r.include).length}</b> of {rows.length} will be imported.
              {rows.some((r) => r.duplicate) && (
                <span className="text-amber-600"> {rows.filter((r) => r.duplicate).length} look like duplicates and are unchecked.</span>
              )}
            </p>
            <Toggle checked={makeRules} onChange={setMakeRules} label="Remember my category changes" description="Creates rules so next import is categorized automatically." />
          </Card>
          <div className="mt-3 space-y-2">
            {rows.map((r, i) => (
              <Card key={r.row} className={cx('p-3', !r.include && 'opacity-50')}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" checked={r.include} onChange={(e) => update(i, { include: e.target.checked })} className="mt-1 h-5 w-5 accent-[var(--accent)]" aria-label="Include" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs text-zinc-500">
                          {shortDate(r.date)} · {r.description}
                        </p>
                        {r.duplicate && <p className="text-xs font-semibold text-amber-600">Possible duplicate</p>}
                      </div>
                      <span className={cx('num shrink-0 font-semibold', r.kind === 'income' && 'text-green-600')}>
                        {r.kind === 'income' ? '+' : '−'}
                        {formatMoney(r.amount)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input value={r.payee} onChange={(e) => update(i, { payee: e.target.value })} aria-label="Payee" className="py-2 text-sm" />
                      <Select value={r.categoryId ?? ''} onChange={(e) => update(i, { categoryId: +e.target.value, changed: true })} aria-label="Category" className="py-2 text-sm">
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
          <div className="sticky bottom-24 z-10 mt-4 flex gap-2 rounded-3xl bg-zinc-100/90 p-2 backdrop-blur dark:bg-zinc-950/90">
            <Button variant="secondary" onClick={() => setStep('map')}>
              Back
            </Button>
            <Button className="flex-1 shadow-lg" onClick={doImport} disabled={!rows.some((r) => r.include)}>
              Import {rows.filter((r) => r.include).length} transactions
            </Button>
          </div>
        </>
      )}

      {step === 'done' && result && (
        <Card className="flex flex-col items-center py-10 text-center">
          <CheckCircle2 size={48} className="mb-3 text-green-500" />
          {result.count > 0 ? (
            <>
              <p className="text-lg font-bold">Imported {result.count} transactions</p>
              {result.rules > 0 && <p className="text-sm text-zinc-500">and saved {result.rules} new auto-categorize rule(s)</p>}
              <div className="mt-6 flex gap-2">
                <Button variant="ghost" onClick={undo}>
                  <Undo2 size={16} /> Undo import
                </Button>
                <Button onClick={() => navigate('activity')}>See transactions</Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-lg font-bold">Import undone</p>
              <Button className="mt-6" onClick={() => setStep('pick')}>
                Import another file
              </Button>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
