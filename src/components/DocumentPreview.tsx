'use client';

import { useEffect, useRef, useState } from 'react';
import { OPTUM_COLUMNS, optumRows, type DocumentFile } from '@/lib/documents';
import type { Claim, Pharmacy } from '@/lib/types';
import { formatDay, toDay } from '@/lib/dates';

/** Shows the real pages of a PDF, drawn from the same bytes the user downloads. */
export function PdfPreview({ file }: { file: DocumentFile }) {
  const pages = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const holder = pages.current;
    let current = true;
    async function draw() {
      const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
      GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
      const pdf = await getDocument({ data: file.bytes.slice(), useSystemFonts: true }).promise; // a copy, because the reader empties what it is given
      const drawn: HTMLCanvasElement[] = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.className = 'block w-full bg-white shadow-[0_1px_3px_rgb(17_17_19/0.12)]';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Page ${number} of ${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        drawn.push(canvas);
      }
      if (file.cover) drawn.push(drawn.shift()!); // the letter is what people want to read, so the fax cover goes last
      if (current) holder?.replaceChildren(...drawn);
    }
    draw().catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [file]);

  return (
    <>
      {failed && <p role="alert">The preview could not be drawn. The download still works.</p>}
      <div ref={pages} className="min-h-96 space-y-3 sm:space-y-6" />
    </>
  );
}

const SHOWN = [4, 5, 6, 14, 10, 13, 8, 9]; // the filled columns, in reading order

/** The rows that go into OptumRx's spreadsheet. */
export function SheetPreview({ claims, pharmacy, sample }: { claims: Claim[]; pharmacy: Pharmacy; sample: boolean }) {
  return (
    <div className="overflow-x-auto bg-white shadow-[0_1px_3px_rgb(17_17_19/0.12)]" tabIndex={0} role="region" aria-label="Spreadsheet rows">
      <table className="w-full text-left text-sm whitespace-nowrap">
        <thead className="bg-hover">
          <tr>{SHOWN.map((i) => <th key={i} scope="col" className="min-w-36 px-3 py-2 align-bottom font-medium whitespace-normal">{OPTUM_COLUMNS[i]}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {optumRows(claims, pharmacy, sample).map((row, r) => (
            <tr key={claims[r]!.id}>
              {SHOWN.map((i) => {
                const value = row[i] ?? null;
                return (
                  <td key={i} className={`px-3 py-2 ${typeof value === 'number' ? 'text-right' : ''}`}>
                    {value instanceof Date ? formatDay(toDay(new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())), 'MM/dd/yyyy')
                      : typeof value === 'number' ? `$${value.toFixed(i === 10 ? 4 : 2)}` : value}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
