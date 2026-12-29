import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { parseClaimsCSV } from '@/lib/csv-parser';
import type { Claim, PBMName } from '@/types';

const HEADER = 'Rx Number,NDC Number,Drug Name,Quantity,Fill Date,PBM,BIN,PCN,Group Number,Member ID,Patient State,Paid Amount,Acquisition Cost';

interface Row {
  rx?: number;
  filled?: string; // MM/dd/yyyy
  pbm?: PBMName;
  paid?: string;
  cost?: string;
}

export function makeClaims(rows: Row[]): Claim[] {
  const lines = rows.map(({ rx = 1000001, filled = '02/20/2026', pbm = 'Humana', paid = '8.00', cost = '20.00' }) =>
    `${rx},65862815490,"Aripiprazole 10mg",30,${filled},${pbm},610279,HUMPRA,HM1,AB1,KY,${paid},${cost}`);
  return parseClaimsCSV([HEADER, ...lines].join('\n'), 'pharmacy').claims;
}

/** The text on each page. pdf-lib writes text as hex strings inside compressed page streams. */
export async function readPDF(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    return streams
      .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
      .map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1'))
      .flatMap((s) => [...s.matchAll(/<([0-9A-Fa-f]*)> Tj/g)].map((m) => Buffer.from(m[1]!, 'hex').toString('latin1')))
      .join('\n');
  });
}
