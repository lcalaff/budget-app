import Dexie, { type DexieOptions, type EntityTable } from 'dexie';

export type Kind = 'expense' | 'income';

export interface Category {
  id?: number;
  name: string;
  icon: string;
  color: string;
  group: string;
  type: Kind;
  /** Default monthly limit in cents. 0 = no limit. */
  monthlyLimit: number;
  /** Unspent (or overspent) money carries into the next month. */
  rollover: boolean;
  /** First month (yyyy-MM) that rollover is counted from. */
  rolloverSince?: string;
  archived: boolean;
  sortOrder: number;
}

export type AccountType = 'checking' | 'savings' | 'credit' | 'cash';

export interface Account {
  id?: number;
  name: string;
  type: AccountType;
  /** Balance in cents on the day tracking started. */
  startingBalance: number;
  archived: boolean;
}

export interface Transaction {
  id?: number;
  /** yyyy-MM-dd */
  date: string;
  /** Always positive, in cents. Direction comes from `kind`. */
  amount: number;
  kind: Kind;
  categoryId: number;
  accountId?: number;
  payee: string;
  note: string;
  tags: string[];
  loanId?: number;
  incomeSourceId?: number;
  /** Gross pay in cents, for paychecks. */
  gross?: number;
  importBatchId?: string;
  /** Set when a recurring expense logged this. */
  recurringId?: number;
  createdAt: number;
}

export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

/** An expense that is logged by itself each time it comes due. */
export interface Recurring {
  id?: number;
  /** Always positive, in cents. */
  amount: number;
  categoryId: number;
  accountId?: number;
  payee: string;
  note: string;
  tags: string[];
  loanId?: number;
  frequency: Frequency;
  /** yyyy-MM-dd that the schedule is counted from. */
  anchorDate: string;
  /** Next date to log. Everything before it is already logged. */
  nextDate: string;
  /** False while paused. */
  active: boolean;
}

export type PaySchedule = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';

export interface IncomeSource {
  id?: number;
  name: string;
  /** Typical take-home pay per check, in cents. */
  netAmount: number;
  /** Typical gross pay per check, in cents. */
  grossAmount?: number;
  schedule: PaySchedule;
  /** A known payday (yyyy-MM-dd); other paydays are computed from it. */
  anchorDate: string;
  /** Days of month for semimonthly pay, e.g. [1, 15]. */
  semimonthlyDays?: [number, number];
  categoryId: number;
  accountId?: number;
  active: boolean;
}

export interface Loan {
  id?: number;
  name: string;
  lender: string;
  /** Amount owed on `startDate`, in cents. */
  startingBalance: number;
  /** Annual percentage rate, e.g. 6.9 */
  apr: number;
  /** yyyy-MM-dd: date the starting balance was accurate. */
  startDate: string;
  /** Scheduled monthly payment in cents. */
  monthlyPayment: number;
  /** Day of month the payment is due. */
  dueDay: number;
  /** Payments logged in this category count toward the loan. */
  categoryId: number;
  color: string;
  archived: boolean;
}

export interface BudgetOverride {
  id?: number;
  categoryId: number;
  /** yyyy-MM */
  month: string;
  limit: number;
}

export interface ImportRule {
  id?: number;
  /** Case-insensitive text to find in the description. */
  match: string;
  categoryId: number;
  /** Optional clean payee name to use instead of the bank's description. */
  payee?: string;
}

export type WidgetId = 'summary' | 'paychecks' | 'budgets' | 'groups' | 'loans' | 'recent';

export interface WidgetPref {
  id: WidgetId;
  visible: boolean;
}

export interface Settings {
  key: 'app';
  currency: string;
  theme: 'light' | 'dark' | 'system';
  accent: string;
  weekStartsOn: 0 | 1;
  widgets: WidgetPref[];
  defaultAccountId?: number;
  /** Budget bars turn amber at this percent used. */
  warnPct: number;
  name: string;
  /** Lock after this many minutes away (only used when a passcode is set). */
  autoLockMin: number;
  /** When a backup file was last saved (ISO time). */
  lastBackupAt?: string;
  /** Remind on Home after this many days without a backup. 0 = never. */
  backupReminderDays: number;
}

export class BudgetDB extends Dexie {
  categories!: EntityTable<Category, 'id'>;
  accounts!: EntityTable<Account, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  incomeSources!: EntityTable<IncomeSource, 'id'>;
  loans!: EntityTable<Loan, 'id'>;
  budgetOverrides!: EntityTable<BudgetOverride, 'id'>;
  importRules!: EntityTable<ImportRule, 'id'>;
  recurring!: EntityTable<Recurring, 'id'>;
  settings!: EntityTable<Settings, 'key'>;

  constructor(name = 'budget-app', options?: DexieOptions) {
    super(name, options);
    this.version(1).stores({
      categories: '++id, group, type, sortOrder',
      accounts: '++id',
      transactions: '++id, date, categoryId, accountId, kind, loanId, incomeSourceId, importBatchId',
      incomeSources: '++id',
      loans: '++id, categoryId',
      budgetOverrides: '++id, &[categoryId+month], month',
      importRules: '++id',
      settings: 'key',
    });
    this.version(2).stores({ recurring: '++id' });
  }
}

export const TABLES = [
  'categories',
  'accounts',
  'transactions',
  'incomeSources',
  'loans',
  'budgetOverrides',
  'importRules',
  'recurring',
  'settings',
] as const;

export type TableName = (typeof TABLES)[number];
