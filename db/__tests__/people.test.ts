// Money between you and friends: refunds, split bills, what people owe, paying back.
import { parseAlert } from '../../domain/importing/alerts';
import { equalShare, myShare, postingValues, type FriendValues } from '../../domain/split';
import { emptyForm, formToEntries, MODE_TO_KIND, type TxFormValues } from '../../domain/txForm';
import { getAccountByCode } from '../accounts';
import { buildFormContext } from '../formContext';
import { addCandidates, confirmItems, listPending } from '../imports';
import { addPerson, listPeople, personInText } from '../people';
import { categoryTotals, dailyTotals, listTxRows } from '../stats';
import { createTransaction, getTransaction } from '../transactions';
import { transactionEntryValues } from '../../components/mm/entryValues';
import { createTestDb } from './testDb';

const OCT = ['2026-10-01', '2026-10-31'] as const;

function setup() {
  const db = createTestDb();
  const a = (code: string) => getAccountByCode(db, code)!.id;
  /** Saves form values the way the entry form does (splits and paybacks through postingValues). */
  const save = (v: TxFormValues & FriendValues) => {
    const posting = postingValues(v, 'SGD');
    return createTransaction(db, {
      date: v.date,
      kind: MODE_TO_KIND[posting.mode],
      description: v.description,
      scope: v.scope,
      entries: formToEntries(posting, buildFormContext(db)),
    });
  };
  const form = (mode: 'payment' | 'receipt', category: number, amount: string, extra: Partial<TxFormValues & FriendValues> = {}) => ({
    ...emptyForm(mode, '2026-10-10'),
    moneyAccountId: a('1110'),
    lines: [{ accountId: category, amount, side: mode === 'payment' ? ('dr' as const) : ('cr' as const), rate: '', memo: '' }],
    splits: [],
    incomeKind: 'income' as const,
    ...extra,
  });
  const food = () => categoryTotals(db, 'expense', ...OCT).find((c) => c.name === 'Food')?.amount ?? 0;
  const totals = () => dailyTotals(db, ...OCT).reduce((t, d) => ({ income: t.income + d.income, expense: t.expense + d.expense }), { income: 0, expense: 0 });
  return { db, a, save, form, food, totals };
}

describe('split shares', () => {
  it('splits equally, leaving any odd cent with you', () => {
    expect(equalShare(10000, 1)).toBe(5000);
    expect(equalShare(10000, 2)).toBe(3333);
    expect(myShare(10000, [{ personId: 1, amount: '33.33' }, { personId: 2, amount: '33.33' }], 'SGD')).toBe(3334);
  });
});

describe('refunds', () => {
  it('money back against an expense category lowers that spending, not income; scope nets too', () => {
    const { a, save, form, food, totals, db } = setup();
    save(form('payment', a('5012'), '100', { scope: 'household' }));
    const refund = save({ ...form('receipt', a('5012'), '75'), incomeKind: 'refund', scope: 'household' });
    expect(food()).toBe(2500);
    expect(totals()).toEqual({ income: 0, expense: 2500 });
    expect(dailyTotals(db, ...OCT, 'household').reduce((s, d) => s + d.expense, 0)).toBe(2500);
    const row = listTxRows(db, { from: OCT[0], to: OCT[1] }).find((r) => r.id === refund)!;
    expect(row).toMatchObject({ kind: 'receipt', category_type: 'expense', scope: 'household' });
    // Editing brings it back as a refund.
    expect(transactionEntryValues(getTransaction(db, refund)!, buildFormContext(db))).toMatchObject({ incomeKind: 'refund', mode: 'receipt' });
  });
});

describe('people', () => {
  it('a split bill counts only your share; the friend owes the rest; editing keeps the split', () => {
    const { db, a, save, form, food } = setup();
    const alex = addPerson(db, 'Alex', 'SGD');
    expect(addPerson(db, 'alex', 'SGD')).toBe(alex);
    const id = save(form('payment', a('5012'), '100', { splits: [{ personId: alex, amount: '50' }] }));
    expect(food()).toBe(5000);
    expect(listPeople(db)).toEqual([expect.objectContaining({ name: 'Alex', balance: 5000 })]);
    const row = listTxRows(db, { from: OCT[0], to: OCT[1] }).find((r) => r.id === id)!;
    expect([row.amount, row.category_amount]).toEqual([10000, 5000]);
    expect(transactionEntryValues(getTransaction(db, id)!, buildFormContext(db))).toMatchObject({
      lines: [{ accountId: a('5012'), amount: '100.00' }],
      splits: [{ personId: alex, amount: '50.00' }],
    });
  });

  it('paid back is a transfer from the friend: settles them, no income', () => {
    const { db, a, save, form, totals } = setup();
    const alex = addPerson(db, 'Alex', 'SGD');
    save(form('payment', a('5012'), '100', { splits: [{ personId: alex, amount: '50' }] }));
    const back = save({ ...form('receipt', a('4010'), '50'), incomeKind: 'payback', fromId: alex });
    expect(getTransaction(db, back)!.kind).toBe('transfer');
    expect(listPeople(db)[0].balance).toBe(0);
    expect(totals()).toEqual({ income: 0, expense: 5000 });
  });

  it('a friend paying for you means you owe them', () => {
    const { db, a, save, form } = setup();
    const ben = addPerson(db, 'Ben', 'SGD');
    save({ ...form('payment', a('5012'), '20'), moneyAccountId: ben });
    expect(listPeople(db)[0].balance).toBe(-2000);
  });

  it('the import inbox suggests "paid back by" for money from a friend, and learns it', () => {
    const { db, a } = setup();
    const alex = addPerson(db, 'Alex', 'SGD');
    expect(personInText(db, 'JOHN TAN')).toBeNull();
    addCandidates(db, [parseAlert('You have received SGD 50.00 from ALEX TAN via PayNow into your account ending 1234.', { source: 'notification', today: '2026-10-10' })!]);
    let [item] = listPending(db);
    expect(item.suggestion).toMatchObject({ mode: 'transfer', otherAccountId: alex });
    const [txId] = confirmItems(db, [{ id: item.id, choice: { ...item.suggestion, accountId: a('1110') } }]);
    expect(getTransaction(db, txId)!.kind).toBe('transfer');
    // Learned even when the name in the alert is different from the person's name.
    db.runSync(`UPDATE accounts SET name = 'Ally' WHERE id = ?`, [alex]);
    addCandidates(db, [parseAlert('You have received SGD 20.00 from ALEX TAN via PayNow into your account ending 1234 on 12/10/26.', { source: 'notification', today: '2026-10-12' })!]);
    [item] = listPending(db);
    expect(item.suggestion).toMatchObject({ mode: 'transfer', otherAccountId: alex, accountId: a('1110') });
  });

  it('the import inbox adds a refund against an expense category', () => {
    const { db, a, food, save, form } = setup();
    save(form('payment', a('5012'), '100'));
    addCandidates(db, [parseAlert('A refund of SGD 30.00 from GRABFOOD was credited to your account ending 1234 on 11/10/26.', { source: 'notification', today: '2026-10-12' })!]);
    const [item] = listPending(db);
    confirmItems(db, [{ id: item.id, choice: { ...item.suggestion, mode: 'refund', accountId: a('1110'), categoryId: a('5012') } }]);
    expect(food()).toBe(7000);
  });
});
