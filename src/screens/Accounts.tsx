import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CreditCard, Landmark, PiggyBank, Plus, Wallet } from 'lucide-react';
import { db, type Account, type AccountType } from '../db';
import { useAccounts } from '../db/hooks';
import { centsToInput, formatMoney, parseMoney } from '../lib/money';
import { Button, Card, Field, Header, IconButton, Input, ListRow, Select, Sheet, Toggle } from '../components/ui';

const TYPE_ICON: Record<AccountType, React.ReactNode> = {
  checking: <Landmark size={20} />,
  savings: <PiggyBank size={20} />,
  credit: <CreditCard size={20} />,
  cash: <Wallet size={20} />,
};

export default function Accounts() {
  const accounts = useAccounts(true);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const balances =
    useLiveQuery(async () => {
      const m = new Map<number, number>();
      await db.transactions.each((t) => {
        if (t.accountId === undefined) return;
        m.set(t.accountId, (m.get(t.accountId) ?? 0) + (t.kind === 'income' ? t.amount : -t.amount));
      });
      return m;
    }, []) ?? new Map<number, number>();

  return (
    <div>
      <Header
        title="Accounts"
        back
        right={
          <IconButton label="Add account" onClick={() => setEditing('new')}>
            <Plus size={22} />
          </IconButton>
        }
      />
      <Card className="p-2">
        {accounts.map((a) => {
          const bal = a.startingBalance + (balances.get(a.id!) ?? 0);
          return (
            <ListRow
              key={a.id}
              left={<span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent">{TYPE_ICON[a.type]}</span>}
              title={a.name + (a.archived ? ' (archived)' : '')}
              subtitle={a.type[0].toUpperCase() + a.type.slice(1)}
              right={<span className={'num font-semibold ' + (bal < 0 ? 'text-red-500' : '')}>{formatMoney(bal)}</span>}
              onClick={() => setEditing(a)}
            />
          );
        })}
      </Card>
      <p className="mt-3 px-2 text-xs text-zinc-500">Balance = starting balance + income − expenses logged to the account. For credit cards, enter what you owe as a negative starting balance.</p>
      {editing && <AccountSheet account={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function AccountSheet({ account, onClose }: { account?: Account; onClose: () => void }) {
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'checking');
  const [start, setStart] = useState(account ? centsToInput(account.startingBalance) : '');
  const [archived, setArchived] = useState(account?.archived ?? false);

  async function save() {
    if (!name.trim()) return;
    await db.accounts.put({ ...(account?.id ? { id: account.id } : {}), name: name.trim(), type, startingBalance: parseMoney(start) ?? 0, archived });
    onClose();
  }
  async function remove() {
    if (!account?.id) return;
    const n = await db.transactions.where('accountId').equals(account.id).count();
    if (!confirm(n ? `Delete "${account.name}"? Its ${n} transactions stay but won't belong to an account.` : `Delete "${account.name}"?`)) return;
    await db.transactions.where('accountId').equals(account.id).modify({ accountId: undefined });
    await db.recurring.filter((r) => r.accountId === account.id).modify({ accountId: undefined });
    await db.accounts.delete(account.id);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={account ? 'Edit account' : 'New account'}
      footer={
        <div className="flex gap-2">
          {account && (
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          )}
          <Button className="flex-1" onClick={save} disabled={!name.trim()}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Name">{(id) => <Input id={id} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chase Checking" />}</Field>
        <Field label="Type">
          {(id) => (
            <Select id={id} value={type} onChange={(e) => setType(e.target.value as AccountType)}>
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
              <option value="credit">Credit card</option>
              <option value="cash">Cash</option>
            </Select>
          )}
        </Field>
        <Field label="Starting balance" hint="Balance before the first transaction you track here.">
          {(id) => <Input id={id} inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} placeholder="0" />}
        </Field>
        {account && <Toggle checked={archived} onChange={setArchived} label="Archived" />}
      </div>
    </Sheet>
  );
}
