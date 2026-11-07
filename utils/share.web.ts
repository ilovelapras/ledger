// Web build: there is no share sheet, so the file is downloaded instead.

const TYPES = { csv: 'text/csv', json: 'application/json' } as const;

/** Downloads leave no copy inside the app. */
export function clearExports(): void {}

export async function shareTextFile(fileName: string, content: string, kind: keyof typeof TYPES): Promise<void> {
  const url = URL.createObjectURL(new Blob([content], { type: TYPES[kind] }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
