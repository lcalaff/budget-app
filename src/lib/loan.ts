import { addMonths, parseISO } from 'date-fns';
import type { Loan, Transaction } from '../db/schema';
import { toISODate } from './dates';

/** Monthly payment (cents) to pay off `principal` over `months` at `apr` percent. */
export function paymentFor(principal: number, apr: number, months: number): number {
  if (months <= 0) return principal;
  const r = apr / 100 / 12;
  if (r === 0) return Math.ceil(principal / months);
  return Math.ceil((principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1));
}

/** Months to pay off; Infinity if the payment doesn't cover the interest. */
export function payoffMonths(balance: number, apr: number, payment: number): number {
  if (balance <= 0) return 0;
  if (payment <= 0) return Infinity;
  const r = apr / 100 / 12;
  if (r === 0) return Math.ceil(balance / payment);
  if (payment <= balance * r) return Infinity;
  return Math.ceil(-Math.log(1 - (r * balance) / payment) / Math.log(1 + r));
}

export interface ScheduleRow {
  n: number;
  date: string;
  payment: number;
  interest: number;
  principal: number;
  balance: number;
  txId?: number;
}

/** Future amortization schedule from a balance, starting with the payment due on `firstDate`. */
export function amortize(
  balance: number,
  apr: number,
  payment: number,
  firstDate: string,
  maxRows = 600,
): ScheduleRow[] {
  const r = apr / 100 / 12;
  const rows: ScheduleRow[] = [];
  let bal = balance;
  const first = parseISO(firstDate);
  for (let n = 1; bal > 0 && n <= maxRows; n++) {
    const interest = Math.round(bal * r);
    if (payment <= interest) break;
    const pay = Math.min(payment, bal + interest);
    const principal = pay - interest;
    bal -= principal;
    rows.push({ n, date: toISODate(addMonths(first, n - 1)), payment: pay, interest, principal, balance: bal });
  }
  return rows;
}

export interface LoanState {
  balance: number;
  principalPaid: number;
  interestPaid: number;
  totalPaid: number;
  history: ScheduleRow[];
}

/**
 * Apply logged payments to a loan in date order. Interest accrues monthly on the
 * remaining balance; each payment covers one month of interest, then principal.
 */
export function loanState(loan: Loan, payments: Transaction[]): LoanState {
  const r = loan.apr / 100 / 12;
  const sorted = payments
    .filter((p) => p.date >= loan.startDate)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)));
  let bal = loan.startingBalance;
  let principalPaid = 0;
  let interestPaid = 0;
  let totalPaid = 0;
  const history: ScheduleRow[] = [];
  let lastMonth = '';
  sorted.forEach((p, i) => {
    const signed = p.kind === 'expense' ? p.amount : -p.amount;
    // Interest is charged once per calendar month (extra payments in the same month go to principal).
    const month = p.date.slice(0, 7);
    const interest = month !== lastMonth && bal > 0 ? Math.min(Math.round(bal * r), Math.max(signed, 0)) : 0;
    lastMonth = month;
    const principal = signed - interest;
    bal = Math.max(0, bal - principal);
    principalPaid += principal;
    interestPaid += interest;
    totalPaid += signed;
    history.push({ n: i + 1, date: p.date, payment: signed, interest, principal, balance: bal, txId: p.id });
  });
  return { balance: bal, principalPaid, interestPaid, totalPaid, history };
}

/** Next due date on or after `from`, for a loan due on `dueDay` each month. */
export function nextDueDate(dueDay: number, from: string): string {
  const f = parseISO(from);
  const dueIn = (y: number, m: number) =>
    toISODate(new Date(y, m, Math.min(dueDay, new Date(y, m + 1, 0).getDate())));
  const thisMonth = dueIn(f.getFullYear(), f.getMonth());
  return thisMonth >= from ? thisMonth : dueIn(f.getFullYear(), f.getMonth() + 1);
}

export function projection(balance: number, apr: number, payment: number, fromDate: string) {
  const months = payoffMonths(balance, apr, payment);
  if (!Number.isFinite(months)) return { months, payoffDate: null as string | null, interest: Infinity };
  const rows = amortize(balance, apr, payment, fromDate);
  const interest = rows.reduce((s, r) => s + r.interest, 0);
  return { months: rows.length, payoffDate: rows.at(-1)?.date ?? fromDate, interest };
}

/**
 * Transactions that count as payments on a loan: ones linked to it explicitly, plus
 * unlinked expenses in its category when no other loan shares that category.
 */
export function paymentsForLoan(loan: Loan, txs: Transaction[], allLoans: Loan[]): Transaction[] {
  const shared = allLoans.filter((l) => l.categoryId === loan.categoryId).length > 1;
  return txs.filter(
    (t) => t.loanId === loan.id || (!shared && t.loanId === undefined && t.kind === 'expense' && t.categoryId === loan.categoryId),
  );
}
