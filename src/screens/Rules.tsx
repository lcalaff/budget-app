import { useState } from 'react';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import { db } from '../db';
import { useCategories, useCategoryMap, useRules } from '../db/hooks';
import { CategoryIcon } from '../components/icons';
import { Button, Card, EmptyState, Header, IconButton, Input, Select } from '../components/ui';

export default function Rules() {
  const rules = useRules();
  const cats = useCategoryMap();
  const categories = useCategories();
  const [match, setMatch] = useState('');
  const [payee, setPayee] = useState('');
  const [categoryId, setCategoryId] = useState('');

  async function add() {
    if (!match.trim() || !categoryId) return;
    await db.importRules.add({ match: match.trim(), categoryId: +categoryId, payee: payee.trim() || undefined });
    setMatch('');
    setPayee('');
  }

  return (
    <div>
      <Header title="Auto-categorize rules" back />
      <p className="mb-3 px-1 text-sm text-zinc-500">
        When you import a CSV, any bank description containing the text below gets this category (and optional clean payee name). Rules are also created automatically when you fix categories during an import.
      </p>
      <Card className="space-y-2">
        <Input value={match} onChange={(e) => setMatch(e.target.value)} placeholder='Description contains… e.g. "SHELL"' aria-label="Match text" />
        <div className="grid grid-cols-2 gap-2">
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
            <option value="">Category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Payee (optional)" aria-label="Payee" />
        </div>
        <Button className="w-full" onClick={add} disabled={!match.trim() || !categoryId}>
          <Plus size={16} /> Add rule
        </Button>
      </Card>
      <Card className="mt-3 p-2">
        {rules.length === 0 ? (
          <EmptyState icon={<Wand2 size={24} />} title="No rules yet" />
        ) : (
          rules.map((r) => {
            const c = cats.get(r.categoryId);
            return (
              <div key={r.id} className="flex items-center gap-3 px-2 py-2">
                <CategoryIcon icon={c?.icon ?? 'Tag'} color={c?.color ?? '#999'} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">“{r.match}”</p>
                  <p className="truncate text-xs text-zinc-500">
                    → {c?.name ?? 'Missing category'}
                    {r.payee ? ` · as "${r.payee}"` : ''}
                  </p>
                </div>
                <IconButton label="Delete rule" onClick={() => db.importRules.delete(r.id!)}>
                  <Trash2 size={17} />
                </IconButton>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}
