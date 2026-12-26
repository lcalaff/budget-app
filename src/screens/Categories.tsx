import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { db, type Category, type Kind } from '../db';
import { useCategories } from '../db/hooks';
import { centsToInput, currencySymbol, formatMoney, parseMoney } from '../lib/money';
import { currentMonth } from '../lib/dates';
import { CategoryIcon, COLORS, ICON_NAMES } from '../components/icons';
import { Button, Card, Field, Header, IconButton, Input, SectionTitle, Segmented, Select, Sheet, Toggle, cx } from '../components/ui';

export default function Categories() {
  const all = useCategories(true);
  const [tab, setTab] = useState<Kind>('expense');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const list = all.filter((c) => c.type === tab && (showArchived || !c.archived));
  const groups = new Map<string, Category[]>();
  for (const c of list) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);

  async function move(c: Category, dir: -1 | 1) {
    const ordered = all.filter((x) => x.type === c.type);
    const i = ordered.findIndex((x) => x.id === c.id);
    const j = i + dir;
    if (j < 0 || j >= ordered.length) return;
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    await db.transaction('rw', db.categories, async () => {
      // Re-number this type's categories, keeping the others' slots.
      const slots = all.filter((x) => x.type === c.type).map((x) => x.sortOrder).sort((a, b) => a - b);
      for (let k = 0; k < ordered.length; k++) await db.categories.update(ordered[k].id!, { sortOrder: slots[k] });
    });
  }

  return (
    <div>
      <Header
        title="Categories"
        back
        right={
          <IconButton label="Add category" onClick={() => setEditing('new')}>
            <Plus size={22} />
          </IconButton>
        }
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'expense', label: 'Spending' },
          { value: 'income', label: 'Income' },
        ]}
      />
      {[...groups.entries()].map(([group, cats]) => (
        <div key={group}>
          <SectionTitle>{group}</SectionTitle>
          <Card className="p-2">
            {cats.map((c) => (
              <div key={c.id} className={cx('flex items-center gap-2 pr-1', c.archived && 'opacity-50')}>
                <button type="button" onClick={() => setEditing(c)} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-black/[0.03] dark:hover:bg-white/5">
                  <CategoryIcon icon={c.icon} color={c.color} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="num text-xs text-zinc-500">
                      {c.archived ? 'Archived' : c.monthlyLimit ? `${formatMoney(c.monthlyLimit)}/mo${c.rollover ? ' · rolls over' : ''}` : c.type === 'expense' ? 'No limit' : 'Income'}
                    </p>
                  </div>
                </button>
                <IconButton label="Move up" onClick={() => move(c, -1)}>
                  <ArrowUp size={16} />
                </IconButton>
                <IconButton label="Move down" onClick={() => move(c, 1)}>
                  <ArrowDown size={16} />
                </IconButton>
              </div>
            ))}
          </Card>
        </div>
      ))}
      <div className="mt-4 flex justify-between">
        <Button variant="ghost" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? 'Hide archived' : 'Show archived'}
        </Button>
        <Button onClick={() => setEditing('new')}>
          <Plus size={16} /> New category
        </Button>
      </div>
      {editing && (
        <CategorySheet
          cat={editing === 'new' ? undefined : editing}
          defaultType={tab}
          groups={[...new Set(all.map((c) => c.group))]}
          all={all}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CategorySheet({
  cat,
  defaultType,
  groups,
  all,
  onClose,
}: {
  cat?: Category;
  defaultType: Kind;
  groups: string[];
  all: Category[];
  onClose: () => void;
}) {
  const [name, setName] = useState(cat?.name ?? '');
  const [type, setType] = useState<Kind>(cat?.type ?? defaultType);
  const [group, setGroup] = useState(cat?.group ?? (defaultType === 'income' ? 'Income' : ''));
  const [icon, setIcon] = useState(cat?.icon ?? 'Tag');
  const [color, setColor] = useState(cat?.color ?? COLORS[Math.floor(Math.random() * COLORS.length)]);
  const [limit, setLimit] = useState(centsToInput(cat?.monthlyLimit ?? 0));
  const [rollover, setRollover] = useState(cat?.rollover ?? false);
  const [archived, setArchived] = useState(cat?.archived ?? false);
  const [mergeInto, setMergeInto] = useState('');
  const [error, setError] = useState('');

  async function save() {
    if (!name.trim()) return setError('Give it a name.');
    const data: Category = {
      ...(cat ?? { sortOrder: Math.max(0, ...all.map((c) => c.sortOrder)) + 1 }),
      name: name.trim(),
      type,
      group: group.trim() || 'Other',
      icon,
      color,
      monthlyLimit: type === 'expense' ? Math.max(0, parseMoney(limit) ?? 0) : 0,
      rollover: type === 'expense' && rollover,
      rolloverSince: rollover ? (cat?.rollover ? cat.rolloverSince : currentMonth()) : undefined,
      archived,
    };
    await db.categories.put(data);
    onClose();
  }

  async function merge() {
    if (!cat?.id || !mergeInto) return;
    const target = all.find((c) => c.id === +mergeInto);
    if (!target) return;
    const count = await db.transactions.where('categoryId').equals(cat.id).count();
    if (!confirm(`Move ${count} transaction${count === 1 ? '' : 's'} from "${cat.name}" into "${target.name}" and delete "${cat.name}"?`)) return;
    await db.transaction('rw', [db.transactions, db.categories, db.loans, db.incomeSources, db.importRules, db.budgetOverrides, db.recurring], async () => {
      await db.transactions.where('categoryId').equals(cat.id!).modify({ categoryId: target.id });
      await db.loans.where('categoryId').equals(cat.id!).modify({ categoryId: target.id });
      await db.incomeSources.filter((s) => s.categoryId === cat.id).modify({ categoryId: target.id });
      await db.importRules.filter((r) => r.categoryId === cat.id).modify({ categoryId: target.id });
      await db.recurring.filter((r) => r.categoryId === cat.id).modify({ categoryId: target.id });
      await db.budgetOverrides.filter((o) => o.categoryId === cat.id).delete();
      await db.categories.delete(cat.id!);
    });
    onClose();
  }

  async function remove() {
    if (!cat?.id) return;
    const count = await db.transactions.where('categoryId').equals(cat.id).count();
    if (count > 0) {
      setError(`"${cat.name}" has ${count} transaction${count === 1 ? '' : 's'}. Archive it, or merge it into another category.`);
      return;
    }
    if ((await db.recurring.filter((r) => r.categoryId === cat.id).count()) > 0) {
      setError(`A recurring expense uses "${cat.name}". Change or delete it first, or merge this into another category.`);
      return;
    }
    if (!confirm(`Delete "${cat.name}"?`)) return;
    await db.budgetOverrides.filter((o) => o.categoryId === cat.id).delete();
    await db.categories.delete(cat.id);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={cat ? 'Edit category' : 'New category'}
      footer={
        <div className="flex gap-2">
          {cat && (
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          )}
          <Button className="flex-1" onClick={save}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <CategoryIcon icon={icon} color={color} size={52} />
          <Input aria-label="Name" autoFocus={!cat} value={name} onChange={(e) => setName(e.target.value)} placeholder="Category name" className="text-lg font-semibold" />
        </div>
        <Segmented
          value={type}
          onChange={setType}
          options={[
            { value: 'expense', label: 'Spending' },
            { value: 'income', label: 'Income' },
          ]}
        />
        <Field label="Group" hint="Categories with the same group are shown together, e.g. Car, Food, Housing.">
          {(id) => (
            <>
              <Input id={id} list="groups" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="e.g. Car" />
              <datalist id="groups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <div>
          <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Icon</p>
          <div className="grid grid-cols-8 gap-1.5">
            {ICON_NAMES.map((n) => (
              <button
                key={n}
                type="button"
                aria-label={n}
                onClick={() => setIcon(n)}
                className={cx('flex items-center justify-center rounded-2xl p-1 ring-2 transition', icon === n ? 'ring-accent' : 'ring-transparent')}
              >
                <CategoryIcon icon={n} color={icon === n ? color : '#71717a'} size={34} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Color</p>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setColor(c)}
                className={cx('h-8 w-8 rounded-full ring-offset-2 dark:ring-offset-zinc-900', color === c && 'ring-2 ring-zinc-900 dark:ring-white')}
                style={{ background: c }}
              />
            ))}
            <label className="relative h-8 w-8 cursor-pointer overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" title="Custom color">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Custom color" />
            </label>
          </div>
        </div>
        {type === 'expense' && (
          <>
            <Field label={`Monthly limit (${currencySymbol()})`} hint="Leave empty for no limit. You can change single months on the Budget tab.">
              {(id) => <Input id={id} inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="0" />}
            </Field>
            <Toggle checked={rollover} onChange={setRollover} label="Roll over leftovers" description="Unspent money carries into next month." />
          </>
        )}
        {cat && (
          <>
            <Toggle checked={archived} onChange={setArchived} label="Archived" description="Hidden from pickers and budgets; history is kept." />
            <div className="rounded-2xl bg-zinc-100 p-3 dark:bg-zinc-800">
              <p className="mb-2 text-sm font-semibold">Merge into another category</p>
              <div className="flex gap-2">
                <Select value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} aria-label="Merge target" className="bg-white dark:bg-zinc-900">
                  <option value="">Choose…</option>
                  {all
                    .filter((c) => c.id !== cat.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </Select>
                <Button variant="secondary" onClick={merge} disabled={!mergeInto}>
                  Merge
                </Button>
              </div>
            </div>
          </>
        )}
        {error && <p className="rounded-2xl bg-red-500/10 p-3 text-sm font-medium text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}
