import { File } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';

/** Text of a file from the document picker. It can sit outside the app sandbox; try each reader until one is allowed to open it. */
export async function readPickedText(uri: string): Promise<string> {
  const readers = [
    () => new File(uri).text(),
    () => readAsStringAsync(uri),
    async () => (await fetch(uri)).text(),
  ];
  let last: unknown;
  for (const read of readers) {
    try {
      return await read();
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
