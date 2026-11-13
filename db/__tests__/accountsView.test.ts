// The Accounts tab's view model (db/accountsView.ts) on real seeded books. Real (in-memory) SQLite.
import { accountsView } from '../accountsView';
import { listBanks } from '../banks';
import { createMoneyAccount, listBankAccounts, moneyAccountBalances, setInitialBalance } from '../moneyAccounts';
import { setup } from './testDb';

const T = '2026-10-20';

function books() {
  const { db, a } = setup();
  const bankRow = a('1110'); // a currency row of the default bank account
  const header = bankRow.parent_id!;
  setInitialBalance(db, bankRow.id, 1_000_00);
  const card = a('2010').id;
  setInitialBalance(db, card, 300_00);
  const loan = createMoneyAccount(db, { name: 'Home loan', grp: 'loan', currency: 'SGD', includeInTotals: true, paymentAccountId: bankRow.id });
  setInitialBalance(db, loan, 5_000_00);
  const fd = createMoneyAccount(db, { name: 'Fixed deposit', grp: 'investments', currency: 'SGD', includeInTotals: true, paymentAccountId: header });
  setInitialBalance(db, fd, 2_000_00);
  const cash = createMoneyAccount(db, { name: 'Wallet', grp: 'cash', currency: 'SGD', includeInTotals: true });
  setInitialBalance(db, cash, 50_00);
  const view = accountsView(moneyAccountBalances(db, T), listBankAccounts(db), listBanks(db));
  const ids = (items: { account: { id: number } }[] | undefined) => (items ?? []).map((b) => b.account.id);
  return { db, header, card, loan, fd, cash, view, ids };
}

describe('Accounts tab view', () => {
  it('counts a debit card once (it mirrors its bank account) and keeps liabilities positive', () => {
    const { db, view } = books();
    const balances = moneyAccountBalances(db, T);
    expect(balances.some((b) => b.account.grp === 'debit_card' && b.mirrorOf != null)).toBe(true);
    const counted = balances.filter((b) => b.account.include_in_totals && b.mirrorOf == null);
    const sum = (type: string) => counted.filter((b) => b.account.type === type).reduce((s, b) => s + b.base, 0);
    expect(view.assets).toBe(sum('asset'));
    expect(view.liabilities).toBe(sum('liability'));
    // Card bill 300 + loan 5,000, owed: a positive amount the tab shows as a liability.
    expect(view.liabilities).toBe(5_300_00);
    expect(view.assets).toBe(1_000_00 + 2_000_00 + 50_00);
  });

  it('lists cards and loans only under their bank account', () => {
    const { header, card, loan, view, ids } = books();
    expect(ids(view.linked.get(header))).toEqual(expect.arrayContaining([card, loan]));
    const inGroups = view.groups.flatMap((g) => ids(g.items));
    expect(inGroups).not.toContain(card);
    expect(inGroups).not.toContain(loan);
  });

  it('lists a bank-linked investment both under the bank and in its own group', () => {
    const { header, fd, view, ids } = books();
    expect(ids(view.linked.get(header))).toContain(fd);
    expect(ids(view.groups.find((g) => g.group.key === 'investments')?.items)).toEqual([fd]);
  });

  it('puts currency rows under their bank account and sums them per bank', () => {
    const { header, view } = books();
    const bank = view.banks.find((b) => b.accounts.some((x) => x.header.id === header))!;
    const acct = bank.accounts.find((x) => x.header.id === header)!;
    expect(acct.base).toBe(1_000_00);
    expect(bank.base).toBe(bank.accounts.reduce((s, x) => s + x.base, 0));
    expect(view.groups.flatMap((g) => g.items).some((b) => b.account.parent_id === header)).toBe(false);
  });

  it('offers empty groups, but never bank groups, cards or loans', () => {
    const { view } = books();
    const empty = view.empty.map((g) => g.key);
    expect(empty).not.toContain('cash');
    for (const k of ['accounts', 'joint', 'savings', 'card', 'debit_card', 'loan']) expect(empty).not.toContain(k);
    expect(empty).toContain('insurance');
  });
});
