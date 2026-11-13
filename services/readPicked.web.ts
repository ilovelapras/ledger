/** Web build: the document picker returns a blob: URL. */
export async function readPickedText(uri: string): Promise<string> {
  return (await fetch(uri)).text();
}
