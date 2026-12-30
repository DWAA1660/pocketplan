'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ChevronDown, Pencil, Plus, ReceiptText, Search, Trash2 } from 'lucide-react';
import { combine, filterTransactions, groupTransactions, INCOME_GROUP, money, SHARED_GROUP, sortTransactions, totals } from '@/lib/transactions';
import type { Category, Expense, Filters, GroupBy, Income, Person, SortBy, Transaction, TransactionHistory } from '@/lib/transactions';

type Props = {
  data: { people: Person[]; categories: Category[] };
  initialMonth: string;
  request: <T>(path: string) => Promise<T>;
  refreshing: boolean;
  error: string;
  onAdd: (kind: 'income' | 'expense') => void;
  onEdit: (kind: 'income' | 'expense', entry: Income | Expense) => void;
  onRemove: (kind: 'income' | 'expense' | 'transfer', id: string) => void;
};

const monthLabel = (month: string) => new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const dayLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const noFilters: Filters = { search: '', month: '', categoryId: '', personId: '', kind: '' };
const groupOptions: [GroupBy, string][] = [['month', 'Month'], ['envelope', 'Envelope'], ['person', 'Person'], ['none', 'One list']];

export function TransactionsPage({ data, initialMonth, request, refreshing, error, onAdd, onEdit, onRemove }: Props) {
  const { people, categories } = data;
  const [history, setHistory] = useState<TransactionHistory | null>(null);
  const [loadedFor, setLoadedFor] = useState<Props['data'] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [filters, setFilters] = useState<Filters>({ ...noFilters, month: initialMonth });
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [groupBy, setGroupBy] = useState<GroupBy>('month');

  // The parent replaces `data` after every save or delete, which refreshes this list too.
  useEffect(() => {
    let current = true;
    request<TransactionHistory>('/api/budget?scope=transactions')
      .then(result => { if (current) { setHistory(result); setLoadedFor(data); setLoadError(''); } })
      .catch(() => { if (current) setLoadError('Could not load your latest transactions.'); });
    return () => { current = false; };
  }, [data, request, attempt]);
  // Editing a row from before the latest save would write its old values back.
  const stale = refreshing || loadedFor !== data;

  const all = useMemo(() => history ? combine(history) : [], [history]);
  const months = useMemo(() => [...new Set([...all.map(item => item.entry.date.slice(0, 7)), ...(filters.month ? [filters.month] : [])])].toSorted().toReversed(), [all, filters.month]);
  const visible = useMemo(() => sortTransactions(filterTransactions(all, filters, categories, people), sortBy), [all, filters, categories, people, sortBy]);
  const groups = useMemo(() => groupTransactions(visible, groupBy, sortBy, categories, people, filters.categoryId), [visible, groupBy, sortBy, categories, people, filters.categoryId]);
  const summary = totals(visible);
  const filtered = Object.values(filters).some(Boolean);
  const update = (change: Partial<Filters>) => setFilters(previous => ({ ...previous, ...change }));
  const categoryOf = (id: string) => categories.find(c => c.id === id);
  const personName = (id: string) => people.find(p => p.id === id)?.name;

  function groupTitle(key: string) {
    if (groupBy === 'month') return monthLabel(key);
    if (groupBy === 'envelope') return key === INCOME_GROUP ? 'Income' : categoryOf(key)?.name;
    if (groupBy === 'person') return key === SHARED_GROUP ? 'Shared transfers' : personName(key);
    return 'All matching transactions';
  }

  function renderRow(item: Transaction, groupKey: string) {
    const { kind, entry } = item;
    const locked = Boolean(history?.finalizedThrough && entry.date.slice(0, 7) <= history.finalizedThrough);
    const category = kind === 'expense' ? categoryOf(entry.categoryId) : undefined;
    let title: string; let detail: string; let sign = '';
    if (kind === 'income') {
      title = entry.source; detail = `Income · ${personName(entry.personId)}`; sign = '+';
    } else if (kind === 'expense') {
      title = entry.note || category?.name || 'Expense'; detail = `${category?.name} · ${personName(entry.personId)}`; sign = '-';
    } else {
      title = `${categoryOf(entry.fromCategoryId)?.name} → ${categoryOf(entry.toCategoryId)?.name}`; detail = `Transfer${entry.note ? ` · ${entry.note}` : ''}`;
      // Inside one envelope, a transfer has a direction.
      const envelope = groupBy === 'envelope' ? groupKey : filters.categoryId;
      if (envelope) sign = envelope === entry.toCategoryId ? '+' : '-';
    }
    return <li className="transaction" key={`${kind}-${entry.id}`}>
      <span className={`activity-icon kind-${kind}`} style={category && { color: category.color, background: `${category.color}18` }}>{kind === 'income' ? <ArrowDownLeft /> : kind === 'expense' ? <ReceiptText /> : <ArrowLeftRight />}</span>
      <div className="transaction-text"><strong>{title}</strong><span>{detail}</span></div>
      <div className="transaction-amount"><strong className={kind === 'income' ? 'positive' : ''}>{sign}{money.format(entry.amount)}</strong><time dateTime={entry.date}>{dayLabel(entry.date)}</time></div>
      <div className="transaction-actions">
        {kind !== 'transfer' && <button className="icon-button" disabled={stale || (kind === 'income' && locked)} aria-label={`Edit ${title}`} onClick={() => onEdit(kind, entry)}><Pencil /></button>}
        <button className="icon-button danger" disabled={stale || locked} title={locked ? 'This month is finalized' : undefined} aria-label={`Delete ${title}`} onClick={() => onRemove(kind, entry.id)}><Trash2 /></button>
      </div>
    </li>;
  }

  return <section className="workspace">
    <header className="topbar">
      <div><p className="eyebrow">Your full history</p><h1>Transactions</h1></div>
      <div className="top-actions">
        <button className="secondary-button" onClick={() => onAdd('income')}><ArrowDownLeft />Add income</button>
        <button className="primary-button compact" onClick={() => onAdd('expense')}><Plus />Add expense</button>
      </div>
    </header>

    <div className="panel transaction-controls">
      <label className="transaction-search"><Search /><input type="search" aria-label="Search transactions" placeholder="Search by name, envelope, or amount" value={filters.search} onChange={e => update({ search: e.target.value })} /></label>
      <div className="transaction-filters">
        <label>Sort by<select value={sortBy} onChange={e => setSortBy(e.target.value as SortBy)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="largest">Largest amount</option><option value="smallest">Smallest amount</option></select></label>
        <label>Month<select value={filters.month} onChange={e => update({ month: e.target.value })}><option value="">All time</option>{months.map(month => <option key={month} value={month}>{monthLabel(month)}</option>)}</select></label>
        <label>Envelope<select value={filters.categoryId} onChange={e => update({ categoryId: e.target.value })}><option value="">All envelopes</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Person<select value={filters.personId} onChange={e => update({ personId: e.target.value })}><option value="">Everyone</option>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Type<select value={filters.kind} onChange={e => update({ kind: e.target.value })}><option value="">All types</option><option value="expense">Expenses</option><option value="income">Income</option><option value="transfer">Transfers</option></select></label>
      </div>
      <fieldset className="group-tabs"><legend>Group by</legend>{groupOptions.map(([value, label]) => <button key={value} type="button" className={groupBy === value ? 'active' : ''} aria-pressed={groupBy === value} onClick={() => setGroupBy(value)}>{label}</button>)}</fieldset>
    </div>

    {error && <p className="form-error" role="alert">{error}</p>}
    {loadError && <div className="form-error transaction-retry" role="alert">{loadError}<button className="secondary-button small" onClick={() => setAttempt(count => count + 1)}>Try again</button></div>}

    {history && <>
      <div className="transaction-summary" aria-live="polite">
        <span><strong>{visible.length}</strong> {visible.length === 1 ? 'transaction' : 'transactions'}</span>
        <span>Spent <strong>{money.format(summary.spent)}</strong></span>
        <span>Income <strong>{money.format(summary.income)}</strong></span>
        {filtered && <button className="secondary-button small" onClick={() => setFilters(noFilters)}>Clear filters</button>}
      </div>
      {groups.map(group => <details className="panel transaction-group" key={`${groupBy}-${group.key}`} open>
        <summary>
          <ChevronDown />
          {groupBy === 'envelope' && <span className="category-dot" style={{ background: categoryOf(group.key)?.color || '#2f7d64' }} />}
          <h2>{groupTitle(group.key)}</h2>
          <span className="group-count">{group.items.length}</span>
          <span className="group-total">{group.spent > 0 && <span>{money.format(group.spent)} spent</span>}{group.income > 0 && <span className="positive">{money.format(group.income)} in</span>}</span>
        </summary>
        <ul>{group.items.map(item => renderRow(item, group.key))}</ul>
      </details>)}
      {!visible.length && <div className="panel empty-state"><ReceiptText /><h3>{all.length ? 'No matches' : 'No transactions yet'}</h3><p>{all.length ? 'Try a different search or clear your filters.' : 'Income and expenses you add will show up here.'}</p></div>}
    </>}
    {!history && !loadError && <p className="transaction-loading">Loading transactions…</p>}
  </section>;
}
