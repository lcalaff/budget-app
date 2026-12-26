import { useEffect, useId, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { ChevronLeft, ChevronRight, X, Settings as SettingsIcon } from 'lucide-react';
import { monthLabel, shiftMonth, currentMonth } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { goBack, navigate } from '../lib/router';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={cx(
        'block w-full rounded-3xl bg-white p-4 text-left shadow-sm ring-1 ring-black/[0.03] dark:bg-zinc-900 dark:ring-white/5',
        onClick && 'transition hover:ring-accent/40 active:scale-[0.995]',
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-5 flex items-center justify-between px-1">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{children}</h2>
      {action}
    </div>
  );
}

/** Top-of-screen header. `back` shows a back arrow; otherwise a settings gear. */
export function Header({ title, subtitle, back, right }: { title: string; subtitle?: string; back?: boolean; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 -mx-4 mb-3 flex items-center gap-2 bg-zinc-100/85 px-4 pb-3 pt-[max(env(safe-area-inset-top),1rem)] backdrop-blur dark:bg-zinc-950/85">
      {back && (
        <IconButton label="Back" onClick={() => goBack()}>
          <ChevronLeft size={22} />
        </IconButton>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">{subtitle}</p>}
      </div>
      {right}
      {!back && (
        <IconButton label="Settings" onClick={() => navigate('settings')}>
          <SettingsIcon size={20} />
        </IconButton>
      )}
    </header>
  );
}

export function IconButton({ children, label, onClick, className }: { children: ReactNode; label: string; onClick?: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-600 transition hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10',
        className,
      )}
    >
      {children}
    </button>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  children,
  variant = 'primary',
  className,
  ...rest
}: { children: ReactNode; variant?: BtnVariant } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-40',
        variant === 'primary' && 'bg-accent text-white shadow-sm hover:bg-accent-strong',
        variant === 'secondary' && 'bg-accent-soft text-accent dark:text-white',
        variant === 'ghost' && 'text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10',
        variant === 'danger' && 'bg-red-500/10 text-red-600 hover:bg-red-500/20 dark:text-red-400',
        className,
      )}
    >
      {children}
    </button>
  );
}

const fieldCls =
  'w-full rounded-2xl border-0 bg-zinc-100 px-3.5 py-2.5 text-[15px] outline-none ring-1 ring-transparent transition placeholder:text-zinc-400 focus:ring-accent dark:bg-zinc-800';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {label}
      </label>
      {children(id)}
      {hint && <p className="px-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(fieldCls, props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(fieldCls, 'appearance-auto', props.className)} />;
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block text-[15px] font-medium">{label}</span>
        {description && <span className="block text-xs text-zinc-500">{description}</span>}
      </span>
      <span className="relative inline-flex">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-7 w-12 rounded-full bg-zinc-300 transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/50 dark:bg-zinc-700" />
        <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cx('flex rounded-2xl bg-zinc-200/70 p-1 dark:bg-zinc-800', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-xl px-3 py-1.5 text-sm font-semibold transition',
            value === o.value ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-600 dark:text-white' : 'text-zinc-500 dark:text-zinc-400',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ pct, color, height = 8 }: { pct: number; color: string; height?: number }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div className="w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" style={{ height }}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${w}%`, background: color }} />
    </div>
  );
}

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const isCurrent = month === currentMonth();
  return (
    <div className="flex items-center justify-between rounded-2xl bg-white px-1 py-1 shadow-sm dark:bg-zinc-900">
      <IconButton label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={20} />
      </IconButton>
      <button
        type="button"
        onClick={() => onChange(currentMonth())}
        className="flex flex-col items-center"
        title="Jump to this month"
      >
        <span className="text-[15px] font-semibold">{monthLabel(month)}</span>
        {!isCurrent && <span className="text-[11px] font-medium text-accent">Back to today</span>}
      </button>
      <IconButton label="Next month" onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={20} />
      </IconButton>
    </div>
  );
}

export function Money({ cents, className, sign, compact }: { cents: number; className?: string; sign?: boolean; compact?: boolean }) {
  return <span className={cx('num', className)}>{formatMoney(cents, { sign, compact })}</span>;
}

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal aria-label={title}>
      <div className="fade-in absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="sheet-in relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[2rem] bg-white shadow-2xl sm:rounded-[2rem] dark:bg-zinc-900">
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={20} />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-black/5 px-5 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] dark:border-white/10">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-3xl bg-accent-soft text-accent">{icon}</div>
      <p className="font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-xs text-sm text-zinc-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ListRow({ left, title, subtitle, right, onClick }: { left?: ReactNode; title: ReactNode; subtitle?: ReactNode; right?: ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx('flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left', onClick && 'transition hover:bg-black/[0.03] dark:hover:bg-white/5')}
    >
      {left}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{title}</div>
        {subtitle && <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</div>}
      </div>
      {right}
    </Tag>
  );
}
