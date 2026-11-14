import React, { useState } from 'react';
import type { ScopeFilter } from '../../db/stats';
import { ChoiceSheet } from '../sheets/ChoiceSheet';
import { Chip } from '../ui';

const SCOPE_FILTERS: { value: ScopeFilter; label: string; sub: string; icon: 'people-outline' | 'home-outline' | 'person-outline' }[] = [
  { value: 'all', label: 'All', sub: 'Everything', icon: 'people-outline' },
  { value: 'household', label: 'Household', sub: 'Only expenses marked Household', icon: 'home-outline' },
  { value: 'personal', label: 'Personal', sub: 'Only expenses marked Personal', icon: 'person-outline' },
];

/**
 * All / Household / Personal, as one chip on the period row (filled while a filter is on) that opens the three
 * choices. Household and Personal show only those expenses.
 */
export function ScopeChip({ value, onChange }: { value: ScopeFilter; onChange: (s: ScopeFilter) => void }) {
  const [open, setOpen] = useState(false);
  const current = SCOPE_FILTERS.find((f) => f.value === value) ?? SCOPE_FILTERS[0];
  return (
    <>
      <Chip
        label={current.label}
        icon={current.icon}
        on={value !== 'all'}
        menu
        onPress={() => setOpen(true)}
        accessibilityLabel={`Show: ${current.label}`}
      />
      <ChoiceSheet
        visible={open}
        title="Show"
        value={value}
        options={SCOPE_FILTERS.map((f) => ({ value: f.value, label: f.label, sub: f.sub }))}
        onClose={() => setOpen(false)}
        onPick={(s) => {
          onChange(s);
          setOpen(false);
        }}
      />
    </>
  );
}
