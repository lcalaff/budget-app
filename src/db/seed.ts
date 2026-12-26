import type { Category, Settings, WidgetPref } from './schema';

export const DEFAULT_WIDGETS: WidgetPref[] = [
  { id: 'summary', visible: true },
  { id: 'paychecks', visible: true },
  { id: 'budgets', visible: true },
  { id: 'groups', visible: true },
  { id: 'loans', visible: true },
  { id: 'recent', visible: true },
];

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  currency: 'USD',
  theme: 'system',
  accent: '#6d28d9',
  weekStartsOn: 0,
  widgets: DEFAULT_WIDGETS,
  warnPct: 80,
  name: '',
  autoLockMin: 5,
  backupReminderDays: 14,
};

type SeedCat = Omit<Category, 'id' | 'sortOrder' | 'archived' | 'rollover' | 'monthlyLimit'> &
  Partial<Pick<Category, 'monthlyLimit'>>;

const CATS: SeedCat[] = [
  { name: 'Paycheck', icon: 'Banknote', color: '#16a34a', group: 'Income', type: 'income' },
  { name: 'Other Income', icon: 'HandCoins', color: '#0d9488', group: 'Income', type: 'income' },
  { name: 'Rent / Mortgage', icon: 'House', color: '#7c3aed', group: 'Housing', type: 'expense' },
  { name: 'Utilities', icon: 'Zap', color: '#eab308', group: 'Housing', type: 'expense' },
  { name: 'Phone / Internet', icon: 'Wifi', color: '#0ea5e9', group: 'Bills', type: 'expense' },
  { name: 'Subscriptions', icon: 'Repeat', color: '#6366f1', group: 'Bills', type: 'expense' },
  { name: 'Car Payment', icon: 'Car', color: '#2563eb', group: 'Car', type: 'expense' },
  { name: 'Gas', icon: 'Fuel', color: '#f97316', group: 'Car', type: 'expense' },
  { name: 'Car Insurance', icon: 'Shield', color: '#0891b2', group: 'Car', type: 'expense' },
  { name: 'Car Maintenance', icon: 'Wrench', color: '#64748b', group: 'Car', type: 'expense' },
  { name: 'Groceries', icon: 'ShoppingCart', color: '#22c55e', group: 'Food', type: 'expense' },
  { name: 'Dining Out', icon: 'Utensils', color: '#ef4444', group: 'Food', type: 'expense' },
  { name: 'Coffee', icon: 'Coffee', color: '#a16207', group: 'Food', type: 'expense' },
  { name: 'Health', icon: 'HeartPulse', color: '#ec4899', group: 'Life', type: 'expense' },
  { name: 'Shopping', icon: 'ShoppingBag', color: '#d946ef', group: 'Life', type: 'expense' },
  { name: 'Entertainment', icon: 'Clapperboard', color: '#8b5cf6', group: 'Life', type: 'expense' },
  { name: 'Savings', icon: 'PiggyBank', color: '#14b8a6', group: 'Savings', type: 'expense' },
  { name: 'Other', icon: 'Ellipsis', color: '#78716c', group: 'Other', type: 'expense' },
];

export const SEED_CATEGORIES: Category[] = CATS.map((c, i) => ({
  monthlyLimit: 0,
  ...c,
  rollover: false,
  archived: false,
  sortOrder: i,
}));
