import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { subDays } from 'date-fns';
import { toISO } from '../../domain/dates';
import { listCategories, mostUsedCategories, type CategoryType } from '../../db/categories';
import { useLedgerQuery } from '../../hooks/useLedger';
import { GridTile, SectionLabel } from '../ui';
import { colors } from '../ui/theme';
import { BottomSheet } from './BottomSheet';

/** How far back "most used" looks, and how many shortcuts it shows (two rows of three). */
const MOST_USED_DAYS = 90;
const MOST_USED = 6;

/**
 * Money Manager category grid: main categories; tapping one with subcategories opens them.
 * Above the grid, the categories used most in the last 90 days (once there are more categories than shortcuts).
 */
export function CategorySheet({
  visible,
  type,
  onClose,
  onPick,
  onEdit,
}: {
  visible: boolean;
  type: CategoryType;
  onClose: () => void;
  onPick: (id: number) => void;
  onEdit?: () => void;
}) {
  const groups = useLedgerQuery((db) => listCategories(db, type), [type]);
  const since = toISO(subDays(new Date(), MOST_USED_DAYS));
  const frequent = useLedgerQuery((db) => (visible ? mostUsedCategories(db, type, since, MOST_USED) : []), [type, since, visible]);
  const [openId, setOpenId] = useState<number | null>(null);
  const open = groups.find((g) => g.category.id === openId);
  const parentOf = (id: number | null) => groups.find((g) => g.category.id === id)?.category;
  const showFrequent = !open && frequent.length >= 2 && groups.length > MOST_USED;
  const pick = (id: number) => {
    setOpenId(null);
    onPick(id);
  };
  const close = () => {
    setOpenId(null);
    onClose();
  };
  const icon = (emoji: string | null | undefined) => emoji ?? '•';
  return (
    <BottomSheet
      visible={visible}
      title={open ? open.category.name : 'Category'}
      onClose={close}
      right={
        open ? (
          <Pressable onPress={() => setOpenId(null)} className="min-h-[44px] justify-center px-2" accessibilityRole="button">
            <Text className="text-sm font-medium text-brand-text">Back</Text>
          </Pressable>
        ) : onEdit ? (
          <Pressable onPress={onEdit} className="h-11 w-11 items-center justify-center" accessibilityRole="button" accessibilityLabel="Edit categories">
            <Ionicons name="create-outline" size={20} color={colors.ink} />
          </Pressable>
        ) : null
      }
    >
      <ScrollView>
        {showFrequent ? (
          <>
            <SectionLabel className="px-4 pb-1 pt-3">Most used</SectionLabel>
            <View className="flex-row flex-wrap border-t border-hairline">
              {frequent.map((c) => (
                <GridTile key={c.id} icon={icon(c.icon ?? parentOf(c.parent_id)?.icon)} label={c.name} sub={parentOf(c.parent_id)?.name} onPress={() => pick(c.id)} />
              ))}
            </View>
            <SectionLabel className="px-4 pb-1 pt-3">All</SectionLabel>
          </>
        ) : null}
        <View className="flex-row flex-wrap border-t border-hairline">
          {open ? (
            <>
              <GridTile icon={icon(open.category.icon)} label={`All ${open.category.name}`} onPress={() => pick(open.category.id)} />
              {open.subcategories.map((s) => (
                <GridTile key={s.id} icon={icon(s.icon)} label={s.name} onPress={() => pick(s.id)} />
              ))}
            </>
          ) : (
            groups.map((g) => (
              <GridTile
                key={g.category.id}
                icon={icon(g.category.icon)}
                label={g.category.name}
                more={g.subcategories.length > 0}
                onPress={() => (g.subcategories.length ? setOpenId(g.category.id) : pick(g.category.id))}
              />
            ))
          )}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
