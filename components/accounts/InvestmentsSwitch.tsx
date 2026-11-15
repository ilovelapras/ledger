import React from 'react';
import { View } from 'react-native';
import { setSetting } from '../../db/settings';
import { useMutation, useSettings } from '../../hooks/useLedger';
import { Segmented } from '../ui';

/**
 * "With investments | Without": whether net worth (Accounts tab, Net worth chart) and the Trans. tab's daily
 * investments line count investments, whose value moves with the markets. One setting, so every screen agrees.
 */
export function InvestmentsSwitch() {
  const { includeInvestments } = useSettings();
  const mutate = useMutation();
  return (
    <View className="bg-surface px-4 pb-2 pt-1">
      <Segmented
        options={[
          { value: 'with', label: 'With investments', icon: 'trending-up-outline' },
          { value: 'without', label: 'Without investments' },
        ]}
        value={includeInvestments ? 'with' : 'without'}
        onChange={(v) => mutate((d) => setSetting(d, 'include_investments', v === 'with' ? '1' : '0'))}
      />
    </View>
  );
}
