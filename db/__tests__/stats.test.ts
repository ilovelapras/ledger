// Stats, transaction lists, CSV export and the Household / Personal filter. Real (in-memory) SQLite.
import { emptyForm, formToEntries, type TxFormValues } from '../../domain/txForm';
import { buildFormContext } from '../formContext';
import { buildPayment, buildReceipt } from '../../domain/posting';
import type { Account } from '../../domain/types';
import { getBudgetSummary, setBudget } from '../budgets';
import { createRepeating, postDueRecurrences } from '../recurrences';
import { getProfitAndLoss, getTrialBalance } from '../reports';
import { categoryTotals, countTransactions, dailyTotals, listTxRows, noteTotals, spendingByAccount, sumTotals, transactionsCsv } from '../stats';
import { createTransaction, getTransaction, toInput, updateTransaction, voidTransaction } from '../transactions';
import { createTestDb, expense, setup } from './testDb';

describe('household / personal expenses and investment platforms (schema v6)', () => {
  const pay = (db: ReturnType<typeof createTestDb>, a: (c: string) => Account, cents: number, scope?: 'personal' | 'household') =>
    createTransaction(db, {
      date: '2026-10-05',
      kind: 'payment',
      description: '',
      scope,
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5011'), amount: cents }] }),
    });

  it('Stats, Note and Budget filter by Household / Personal; budget amounts stay the same', () => {
    const { db, a } = setup();
    const at = (cents: number, category: string, note: string, scope?: 'household') =>
      createTransaction(db, {
        date: '2026-10-05',
        kind: 'payment',
        description: note,
        scope,
        entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a(category), amount: cents }] }),
      });
    at(10_00, '5011', 'Snacks'); // personal groceries
    at(40_00, '5011', 'Weekly shop', 'household');
    at(30_00, '5090', 'Clinic'); // personal health
    const food = a('5011').parent_id!;
    const { from, to } = { from: '2026-10-01', to: '2026-10-31' };
    const totals = (scope?: 'all' | 'household' | 'personal') =>
      categoryTotals(db, 'expense', from, to, undefined, scope).map((c) => [c.id, c.amount]);
    expect(totals('all')).toEqual(expect.arrayContaining([[food, 50_00], [a('5090').id, 30_00]]));
    expect(totals('household')).toEqual([[food, 40_00]]);
    expect(totals('personal')).toEqual(expect.arrayContaining([[food, 10_00], [a('5090').id, 30_00]]));
    // Drill-down into Food keeps the filter.
    expect(categoryTotals(db, 'expense', from, to, food, 'household').map((c) => c.amount)).toEqual([40_00]);
    expect(noteTotals(db, 'expense', from, to, 'household').map((n) => n.note)).toEqual(['Weekly shop']);
    expect(noteTotals(db, 'expense', from, to, 'personal').map((n) => n.note).sort()).toEqual(['Clinic', 'Snacks']);
    // Only expenses have a scope: filtered income is empty.
    expect(categoryTotals(db, 'income', from, to, undefined, 'household')).toEqual([]);

    setBudget(db, food, '', 100_00);
    const budget = (scope?: 'all' | 'household' | 'personal') => {
      const line = getBudgetSummary(db, from, to, '2026-10', scope).lines.find((l) => l.accountId === food)!;
      return [line.budget, line.spent];
    };
    expect(budget('all')).toEqual([100_00, 50_00]);
    expect(budget('household')).toEqual([100_00, 40_00]);
    expect(budget('personal')).toEqual([100_00, 10_00]);
  });

  it('expenses are personal unless marked household; the filters show only those expenses', () => {
    const { db, a } = setup();
    pay(db, a, 10_00);
    const house = pay(db, a, 25_00, 'household');
    createTransaction(db, {
      date: '2026-10-05',
      kind: 'receipt',
      description: 'Pay',
      scope: 'household', // ignored: only expenses have a scope
      entries: buildReceipt({ baseCurrency: 'SGD', money: a('1110'), lines: [{ account: a('4010'), amount: 500_00 }] }),
    });
    const range = { from: '2026-10-01', to: '2026-10-31' };
    expect(listTxRows(db, range).map((r) => [r.kind, r.scope])).toEqual(
      expect.arrayContaining([['payment', 'personal'], ['payment', 'household'], ['receipt', null]])
    );
    expect(listTxRows(db, { ...range, scope: 'household' }).map((r) => r.id)).toEqual([house]);
    expect(listTxRows(db, { ...range, scope: 'personal' })).toHaveLength(1);
    expect(sumTotals(dailyTotals(db, range.from, range.to), range.from, range.to)).toEqual({ income: 500_00, expense: 35_00 });
    expect(sumTotals(dailyTotals(db, range.from, range.to, 'household'), range.from, range.to)).toEqual({ income: 0, expense: 25_00 });
    expect(spendingByAccount(db, range.from, range.to, 'personal').map((x) => x.amount)).toEqual([10_00]);

    // Editing can move an expense between the two.
    const tx = getTransaction(db, house)!;
    updateTransaction(db, house, { ...toInput(tx), scope: 'personal' });
    expect(listTxRows(db, { ...range, scope: 'household' })).toEqual([]);
  });

  it('repeats and instalments keep the household tag', () => {
    const { db, a } = setup();
    createRepeating(db, { ...expense(a, '1110', '5061', '1500', '2026-09-01', 'Rent'), scope: 'household' }, 'monthly', null);
    postDueRecurrences(db, '2026-10-15');
    expect(listTxRows(db, { from: '2026-09-01', to: '2026-10-31', scope: 'household' })).toHaveLength(2);
  });
});

describe('repeat, instalments, favourites', () => {
  it('a category drill-down sums only that category', () => {
    const { db, a } = setup();
    const post = (cat: string, amt: string) =>
      createTransaction(db, { date: '2026-10-04', kind: 'payment', description: '', entries: formToEntries(expense(a, '1010', cat, amt, '2026-10-04'), buildFormContext(db)) });
    post('5013', '5');
    post('5030', '7');
    const food = a('5013').parent_id ?? a('5013').id;
    const total = categoryTotals(db, 'expense', '2026-10-01', '2026-10-31', food).reduce((s, c) => s + c.amount, 0);
    expect(total).toBe(categoryTotals(db, 'expense', '2026-10-01', '2026-10-31').find((c) => c.id === food)!.amount);
  });
});

describe('stats and budgets', () => {
  function activity() {
    const { db, a } = setup();
    const post = (v: TxFormValues) => createRepeatingFree(db, v);
    post(expense(a, '1110', '5011', '80', '2026-10-01', 'NTUC'));
    post(expense(a, '2010', '5012', '45.50', '2026-10-02', 'Dinner'));
    post(expense(a, '1010', '5042', '18', '2026-10-02', 'Grab'));
    post({ ...emptyForm('receipt', '2026-10-01'), moneyAccountId: a('1110').id, description: 'Oct pay', lines: [{ accountId: a('4010').id, amount: '5000', side: 'cr', rate: '', memo: '' }] });
    return { db, a };
  }
  function createRepeatingFree(db: ReturnType<typeof createTestDb>, v: TxFormValues) {
    return createTransaction(db, { date: v.date, kind: v.mode as 'payment', description: v.description, entries: formToEntries(v, buildFormContext(db)) });
  }

  it('daily totals and category roll-ups agree with the P&L', () => {
    const { db } = activity();
    const days = dailyTotals(db, '2026-10-01', '2026-10-31');
    expect(days).toEqual([
      { date: '2026-10-01', income: 500000, expense: 8000 },
      { date: '2026-10-02', income: 0, expense: 6350 },
    ]);
    const t = sumTotals(days, '2026-10-01', '2026-10-31');
    const pl = getProfitAndLoss(db, '2026-10-01', '2026-10-31', false);
    expect(t.income).toBe(pl.income.total);
    expect(t.expense).toBe(pl.expenses.total);

    const cats = categoryTotals(db, 'expense', '2026-10-01', '2026-10-31');
    expect(cats.map((c) => [c.name, c.amount])).toEqual([
      ['Food', 12550],
      ['Transport', 1800],
    ]);
    const food = cats[0];
    expect(categoryTotals(db, 'expense', '2026-10-01', '2026-10-31', food.id).map((c) => c.name).sort()).toEqual(['Eating Out', 'Groceries']);
    expect(noteTotals(db, 'expense', '2026-10-01', '2026-10-31')[0]).toMatchObject({ note: 'NTUC', amount: 8000 });
  });

  it('transaction rows show account, category and amount; deleted ones disappear', () => {
    const { db } = activity();
    const rows = listTxRows(db, { from: '2026-10-01', to: '2026-10-31' });
    const dinner = rows.find((r) => r.description === 'Dinner')!;
    expect(dinner).toMatchObject({ kind: 'payment', account_name: 'Credit Card', category_name: 'Eating Out', parent_category_name: 'Food', amount: 4550 });
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31', search: 'food' })).toHaveLength(2);
    voidTransaction(db, dinner.id, 'Deleted');
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31' })).toHaveLength(3);
    expect(dailyTotals(db, '2026-10-02', '2026-10-02')[0].expense).toBe(1800);
    expect(getTrialBalance(db, '2026-12-31').balanced).toBe(true);
  });

  it('Export to spreadsheet: one row per transaction, oldest first, no deleted ones, formulas kept as text', () => {
    const { db, a } = activity();
    createRepeatingFree(db, expense(a, '1010', '5011', '3', '2025-12-31', '=HYPERLINK("x")'));
    const dinner = listTxRows(db, { from: '2026-10-01', to: '2026-10-31' }).find((r) => r.description === 'Dinner')!;
    voidTransaction(db, dinner.id, 'Deleted');

    const lines = transactionsCsv(db).trimEnd().split('\r\n');
    expect(lines[0]).toBe('Date,Time,Type,Account,Category,Subcategory,To account,Amount,Currency,Amount (SGD),Note,Description,For');
    expect(lines).toHaveLength(1 + 4); // no Dinner, no opening balances
    expect(lines[1]).toBe(`2025-12-31,,Expense,Cash,Food,Groceries,,3.00,SGD,3.00,"'=HYPERLINK(""x"")",,Personal`);
    expect(lines.some((l) => l.includes('Income') && l.includes('Oct pay') && l.includes('5000.00'))).toBe(true);
    expect(lines.some((l) => l.includes('Dinner'))).toBe(false);

    const october = transactionsCsv(db, { from: '2026-10-01', to: '2026-10-31' }).trimEnd().split('\r\n');
    expect(october).toHaveLength(1 + 3);
    expect(october.slice(1).every((l) => l.startsWith('2026-10-'))).toBe(true);
    expect(countTransactions(db, { from: '2026-10-01', to: '2026-10-31' })).toBe(3);
    expect(countTransactions(db, { from: '2025-01-01', to: '2025-12-31' })).toBe(1);
    expect(transactionsCsv(db, { from: '2024-01-01', to: '2024-12-31' }).trimEnd().split('\r\n')).toHaveLength(1);
  });
});
