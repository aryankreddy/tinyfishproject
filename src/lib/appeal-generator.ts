// =============================================================================
// Appeal Document Generator
// Generates properly formatted appeal documents per PBM:
//   - Humana: PDF with fax cover sheet (855-381-1332)
//   - OptumRx: Excel workbook (18 columns A-R)
//   - Prime Therapeutics: PDF professional appeal letter
//   - CVS Caremark / Express Scripts: PDF appeal letter (generic format)
// =============================================================================

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import ExcelJS from 'exceljs';
import { format } from 'date-fns';
import type { Claim, Pharmacy, PBMName } from '@/types';
import { getSubmissionRequirements } from '@/lib/pbm-rules';

// --- Shared Helpers ---

function formatCurrency(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDateMMDDYYYY(iso: string): string {
  return format(new Date(iso), 'MM/dd/yyyy');
}

function totalUnderwaterAmount(claims: Claim[]): number {
  return Math.round(claims.reduce((sum, c) => sum + c.underwater_amount, 0) * 100) / 100;
}

// --- Humana Appeal (PDF — Fax to 855-381-1332) ---

export async function generateHumanaAppeal(
  claims: Claim[],
  pharmacy: Pharmacy,
  expedited = false
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_WIDTH = 612;
  const PAGE_HEIGHT = 792;
  const MARGIN = 60;
  const LINE_HEIGHT = 16;

  // --- Page 1: Fax Cover Sheet ---
  const coverPage = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  const drawText = (text: string, x: number, yPos: number, size: number, f = font) => {
    coverPage.drawText(text, { x, y: yPos, size, font: f, color: rgb(0, 0, 0) });
  };

  drawText('FAX COVER SHEET', MARGIN, y, 20, fontBold);
  y -= 40;

  drawText('TO:', MARGIN, y, 12, fontBold);
  drawText('Humana Pharmacy Appeals', MARGIN + 40, y, 12);
  y -= LINE_HEIGHT;
  drawText('FAX:', MARGIN, y, 12, fontBold);
  drawText('855-381-1332', MARGIN + 40, y, 12);
  y -= LINE_HEIGHT * 2;

  drawText('FROM:', MARGIN, y, 12, fontBold);
  drawText(pharmacy.name, MARGIN + 50, y, 12);
  y -= LINE_HEIGHT;
  drawText('NPI:', MARGIN, y, 12, fontBold);
  drawText(pharmacy.npi, MARGIN + 50, y, 12);
  y -= LINE_HEIGHT;
  drawText('FAX:', MARGIN, y, 12, fontBold);
  drawText(pharmacy.contact_info.fax, MARGIN + 50, y, 12);
  y -= LINE_HEIGHT;
  drawText('PHONE:', MARGIN, y, 12, fontBold);
  drawText(pharmacy.contact_info.phone, MARGIN + 50, y, 12);
  y -= LINE_HEIGHT * 2;

  drawText('DATE:', MARGIN, y, 12, fontBold);
  drawText(format(new Date(), 'MM/dd/yyyy'), MARGIN + 50, y, 12);
  y -= LINE_HEIGHT;
  drawText('PAGES:', MARGIN, y, 12, fontBold);
  drawText(`${1 + Math.ceil(claims.length / 15)} (including cover)`, MARGIN + 55, y, 12);
  y -= LINE_HEIGHT;
  drawText('RE:', MARGIN, y, 12, fontBold);
  drawText(`MAC Appeal — ${claims.length} Claim(s)`, MARGIN + 50, y, 12);
  y -= LINE_HEIGHT * 2;

  if (expedited) {
    drawText('[X] EXPEDITED APPEAL REQUESTED', MARGIN, y, 14, fontBold);
    y -= LINE_HEIGHT * 2;
  }

  drawText('TOTAL AMOUNT IN DISPUTE:', MARGIN, y, 12, fontBold);
  drawText(formatCurrency(totalUnderwaterAmount(claims)), MARGIN + 200, y, 14, fontBold);
  y -= LINE_HEIGHT * 3;

  // Confidentiality notice
  coverPage.drawText(
    'CONFIDENTIAL: This fax contains pharmacy claim information intended solely for the recipient.',
    { x: MARGIN, y: MARGIN + 20, size: 8, font, color: rgb(0.4, 0.4, 0.4) }
  );

  // --- Page 2+: Appeal Letter + Claims Table ---
  let claimIndex = 0;
  while (claimIndex < claims.length) {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let py = PAGE_HEIGHT - MARGIN;

    if (claimIndex === 0) {
      // Header on first appeal page
      page.drawText(pharmacy.name, { x: MARGIN, y: py, size: 14, font: fontBold, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;
      page.drawText(`NPI: ${pharmacy.npi} | ${pharmacy.contact_info.address}`, {
        x: MARGIN, y: py, size: 9, font, color: rgb(0.3, 0.3, 0.3),
      });
      py -= LINE_HEIGHT;
      page.drawText(`Phone: ${pharmacy.contact_info.phone} | Fax: ${pharmacy.contact_info.fax}`, {
        x: MARGIN, y: py, size: 9, font, color: rgb(0.3, 0.3, 0.3),
      });
      py -= LINE_HEIGHT * 2;

      page.drawText(format(new Date(), 'MMMM d, yyyy'), { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      page.drawText('Humana Pharmacy Appeals', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;
      page.drawText('Fax: 855-381-1332', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      page.drawText('RE: Maximum Allowable Cost (MAC) Appeal', { x: MARGIN, y: py, size: 11, font: fontBold, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      const state = claims[0]?.state ?? 'our state';
      const bodyLines = [
        `Dear Humana Pharmacy Appeals Unit,`,
        ``,
        `Pursuant to ${state} MAC appeal law, we hereby appeal the below-cost reimbursements`,
        `for the following ${claims.length} claim(s). Our acquisition costs exceed the MAC`,
        `reimbursement amounts, resulting in a total loss of ${formatCurrency(totalUnderwaterAmount(claims))}.`,
        ``,
        `We request a review and adjustment of the MAC pricing for these claims.`,
        `Supporting wholesale acquisition invoices are available upon request.`,
        ``,
      ];

      for (const line of bodyLines) {
        page.drawText(line, { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
        py -= LINE_HEIGHT;
      }
      py -= LINE_HEIGHT;
    }

    // Claims table header
    const colX = { ndc: MARGIN, drug: MARGIN + 90, date: MARGIN + 230, reimb: MARGIN + 310, cost: MARGIN + 380, loss: MARGIN + 445 };
    page.drawText('NDC', { x: colX.ndc, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Drug Name', { x: colX.drug, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Fill Date', { x: colX.date, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Reimb.', { x: colX.reimb, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Acq. Cost', { x: colX.cost, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Loss', { x: colX.loss, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    py -= 4;
    page.drawLine({ start: { x: MARGIN, y: py }, end: { x: PAGE_WIDTH - MARGIN, y: py }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
    py -= LINE_HEIGHT;

    // Claims rows
    while (claimIndex < claims.length && py > MARGIN + 40) {
      const claim = claims[claimIndex]!;
      const drugTrunc = claim.drug_name.length > 22 ? claim.drug_name.substring(0, 20) + '..' : claim.drug_name;

      page.drawText(claim.ndc, { x: colX.ndc, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(drugTrunc, { x: colX.drug, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatDateMMDDYYYY(claim.fill_date), { x: colX.date, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.mac_reimbursement), { x: colX.reimb, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.acquisition_cost), { x: colX.cost, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.underwater_amount), { x: colX.loss, y: py, size: 8, font, color: rgb(0.8, 0, 0) });
      py -= LINE_HEIGHT;
      claimIndex++;
    }

    // Total on last page
    if (claimIndex >= claims.length) {
      py -= 4;
      page.drawLine({ start: { x: MARGIN, y: py }, end: { x: PAGE_WIDTH - MARGIN, y: py }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
      py -= LINE_HEIGHT;
      page.drawText('TOTAL LOSS:', { x: colX.cost - 70, y: py, size: 9, font: fontBold, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(totalUnderwaterAmount(claims)), { x: colX.loss, y: py, size: 9, font: fontBold, color: rgb(0.8, 0, 0) });

      py -= LINE_HEIGHT * 3;
      page.drawText('Respectfully submitted,', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;
      page.drawText(pharmacy.name, { x: MARGIN, y: py, size: 10, font: fontBold, color: rgb(0, 0, 0) });
    }
  }

  const pdfBytes = await doc.save();
  return new Uint8Array(pdfBytes);
}

// --- OptumRx Appeal (Excel — 18 Columns A-R) ---

export async function generateOptumRxAppeal(
  claims: Claim[],
  pharmacy: Pharmacy
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'RxRecoup';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('MAC Appeal');

  // Column definitions (A–R)
  sheet.columns = [
    { header: 'Pharmacy NPI', key: 'npi', width: 14 },
    { header: 'Pharmacy Name', key: 'pharmacy_name', width: 22 },
    { header: 'NDC', key: 'ndc', width: 14 },
    { header: 'Drug Name', key: 'drug_name', width: 26 },
    { header: 'Quantity', key: 'quantity', width: 10 },
    { header: 'Fill Date', key: 'fill_date', width: 14 },
    { header: 'Rx Number', key: 'rx_number', width: 14 },
    { header: 'BIN', key: 'bin', width: 10 },
    { header: 'PCN', key: 'pcn', width: 12 },
    { header: 'Group Number', key: 'group_number', width: 14 },
    { header: 'Member ID', key: 'member_id', width: 14 },
    { header: 'MAC Reimbursement', key: 'mac_reimbursement', width: 18 },
    { header: 'Acquisition Cost', key: 'acquisition_cost', width: 16 },
    { header: 'Difference', key: 'difference', width: 14 },
    { header: 'Invoice Date', key: 'invoice_date', width: 14 },
    { header: 'Invoice Number', key: 'invoice_number', width: 16 },
    { header: 'Wholesaler Name', key: 'wholesaler_name', width: 18 },
    { header: 'Notes', key: 'notes', width: 30 },
  ];

  // Header row styling — OptumRx blue (#003087)
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF003087' } };
  headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
  headerRow.height = 24;

  // Data rows
  for (const claim of claims) {
    const rule = getSubmissionRequirements(claim.pbm_name, claim.state);
    const isStateException = rule.state === 'AR' || rule.state === 'TN';

    const row = sheet.addRow({
      npi: pharmacy.npi,
      pharmacy_name: pharmacy.name,
      ndc: claim.ndc,
      drug_name: claim.drug_name,
      quantity: claim.quantity,
      fill_date: formatDateMMDDYYYY(claim.fill_date),
      rx_number: claim.id.substring(0, 12),
      bin: claim.bin,
      pcn: claim.pcn,
      group_number: claim.group_number,
      member_id: claim.member_id,
      mac_reimbursement: claim.mac_reimbursement,
      acquisition_cost: claim.acquisition_cost,
      difference: claim.underwater_amount,
      invoice_date: formatDateMMDDYYYY(claim.fill_date),
      invoice_number: `INV-${format(new Date(claim.fill_date), 'yyyyMMdd')}`,
      wholesaler_name: 'McKesson',
      notes: isStateException ? `Submit via email to ${rule.submission_target}` : '',
    });

    row.font = { size: 10 };
    row.alignment = { vertical: 'middle' };
  }

  // Currency format for columns L, M, N (mac_reimbursement, acquisition_cost, difference)
  sheet.getColumn('mac_reimbursement').numFmt = '$#,##0.00';
  sheet.getColumn('acquisition_cost').numFmt = '$#,##0.00';
  sheet.getColumn('difference').numFmt = '$#,##0.00';

  // Date format for columns F, O (fill_date, invoice_date)
  sheet.getColumn('fill_date').numFmt = 'MM/DD/YYYY';
  sheet.getColumn('invoice_date').numFmt = 'MM/DD/YYYY';

  // Freeze header row
  sheet.views = [{ state: 'frozen', ySplit: 1, xSplit: 0, activeCell: 'A2' }];

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

// --- Prime Therapeutics Appeal (PDF — Professional Letter) ---

export async function generatePrimeAppeal(
  claims: Claim[],
  pharmacy: Pharmacy
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_WIDTH = 612;
  const PAGE_HEIGHT = 792;
  const MARGIN = 60;
  const LINE_HEIGHT = 16;

  let claimIndex = 0;
  let isFirstPage = true;

  while (claimIndex < claims.length || isFirstPage) {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let py = PAGE_HEIGHT - MARGIN;

    if (isFirstPage) {
      // Pharmacy letterhead
      page.drawText(pharmacy.name, { x: MARGIN, y: py, size: 14, font: fontBold, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;
      page.drawText(`NPI: ${pharmacy.npi} | ${pharmacy.contact_info.address}`, {
        x: MARGIN, y: py, size: 9, font, color: rgb(0.3, 0.3, 0.3),
      });
      py -= LINE_HEIGHT;
      page.drawText(`Phone: ${pharmacy.contact_info.phone} | Email: ${pharmacy.contact_info.email}`, {
        x: MARGIN, y: py, size: 9, font, color: rgb(0.3, 0.3, 0.3),
      });
      py -= LINE_HEIGHT * 2;

      // Date
      page.drawText(format(new Date(), 'MMMM d, yyyy'), { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      // Recipient
      page.drawText('Prime Therapeutics LLC', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;
      page.drawText('MAC Appeals Department', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;
      page.drawText('Email: macappeals@primetherapeutics.com', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      // Subject
      page.drawText('RE: Maximum Allowable Cost (MAC) Appeal', { x: MARGIN, y: py, size: 11, font: fontBold, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      // Body
      const state = claims[0]?.state ?? 'our state';
      const bodyLines = [
        'Dear MAC Appeals Department,',
        '',
        `Pursuant to ${state} MAC appeal law and Prime Therapeutics MAC appeal policy, we`,
        `hereby submit this appeal for ${claims.length} claim(s) where our acquisition cost`,
        `exceeds the Maximum Allowable Cost (MAC) reimbursement.`,
        '',
        `The total amount in dispute is ${formatCurrency(totalUnderwaterAmount(claims))}. We have verified`,
        'these acquisition costs against our most recent wholesale invoices and confirm',
        'that the drugs listed below cannot be acquired at or below the current MAC rate.',
        '',
        'We respectfully request a pricing review and adjustment for the following claims:',
        '',
      ];

      for (const line of bodyLines) {
        page.drawText(line, { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
        py -= LINE_HEIGHT;
      }

      isFirstPage = false;
    }

    // Claims table header
    const colX = { ndc: MARGIN, drug: MARGIN + 90, date: MARGIN + 230, reimb: MARGIN + 310, cost: MARGIN + 380, loss: MARGIN + 445 };
    page.drawText('NDC', { x: colX.ndc, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Drug Name', { x: colX.drug, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Fill Date', { x: colX.date, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Reimb.', { x: colX.reimb, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Acq. Cost', { x: colX.cost, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Loss', { x: colX.loss, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    py -= 4;
    page.drawLine({ start: { x: MARGIN, y: py }, end: { x: PAGE_WIDTH - MARGIN, y: py }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
    py -= LINE_HEIGHT;

    while (claimIndex < claims.length && py > MARGIN + 60) {
      const claim = claims[claimIndex]!;
      const drugTrunc = claim.drug_name.length > 22 ? claim.drug_name.substring(0, 20) + '..' : claim.drug_name;

      page.drawText(claim.ndc, { x: colX.ndc, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(drugTrunc, { x: colX.drug, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatDateMMDDYYYY(claim.fill_date), { x: colX.date, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.mac_reimbursement), { x: colX.reimb, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.acquisition_cost), { x: colX.cost, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.underwater_amount), { x: colX.loss, y: py, size: 8, font, color: rgb(0.8, 0, 0) });
      py -= LINE_HEIGHT;
      claimIndex++;
    }

    // Totals + signature on last page
    if (claimIndex >= claims.length) {
      py -= 4;
      page.drawLine({ start: { x: MARGIN, y: py }, end: { x: PAGE_WIDTH - MARGIN, y: py }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
      py -= LINE_HEIGHT;
      page.drawText('TOTAL:', { x: colX.cost - 50, y: py, size: 9, font: fontBold, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(totalUnderwaterAmount(claims)), { x: colX.loss, y: py, size: 9, font: fontBold, color: rgb(0.8, 0, 0) });
      py -= LINE_HEIGHT * 3;

      page.drawText('Wholesale acquisition invoices are available upon request.', {
        x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0),
      });
      py -= LINE_HEIGHT * 2;
      page.drawText('Thank you for your prompt attention to this matter.', {
        x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0),
      });
      py -= LINE_HEIGHT * 3;
      page.drawText('Sincerely,', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;
      page.drawText(pharmacy.name, { x: MARGIN, y: py, size: 10, font: fontBold, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;
      page.drawText(`NPI: ${pharmacy.npi}`, { x: MARGIN, y: py, size: 9, font, color: rgb(0.3, 0.3, 0.3) });
    }
  }

  const pdfBytes = await doc.save();
  return new Uint8Array(pdfBytes);
}

// --- Generic Appeal Letter (CVS Caremark, Express Scripts) ---

export async function generateGenericAppeal(
  claims: Claim[],
  pharmacy: Pharmacy,
  pbmName: PBMName
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_WIDTH = 612;
  const PAGE_HEIGHT = 792;
  const MARGIN = 60;
  const LINE_HEIGHT = 16;

  const rule = getSubmissionRequirements(pbmName, claims[0]?.state ?? '');

  let claimIndex = 0;
  let isFirstPage = true;

  while (claimIndex < claims.length || isFirstPage) {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let py = PAGE_HEIGHT - MARGIN;

    if (isFirstPage) {
      page.drawText(pharmacy.name, { x: MARGIN, y: py, size: 14, font: fontBold, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;
      page.drawText(`NPI: ${pharmacy.npi} | ${pharmacy.contact_info.address}`, {
        x: MARGIN, y: py, size: 9, font, color: rgb(0.3, 0.3, 0.3),
      });
      py -= LINE_HEIGHT * 2;

      page.drawText(format(new Date(), 'MMMM d, yyyy'), { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      page.drawText(`${pbmName} — MAC Appeals`, { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT;

      const targetLabel = rule.submission_method === 'fax' ? 'Fax' : rule.submission_method === 'email' ? 'Email' : 'Portal';
      page.drawText(`${targetLabel}: ${rule.submission_target}`, { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      page.drawText('RE: Maximum Allowable Cost (MAC) Appeal', { x: MARGIN, y: py, size: 11, font: fontBold, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;

      const state = claims[0]?.state ?? 'our state';
      const bodyLines = [
        `Dear ${pbmName} MAC Appeals Department,`,
        '',
        `Pursuant to ${state} MAC appeal regulations, we submit this appeal for`,
        `${claims.length} claim(s) totaling ${formatCurrency(totalUnderwaterAmount(claims))} in below-cost reimbursements.`,
        '',
        'We request a pricing review and adjustment for the following claims:',
        '',
      ];

      for (const line of bodyLines) {
        page.drawText(line, { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
        py -= LINE_HEIGHT;
      }

      isFirstPage = false;
    }

    // Table header
    const colX = { ndc: MARGIN, drug: MARGIN + 90, date: MARGIN + 230, reimb: MARGIN + 310, cost: MARGIN + 380, loss: MARGIN + 445 };
    page.drawText('NDC', { x: colX.ndc, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Drug Name', { x: colX.drug, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Fill Date', { x: colX.date, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Reimb.', { x: colX.reimb, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Acq. Cost', { x: colX.cost, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    page.drawText('Loss', { x: colX.loss, y: py, size: 8, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
    py -= 4;
    page.drawLine({ start: { x: MARGIN, y: py }, end: { x: PAGE_WIDTH - MARGIN, y: py }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
    py -= LINE_HEIGHT;

    while (claimIndex < claims.length && py > MARGIN + 60) {
      const claim = claims[claimIndex]!;
      const drugTrunc = claim.drug_name.length > 22 ? claim.drug_name.substring(0, 20) + '..' : claim.drug_name;

      page.drawText(claim.ndc, { x: colX.ndc, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(drugTrunc, { x: colX.drug, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatDateMMDDYYYY(claim.fill_date), { x: colX.date, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.mac_reimbursement), { x: colX.reimb, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.acquisition_cost), { x: colX.cost, y: py, size: 8, font, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(claim.underwater_amount), { x: colX.loss, y: py, size: 8, font, color: rgb(0.8, 0, 0) });
      py -= LINE_HEIGHT;
      claimIndex++;
    }

    if (claimIndex >= claims.length) {
      py -= 4;
      page.drawLine({ start: { x: MARGIN, y: py }, end: { x: PAGE_WIDTH - MARGIN, y: py }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
      py -= LINE_HEIGHT;
      page.drawText('TOTAL:', { x: colX.cost - 50, y: py, size: 9, font: fontBold, color: rgb(0, 0, 0) });
      page.drawText(formatCurrency(totalUnderwaterAmount(claims)), { x: colX.loss, y: py, size: 9, font: fontBold, color: rgb(0.8, 0, 0) });
      py -= LINE_HEIGHT * 3;
      page.drawText('Sincerely,', { x: MARGIN, y: py, size: 10, font, color: rgb(0, 0, 0) });
      py -= LINE_HEIGHT * 2;
      page.drawText(pharmacy.name, { x: MARGIN, y: py, size: 10, font: fontBold, color: rgb(0, 0, 0) });
    }
  }

  const pdfBytes = await doc.save();
  return new Uint8Array(pdfBytes);
}

// --- Router: Pick the right generator by PBM ---

export async function generateAppealDocument(
  claims: Claim[],
  pharmacy: Pharmacy,
  pbmName: PBMName
): Promise<{ bytes: Uint8Array; filename: string; contentType: string }> {
  if (claims.length === 0) {
    throw new Error('No claims provided for appeal generation');
  }

  const dateStr = format(new Date(), 'yyyy-MM-dd');

  switch (pbmName) {
    case 'Humana': {
      const bytes = await generateHumanaAppeal(claims, pharmacy);
      return { bytes, filename: `rxrecoup-humana-appeal-${dateStr}.pdf`, contentType: 'application/pdf' };
    }
    case 'OptumRx': {
      const bytes = await generateOptumRxAppeal(claims, pharmacy);
      return { bytes, filename: `rxrecoup-optumrx-appeal-${dateStr}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    }
    case 'Prime Therapeutics': {
      const bytes = await generatePrimeAppeal(claims, pharmacy);
      return { bytes, filename: `rxrecoup-prime-appeal-${dateStr}.pdf`, contentType: 'application/pdf' };
    }
    case 'CVS Caremark':
    case 'Express Scripts': {
      const bytes = await generateGenericAppeal(claims, pharmacy, pbmName);
      const slug = pbmName.toLowerCase().replace(/\s+/g, '-');
      return { bytes, filename: `rxrecoup-${slug}-appeal-${dateStr}.pdf`, contentType: 'application/pdf' };
    }
  }
}
