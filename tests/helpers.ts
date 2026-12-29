import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPrices, type PriceFile } from '@/lib/prices';
import { SAMPLE_PHARMACY, sampleClaims, sampleWorkspace } from '@/lib/sample';
import type { Claim, Pharmacy } from '@/lib/types';

export const CSV = readFileSync('public/sample-data/claims.csv', 'utf8');
export const PRICES = readPrices(JSON.parse(readFileSync('public/sample-data/prices.json', 'utf8')) as PriceFile);
export const PHARMACY: Pharmacy = SAMPLE_PHARMACY;

export const sample = () => sampleWorkspace(sampleClaims(CSV));

export function claim(change: Partial<Claim> = {}): Claim {
  return {
    id: change.rx ?? '1000001', rx: '1000001', ndc: '00093720198', drug: 'Test drug 10 mg tablet', quantity: 30,
    filled: '2026-02-20', plan: 'CVS Caremark', bin: '004336', pcn: 'ADV', paid: 5, cost: 12.5, ...change,
  };
}

/** The text of a PDF, page by page. */
export async function pdfPages(bytes: Uint8Array): Promise<string[]> {
  const pdf = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  return Promise.all(Array.from({ length: pdf.numPages }, async (_, i) => {
    const { items } = await (await pdf.getPage(i + 1)).getTextContent();
    return items.map((item) => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' ');
  }));
}
