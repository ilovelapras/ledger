// Import inbox on a real (in-memory) SQLite database.
import { parseAlert } from '../../domain/importing/alerts';
import type { Candidate } from '../../domain/importing/types';
import { getAccountByCode } from '../accounts';
import { exportBackup, restoreBackup, restoreBackupOnDevice } from '../backup';
import { isCaptureOn, markCaptureOffered, offeredCapture, setCaptureOn, unofferedCapture } from '../capture';
import { buildFormContext } from '../formContext';
import {
  addCandidates,
  cannotAddReason,
  confirmItems,
  countPending,
  dismissItems,
  listPending,
  markAdded,
  markMatched,
  purgeOldImports,
} from '../imports';
import { createTransaction, getTransaction, voidTransaction } from '../transactions';
import { deleteFavorite, favoriteForTransaction, listFavorites, saveFavorite } from '../favorites';
import { emptyForm, formToEntries } from '../../domain/txForm';
import { addCreditCard, createTestDb } from './testDb';

const TODAY = '2026-11-01';
const alert = (text: string, source: Candidate['source'] = 'notification') => parseAlert(text, { source, today: TODAY })!;
const grab = () => alert('A transaction of SGD 12.50 was made with your UOB Card ending 5678 on 31/10/26 at GRAB*FOOD.');

function setup() {
  const db = createTestDb();
  const card = addCreditCard(db);
  const a = (code: string) => getAccountByCode(db, code)!;
  return { db, card, a };
}

describe('import inbox', () => {
  it('keeps one item per transaction, even when the alert and its email both arrive', () => {
    const { db } = setup();
    expect(addCandidates(db, [grab()])).toBe(1);
    expect(addCandidates(db, [grab()])).toBe(0);
    // The email of the same purchase a day later, worded differently.
    const email = alert('UOB: SGD 12.50 spent on card ending 5678 at GRAB FOOD SINGAPORE on 01/11/26.', 'email');
    expect(addCandidates(db, [email])).toBe(0);
    expect(countPending(db)).toBe(1);
    // Two identical bus rides on one statement are two items.
    const bus = { ...grab(), source: 'pdf' as const, description: 'BUS/MRT', amount: 210 };
    expect(addCandidates(db, [bus, { ...bus }])).toBe(2);
  });

  it('suggests well-known categories, then learns account, category and scope from what the user adds', () => {
    const { db, card } = setup();
    addCandidates(db, [grab()]);
    let [item] = listPending(db);
    expect(item.suggestion).toMatchObject({ mode: 'payment', accountId: null, note: 'Grab Food' });
    expect(item.suggestion.categoryId).toBe(getAccountByCode(db, '5012')!.id); // Eating Out
    expect(cannotAddReason(db, item, item.suggestion)).toBe('Choose the account');

    const drinks = getAccountByCode(db, '5013')!.id;
    const [txId] = confirmItems(db, [{ id: item.id, choice: { ...item.suggestion, accountId: card, categoryId: drinks, scope: 'household' } }]);
    const tx = getTransaction(db, txId)!;
    expect(tx).toMatchObject({ kind: 'payment', date: '2026-10-31', description: 'Grab Food', scope: 'household' });
    expect(tx.entries.map((e) => [e.account_id, e.debit, e.credit])).toEqual([
      [card, 0, 1250],
      [drinks, 1250, 0],
    ]);
    expect(countPending(db)).toBe(0);

    // The next Grab Food alert on that card gets the same account, category and scope.
    addCandidates(db, [alert('A transaction of SGD 9.00 was made with your UOB Card ending 5678 on 01/11/26 at GRAB*FOOD.')]);
    [item] = listPending(db);
    expect(item.suggestion).toMatchObject({ accountId: card, categoryId: drinks, scope: 'household' });
    expect(cannotAddReason(db, item, item.suggestion)).toBeNull();
  });

  it('points out transactions already keyed in by hand', () => {
    const { db, card, a } = setup();
    addCandidates(db, [grab()]);
    const [first] = listPending(db);
    confirmItems(db, [{ id: first.id, choice: { ...first.suggestion, accountId: card } }]); // learns the card
    const ctx = buildFormContext(db);
    const typed = createTransaction(db, {
      date: '2026-11-02',
      kind: 'payment',
      description: 'Lunch',
      entries: formToEntries(
        { ...emptyForm('payment', '2026-11-02'), moneyAccountId: card, lines: [{ accountId: a('5012').id, amount: '8.80', side: 'dr', rate: '', memo: '' }] },
        ctx
      ),
    });
    addCandidates(db, [alert('A transaction of SGD 8.80 was made with your UOB Card ending 5678 on 01/11/26 at KOPITIAM.')]);
    const [item] = listPending(db);
    expect(item.matchId).toBe(typed);
    markMatched(db, item.id, typed);
    expect(countPending(db)).toBe(0);
  });

  it('turns a card payment into a transfer from the bank account the card belongs to', () => {
    const { db, card, a } = setup();
    addCandidates(db, [grab()]);
    const [first] = listPending(db);
    confirmItems(db, [{ id: first.id, choice: { ...first.suggestion, accountId: card } }]);
    addCandidates(db, [{ ...grab(), source: 'pdf', direction: 'in', description: 'PAYMENT - THANK YOU', amount: 50000, date: '2026-10-20' }]);
    const [item] = listPending(db);
    expect(item.suggestion).toMatchObject({ mode: 'transfer', accountId: card, otherAccountId: a('1110').id });
    const [txId] = confirmItems(db, [{ id: item.id, choice: item.suggestion }]);
    const tx = getTransaction(db, txId)!;
    expect(tx.kind).toBe('transfer');
    expect(tx.entries.find((e) => e.account_id === card)!.debit).toBe(50000);
  });

  it('refuses to add an item it cannot post, saving none of the batch', () => {
    const { db, card } = setup();
    addCandidates(db, [grab(), alert('Citi Alerts: A USD 19.99 transaction was made on your card ending 5678 at NETFLIX.COM on 29-OCT-26.')]);
    const items = listPending(db);
    const usd = items.find((i) => i.currency === 'USD')!;
    expect(cannotAddReason(db, usd, { ...usd.suggestion, accountId: card, categoryId: 1 })).toBe('Enter the SGD amount');
    expect(() => confirmItems(db, items.map((i) => ({ id: i.id, choice: { ...i.suggestion, accountId: card } })))).toThrow(/SGD amount/);
    expect(countPending(db)).toBe(2);
  });

  it('dismisses, links items saved through the entry form, and forgets old items', () => {
    const { db, card, a } = setup();
    addCandidates(db, [grab(), alert('You have received SGD 50.00 from JOHN TAN via PayNow into your account ending 1234.')]);
    const [received, spent] = listPending(db);
    expect(received.direction).toBe('in');
    dismissItems(db, [spent.id]);
    const ctx = buildFormContext(db);
    const txId = createTransaction(db, {
      date: received.date,
      kind: 'receipt',
      description: 'John',
      entries: formToEntries(
        { ...emptyForm('receipt', received.date), moneyAccountId: a('1110').id, lines: [{ accountId: a('4090').id, amount: '50', side: 'cr', rate: '', memo: '' }] },
        ctx
      ),
    });
    markAdded(db, received.id, txId);
    expect(countPending(db)).toBe(0);
    // Learned: account ending 1234 at DBS? The alert named no bank, so only the category rule is kept.
    expect(db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM import_rules', [])!.n).toBe(1);
    void card;
    purgeOldImports(db, '2027-03-01');
    expect(db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM import_items', [])!.n).toBe(0);
  });

  it('carries the inbox through backup and restore', () => {
    const { db } = setup();
    addCandidates(db, [grab()]);
    const backup = exportBackup(db);
    const other = createTestDb();
    restoreBackup(other, backup);
    expect(countPending(other)).toBe(1);
  });
});

describe('import choices on this phone', () => {
  it('offers each feature once, including ones a later update adds', () => {
    const { db } = setup();
    expect(unofferedCapture(db, ['shortcuts'])).toEqual(['shortcuts']);
    markCaptureOffered(db, ['shortcuts']); // "Not now"
    expect(unofferedCapture(db, ['shortcuts'])).toEqual([]);
    expect(isCaptureOn(db, 'shortcuts')).toBe(false);
    expect(unofferedCapture(db, ['shortcuts', 'notifications'])).toEqual(['notifications']);
  });

  it('keeps this phone’s choices when restoring a backup from another phone', () => {
    const { db } = setup();
    setCaptureOn(db, 'notifications', true);
    markCaptureOffered(db, ['notifications']);
    const other = createTestDb();
    setCaptureOn(other, 'shortcuts', true);
    restoreBackupOnDevice(db, exportBackup(other));
    expect(isCaptureOn(db, 'notifications')).toBe(true);
    expect(isCaptureOn(db, 'shortcuts')).toBe(false);
    expect(offeredCapture(db)).toEqual(['notifications']);
  });
});

describe('starring a transaction', () => {
  it('saves it as a favourite linked to the transaction; un-starring removes it; voiding keeps it', () => {
    const { db, a } = setup();
    const ctx = buildFormContext(db);
    const values = { ...emptyForm('payment', '2026-11-01'), moneyAccountId: a('1010').id, description: 'Kopi',
      lines: [{ accountId: a('5013').id, amount: '1.80', side: 'dr' as const, rate: '', memo: '' }] };
    const txId = createTransaction(db, { date: values.date, kind: 'payment', description: 'Kopi', entries: formToEntries(values, ctx) });
    expect(favoriteForTransaction(db, txId)).toBeNull();
    const fav = saveFavorite(db, 'Kopi', values, txId);
    expect(favoriteForTransaction(db, txId)).toBe(fav);
    expect(listFavorites(db)[0].template.lines[0].amount).toBe('1.80');
    voidTransaction(db, txId, 'Deleted');
    expect(listFavorites(db)).toHaveLength(1);
    deleteFavorite(db, fav);
    expect(favoriteForTransaction(db, txId)).toBeNull();
  });
});
