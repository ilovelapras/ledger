import React from 'react';
import { ScrollView, View } from 'react-native';
import { SG_BANKS, type BankBrand } from '../../domain/banks';
import { listBanks } from '../../db/banks';
import { useLedgerQuery } from '../../hooks/useLedger';
import { BankLogo } from '../accounts/AccountIcon';
import { GridTile, SectionLabel } from '../ui';
import { BottomSheet } from './BottomSheet';

export type BankPick = { kind: 'bank'; id: number } | { kind: 'brand'; key: string } | { kind: 'other' };

/** A bank or platform tile: its logo over its name (the "other" tile has no logo). */
export function LogoTile({ logo, label, on, onPress }: { logo: string | null; label: string; on?: boolean; onPress: () => void }) {
  return <GridTile icon={<BankLogo logo={logo} size={34} />} label={label} on={on} onPress={onPress} />;
}

/** Your banks, then the Singapore banks not added yet, then "Other bank". */
export function BankSheet({
  visible,
  value,
  onClose,
  onPick,
}: {
  visible: boolean;
  value: number | null;
  onClose: () => void;
  onPick: (p: BankPick) => void;
}) {
  const banks = useLedgerQuery(listBanks, []);
  const fresh = SG_BANKS.filter((b) => !banks.some((x) => x.logo === b.key));
  return (
    <BottomSheet visible={visible} title="Bank" onClose={onClose}>
      <ScrollView>
        {banks.length ? <SectionLabel className="px-4 pb-1 pt-3">Your banks</SectionLabel> : null}
        <View className="flex-row flex-wrap">
          {banks.map((b) => (
            <LogoTile key={b.id} logo={b.logo} label={b.name} on={b.id === value} onPress={() => onPick({ kind: 'bank', id: b.id })} />
          ))}
        </View>
        <SectionLabel className="px-4 pb-1 pt-3">Add a bank</SectionLabel>
        <View className="flex-row flex-wrap">
          {fresh.map((b) => (
            <LogoTile key={b.key} logo={b.key} label={b.name} onPress={() => onPick({ kind: 'brand', key: b.key })} />
          ))}
          <LogoTile logo={null} label="Other bank" onPress={() => onPick({ kind: 'other' })} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

/** Pick a brand (logo) from a catalogue, or none. */
export function BrandSheet({
  visible,
  title,
  brands,
  value,
  noneLabel,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  brands: readonly BankBrand[];
  value: string | null;
  noneLabel: string;
  onClose: () => void;
  onPick: (key: string | null) => void;
}) {
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView>
        <View className="flex-row flex-wrap">
          {brands.map((b) => (
            <LogoTile key={b.key + b.name} logo={b.key} label={b.name} on={b.key === value} onPress={() => onPick(b.key)} />
          ))}
          <GridTile icon="📈" label={noneLabel} on={value == null} onPress={() => onPick(null)} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
