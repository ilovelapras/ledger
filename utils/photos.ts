import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { attachmentFileName } from '../db/attachments';

export const PHOTOS_SUPPORTED = true;

/** Web only (photos.web.ts): files here are read straight from the receipts folder. */
export async function loadReceiptPhotos(): Promise<void> {}

function receiptsDir(): Directory {
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/** Full URI of a stored receipt (a file name, or the full URI older rows hold) in this install's receipts folder. */
export function receiptUri(stored: string): string {
  // A name that isn't a plain file name points at a file that doesn't exist, never outside the folder.
  return new File(receiptsDir(), attachmentFileName(stored) ?? 'missing-photo').uri;
}

/** Take or choose a photo and copy it into the app's documents so it survives cache clean-up. */
export async function pickReceiptPhoto(source: 'camera' | 'library'): Promise<string | null> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', `Allow ${source === 'camera' ? 'camera' : 'photo'} access in Settings to attach receipts.`);
    return null;
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.[0]) return null;
  try {
    const src = new File(result.assets[0].uri);
    // Extension of the picked file (letters and digits only, so the name stays a plain file name).
    const last = (result.assets[0].uri.split('/').pop() ?? '').split('?')[0];
    const ext = (last.includes('.') ? last.split('.').pop()!.replace(/[^A-Za-z0-9]/g, '').slice(0, 5) : '') || 'jpg';
    const dest = new File(receiptsDir(), `receipt-${Date.now()}.${ext}`);
    src.copySync(dest);
    return dest.uri;
  } catch (e) {
    Alert.alert('Could not save photo', e instanceof Error ? e.message : String(e));
    return null;
  }
}

export function deletePhotoFile(uri: string): void {
  if (!attachmentFileName(uri)) return;
  try {
    const f = new File(receiptUri(uri));
    if (f.exists) f.delete();
  } catch {
    // Missing files are fine.
  }
}
