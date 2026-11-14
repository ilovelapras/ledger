import React from 'react';
import { Image, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PHOTOS_SUPPORTED, receiptUri } from '../../services/photos';
import { colors } from '../ui/theme';

/**
 * Camera and library buttons, then the receipt photos: those already saved with the entry and those picked for it
 * since. Tap one to view it, × to remove it. Nothing where photos aren't supported.
 */
export function PhotoStrip({
  saved,
  picked,
  onAdd,
  onOpen,
  onRemoveSaved,
  onRemovePicked,
}: {
  saved: { id: number; uri: string }[];
  picked: string[];
  onAdd: (source: 'camera' | 'library') => void;
  onOpen?: (uri: string) => void;
  onRemoveSaved: (id: number) => void;
  onRemovePicked: (uri: string) => void;
}) {
  if (!PHOTOS_SUPPORTED) return null;
  return (
    <View className="mt-2 flex-row flex-wrap items-center gap-3">
      <Pressable onPress={() => onAdd('camera')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Take photo">
        <Ionicons name="camera-outline" size={24} color={colors.muted} />
      </Pressable>
      <Pressable onPress={() => onAdd('library')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Choose photo">
        <Ionicons name="image-outline" size={24} color={colors.muted} />
      </Pressable>
      {saved.map((p) => (
        <Photo key={p.id} uri={receiptUri(p.uri)} onOpen={onOpen} onRemove={() => onRemoveSaved(p.id)} />
      ))}
      {picked.map((uri) => (
        <Photo key={uri} uri={receiptUri(uri)} onOpen={onOpen} onRemove={() => onRemovePicked(uri)} />
      ))}
    </View>
  );
}

/** A receipt photo: tap to view it, × to remove it. */
function Photo({ uri, onOpen, onRemove }: { uri: string; onOpen?: (uri: string) => void; onRemove: () => void }) {
  return (
    <View>
      <Pressable onPress={() => onOpen?.(uri)} accessibilityRole="imagebutton" accessibilityLabel="Receipt photo">
        <Image source={{ uri }} style={{ width: 48, height: 48, borderRadius: 6 }} />
      </Pressable>
      <Pressable
        onPress={onRemove}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Remove photo"
        className="absolute -right-2 -top-2 h-6 w-6 items-center justify-center rounded-full bg-ink"
      >
        <Ionicons name="close" size={14} color={colors.onBrand} />
      </Pressable>
    </View>
  );
}
