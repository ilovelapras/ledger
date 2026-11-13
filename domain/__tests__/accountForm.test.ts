// The account form's initial balance and rate (domain/accountForm.ts).
import { parseOpening } from '../accountForm';

describe('parseOpening', () => {
  it('empty is a zero balance; main-currency balances need no rate', () => {
    expect(parseOpening('', '', 'SGD', 'SGD')).toEqual({ ok: true, amount: 0, rate: undefined });
    expect(parseOpening('1,234.50', '', 'SGD', 'SGD')).toEqual({ ok: true, amount: 123450, rate: undefined });
    expect(parseOpening('-20', '1.3', 'SGD', 'SGD')).toEqual({ ok: true, amount: -2000, rate: undefined });
  });

  it('a foreign balance needs a valid rate unless it is zero', () => {
    expect(parseOpening('100', '1.35', 'USD', 'SGD')).toEqual({ ok: true, amount: 10000, rate: '1.35' });
    expect(parseOpening('100', '', 'USD', 'SGD')).toMatchObject({ ok: false, title: 'Exchange rate', message: 'Enter how many SGD one USD is worth.' });
    expect(parseOpening('100', '0', 'USD', 'SGD')).toMatchObject({ ok: false, title: 'Exchange rate' });
    expect(parseOpening('', '', 'USD', 'SGD')).toEqual({ ok: true, amount: 0, rate: undefined });
  });

  it('rejects text that is not an amount in that currency', () => {
    expect(parseOpening('abc', '', 'SGD', 'SGD')).toMatchObject({ ok: false, title: 'Initial balance', message: 'Not a valid SGD amount.' });
    expect(parseOpening('1.5', '', 'JPY', 'SGD')).toMatchObject({ ok: false, title: 'Initial balance' });
  });
});
