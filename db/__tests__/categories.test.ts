// Categories. Real (in-memory) SQLite.
import { buildPayment } from '../../domain/posting';
import { listAccounts } from '../accounts';
import { createCategory, listCategories, moveCategory, removeCategory } from '../categories';
import { createTransaction } from '../transactions';
import { setup } from './testDb';

describe('categories', () => {
  it('add, reorder, hide used, delete unused', () => {
    const { db, a } = setup();
    const coffee = createCategory(db, { type: 'expense', name: 'Coffee', icon: '☕', parentId: a('5010').id });
    expect(listCategories(db, 'expense').find((g) => g.category.name === 'Food')!.subcategories.map((s) => s.name)).toContain('Coffee');
    expect(() => createCategory(db, { type: 'expense', name: 'Too deep', icon: null, parentId: coffee })).toThrow(/one level/);
    const before = listCategories(db, 'expense').map((g) => g.category.name);
    moveCategory(db, a('5020').id, -1);
    const after = listCategories(db, 'expense').map((g) => g.category.name);
    expect(after.indexOf('Social Life')).toBe(before.indexOf('Social Life') - 1);
    expect(removeCategory(db, coffee)).toBe('deleted');
    createTransaction(db, {
      date: '2026-10-01',
      kind: 'payment',
      description: '',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5030'), amount: 100 }] }),
    });
    expect(removeCategory(db, a('5030').id)).toBe('hidden');
    expect(listCategories(db, 'expense').map((g) => g.category.name)).not.toContain('Pets');
    expect(listAccounts(db).find((x) => x.code === '5030')).toBeDefined();
  });
});
