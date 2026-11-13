// Account groups and their capability flags (domain/accountGroups.ts).
import { ACCOUNT_GROUPS, BANK_GROUPS, BANK_LINKED_GROUPS, groupInfo, OPTIONAL_BANK_GROUPS } from '../accountGroups';

describe('account groups', () => {
  it('derives the bank lists from the flags, as they were before', () => {
    expect(BANK_GROUPS).toEqual(['accounts', 'joint', 'savings']);
    expect(BANK_LINKED_GROUPS).toEqual(['card', 'debit_card', 'loan']);
    expect(OPTIONAL_BANK_GROUPS).toEqual(['investments']);
  });

  it('gives each capability to the right group only', () => {
    const where = (flag: 'hasStatement' | 'mirrorsBank' | 'hasMaturity' | 'isPerson') => ACCOUNT_GROUPS.filter((g) => g[flag]).map((g) => g.key);
    expect(where('hasStatement')).toEqual(['card']);
    expect(where('mirrorsBank')).toEqual(['debit_card']);
    expect(where('hasMaturity')).toEqual(['investments']);
    expect(where('isPerson')).toEqual(['people']);
  });

  it('treats an unknown or missing group as Others', () => {
    expect(groupInfo(null).key).toBe('others');
    expect(groupInfo('nope').key).toBe('others');
    expect(groupInfo('card')).toMatchObject({ label: 'Credit Card', type: 'liability', needsBank: true });
  });
});
