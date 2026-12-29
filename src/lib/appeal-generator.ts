// =============================================================================
// Appeal documents
//   Humana: PDF fax cover sheet and letter
//   OptumRx: Excel rows in the column order of OptumRx's own form
//   Prime Therapeutics, CVS Caremark, Express Scripts: PDF letter
// Facts the claims do not contain (invoices, wholesaler) are left for the
// pharmacy to add. Nothing is made up to fill a field.
// =============================================================================

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import ExcelJS from 'exceljs';
import type { Claim, PBMName, Pharmacy } from '@/types';
import { formatDay } from '@/lib/dates';
import { getStateLaw, getSubmissionRequirements } from '@/lib/pbm-rules';

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 60;
const LINE = 16;
const SIGN_OFF_HEIGHT = LINE * 10;

const BLACK = rgb(0, 0, 0);
const GRAY = rgb(0.35, 0.35, 0.35);
const RED = rgb(0.8, 0, 0);
const RULE_GRAY = rgb(0.7, 0.7, 0.7);

const FOOTER = 'Demo document from RxRecoup for a made-up pharmacy. Not for submission.';

function money(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function sum(claims: Claim[], field: 'mac_reimbursement' | 'acquisition_cost' | 'underwater_amount'): number {
  return Math.round(claims.reduce((total, c) => total + c[field], 0) * 100) / 100;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// --- PDF letter ---

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

interface TextStyle {
  size?: number;
  font?: PDFFont;
  color?: ReturnType<typeof rgb>;
}

/** The built-in PDF fonts only cover basic Latin, so anything else becomes a question mark. */
function printable(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, '?');
}

function fit(text: string, font: PDFFont, size: number, width: number): string {
  let result = printable(text);
  if (font.widthOfTextAtSize(result, size) <= width) return result;
  while (font.widthOfTextAtSize(`${result}..`, size) > width) result = result.slice(0, -1);
  return `${result}..`;
}

interface Column {
  label: string;
  left?: number; // offset from the margin, for text
  right?: number; // offset from the margin, for right-aligned numbers
  width: number;
  value: (claim: Claim) => string;
  color?: ReturnType<typeof rgb>;
}

const COLUMNS: Column[] = [
  { label: 'Rx No.', left: 0, width: 45, value: (c) => c.rx_number },
  { label: 'NDC', left: 48, width: 58, value: (c) => c.ndc },
  { label: 'Drug', left: 110, width: 122, value: (c) => c.drug_name },
  { label: 'Qty', right: 256, width: 24, value: (c) => String(c.quantity) },
  { label: 'Fill date', left: 270, width: 48, value: (c) => formatDay(c.fill_date, 'MM/dd/yyyy') },
  { label: 'Paid', right: 374, width: 50, value: (c) => money(c.mac_reimbursement) },
  { label: 'Our cost', right: 433, width: 50, value: (c) => money(c.acquisition_cost) },
  { label: 'Underpaid', right: 492, width: 50, value: (c) => money(c.underwater_amount), color: RED },
];

class Letter {
  private page!: PDFPage;
  private y = 0;

  constructor(private doc: PDFDocument, private fonts: Fonts) {
    this.newPage();
  }

  private newPage(): void {
    this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.y = PAGE_HEIGHT - MARGIN;
  }

  line(text = '', { size = 10, font = this.fonts.regular, color = BLACK }: TextStyle = {}): void {
    if (text) this.page.drawText(fit(text, font, size, PAGE_WIDTH - 2 * MARGIN), { x: MARGIN, y: this.y, size, font, color });
    this.y -= LINE;
  }

  private rule(): void {
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: PAGE_WIDTH - MARGIN, y: this.y }, thickness: 0.5, color: RULE_GRAY });
  }

  private cell(column: Column, text: string, font: PDFFont, color: ReturnType<typeof rgb>): void {
    const size = 8;
    const shown = fit(text, font, size, column.width);
    const x = MARGIN + (column.right === undefined ? column.left ?? 0 : column.right - font.widthOfTextAtSize(shown, size));
    this.page.drawText(shown, { x, y: this.y, size, font, color });
  }

  private tableHeader(): void {
    for (const column of COLUMNS) this.cell(column, column.label, this.fonts.bold, GRAY);
    this.y -= 5;
    this.rule();
    this.y -= LINE - 3;
  }

  table(claims: Claim[]): void {
    this.tableHeader();
    for (const claim of claims) {
      if (this.y < MARGIN + LINE) {
        this.newPage();
        this.tableHeader();
      }
      for (const column of COLUMNS) this.cell(column, column.value(claim), this.fonts.regular, column.color ?? BLACK);
      this.y -= LINE;
    }

    // Keep the total and the sign-off together
    if (this.y < MARGIN + SIGN_OFF_HEIGHT) this.newPage();
    this.y += 6;
    this.rule();
    this.y -= LINE - 3;
    const [paid, cost, underpaid] = COLUMNS.slice(-3) as [Column, Column, Column];
    this.page.drawText('TOTAL', { x: MARGIN, y: this.y, size: 8, font: this.fonts.bold, color: BLACK });
    this.cell(paid, money(sum(claims, 'mac_reimbursement')), this.fonts.bold, BLACK);
    this.cell(cost, money(sum(claims, 'acquisition_cost')), this.fonts.bold, BLACK);
    this.cell(underpaid, money(sum(claims, 'underwater_amount')), this.fonts.bold, RED);
    this.y -= LINE * 2;
  }
}

function writeLetter(doc: PDFDocument, fonts: Fonts, claims: Claim[], pharmacy: Pharmacy, pbmName: PBMName, addressee: string, asOf: string): void {
  const rule = getSubmissionRequirements(pbmName, pharmacy.state);
  const law = getStateLaw(pharmacy.state);
  const { phone, fax, email, address } = pharmacy.contact_info;
  const small = { size: 9, color: GRAY };
  const letter = new Letter(doc, fonts);
  const channel = { fax: 'Fax', email: 'Email', portal: 'Portal' }[rule.submission_method];
  const binPcn = [...new Set(claims.map((c) => `${c.bin} / ${c.pcn}`))].join(', ');

  letter.line(pharmacy.name, { size: 14, font: fonts.bold });
  letter.line(`NPI ${pharmacy.npi} | NCPDP ${pharmacy.ncpdp} | ${address}`, small);
  letter.line(`Phone ${phone} | Fax ${fax} | ${email}`, small);
  letter.line();
  letter.line(formatDay(asOf, 'MMMM d, yyyy'));
  letter.line();
  letter.line(addressee);
  letter.line(`${channel}: ${rule.submission_target}`);
  letter.line();
  letter.line('RE: Maximum Allowable Cost (MAC) appeal', { size: 11, font: fonts.bold });
  letter.line(`BIN / PCN: ${binPcn}`);
  letter.line();
  letter.line(`We are appealing the reimbursement on the ${plural(claims.length, 'claim')} below. Each was paid at less`);
  letter.line(`than the drug cost us. The total underpaid is ${money(sum(claims, 'underwater_amount'))}.`);
  letter.line();
  letter.line('Please review the MAC price for each drug and adjust these claims.');
  if (law) letter.line(`This appeal is filed under ${law.citation}.`);
  letter.line();
  letter.table(claims);
  letter.line('Attachments: wholesale invoices for these fills (to be added by the pharmacy).');
  letter.line();
  letter.line('Sincerely,');
  letter.line();
  letter.line(pharmacy.name, { font: fonts.bold });
}

function addFaxCover(doc: PDFDocument, fonts: Fonts, claims: Claim[], pharmacy: Pharmacy, asOf: string): void {
  const page = doc.insertPage(0, [PAGE_WIDTH, PAGE_HEIGHT]);
  const rule = getSubmissionRequirements('Humana', pharmacy.state);
  let y = PAGE_HEIGHT - MARGIN;

  page.drawText('FAX COVER SHEET', { x: MARGIN, y, size: 20, font: fonts.bold });
  y -= 40;

  const field = (label: string, value: string, gap = LINE) => {
    page.drawText(label, { x: MARGIN, y, size: 12, font: fonts.bold });
    page.drawText(printable(value), { x: MARGIN + 60, y, size: 12, font: fonts.regular });
    y -= gap;
  };
  field('TO:', 'Humana Pharmacy Pricing Review');
  field('FAX:', rule.submission_target, LINE * 2);
  field('FROM:', pharmacy.name);
  field('NPI:', pharmacy.npi);
  field('NCPDP:', pharmacy.ncpdp);
  field('FAX:', pharmacy.contact_info.fax);
  field('PHONE:', pharmacy.contact_info.phone, LINE * 2);
  field('DATE:', formatDay(asOf, 'MM/dd/yyyy'));
  field('PAGES:', `${doc.getPageCount()} including cover, plus invoices`);
  field('RE:', `MAC appeal, ${plural(claims.length, 'claim')}`, LINE * 2);

  page.drawText('TOTAL UNDERPAID:', { x: MARGIN, y, size: 12, font: fonts.bold });
  page.drawText(money(sum(claims, 'underwater_amount')), { x: MARGIN + 130, y, size: 14, font: fonts.bold });

  page.drawText('CONFIDENTIAL: This fax contains pharmacy claim information intended solely for the recipient.', {
    x: MARGIN, y: MARGIN + 20, size: 8, font: fonts.regular, color: GRAY,
  });
}

async function generateLetterPDF(claims: Claim[], pharmacy: Pharmacy, pbmName: Exclude<PBMName, 'OptumRx'>, asOf: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  const addressee = {
    'Humana': 'Humana Pharmacy Pricing Review',
    'Prime Therapeutics': 'Prime Therapeutics, MAC Appeals',
    'CVS Caremark': 'CVS Caremark, MAC paid claim appeals',
    'Express Scripts': 'Express Scripts, MAC Department',
  }[pbmName];

  writeLetter(doc, fonts, claims, pharmacy, pbmName, addressee, asOf);
  if (pbmName === 'Humana') addFaxCover(doc, fonts, claims, pharmacy, asOf);

  const pages = doc.getPages();
  pages.forEach((page, i) => {
    page.drawText(`${FOOTER} Page ${i + 1} of ${pages.length}.`, { x: MARGIN, y: 32, size: 7, font: fonts.regular, color: GRAY });
  });
  return doc.save();
}

// --- OptumRx Excel ---

// Field names, order and first data row follow OptumRx's MAC Reimbursement Review Form, revised March 25, 2026.
const OPTUM_FIELDS = [
  'BIN', 'PCN', 'Carrier ID', 'NCPDP', 'RX Number', 'Filled Date', 'NDC 11', 'Compound Y/N', 'Reason for Review',
  'Notes', 'Provider per unit drug acquisition cost 1', 'Provider per unit drug acquisition cost 2',
  'Net Purchase Price of Drug', 'Total Reimbursement', 'Drug Name', 'Drug Strength', 'Attestation (Louisiana)', 'Internal use only',
];
const OPTUM_FIELD_ROW = 9;
const OPTUM_FIRST_DATA_ROW = 13;

/** Excel stores dates without a time zone; UTC midnight keeps the calendar day. */
function excelDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

async function generateOptumRxAppeal(claims: Claim[], pharmacy: Pharmacy): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'RxRecoup';

  const form = workbook.addWorksheet('OptumRx Appeals Template');
  form.getCell('A1').value = 'MAC appeal rows for OptumRx';
  form.getCell('A1').font = { bold: true, size: 14 };
  form.getCell('A2').value = 'Columns A to R match the OptumRx form revised March 25, 2026. OptumRx only accepts its own file, so paste row 13 and below into it.';
  form.getCell('A3').value = FOOTER;

  const fields = form.getRow(OPTUM_FIELD_ROW);
  fields.values = OPTUM_FIELDS;
  fields.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  fields.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  fields.height = 48;
  for (let i = 1; i <= OPTUM_FIELDS.length; i++) {
    fields.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF003087' } };
    form.getColumn(i).width = 15;
  }
  form.getColumn(9).width = 24;
  form.getColumn(10).width = 30;
  form.getColumn(15).width = 28;

  claims.forEach((claim, i) => {
    const row = form.getRow(OPTUM_FIRST_DATA_ROW + i);
    row.values = [
      claim.bin.padStart(6, '0'),
      claim.pcn,
      null,
      pharmacy.ncpdp,
      claim.rx_number.padStart(12, '0'),
      excelDate(claim.fill_date),
      claim.ndc,
      null,
      'MAC Unit is below cost',
      pharmacy.state === 'TN' ? 'ADD WHOLESALER NAME (required in TN)' : null,
      Math.round((claim.acquisition_cost / claim.quantity) * 10000) / 10000,
      null,
      null,
      claim.mac_reimbursement,
      claim.drug_name,
    ];
    row.getCell(6).numFmt = 'mm/dd/yyyy';
    row.getCell(11).numFmt = '$#,##0.0000';
    row.getCell(14).numFmt = '$#,##0.00';
  });
  form.views = [{ state: 'frozen', ySplit: OPTUM_FIELD_ROW }];

  // OptumRx's form has no total, so the pharmacy gets one on a second sheet
  const totals = workbook.addWorksheet('Totals');
  totals.columns = [
    { header: 'Rx Number', key: 'rx', width: 14 },
    { header: 'Drug', key: 'drug', width: 30 },
    { header: 'Quantity', key: 'quantity', width: 10 },
    { header: 'Fill Date', key: 'fill', width: 13, style: { numFmt: 'mm/dd/yyyy' } },
    { header: 'Paid', key: 'paid', width: 13, style: { numFmt: '$#,##0.00' } },
    { header: 'Our Cost', key: 'cost', width: 13, style: { numFmt: '$#,##0.00' } },
    { header: 'Underpaid', key: 'underpaid', width: 13, style: { numFmt: '$#,##0.00' } },
  ];
  totals.getRow(1).font = { bold: true };
  for (const c of claims) {
    totals.addRow({
      rx: c.rx_number, drug: c.drug_name, quantity: c.quantity, fill: excelDate(c.fill_date),
      paid: c.mac_reimbursement, cost: c.acquisition_cost, underpaid: c.underwater_amount,
    });
  }
  const last = claims.length + 1;
  const total = (column: string, result: number) => ({ formula: `SUM(${column}2:${column}${last})`, result });
  totals.addRow({
    rx: 'TOTAL',
    paid: total('E', sum(claims, 'mac_reimbursement')),
    cost: total('F', sum(claims, 'acquisition_cost')),
    underpaid: total('G', sum(claims, 'underwater_amount')),
  }).font = { bold: true };

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

// --- Entry point ---

export async function generateAppealDocument(
  claims: Claim[],
  pharmacy: Pharmacy,
  pbmName: PBMName,
  asOf: string
): Promise<{ bytes: Uint8Array; filename: string; contentType: string }> {
  if (claims.length === 0) throw new Error('No claims provided for appeal generation');
  const name = `rxrecoup-${pbmName.toLowerCase().replace(/\s+/g, '-')}-appeal-${asOf}`;

  if (pbmName === 'OptumRx') {
    return {
      bytes: await generateOptumRxAppeal(claims, pharmacy),
      filename: `${name}.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }
  return { bytes: await generateLetterPDF(claims, pharmacy, pbmName, asOf), filename: `${name}.pdf`, contentType: 'application/pdf' };
}
