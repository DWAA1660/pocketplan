import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combine, filterTransactions, groupTransactions, sortTransactions, totals } from '../lib/transactions.ts';

const people = [{ id: 'p', name: 'Alex' }, { id: 'q', name: 'Sam' }];
const categories = [{ id: 'c', name: 'Food', color: '#000' }, { id: 'd', name: 'Fun', color: '#000' }];
const all = combine({
  finalizedThrough: null,
  incomes: [{ id: 'i1', personId: 'p', amount: 1000, source: 'Paycheck', date: '2026-01-01' }],
  expenses: [
    { id: 'e2', personId: 'q', categoryId: 'd', amount: 0.2, note: 'Gum', date: '2026-01-09' },
    { id: 'e1', personId: 'p', categoryId: 'c', amount: 0.1, note: 'Market', date: '2025-12-30' },
  ],
  transfers: [{ id: 't1', fromCategoryId: 'c', toCategoryId: 'd', amount: 50, note: '', date: '2026-01-05' }],
});
const none = { search: '', month: '', categoryId: '', personId: '', kind: '' };
const ids = items => items.map(item => item.entry.id);
const filter = change => ids(filterTransactions(all, { ...none, ...change }, categories, people)).sort();
const group = (groupBy, sortBy = 'newest', only) => groupTransactions(sortTransactions(all, sortBy), groupBy, sortBy, categories, people, only).map(g => [g.key, ids(g.items)]);

test('sorts by date across years and by amount', () => {
  assert.deepEqual(ids(sortTransactions(all, 'newest')), ['e2', 't1', 'i1', 'e1']);
  assert.deepEqual(ids(sortTransactions(all, 'oldest')), ['e1', 'i1', 't1', 'e2']);
  assert.deepEqual(ids(sortTransactions(all, 'largest')), ['i1', 't1', 'e2', 'e1']);
  assert.deepEqual(ids(sortTransactions(all, 'smallest')), ['e1', 'e2', 't1', 'i1']);
});

test('filters combine, and an envelope includes its transfers', () => {
  assert.deepEqual(filter({ categoryId: 'c' }), ['e1', 't1']);
  assert.deepEqual(filter({ categoryId: 'c', month: '2026-01' }), ['t1']);
  assert.deepEqual(filter({ personId: 'p' }), ['e1', 'i1']);
  assert.deepEqual(filter({ kind: 'expense' }), ['e1', 'e2']);
  assert.deepEqual(filter({ search: ' food ' }), ['e1', 't1']);
  assert.deepEqual(filter({ search: 'PAY' }), ['i1']);
  for (const search of ['1000', '1,000', '$1,000.00']) assert.deepEqual(filter({ search }), ['i1'], search);
});

test('groups by month, envelope, and person', () => {
  assert.deepEqual(group('month'), [['2026-01', ['e2', 't1', 'i1']], ['2025-12', ['e1']]]);
  assert.deepEqual(group('month', 'oldest'), [['2025-12', ['e1']], ['2026-01', ['i1', 't1', 'e2']]]);
  assert.deepEqual(group('envelope'), [['c', ['t1', 'e1']], ['d', ['e2', 't1']], ['income', ['i1']]]);
  assert.deepEqual(group('person'), [['p', ['i1', 'e1']], ['q', ['e2']], ['shared', ['t1']]]);
  const onlyFood = filterTransactions(all, { ...none, categoryId: 'c' }, categories, people);
  assert.deepEqual(groupTransactions(onlyFood, 'envelope', 'newest', categories, people, 'c').map(g => g.key), ['c']);
});

test('totals exclude transfers and avoid float drift', () => {
  assert.deepEqual(totals(all), { income: 1000, spent: 0.3 });
});
