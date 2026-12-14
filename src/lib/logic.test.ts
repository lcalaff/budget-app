import { describe, expect, it } from 'vitest';
import { parseMoney, formatMoney } from './money';
import { buildOverrideMap, limitFor, rolloverInto, spentByCategory, budgetStatus } from './budget';
import { expectedPaydays, paydaysInMonth, monthlyAverage } from './paychecks';
import { amortize, loanState, nextDueDate, paymentFor, payoffMonths } from './loan';
import { findDuplicates, guessMapping, guessPayee, matchRule, parseCsv, parseDate, toDrafts } from './csvImport';
import type { Category, IncomeSource, Loan, Transaction } from '../db/schema';

const tx = (p: Partial<Transaction>): Transaction => ({
  date: '2026-01-01',
  amount: 0,
  kind: 'expense',
  categoryId: 1,
  payee: '',
  note: '',
  tags: [],
  createdAt: 0,
  ...p,
});

describe('money', () => {
  it('parses common formats to cents', () => {
    expect(parseMoney('$1,234.56')).toBe(123456);
    expect(parseMoney('-12.5')).toBe(-1250);
    expect(parseMoney('(45.00)')).toBe(-4500);
    expect(parseMoney('0.1')).toBe(10);
    expect(parseMoney('19.99')).toBe(1999);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
  });
  it('formats cents', () => {
    expect(formatMoney(123456)).toMatch(/1,234\.56/);
    expect(formatMoney(-500)).toMatch(/^−.*5\.00/);
  });
});

describe('budget', () => {
  const food: Category = {
    id: 1, name: 'Food', icon: 'x', color: '#000', group: 'Food', type: 'expense',
    monthlyLimit: 50000, rollover: true, rolloverSince: '2026-01', archived: false, sortOrder: 0,
  };
  it('uses overrides over defaults', () => {
    const map = buildOverrideMap([{ categoryId: 1, month: '2026-02', limit: 30000 }]);
    expect(limitFor(food, '2026-02', map)).toBe(30000);
    expect(limitFor(food, '2026-03', map)).toBe(50000);
  });
  it('nets refunds against spending', () => {
    const spent = spentByCategory(
      [tx({ amount: 10000 }), tx({ amount: 2500, kind: 'income' })],
      [food],
    );
    expect(spent.get(1)).toBe(7500);
  });
  it('carries unspent and overspent money forward', () => {
    const txs = [tx({ date: '2026-01-10', amount: 40000 }), tx({ date: '2026-02-10', amount: 55000 })];
    const map = buildOverrideMap([]);
    expect(rolloverInto(food, '2026-01', txs, map)).toBe(0);
    expect(rolloverInto(food, '2026-02', txs, map)).toBe(10000); // 500 - 400
    expect(rolloverInto(food, '2026-03', txs, map)).toBe(5000); // +100 then -50
  });
  it('status thresholds', () => {
    expect(budgetStatus(10, 100, 80)).toBe('ok');
    expect(budgetStatus(85, 100, 80)).toBe('warn');
    expect(budgetStatus(101, 100, 80)).toBe('over');
    expect(budgetStatus(0, 0, 80)).toBe('none');
  });
});

describe('paychecks', () => {
  const src: IncomeSource = {
    name: 'Job', netAmount: 200000, schedule: 'biweekly', anchorDate: '2026-01-02', categoryId: 1, active: true,
  };
  it('finds biweekly paydays, including before the anchor', () => {
    expect(paydaysInMonth(src, '2026-01')).toEqual(['2026-01-02', '2026-01-16', '2026-01-30']);
    expect(paydaysInMonth(src, '2025-12')).toEqual(['2025-12-05', '2025-12-19']);
  });
  it('detects 3-paycheck months over a year', () => {
    const threes = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)
      .filter((m) => paydaysInMonth(src, m).length === 3);
    expect(threes).toEqual(['2026-01', '2026-07']);
  });
  it('handles semimonthly and monthly with short months', () => {
    expect(
      expectedPaydays({ schedule: 'semimonthly', anchorDate: '2026-01-15', semimonthlyDays: [15, 31] }, '2026-02-01', '2026-02-28'),
    ).toEqual(['2026-02-15', '2026-02-28']);
    expect(expectedPaydays({ schedule: 'monthly', anchorDate: '2026-01-31' }, '2026-04-01', '2026-04-30')).toEqual(['2026-04-30']);
  });
  it('averages biweekly income per month', () => {
    expect(monthlyAverage(src)).toBe(Math.round((200000 * 26) / 12));
  });
});

describe('loan', () => {
  it('matches a standard car loan payment', () => {
    // $25,000 at 6.9% for 60 months ≈ $493.85
    expect(paymentFor(2500000, 6.9, 60)).toBeGreaterThanOrEqual(49384);
    expect(paymentFor(2500000, 6.9, 60)).toBeLessThanOrEqual(49386);
  });
  it('payoff months agree with the schedule', () => {
    const p = paymentFor(2500000, 6.9, 60);
    expect(payoffMonths(2500000, 6.9, p)).toBe(60);
    const rows = amortize(2500000, 6.9, p, '2026-01-15');
    expect(rows.length).toBe(60);
    expect(rows.at(-1)!.balance).toBe(0);
    expect(payoffMonths(1000000, 12, 5000)).toBe(Infinity); // payment below interest
    expect(payoffMonths(120000, 0, 10000)).toBe(12);
  });
  it('applies logged payments', () => {
    const loan: Loan = {
      name: 'Car', lender: '', startingBalance: 1200000, apr: 12, startDate: '2026-01-01',
      monthlyPayment: 50000, dueDay: 15, categoryId: 7, color: '#000', archived: false,
    };
    const s = loanState(loan, [tx({ date: '2026-01-15', amount: 50000 }), tx({ date: '2026-01-20', amount: 10000 })]);
    // first payment: 12,000 interest (1% of 1.2M), rest principal; second same month: all principal
    expect(s.interestPaid).toBe(12000);
    expect(s.principalPaid).toBe(48000);
    expect(s.balance).toBe(1200000 - 48000);
  });
  it('computes the next due date', () => {
    expect(nextDueDate(15, '2026-03-10')).toBe('2026-03-15');
    expect(nextDueDate(15, '2026-03-16')).toBe('2026-04-15');
    expect(nextDueDate(31, '2026-02-01')).toBe('2026-02-28');
  });
});

describe('csv import', () => {
  const csv = `Date,Description,Amount,Balance
01/05/2026,SQ *BLUE BOTTLE 1234 OAKLAND,-6.50,100.00
01/06/2026,PAYROLL ACME INC,2000.00,2100.00
2026-01-07,SHELL OIL 5551234,"-45.10",2054.90`;
  it('parses, maps and converts rows', () => {
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(['Date', 'Description', 'Amount', 'Balance']);
    const map = guessMapping(parsed.headers);
    expect(map.amount).toBe(2);
    const drafts = toDrafts(parsed, map);
    expect(drafts.map((d) => [d.date, d.amount, d.kind])).toEqual([
      ['2026-01-05', 650, 'expense'],
      ['2026-01-06', 200000, 'income'],
      ['2026-01-07', 4510, 'expense'],
    ]);
  });
  it('supports split debit/credit columns', () => {
    const parsed = parseCsv(`Posted Date,Payee,Debit,Credit\n1/2/26,Store,12.00,\n1/3/26,Refund,,3.00`);
    const map = guessMapping(parsed.headers);
    expect(map.amountMode).toBe('split');
    expect(toDrafts(parsed, map).map((d) => [d.amount, d.kind])).toEqual([[1200, 'expense'], [300, 'income']]);
  });
  it('parses dates', () => {
    expect(parseDate('13/01/2026', 'auto')).toBe('2026-01-13');
    expect(parseDate('02/03/2026', 'DMY')).toBe('2026-03-02');
    expect(parseDate('2026-02-30', 'auto')).toBeNull();
  });
  it('flags duplicates once per existing transaction', () => {
    const d = [
      { row: 0, date: '2026-01-05', amount: 650, kind: 'expense' as const, description: '' },
      { row: 1, date: '2026-01-05', amount: 650, kind: 'expense' as const, description: '' },
    ];
    expect([...findDuplicates(d, [tx({ date: '2026-01-05', amount: 650 })])]).toEqual([0]);
  });
  it('matches rules and guesses payees', () => {
    const rules = [{ match: 'shell', categoryId: 8 }, { match: 'shell oil', categoryId: 9 }];
    expect(matchRule('SHELL OIL 555', rules)?.categoryId).toBe(9);
    expect(guessPayee('SQ *BLUE BOTTLE 1234 OAKLAND')).toBe('Blue Bottle');
  });
});

import { suggestCategory } from './csvImport';
describe('category suggestions', () => {
  const cats = [
    { id: 1, name: 'Paycheck', type: 'income' as const },
    { id: 2, name: 'Other Income', type: 'income' as const },
    { id: 8, name: 'Gas', type: 'expense' as const },
    { id: 15, name: 'Shopping', type: 'expense' as const },
    { id: 18, name: 'Other', type: 'expense' as const },
  ];
  it('uses partial payee history, then keywords, then defaults', () => {
    const hist = new Map([['shell', 8]]);
    expect(suggestCategory('SHELL OIL 5744 OAKLAND', 'Shell Oil', 'expense', [], hist, cats)).toEqual({ categoryId: 8, source: 'history' });
    expect(suggestCategory('AMZN Mktp US REFUND', 'Amzn Mktp Us', 'income', [], new Map(), cats)?.categoryId).toBe(15);
    expect(suggestCategory('ACME PAYROLL', 'Acme Payroll', 'income', [], new Map(), cats)?.categoryId).toBe(1);
    expect(suggestCategory('VENMO JOHN', 'Venmo John', 'income', [], new Map(), cats)?.categoryId).toBe(2);
    expect(suggestCategory('RANDOM SHOP', 'Random Shop', 'expense', [], new Map(), cats)?.categoryId).toBe(18);
  });
});
