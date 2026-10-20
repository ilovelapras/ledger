// Web build: receipt photos are not supported yet (no app file storage), so the entry form hides the photo buttons.

export const PHOTOS_SUPPORTED = false;

export const receiptUri = (stored: string): string => stored;

export async function pickReceiptPhoto(_source: 'camera' | 'library'): Promise<string | null> {
  return null;
}

export function deletePhotoFile(_uri: string): void {}
