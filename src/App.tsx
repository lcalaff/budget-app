import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { House, List, Plus, ChartPie, Wallet } from 'lucide-react';
import { db } from './db';
import { useRecurring, useSettings } from './db/hooks';
import { today } from './lib/dates';
import { applyLook, rememberLook } from './lib/look';
import { setCurrency } from './lib/money';
import { postDue } from './lib/recurring';
import { navigate, useRoute } from './lib/router';
import { EditorProvider, useEditor } from './components/Editor';
import { cx } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';
import Dashboard from './screens/Dashboard';
import Activity from './screens/Activity';
import Budget from './screens/Budget';
import Loans, { LoanDetail } from './screens/Loans';
import Settings from './screens/Settings';
import Categories from './screens/Categories';
import Accounts from './screens/Accounts';
import Income from './screens/Income';
import Recurring from './screens/Recurring';
import Rules from './screens/Rules';
import Security from './screens/Security';
import ImportWizard from './screens/ImportWizard';

const Reports = lazy(() => import('./screens/Reports'));

function useTheme() {
  const s = useSettings();
  setCurrency(s.currency);
  useEffect(() => {
    const look = { theme: s.theme, accent: s.accent };
    rememberLook(look);
    return applyLook(look);
  }, [s.accent, s.theme]);
  return s;
}

/** Logs recurring expenses as they come due: on opening, when the date changes, and after a restore. */
function useRecurringPayments() {
  const [day, setDay] = useState(today);
  useEffect(() => {
    // Phones pause timers in the background, so also check on return.
    const check = () => setDay(today());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  const due = useRecurring().some((r) => r.active && r.nextDate <= day);
  useEffect(() => {
    if (due) postDue(db, day).catch((e) => console.error('Could not log recurring expenses', e));
  }, [due, day]);
}

function Screen() {
  const [page, a] = useRoute();
  switch (page) {
    case 'activity':
      return <Activity />;
    case 'budget':
      return <Budget />;
    case 'reports':
      return (
        <Suspense fallback={<p className="py-20 text-center text-sm text-zinc-500">Loading charts…</p>}>
          <Reports />
        </Suspense>
      );
    case 'loans':
      return a ? <LoanDetail id={+a} /> : <Loans />;
    case 'import':
      return <ImportWizard />;
    case 'settings':
      if (a === 'categories') return <Categories />;
      if (a === 'accounts') return <Accounts />;
      if (a === 'income') return <Income />;
      if (a === 'recurring') return <Recurring />;
      if (a === 'rules') return <Rules />;
      if (a === 'security') return <Security />;
      return <Settings />;
    default:
      return <Dashboard />;
  }
}

export default function App() {
  const settings = useTheme();
  useRecurringPayments();
  const route = useRoute().join('/');
  return (
    <EditorProvider>
      <div key={settings.currency} className="mx-auto min-h-dvh max-w-3xl px-4 pb-32">
        <ErrorBoundary resetKey={route}>
          <Screen />
        </ErrorBoundary>
      </div>
      <BottomNav />
    </EditorProvider>
  );
}

function BottomNav() {
  const [page = 'home'] = useRoute();
  const openEditor = useEditor();
  const item = (id: string, label: string, icon: ReactNode) => {
    const active = page === id || (id === 'home' && !['activity', 'budget', 'reports'].includes(page));
    return (
      <button
        type="button"
        onClick={() => navigate(id)}
        aria-current={active ? 'page' : undefined}
        className={cx(
          'flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition',
          active ? 'text-accent' : 'text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300',
        )}
      >
        {icon}
        {label}
      </button>
    );
  };
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 pb-[env(safe-area-inset-bottom)]">
      <div className="relative mx-auto flex max-w-3xl items-end rounded-t-[1.75rem] bg-white/95 px-2 shadow-[0_-4px_24px_rgba(0,0,0,0.06)] backdrop-blur sm:mb-3 sm:rounded-[1.75rem] dark:bg-zinc-900/95">
        {item('home', 'Home', <House size={22} />)}
        {item('activity', 'Activity', <List size={22} />)}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            aria-label="Add transaction"
            onClick={() => openEditor()}
            className="-mt-7 mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-accent text-white shadow-lg shadow-accent/40 ring-4 ring-zinc-100 transition hover:scale-105 active:scale-95 dark:ring-zinc-950"
          >
            <Plus size={30} strokeWidth={2.5} />
          </button>
        </div>
        {item('budget', 'Budget', <Wallet size={22} />)}
        {item('reports', 'Reports', <ChartPie size={22} />)}
      </div>
    </nav>
  );
}
