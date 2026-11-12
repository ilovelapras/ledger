// Undo after Delete, Dismiss and Add; and the shortcuts that speed up a new entry. Real (in-memory) SQLite.
import { parseAlert } from '../../domain/importing/alerts';
import { emptyForm, formToEntries, type TxFormValues } from '../../domain/txForm';
import { getAccountByCode } from '../accounts';
import { getAudit } from '../audit';
import { createCategory, mostUsedCategories, removeCategory } from '../categories';
import { buildFormContext } from '../formContext';
import { addCandidates, confirmItems, countPending, dismissItems, getImportItem, listPending, markMatched, reopenItems } from '../imports';
import { getTrialBalance } from '../reports';
import { dailyTotals, listTxRows, noteSuggestions } from '../stats';
import { createTransaction, getTransaction, restoreTransaction, voidTransaction } from '../transactions';
import { addCreditCard, createTestDb } from './testDb';

function setup() {
  const db = createTestDb();
  const card = addCreditCard(db);
  const a = (code: string) => getAccountByCode(db, code)!;
  const post = (v: TxFormValues) =>
    createTransaction(db, { date: v.date, kind: v.mode as 'payment', description: v.description, entries: formToEntries(v, buildFormContext(db)) });
  const expense = (category: string, amount: string, date: string, note = '') =>
    post({ ...emptyForm('payment', date), moneyAccountId: a('1110').id, description: note, lines: [{ accountId: a(category).id, amount, side: 'dr', rate: '', memo: '' }] });
  return { db, card, a, post, expense };
}

const TODAY = '2026-11-01';
const alert = (text: string) => parseAlert(text, { source: 'notification', today: TODAY })!;
const grab = () => alert('A transaction of SGD 12.50 was made with your UOB Card ending 5678 on 31/10/26 at GRAB*FOOD.');

describe('undo', () => {
  it('a deleted transaction comes back exactly as it was', () => {
    const { db, expense } = setup();
    const id = expense('5012', '45.50', '2026-10-02', 'Dinner');
    voidTransaction(db, id, 'Deleted');
    expect(dailyTotals(db, '2026-10-02', '2026-10-02')).toEqual([]);

    restoreTransaction(db, id);
    expect(getTransaction(db, id)).toMatchObject({ status: 'posted', void_reason: null, description: 'Dinner' });
    expect(dailyTotals(db, '2026-10-02', '2026-10-02')[0].expense).toBe(4550);
    expect(getTrialBalance(db, '2026-12-31').balanced).toBe(true);
    expect(getAudit(db, 'transaction', id).map((r) => r.action)).toEqual(expect.arrayContaining(['void', 'restore']));
    // Restoring twice, or something never deleted, changes nothing.
    restoreTransaction(db, id);
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31' })).toHaveLength(1);
  });

  it('a dismissed import waits in the inbox again, with its bank text', () => {
    const { db } = setup();
    addCandidates(db, [grab()]);
    const [item] = listPending(db);
    expect(item.raw).toBeTruthy();
    dismissItems(db, [item.id]);
    expect(getImportItem(db, item.id)).toMatchObject({ status: 'dismissed', raw: null });

    reopenItems(db, [{ id: item.id, raw: item.raw }]);
    expect(getImportItem(db, item.id)).toMatchObject({ status: 'pending', raw: item.raw, transaction_id: null });
    expect(countPending(db)).toBe(1);
  });

  it('undoing Add removes the transaction it made; undoing "Same" keeps the user’s own', () => {
    const { db, card, a, expense } = setup();
    addCandidates(db, [grab()]);
    const [item] = listPending(db);
    const [txId] = confirmItems(db, [{ id: item.id, choice: { ...item.suggestion, accountId: card, categoryId: a('5012').id } }]);
    expect(getTransaction(db, txId)!.status).toBe('posted');

    reopenItems(db, [{ id: item.id, raw: item.raw }], { removeTransactions: true });
    expect(getTransaction(db, txId)!.status).toBe('void');
    expect(countPending(db)).toBe(1);
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31' })).toHaveLength(0);

    const own = expense('5012', '12.50', '2026-10-31', 'Grab');
    markMatched(db, item.id, own);
    reopenItems(db, [{ id: item.id, raw: item.raw }]);
    expect(getTransaction(db, own)!.status).toBe('posted');
    expect(countPending(db)).toBe(1);
  });
});

describe('entry shortcuts', () => {
  it('lists the categories used most lately, most used first, without hidden ones', () => {
    const { db, a, expense, post } = setup();
    expense('5012', '10', '2026-10-01');
    expense('5012', '11', '2026-10-05');
    expense('5011', '80', '2026-10-06');
    expense('5042', '18', '2025-01-01'); // too long ago
    post({ ...emptyForm('receipt', '2026-10-01'), moneyAccountId: a('1110').id, description: 'Pay', lines: [{ accountId: a('4010').id, amount: '5000', side: 'cr', rate: '', memo: '' }] });

    expect(mostUsedCategories(db, 'expense', '2026-08-01').map((c) => c.code)).toEqual(['5012', '5011']);
    expect(mostUsedCategories(db, 'income', '2026-08-01').map((c) => c.code)).toEqual(['4010']);
    expect(mostUsedCategories(db, 'expense', '2026-08-01', 1)).toHaveLength(1);

    const extra = createCategory(db, { type: 'expense', name: 'Hobby', icon: null, parentId: null });
    post({ ...emptyForm('payment', '2026-10-07'), moneyAccountId: a('1110').id, lines: [{ accountId: extra, amount: '5', side: 'dr', rate: '', memo: '' }] });
    expect(removeCategory(db, extra)).toBe('hidden');
    expect(mostUsedCategories(db, 'expense', '2026-08-01').map((c) => c.name)).not.toContain('Hobby');
  });

  it('suggests past notes of the same kind, with the category last used for each', () => {
    const { db, a, expense, post } = setup();
    expense('5011', '80', '2026-10-01', 'NTUC FairPrice');
    expense('5012', '12', '2026-10-02', 'Lunch');
    expense('5012', '14', '2026-10-03', 'lunch');
    expense('5011', '9', '2026-10-04', 'Bento lunch');
    post({ ...emptyForm('receipt', '2026-10-01'), moneyAccountId: a('1110').id, description: 'Lunch money', lines: [{ accountId: a('4010').id, amount: '50', side: 'cr', rate: '', memo: '' }] });

    expect(noteSuggestions(db, 'payment', 'l')).toEqual([]);
    const lunch = noteSuggestions(db, 'payment', 'lu');
    // Starts-with first (the two spellings count as one), then contains; income notes are not offered.
    expect(lunch.map((s) => s.note.toLowerCase())).toEqual(['lunch', 'bento lunch']);
    expect(lunch[0].category_id).toBe(a('5012').id);
    expect(noteSuggestions(db, 'payment', 'ntuc')[0]).toEqual({ note: 'NTUC FairPrice', category_id: a('5011').id });
    // Nothing to suggest once the note is typed in full; a deleted entry's note is forgotten.
    expect(noteSuggestions(db, 'payment', 'NTUC FairPrice')).toEqual([]);
    expect(noteSuggestions(db, 'receipt', 'lun').map((s) => s.note)).toEqual(['Lunch money']);
    voidTransaction(db, listTxRows(db, { from: '2026-10-01', to: '2026-10-01', search: 'NTUC' })[0].id, 'Deleted');
    expect(noteSuggestions(db, 'payment', 'ntuc')).toEqual([]);
  });
});
