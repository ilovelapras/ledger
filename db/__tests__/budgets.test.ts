// Budgets. Real (in-memory) SQLite.
import { emptyForm, formToEntries, type TxFormValues } from '../../domain/txForm';
import { buildFormContext } from '../formContext';
import { getBudgetSummary, setBudget } from '../budgets';
import { createTransaction } from '../transactions';
import { createTestDb, expense, setup } from './testDb';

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

  it('budgets: default, monthly override, over-budget', () => {
    const { db, a } = activity();
    setBudget(db, a('5010').id, '', 10000);
    setBudget(db, a('5040').id, '', 5000);
    let s = getBudgetSummary(db, '2026-10-01', '2026-10-31', '2026-10');
    expect(s.lines.find((l) => l.name === 'Food')).toMatchObject({ budget: 10000, spent: 12550, over: true });
    setBudget(db, a('5010').id, '2026-10', 20000);
    s = getBudgetSummary(db, '2026-10-01', '2026-10-31', '2026-10');
    expect(s.lines.find((l) => l.name === 'Food')).toMatchObject({ budget: 20000, over: false });
    expect(s.totalBudget).toBe(25000);
    expect(getBudgetSummary(db, '2026-11-01', '2026-11-30', '2026-11').totalBudget).toBe(15000);
  });
});
