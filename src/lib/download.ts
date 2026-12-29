import type { DocumentFile } from '@/lib/documents';

function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadFile(file: DocumentFile): void {
  save(new Blob([file.bytes], { type: file.type }), file.name);
}

/** One zip. Two appeals to the same plan on one day would share a name, so later ones get a number. */
export async function downloadAll(files: DocumentFile[], name: string): Promise<void> {
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    let unique = file.name;
    for (let n = 2; unique in entries; n++) unique = file.name.replace(/(\.\w+)$/, `-${n}$1`);
    entries[unique] = file.bytes;
  }
  save(new Blob([zipSync(entries).slice()], { type: 'application/zip' }), name);
}
