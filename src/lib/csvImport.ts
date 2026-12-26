import { differenceInCalendarDays, parseISO } from 'date-fns';
import Papa from 'papaparse';
import type { ImportRule, Kind, Transaction } from '../db/schema';
import { parseMoney } from './money';

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

export function parseCsv(text: string): ParsedCsv {
  const res = Papa.parse<string[]>(text.trim(), { skipEmptyLines: true });
  const all = res.data.filter((r) => r.some((c) => c.trim() !== ''));
  if (all.length === 0) return { headers: [], rows: [] };
  // If the first row looks like data (has a date and a number), invent headers.
  const first = all[0];
  const looksLikeData = first.some((c) => parseDate(c, 'auto') !== null) && first.some((c) => /\d+\.\d{2}/.test(c));
  if (looksLikeData) {
    return { headers: first.map((_, i) => `Column ${i + 1}`), rows: all };
  }
  return { headers: first.map((h) => h.trim()), rows: all.slice(1) };
}

export type AmountMode = 'single-negative-expense' | 'single-positive-expense' | 'split';
export type DateFormat = 'auto' | 'MDY' | 'DMY' | 'YMD';

export interface Mapping {
  date: number;
  description: number;
  amount: number;
  debit: number;
  credit: number;
  amountMode: AmountMode;
  dateFormat: DateFormat;
}

/** Best-guess column mapping from header names. -1 means "not mapped". */
export function guessMapping(headers: string[]): Mapping {
  const find = (re: RegExp, exclude?: RegExp) =>
    headers.findIndex((h) => re.test(h) && !(exclude && exclude.test(h)));
  const date = find(/date|posted/i, /post.*date.*time/i);
  const description = find(/desc|payee|merchant|name|memo|details|transaction/i, /date|amount|type|id/i);
  const amount = find(/^amount$|amount/i, /balance/i);
  const debit = find(/debit|withdraw|out/i);
  const credit = find(/credit|deposit|in$/i, /card/i);
  const amountMode: AmountMode = amount === -1 && debit !== -1 && credit !== -1 ? 'split' : 'single-negative-expense';
  return {
    date: date === -1 ? 0 : date,
    description: description === -1 ? Math.min(1, headers.length - 1) : description,
    amount: amount === -1 ? (amountMode === 'split' ? -1 : Math.min(2, headers.length - 1)) : amount,
    debit,
    credit,
    amountMode,
    dateFormat: 'auto',
  };
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function fullYear(y: number) {
  return y < 100 ? 2000 + y : y;
}

function valid(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Parse a bank date string into yyyy-MM-dd. `auto` treats a/b/c as US month/day/year. */
export function parseDate(raw: string, format: DateFormat): string | null {
  const s = raw.trim().split(/[ T]/)[0];
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (iso && (format === 'auto' || format === 'YMD')) return valid(+iso[1], +iso[2], +iso[3]);
  const parts = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (parts) {
    const a = +parts[1];
    const b = +parts[2];
    const y = fullYear(+parts[3]);
    if (format === 'DMY') return valid(y, b, a);
    if (format === 'MDY' || format === 'auto') {
      return valid(y, a, b) ?? (format === 'auto' ? valid(y, b, a) : null);
    }
  }
  if (format === 'auto') {
    const t = Date.parse(raw);
    if (!Number.isNaN(t)) {
      const d = new Date(t);
      return valid(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }
  }
  return null;
}

export interface Draft {
  row: number;
  date: string;
  description: string;
  amount: number;
  kind: Kind;
  error?: string;
}

export function toDrafts(csv: ParsedCsv, map: Mapping): Draft[] {
  return csv.rows.map((r, row) => {
    const date = parseDate(r[map.date] ?? '', map.dateFormat);
    const description = (r[map.description] ?? '').trim().replace(/\s+/g, ' ');
    let signed: number | null = null;
    if (map.amountMode === 'split') {
      const debit = parseMoney(r[map.debit] ?? '');
      const credit = parseMoney(r[map.credit] ?? '');
      if (debit) signed = -Math.abs(debit);
      else if (credit) signed = Math.abs(credit);
      else signed = debit === 0 || credit === 0 ? 0 : null;
    } else {
      const v = parseMoney(r[map.amount] ?? '');
      signed = v === null ? null : map.amountMode === 'single-positive-expense' ? -v : v;
    }
    const error = !date ? 'Unreadable date' : signed === null ? 'Unreadable amount' : undefined;
    return {
      row,
      date: date ?? '',
      description,
      amount: Math.abs(signed ?? 0),
      kind: (signed ?? 0) < 0 ? 'expense' : 'income',
      error,
    };
  });
}

export function normalizeText(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function dedupeKey(t: Pick<Transaction, 'date' | 'amount' | 'kind'>) {
  return `${t.date}|${t.amount}|${t.kind}`;
}

/** Banks often post an automatic payment a few days off its due date (weekends, holidays). */
export const RECURRING_SLACK_DAYS = 4;

/**
 * Flags drafts that match an existing transaction (same date, amount and direction).
 * Payments logged by a recurring expense also match when the date is a few days off.
 * Each existing transaction can only "absorb" one draft, so two identical real
 * purchases on the same day in the file are not both hidden.
 */
export function findDuplicates(drafts: Draft[], existing: Pick<Transaction, 'date' | 'amount' | 'kind' | 'recurringId'>[]): Set<number> {
  const counts = new Map<string, number>();
  for (const t of existing) counts.set(dedupeKey(t), (counts.get(dedupeKey(t)) ?? 0) + 1);
  const dupes = new Set<number>();
  for (const d of drafts) {
    const k = dedupeKey(d);
    const c = counts.get(k) ?? 0;
    if (c > 0) {
      dupes.add(d.row);
      counts.set(k, c - 1);
    }
  }
  const unmatched = existing.filter((t) => {
    if (t.recurringId === undefined) return false;
    const c = counts.get(dedupeKey(t)) ?? 0;
    if (c > 0) counts.set(dedupeKey(t), c - 1);
    return c > 0;
  });
  for (const t of unmatched) {
    const off = (d: Draft) => Math.abs(differenceInCalendarDays(parseISO(d.date), parseISO(t.date)));
    const match = drafts
      .filter((d) => !dupes.has(d.row) && d.amount === t.amount && d.kind === t.kind && off(d) <= RECURRING_SLACK_DAYS)
      .sort((a, b) => off(a) - off(b))[0];
    if (match) dupes.add(match.row);
  }
  return dupes;
}

/** First rule whose text appears in the description (longest match wins). */
export function matchRule(description: string, rules: ImportRule[]): ImportRule | undefined {
  const d = description.toLowerCase();
  return [...rules]
    .sort((a, b) => b.match.length - a.match.length)
    .find((r) => r.match.trim() && d.includes(r.match.trim().toLowerCase()));
}

/** A short, rule-friendly payee guess from a bank description, e.g. "SQ *BLUE BOTTLE 1234 OAKLAND" -> "Blue Bottle". */
export function guessPayee(description: string): string {
  let s = description.replace(/^(sq|tst|pos|ach|dd|sp|pp|paypal)\s*\*\s*/i, '');
  s = s.replace(/#?\d{3,}.*$/, '').replace(/\s{2,}.*/, '');
  s = s.replace(/[*#].*$/, '').trim();
  if (!s) s = description.trim();
  return s
    .toLowerCase()
    .split(' ')
    .slice(0, 4)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function transactionsToCsv(
  txs: Transaction[],
  lookup: { category: (id: number) => string; account: (id?: number) => string },
): string {
  const rows = txs.map((t) => ({
    Date: t.date,
    Payee: t.payee,
    Category: lookup.category(t.categoryId),
    Account: lookup.account(t.accountId),
    Type: t.kind,
    Amount: ((t.kind === 'expense' ? -t.amount : t.amount) / 100).toFixed(2),
    Note: t.note,
    Tags: t.tags.join(', '),
  }));
  return Papa.unparse(rows);
}

/** Common merchants, keyed by default category name. Only used when that category exists. */
const KEYWORDS: Record<string, string[]> = {
  Paycheck: ['payroll', 'direct dep', 'dir dep', 'salary'],
  Gas: ['shell', 'chevron', 'exxon', 'mobil', 'arco', 'bp ', 'valero', 'texaco', 'sunoco', 'circle k', 'speedway', 'wawa', '76 '],
  Groceries: ['safeway', 'kroger', 'trader joe', 'whole foods', 'aldi', 'publix', 'costco', 'sprouts', 'wegmans', 'heb ', 'h-e-b', 'food lion', 'albertsons', 'vons', 'ralphs', 'meijer', 'giant', 'grocery'],
  Coffee: ['starbucks', 'blue bottle', 'dunkin', 'peet', 'dutch bros', 'coffee', 'cafe'],
  'Dining Out': ['mcdonald', 'chipotle', 'doordash', 'uber eats', 'ubereats', 'grubhub', 'taco bell', 'wendy', 'burger', 'pizza', 'subway', 'chick-fil', 'panera', 'restaurant', 'sushi', 'grill', 'kitchen'],
  Subscriptions: ['netflix', 'spotify', 'hulu', 'disney+', 'disneyplus', 'hbo', 'max.com', 'youtube', 'apple.com/bill', 'icloud', 'prime video', 'paramount', 'peacock', 'patreon'],
  Shopping: ['amazon', 'amzn', 'target', 'walmart', 'best buy', 'etsy', 'ebay', 'ikea', 'home depot', 'lowe'],
  'Phone / Internet': ['verizon', 't-mobile', 'at&t', 'comcast', 'xfinity', 'spectrum', 'mint mobile', 'cox comm'],
  Utilities: ['electric', 'power', 'water', 'pg&e', 'edison', 'energy', 'gas co', 'utility'],
  'Car Insurance': ['geico', 'progressive', 'state farm', 'allstate', 'usaa', 'insurance'],
  'Car Maintenance': ['jiffy', 'autozone', 'o reilly', "o'reilly", 'pep boys', 'midas', 'tire', 'car wash', 'valvoline'],
  Health: ['cvs', 'walgreens', 'pharmacy', 'rite aid', 'clinic', 'dental', 'medical', 'hospital', 'gym', 'fitness'],
  Entertainment: ['amc', 'cinema', 'theater', 'theatre', 'ticketmaster', 'steam', 'playstation', 'xbox', 'nintendo'],
};

export interface CategoryHint {
  categoryId: number;
  source: 'rule' | 'history' | 'keyword' | 'default';
}

/**
 * Pick the most likely category for an imported row:
 * your rules, then payees you've used before, then common merchants, then a default.
 */
export function suggestCategory(
  description: string,
  payee: string,
  kind: Kind,
  rules: ImportRule[],
  history: Map<string, number>,
  categories: { id?: number; name: string; type: Kind }[],
): CategoryHint | undefined {
  const rule = matchRule(description, rules);
  if (rule) return { categoryId: rule.categoryId, source: 'rule' };

  const text = ' ' + description.toLowerCase().replace(/\s+/g, ' ') + ' ';
  const exact = history.get(payee.toLowerCase());
  if (exact !== undefined) return { categoryId: exact, source: 'history' };
  let best: [string, number] | undefined;
  for (const [p, id] of history) {
    if (p.length >= 3 && text.includes(p) && (!best || p.length > best[0].length)) best = [p, id];
  }
  if (best) return { categoryId: best[1], source: 'history' };

  const byName = new Map(categories.map((c) => [c.name, c]));
  for (const [name, words] of Object.entries(KEYWORDS)) {
    const cat = byName.get(name);
    if (cat?.id !== undefined && words.some((w) => text.includes(w))) return { categoryId: cat.id, source: 'keyword' };
  }

  const fallback =
    kind === 'income'
      ? (byName.get('Other Income') ?? categories.find((c) => c.type === 'income'))
      : (byName.get('Other') ?? categories.find((c) => c.type === 'expense'));
  return fallback?.id !== undefined ? { categoryId: fallback.id, source: 'default' } : undefined;
}
