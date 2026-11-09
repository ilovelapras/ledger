// Web build: phones and tablets get the system share sheet (Save to Files, Google Drive, AirDrop, Mail…) like the
// installed app; computers, and anywhere sharing a file isn't allowed, download it instead.

const TYPES = { csv: 'text/csv', json: 'application/json' } as const;

/** Shared or downloaded files leave no copy inside the app. */
export function clearExports(): void {}

function download(fileName: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function shareTextFile(fileName: string, content: string, kind: keyof typeof TYPES): Promise<void> {
  const type = TYPES[kind];
  const touch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  if (touch && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([content], fileName, { type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fileName });
        return;
      } catch (e) {
        // Closed the share sheet: nothing to do. Anything else (e.g. the browser refused): download instead.
        if ((e as { name?: unknown } | null)?.name === 'AbortError') return;
      }
    }
  }
  download(fileName, content, type);
}
