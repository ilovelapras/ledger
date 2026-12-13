import React from 'react';
import { Image, Text, View, type ImageSourcePropType } from 'react-native';
import { groupInfo } from '../../domain/accountGroups';
import { isBankGroup } from '../../db/moneyAccounts';
import { colors } from '../ui/theme';

// One file per key in SG_BANKS and SG_INVESTMENTS (domain/banks.ts).
const LOGOS: Record<string, ImageSourcePropType> = {
  cdp: require('../../assets/banks/cdp.png'),
  chocolate: require('../../assets/banks/chocolate.png'),
  coinhako: require('../../assets/banks/coinhako.png'),
  cryptocom: require('../../assets/banks/cryptocom.png'),
  endowus: require('../../assets/banks/endowus.png'),
  fsmone: require('../../assets/banks/fsmone.png'),
  gemini: require('../../assets/banks/gemini.png'),
  ibkr: require('../../assets/banks/ibkr.png'),
  ir: require('../../assets/banks/ir.png'),
  kristal: require('../../assets/banks/kristal.png'),
  longbridge: require('../../assets/banks/longbridge.png'),
  moneyowl: require('../../assets/banks/moneyowl.png'),
  moomoo: require('../../assets/banks/moomoo.png'),
  poems: require('../../assets/banks/poems.png'),
  saxo: require('../../assets/banks/saxo.png'),
  stashaway: require('../../assets/banks/stashaway.png'),
  syfe: require('../../assets/banks/syfe.png'),
  tiger: require('../../assets/banks/tiger.png'),
  uobkh: require('../../assets/banks/uobkh.png'),
  webull: require('../../assets/banks/webull.png'),
  boc: require('../../assets/banks/boc.png'),
  cimb: require('../../assets/banks/cimb.png'),
  citi: require('../../assets/banks/citi.png'),
  dbs: require('../../assets/banks/dbs.png'),
  gxs: require('../../assets/banks/gxs.png'),
  hsbc: require('../../assets/banks/hsbc.png'),
  icbc: require('../../assets/banks/icbc.png'),
  maribank: require('../../assets/banks/maribank.png'),
  maybank: require('../../assets/banks/maybank.png'),
  ocbc: require('../../assets/banks/ocbc.png'),
  posb: require('../../assets/banks/posb.png'),
  revolut: require('../../assets/banks/revolut.png'),
  rhb: require('../../assets/banks/rhb.png'),
  sc: require('../../assets/banks/sc.png'),
  trust: require('../../assets/banks/trust.png'),
  uob: require('../../assets/banks/uob.png'),
  wise: require('../../assets/banks/wise.png'),
  youtrip: require('../../assets/banks/youtrip.png'),
};

/** A bank's logo, or the generic bank emoji for a bank not in the catalogue. */
export function BankLogo({ logo, size = 28 }: { logo: string | null | undefined; size?: number }) {
  const src = logo ? LOGOS[logo] : undefined;
  if (!src) {
    return (
      <View style={{ width: size, height: size }} className="items-center justify-center">
        <Text style={{ fontSize: size * 0.75, lineHeight: size }}>🏦</Text>
      </View>
    );
  }
  return (
    <Image
      source={src}
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size, borderRadius: size * 0.22, backgroundColor: colors.surface }}
      resizeMode="contain"
    />
  );
}

/**
 * Icon of a money account: its bank's logo for bank accounts, its platform's logo for investments,
 * otherwise its emoji (or its group's).
 */
export function AccountIcon({
  account,
  size = 28,
}: {
  account: { icon: string | null; grp: string | null; bank_logo?: string | null; brand?: string | null };
  size?: number;
}) {
  if (isBankGroup(account.grp)) return <BankLogo logo={account.bank_logo} size={size} />;
  if (account.brand && LOGOS[account.brand]) return <BankLogo logo={account.brand} size={size} />;
  return (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <Text style={{ fontSize: size * 0.75, lineHeight: size }}>{account.icon ?? groupInfo(account.grp).icon}</Text>
    </View>
  );
}
