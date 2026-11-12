import { parseAlert } from '../importing/alerts';
import { findDate, findTime, withYear } from '../importing/dates';
import { fingerprints, sameMerchant } from '../importing/match';
import { knownCategory, looksLikeTransfer, merchantKey, merchantLabel } from '../importing/merchant';

const TODAY = '2026-11-01';
const alert = (text: string, sender?: string) => parseAlert(text, { source: 'notification', sender, today: TODAY });

describe('dates in bank text', () => {
  it('reads day-first numeric, named-month and compact dates', () => {
    expect(findDate('on 01/11/26 at', TODAY)).toBe('2026-11-01');
    expect(findDate('on 30-OCT-26', TODAY)).toBe('2026-10-30');
    expect(findDate('on 29OCT26.', TODAY)).toBe('2026-10-29');
    expect(findDate('dated 28 Oct 2026 13:45', TODAY)).toBe('2026-10-28');
    expect(findDate('no date here', TODAY)).toBeNull();
  });

  it('gives dates without a year the latest year not in the future', () => {
    expect(findDate('01 NOV 13:45 (SGT)', TODAY)).toBe('2026-11-01');
    expect(withYear(12, 30, '2027-01-04')).toBe('2026-12-30');
    expect(withYear(1, 2, '2027-01-04')).toBe('2027-01-02');
  });

  it('reads clock times but not amounts', () => {
    expect(findTime('SGD 12.50 at 1:45 pm')).toBe('13:45');
    expect(findTime('01 NOV 13:45 (SGT)')).toBe('13:45');
    expect(findTime('SGD 12.50')).toBeNull();
  });
});

describe('parseAlert', () => {
  it('reads a DBS card alert email', () => {
    const c = alert(
      `Transaction Ref: 1234567\nDear Sir / Madam,\nWe refer to your card transaction request dated 01/11/26.\n` +
        `Date & Time: 01 NOV 13:45 (SGT)\nAmount: SGD12.50\nFrom: DBS/POSB card ending 1234\nTo: GRAB* FOOD\n` +
        `To view transactions, log in to digibank. DBS will never ask for your OTP.`,
      'ibanking.alert@dbs.com'
    )!;
    expect(c).toMatchObject({ bank: 'dbs', accountHint: '1234', date: '2026-11-01', time: '13:45', amount: 1250, currency: 'SGD', direction: 'out', description: 'GRAB* FOOD' });
  });

  it('reads UOB, OCBC, Citi, HSBC and Standard Chartered card alerts', () => {
    expect(alert('A transaction of SGD 45.90 was made with your UOB Card ending 5678 on 31/10/26 at NTUC FAIRPRICE. If unauthorised, call 24/7 Fraud Hotline now')).toMatchObject({
      bank: 'uob', accountHint: '5678', date: '2026-10-31', amount: 4590, direction: 'out', description: 'NTUC FAIRPRICE',
    });
    expect(alert('Your OCBC card ending 4321 was charged SGD 8.00 at STARBUCKS VIVOCITY on 30 Oct 2026.')).toMatchObject({
      bank: 'ocbc', accountHint: '4321', date: '2026-10-30', amount: 800, description: 'STARBUCKS VIVOCITY',
    });
    expect(alert('Citi Alerts: A USD 19.99 transaction was made on your Citi card ending 9999 at NETFLIX.COM on 29-OCT-26.')).toMatchObject({
      bank: 'citi', currency: 'USD', amount: 1999, accountHint: '9999', date: '2026-10-29', description: 'NETFLIX.COM',
    });
    expect(alert('HSBC: Your Credit Card ending 1111 has been used for SGD1,234.00 at IKEA TAMPINES on 28OCT26.')).toMatchObject({
      bank: 'hsbc', amount: 123400, date: '2026-10-28', description: 'IKEA TAMPINES',
    });
    expect(alert('Thank you for using your Standard Chartered Credit Card ending 2222 for SGD 3.20 at BUS/MRT 123456 on 27/10/26.')).toMatchObject({
      bank: 'sc', amount: 320, date: '2026-10-27', description: 'BUS/MRT 123456',
    });
  });

  it('reads money received and money sent by PayNow', () => {
    expect(alert('You have received SGD 50.00 from JOHN TAN via PayNow into your account ending 1234.', 'com.dbs.sg.dbsmbanking')).toMatchObject({
      bank: 'dbs', direction: 'in', amount: 5000, description: 'JOHN TAN', accountHint: '1234',
    });
    expect(alert('You have sent SGD 20.00 to MARY LIM via PayNow from your account ending 1234 on 01 Nov.')).toMatchObject({
      direction: 'out', amount: 2000, description: 'MARY LIM', date: '2026-11-01',
    });
  });

  it('uses today when the alert has no date, and the sender to tell the bank', () => {
    const c = alert("You've spent S$6.40 at KOUFU PTE LTD.", 'com.ocbc.mobile')!;
    expect(c).toMatchObject({ bank: 'ocbc', date: TODAY, amount: 640, currency: 'SGD', description: 'KOUFU PTE LTD' });
  });

  it('skips codes, declined payments and bill reminders', () => {
    expect(alert('Your OTP is 123456 for a transaction of SGD 99.00 at SHOPEE.')).toBeNull();
    expect(alert('Your transaction of SGD 10.00 at ABC was declined.')).toBeNull();
    expect(alert('Your card bill of SGD 500.00 is due on 15/11/26.')).toBeNull();
    expect(alert('Hello, how are you?')).toBeNull();
  });

  // Real notifications from the user's phone (title + text, as the notification listener will pass them), Nov 2026.
  // Account digits and amounts changed.
  const notif = (title: string, text: string, sender: string) =>
    parseAlert(`${title}\n${text}`, { source: 'notification', sender, today: '2026-11-13' });

  it('reads real DBS, OCBC, Standard Chartered and Google Wallet notifications', () => {
    expect(notif('DBS digibank', 'A DBS/POSB Funds Transfer of SGD3000.00 from A/C ending 1111 to ibkr wire account (A/C ending 2222) on 11 Nov 15:15 (SGT) was completed. If unauthorised, call +65 63272265.', 'com.dbs.sg.dbsmbanking')).toMatchObject({
      bank: 'dbs', accountHint: '1111', date: '2026-11-11', time: '15:15', amount: 300000, direction: 'out', description: 'ibkr wire account',
    });
    expect(notif('DBS digibank', 'Fr DBS: Successful PayNow: S$1500.00 from A/C ending 1111 to MariBank Singapore Private Limited (UEN ending CMSA), 11 Nov 15:09 SGT. If unauthorised, call DBS hotline.', 'com.dbs.sg.dbsmbanking')).toMatchObject({
      bank: 'dbs', accountHint: '1111', date: '2026-11-11', time: '15:09', amount: 150000, direction: 'out', description: 'MariBank Singapore Private Limited',
    });
    // "at 01:30pm" is the time, not the merchant; the account shows as "(-123456)".
    expect(notif('OCBC', 'A NETS QR payment of SGD 6.50 to SINKEECHICKENRICE-PGP was made using funds from your OCBC FRANK Account (-123456) at 01:30pm on 12 Nov 2026. Questions? Call our Personal Banking hotline: OCBC website > Contact us.', 'com.ocbc.mobile')).toMatchObject({
      bank: 'ocbc', accountHint: '3456', date: '2026-11-12', time: '13:30', amount: 650, direction: 'out', description: 'SINKEECHICKENRICE-PGP',
    });
    // Date and time printed together: "12-Nov-2601:49 AM".
    expect(notif('StanChart', 'Thank you for charging +SGD 31.20 to yr debit card ****7777 on 12-Nov-2601:49 AM at FWD SINGAPORE - D2C GI.', 'SC Mobile Singapore')).toMatchObject({
      bank: 'sc', accountHint: '7777', date: '2026-11-12', time: '01:49', amount: 3120, direction: 'out', description: 'FWD SINGAPORE - D2C GI',
    });
    // Google Wallet: merchant in the title; "Cashback debit card" is the card's name, not cashback received.
    expect(notif('IDATEN UDON - GENEO', 'SGD12.40 with Cashback debit card ••7777', 'com.google.android.apps.walletnfcrel')).toMatchObject({
      bank: null, accountHint: '7777', date: '2026-11-13', amount: 1240, direction: 'out', description: 'IDATEN UDON - GENEO',
    });
  });

  it('skips transfer-limit changes and broker trade notices', () => {
    expect(notif('DBS digibank', 'Your transfer limit to other bank accounts has been increased to S$10,000.00 on 12 Nov at 03:10 (SGT). If unauthorised, call DBS hotline.', 'com.dbs.sg.dbsmbanking')).toBeNull();
    expect(notif('DBS digibank', 'Your increase in transfer limit to other bank accounts to S$10,000.00 will take effect after 12 Nov, 03:10 (SGT). If unauthorised, call DBS hotline. For your security, this cooling period cannot be shortened. Requested on 11 Nov, 15:08 (SGT).', 'com.dbs.sg.dbsmbanking')).toBeNull();
    expect(notif('Trade notification', 'Bought 400.00 USD SGD @ 1.281 for U****9999 as of 2026-11-10 09:30:13 EST', 'IBKR Mobile')).toBeNull();
  });
});

describe('merchants', () => {
  it('keys merchant names without the noise banks add', () => {
    expect(merchantKey('GRAB*FOOD 1234 SINGAPORE SG')).toBe('grab food');
    expect(merchantKey('NTUC FAIRPRICE PTE LTD')).toBe('ntuc fairprice');
    expect(merchantLabel('NTUC FAIRPRICE PTE LTD')).toBe('Ntuc Fairprice');
  });

  it('suggests categories for well-known merchants and spots card payments', () => {
    expect(knownCategory('GRAB*FOOD')).toBe('Eating Out');
    expect(knownCategory('GRAB* RIDES')).toBe('Taxi');
    expect(knownCategory('UNKNOWN SHOP')).toBeNull();
    expect(knownCategory('FWD SINGAPORE - D2C GI')).toBe('Insurance');
    expect(looksLikeTransfer('PAYMENT - THANK YOU')).toBe(true);
    expect(looksLikeTransfer('NTUC FAIRPRICE')).toBe(false);
  });

  it('compares merchant names the way different sources print them', () => {
    expect(sameMerchant('SINKEECHICKENRICE-PGP', 'SIN KEE CHICKEN RICE')).toBe(true);
    expect(sameMerchant('IDATEN UDON - GENEO', 'IDATEN UDON SINGAPORE SG')).toBe(true);
    expect(sameMerchant('GRAB*FOOD', 'GRAB FOOD SINGAPORE')).toBe(true);
    expect(sameMerchant('KOUFU PTE LTD', 'STARBUCKS VIVOCITY')).toBe(false);
    expect(sameMerchant('SINGAPORE AIRLINES', 'SINGAPORE POOLS')).toBe(false);
    expect(sameMerchant('', 'STARBUCKS')).toBe(true);
  });

  it('tells two purchases at different times apart, but not the same alert seen twice', () => {
    const lunch = alert('Your OCBC card ending 4321 was charged SGD 5.00 at KOUFU on 30 Oct 2026 12:05.')!;
    expect(lunch.time).toBe('12:05');
    const [first] = fingerprints([lunch]);
    expect(fingerprints([{ ...lunch }])[0]).toBe(first);
    expect(fingerprints([{ ...lunch, time: '12:40' }])[0]).not.toBe(first);
  });

  it('numbers identical lines so both are kept', () => {
    const bus = alert('Thank you for using your card ending 2222 for SGD 2.10 at BUS/MRT on 27/10/26.')!;
    const [a, b] = fingerprints([bus, { ...bus }]);
    expect(a).not.toBe(b);
  });
});
