import { Alert } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const TYPES = {
  csv: { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' },
  json: { mimeType: 'application/json', UTI: 'public.json' },
} as const;

/** Shared files (backups hold all the books) wait here only until the next export or launch. */
const exportsDir = () => new Directory(Paths.cache, 'exports');

/** Delete earlier backup / CSV files. Not done right after sharing: the app they went to (e.g. Drive on Android)
 *  may still be reading the file. */
export function clearExports(): void {
  try {
    const dir = exportsDir();
    if (dir.exists) dir.delete();
    // Versions before 2026-11-07 wrote straight into the cache folder.
    for (const f of new Directory(Paths.cache).list()) {
      if (f instanceof File && /^ledger-.*\.(json|csv)$/.test(f.name)) f.delete();
    }
  } catch {
    // Nothing to clean up, or a file still in use: tried again next time.
  }
}

/** Write text to a temporary file and open the share sheet (Save to Files, Drive, Mail, AirDrop…). */
export async function shareTextFile(fileName: string, content: string, kind: keyof typeof TYPES): Promise<void> {
  try {
    clearExports();
    const dir = exportsDir();
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, fileName);
    file.create();
    // Async since SDK 58: without the await, sharing could start on a half-written file.
    await file.write(content);
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert('Sharing unavailable', `Saved to ${file.uri}`);
      return;
    }
    await Sharing.shareAsync(file.uri, { ...TYPES[kind], dialogTitle: fileName });
  } catch (e) {
    Alert.alert('Export failed', e instanceof Error ? e.message : String(e));
  }
}
