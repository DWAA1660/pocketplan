export type Person = { id: string; name: string };
export type Category = { id: string; name: string; color: string };
export type Income = { id: string; personId: string; amount: number; source: string; date: string };
export type Expense = { id: string; personId: string; categoryId: string; amount: number; note: string; date: string };
export type Transfer = { id: string; fromCategoryId: string; toCategoryId: string; amount: number; note: string; date: string };
export type TransactionHistory = { finalizedThrough: string | null; incomes: Income[]; expenses: Expense[]; transfers: Transfer[] };

export type Transaction =
  | { kind: 'income'; entry: Income }
  | { kind: 'expense'; entry: Expense }
  | { kind: 'transfer'; entry: Transfer };
export type SortBy = 'newest' | 'oldest' | 'largest' | 'smallest';
export type GroupBy = 'month' | 'envelope' | 'person' | 'none';
// Empty strings mean "no filter".
export type Filters = { search: string; month: string; categoryId: string; personId: string; kind: string };
export type TransactionGroup = { key: string; items: Transaction[]; income: number; spent: number };

export const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const INCOME_GROUP = 'income';
export const SHARED_GROUP = 'shared';

export function combine(history: TransactionHistory): Transaction[] {
  return [
    ...history.incomes.map(entry => ({ kind: 'income' as const, entry })),
    ...history.expenses.map(entry => ({ kind: 'expense' as const, entry })),
    ...history.transfers.map(entry => ({ kind: 'transfer' as const, entry })),
  ];
}

function envelopeIds(item: Transaction): string[] {
  if (item.kind === 'expense') return [item.entry.categoryId];
  if (item.kind === 'transfer') return [item.entry.fromCategoryId, item.entry.toCategoryId];
  return [];
}

export function filterTransactions(items: Transaction[], filters: Filters, categories: Category[], people: Person[]) {
  const names = new Map([...categories, ...people].map(({ id, name }) => [id, name]));
  const search = filters.search.trim().toLowerCase();
  return items.filter(item => {
    const personId = item.kind === 'transfer' ? '' : item.entry.personId;
    if (filters.kind && item.kind !== filters.kind) return false;
    if (filters.month && item.entry.date.slice(0, 7) !== filters.month) return false;
    if (filters.personId && personId !== filters.personId) return false;
    if (filters.categoryId && !envelopeIds(item).includes(filters.categoryId)) return false;
    if (!search) return true;
    const text = item.kind === 'income' ? item.entry.source : item.entry.note;
    return [text, item.entry.amount.toFixed(2), money.format(item.entry.amount), names.get(personId), ...envelopeIds(item).map(id => names.get(id))].some(value => value?.toLowerCase().includes(search));
  });
}

export function sortTransactions(items: Transaction[], sortBy: SortBy) {
  const newest = items.toSorted((a, b) => b.entry.date.localeCompare(a.entry.date));
  if (sortBy === 'oldest') return newest.toReversed();
  if (sortBy === 'largest') return newest.toSorted((a, b) => b.entry.amount - a.entry.amount);
  if (sortBy === 'smallest') return newest.toSorted((a, b) => a.entry.amount - b.entry.amount);
  return newest;
}

export function totals(items: Transaction[]) {
  const sum = (kind: Transaction['kind']) => items.reduce((total, item) => total + (item.kind === kind ? Math.round(item.entry.amount * 100) : 0), 0) / 100;
  return { income: sum('income'), spent: sum('expense') };
}

// Groups keep the order of already-sorted items. A transfer belongs to both of its envelopes.
export function groupTransactions(items: Transaction[], groupBy: GroupBy, sortBy: SortBy, categories: Category[], people: Person[], onlyCategoryId = ''): TransactionGroup[] {
  const groups = new Map<string, Transaction[]>();
  for (const item of items) {
    let keys = ['all'];
    if (groupBy === 'month') keys = [item.entry.date.slice(0, 7)];
    if (groupBy === 'person') keys = [item.kind === 'transfer' ? SHARED_GROUP : item.entry.personId];
    if (groupBy === 'envelope') keys = item.kind === 'income' ? [INCOME_GROUP] : envelopeIds(item).filter(id => !onlyCategoryId || id === onlyCategoryId);
    for (const key of keys) { if (!groups.has(key)) groups.set(key, []); groups.get(key)!.push(item); }
  }
  let order = [...groups.keys()];
  if (groupBy === 'month') { order.sort(); if (sortBy !== 'oldest') order.reverse(); }
  if (groupBy === 'envelope') order = [...categories.map(c => c.id), INCOME_GROUP];
  if (groupBy === 'person') order = [...people.map(p => p.id), SHARED_GROUP];
  return order.filter(key => groups.has(key)).map(key => ({ key, items: groups.get(key)!, ...totals(groups.get(key)!) }));
}
