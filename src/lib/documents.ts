// The files a pharmacy sends: a letter for each plan, a spreadsheet for
// OptumRx, and the two follow-ups (a late answer, a refusal taken to the state).
// Facts the claims do not hold, such as invoices, are left for the pharmacy to
// add. Nothing is made up to fill a field.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import writeExcelFile from 'write-excel-file/universal-single-thread';
import { REASONS, type Answer, type Claim, type Day, type Pharmacy, type Plan } from '@/lib/types';
import { formatDay, periodText } from '@/lib/dates';
import { count, money, round, total } from '@/lib/money';
import { PLAN_RULES } from '@/lib/plans';
import { averageCost, type Prices } from '@/lib/prices';
import { STATE_LAWS } from '@/lib/state-laws';

export interface DocumentFile {
  bytes: Uint8Array<ArrayBuffer>;
  name: string;
  type: string;
  cover?: boolean; // the first page is a fax cover sheet
}

export interface Packet {
  plan: Plan;
  claims: Claim[];
  pharmacy: Pharmacy;
  day: Day;
  prices: Prices | null;
  sample: boolean;
}

const PDF = 'application/pdf';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const PAGE = { width: 612, height: 792 };
const MARGIN = 60;
const LINE = 16;
const SIGN_OFF = LINE * 8;
const CERTIFY = LINE * 4;
const BLACK = rgb(0.05, 0.08, 0.07);
const GRAY = rgb(0.38, 0.42, 0.4);
const LIGHT = rgb(0.75, 0.78, 0.76);

const theClaims = (claims: Claim[]) => (claims.length === 1 ? 'the claim' : `the ${claims.length} claims`);
const short = (claim: Claim) => round(claim.cost - claim.paid);

function footer(sample: boolean): string {
  return sample ? 'Sample letter for a made-up pharmacy. Not for sending.' : 'Drafted with RxRecoup. Check every line before sending.';
}

function fileName(plan: Plan, kind: string, day: Day, extension: string): string {
  return `${plan.toLowerCase().replaceAll(' ', '-')}-${kind}-${day}.${extension}`;
}

// --- Letters ---

/** The built-in PDF fonts only cover basic Latin, so accents are dropped and anything else but § becomes a question mark. */
function printable(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\x20-\x7E§]/g, '?');
}

function fit(text: string, font: PDFFont, size: number, width: number): string {
  let result = printable(text);
  if (font.widthOfTextAtSize(result, size) <= width) return result;
  while (font.widthOfTextAtSize(`${result}...`, size) > width) result = result.slice(0, -1);
  return `${result}...`;
}

interface Column {
  label: string;
  left?: number;
  right?: number; // right edge, for numbers
  width: number;
  value: (claim: Claim) => string;
}

const COLUMNS: Column[] = [
  { label: 'Rx no.', left: 0, width: 45, value: (c) => c.rx },
  { label: 'NDC', left: 48, width: 50, value: (c) => c.ndc },
  { label: 'Drug', left: 103, width: 138, value: (c) => c.drug },
  { label: 'Qty', right: 264, width: 24, value: (c) => String(c.quantity) },
  { label: 'Filled', left: 273, width: 48, value: (c) => formatDay(c.filled, 'MM/dd/yyyy') },
  { label: 'Paid', right: 374, width: 50, value: (c) => money(c.paid) },
  { label: 'Our cost', right: 433, width: 50, value: (c) => money(c.cost) },
  { label: 'Short', right: 492, width: 50, value: (c) => money(short(c)) },
];

interface Style {
  size?: number;
  bold?: boolean;
  gray?: boolean;
}

class Letter {
  private page!: PDFPage;
  private y = 0;

  private constructor(readonly doc: PDFDocument, private regular: PDFFont, private bold: PDFFont) {
    this.newPage();
  }

  static async create(title: string): Promise<Letter> {
    const doc = await PDFDocument.create();
    doc.setTitle(title);
    doc.setCreator('RxRecoup');
    return new Letter(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  }

  newPage(): void {
    this.page = this.doc.addPage([PAGE.width, PAGE.height]);
    this.y = PAGE.height - MARGIN;
  }

  private font({ bold }: Style): PDFFont {
    return bold ? this.bold : this.regular;
  }

  gap(lines = 1): void {
    this.y -= LINE * lines;
  }

  /** One line, cut short if it does not fit. */
  line(text: string, style: Style = {}): void {
    const { size = 10, gray } = style;
    this.page.drawText(fit(text, this.font(style), size, PAGE.width - 2 * MARGIN), {
      x: MARGIN, y: this.y, size, font: this.font(style), color: gray ? GRAY : BLACK,
    });
    this.y -= LINE;
  }

  /** Text that wraps, followed by a blank line. */
  paragraph(text: string, style: Style = {}): void {
    const { size = 10 } = style;
    const width = PAGE.width - 2 * MARGIN;
    let line = '';
    for (const word of printable(text).split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (this.font(style).widthOfTextAtSize(longer, size) > width) {
        this.line(line, style);
        line = word;
      } else line = longer;
    }
    this.line(line, style);
    this.gap(0.6);
  }

  private rule(width = PAGE.width - 2 * MARGIN): void {
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: MARGIN + width, y: this.y }, thickness: 0.5, color: LIGHT });
  }

  private cell(column: Column, text: string, font: PDFFont, color = BLACK): void {
    const size = 8;
    const shown = fit(text, font, size, column.width);
    const x = MARGIN + (column.right === undefined ? (column.left ?? 0) : column.right - font.widthOfTextAtSize(shown, size));
    this.page.drawText(shown, { x, y: this.y, size, font, color });
  }

  private tableHeader(): void {
    for (const column of COLUMNS) this.cell(column, column.label, this.bold, GRAY);
    this.y -= 5;
    this.rule();
    this.y -= LINE - 3;
  }

  /** `after` is the height of what must stay on the same page as the total. */
  table(claims: Claim[], after = SIGN_OFF): void {
    this.tableHeader();
    for (const claim of claims) {
      if (this.y < MARGIN + LINE) {
        this.newPage();
        this.tableHeader();
      }
      for (const column of COLUMNS) this.cell(column, column.value(claim), this.regular);
      this.y -= LINE;
    }
    if (this.y < MARGIN + after) this.newPage(); // keeps the total with the signature
    this.y += 6;
    this.rule();
    this.y -= LINE - 3;
    const [paid, cost, lost] = COLUMNS.slice(-3) as [Column, Column, Column];
    this.cell({ label: '', left: 0, width: 100, value: () => '' }, 'Total', this.bold);
    this.cell(paid, money(total(claims.map((c) => c.paid))), this.bold);
    this.cell(cost, money(total(claims.map((c) => c.cost))), this.bold);
    this.cell(lost, money(total(claims.map(short))), this.bold);
    this.y -= LINE * 1.8;
  }

  field(label: string, value: string): void {
    this.page.drawText(label, { x: MARGIN, y: this.y, size: 12, font: this.bold, color: BLACK });
    this.page.drawText(fit(value, this.regular, 12, PAGE.width - 2 * MARGIN - 90), { x: MARGIN + 90, y: this.y, size: 12, font: this.regular, color: BLACK });
    this.y -= LINE * 1.2;
  }

  letterhead(pharmacy: Pharmacy, day: Day): void {
    const ids = [pharmacy.npi && `NPI ${pharmacy.npi}`, pharmacy.ncpdp && `NCPDP ${pharmacy.ncpdp}`, pharmacy.address];
    const contact = [pharmacy.phone && `Phone ${pharmacy.phone}`, pharmacy.fax && `Fax ${pharmacy.fax}`, pharmacy.email];
    this.line(pharmacy.name, { size: 14, bold: true });
    for (const parts of [ids, contact]) {
      const text = parts.filter(Boolean).join('  |  ');
      if (text) this.line(text, { size: 9, gray: true });
    }
    this.gap();
    this.line(formatDay(day, 'MMMM d, yyyy'));
    this.gap();
  }

  signOff(pharmacy: Pharmacy): void {
    this.line('Sincerely,');
    this.gap(1.2);
    this.rule(220);
    this.y -= 12;
    this.line('Signature, name and title', { size: 8, gray: true });
    this.line(pharmacy.name, { bold: true });
  }

  async save(sample: boolean): Promise<Uint8Array<ArrayBuffer>> {
    const pages = this.doc.getPages();
    pages.forEach((page, i) => {
      page.drawText(`${footer(sample)}  Page ${i + 1} of ${pages.length}.`, { x: MARGIN, y: 32, size: 7, font: this.regular, color: GRAY });
    });
    return new Uint8Array(await this.doc.save());
  }
}

const ADDRESSEE: Record<Plan, string> = {
  'CVS Caremark': 'CVS Caremark, MAC paid claim appeals',
  'Express Scripts': 'Express Scripts, MAC Department',
  'Humana': 'Humana Pharmacy Pricing Review',
  'OptumRx': 'OptumRx, MAC appeals',
  'Prime Therapeutics': 'Prime Therapeutics, MAC Appeals',
};

const CHANNEL = { fax: 'Fax', email: 'Email', portal: 'Portal' };

const sendTo = (plan: Plan) => `${CHANNEL[PLAN_RULES[plan].channel]}: ${PLAN_RULES[plan].sendTo}`;

/** How many of the claims were paid below the national average cost. */
export function belowAverage(claims: Claim[], prices: Prices | null): number {
  return claims.filter((claim) => {
    const average = averageCost(claim, prices);
    return average !== null && claim.paid < average;
  }).length;
}

/** Says so when the amounts paid include the patient's share, so the plan can match them to its own records. */
function patientNote(claims: Claim[]): string {
  return claims.some((claim) => claim.patient) ? 'The amounts paid include what the patient paid. ' : '';
}

async function appealLetter({ plan, claims, pharmacy, day, prices, sample }: Packet): Promise<Uint8Array<ArrayBuffer>> {
  const rule = PLAN_RULES[plan];
  const law = STATE_LAWS[pharmacy.state];
  const letter = await Letter.create(`Price appeal to ${plan}`);

  if (rule.channel === 'fax') {
    letter.line('FAX COVER SHEET', { size: 20, bold: true });
    letter.gap(1.5);
    letter.field('To', ADDRESSEE[plan]);
    letter.field('Fax', rule.sendTo);
    letter.gap();
    letter.field('From', pharmacy.name);
    if (pharmacy.npi) letter.field('NPI', pharmacy.npi);
    if (pharmacy.fax) letter.field('Fax', pharmacy.fax);
    if (pharmacy.phone) letter.field('Phone', pharmacy.phone);
    letter.gap();
    letter.field('Date', formatDay(day, 'MM/dd/yyyy'));
    letter.field('Subject', `Price appeal, ${count(claims.length, 'claim')}`);
    letter.field('Total short', money(total(claims.map(short))));
    letter.gap();
    letter.line('Confidential. This fax contains pharmacy claim information meant only for the recipient.', { size: 8, gray: true });
    letter.newPage();
  }

  letter.letterhead(pharmacy, day);
  letter.line(ADDRESSEE[plan]);
  letter.line(sendTo(plan));
  letter.gap();
  letter.line(law?.actualCost ? 'Re: Appeal of payment below our actual cost' : 'Re: Maximum allowable cost (MAC) appeal', { size: 11, bold: true });
  const binPcn = [...new Set(claims.map((c) => [c.bin, c.pcn].filter(Boolean).join(' / ')))].filter(Boolean).join(', ');
  if (binPcn) letter.line(`BIN / PCN: ${binPcn}`);
  letter.gap(0.6);

  letter.paragraph(
    `We are appealing what you paid on ${theClaims(claims)} below, ${money(total(claims.map(short)))} less than the ${claims.length === 1 ? 'drug' : 'drugs'} cost us. ${patientNote(claims)}` +
    (law?.actualCost ? '' : `Please review the MAC price for each drug and adjust ${claims.length === 1 ? 'this claim' : 'these claims'}.`),
  );
  if (law?.actualCost) letter.paragraph(`${law.actualCost.rule} ${law.actualCost.ask}`);
  // Said only when it is true of every claim, and not where the law goes by the pharmacy's own cost.
  if (prices && !law?.actualCost && belowAverage(claims, prices) === claims.length) {
    letter.paragraph(
      `${claims.length === 1 ? 'Your payment was' : 'Your payments were all'} also below the National Average Drug Acquisition Cost (NADAC) ` +
      `published by the Centers for Medicare & Medicaid Services for the week of ${formatDay(prices.week, 'MMMM d, yyyy')}.`,
    );
  }
  if (law?.window) letter.paragraph(`We file this appeal under ${law.citation}.${law.answer ? ` Please answer within ${periodText(law.answer)}.` : ''}`);
  letter.gap(0.4);
  letter.table(claims, law?.startsWith ? SIGN_OFF + CERTIFY : SIGN_OFF);
  if (law?.startsWith) letter.paragraph(law.startsWith.certify);
  letter.paragraph(`Attached: the ${pharmacy.wholesaler ? `invoice from ${pharmacy.wholesaler}` : 'wholesaler invoice'} for each drug${law?.startsWith ? ', and a completed appeal form for each claim' : ''}.`);
  letter.signOff(pharmacy);
  return letter.save(sample);
}

// --- OptumRx spreadsheet ---

/** Names, order and first data row of OptumRx's MAC Reimbursement Review Form, revised March 25, 2026. */
export const OPTUM_COLUMNS = [
  'BIN', 'PCN', 'Carrier ID', 'NCPDP', 'RX Number', 'Filled Date', 'NDC 11', 'Compound Y/N', 'Reason for Review',
  'Notes', 'Provider per unit drug acquisition cost 1', 'Provider per unit drug acquisition cost 2',
  'Net Purchase Price of Drug', 'Total Reimbursement', 'Drug Name', 'Drug Strength', 'Attestation (Louisiana)', 'Internal use only',
];
const OPTUM_HEADER_ROW = 9;
const OPTUM_FIRST_ROW = 13;

type SheetValue = string | number | Date | null;

export function optumRows(claims: Claim[], pharmacy: Pharmacy, sample: boolean): SheetValue[][] {
  const note = [sample && 'SAMPLE, NOT FOR SENDING.', pharmacy.wholesaler ? `Wholesaler: ${pharmacy.wholesaler}` : pharmacy.state === 'TN' && 'ADD WHOLESALER NAME (required in TN)'].filter(Boolean).join(' ');
  return claims.map((claim) => [
    claim.bin && claim.bin.padStart(6, '0'), claim.pcn, null, pharmacy.ncpdp, claim.rx.padStart(12, '0'), new Date(`${claim.filled}T00:00:00Z`),
    claim.ndc, null, 'MAC Unit is below cost', note || null,
    Math.round((claim.cost / claim.quantity) * 10000) / 10000, null, null, claim.paid, claim.drug, null, null, null,
  ]);
}

async function optumSheet({ claims, pharmacy, sample }: Packet): Promise<Uint8Array<ArrayBuffer>> {
  const FORMATS: Record<number, string> = { 5: 'mm/dd/yyyy', 10: '$#,##0.0000', 13: '$#,##0.00' };
  const text = (value: string, bold = false) => ({ value, type: String, ...(bold && { fontWeight: 'bold' as const }) });
  const cell = (value: SheetValue, format?: string) => {
    if (value === null || value === '') return null;
    if (value instanceof Date) return { value, type: Date, format: format ?? 'mm/dd/yyyy' };
    return typeof value === 'number' ? { value, type: Number, ...(format && { format }) } : text(value);
  };

  const form = [
    [text('MAC appeal rows for OptumRx', true)],
    [text(`Columns A to R match the OptumRx form revised March 25, 2026. OptumRx only takes its own file, so paste row ${OPTUM_FIRST_ROW} and below into it.`)],
    [text(footer(sample))],
    ...Array.from({ length: OPTUM_HEADER_ROW - 4 }, () => []),
    OPTUM_COLUMNS.map((name) => ({ ...text(name, true), wrap: true, backgroundColor: '#D7E4DD' })),
    ...Array.from({ length: OPTUM_FIRST_ROW - OPTUM_HEADER_ROW - 1 }, () => []),
    ...optumRows(claims, pharmacy, sample).map((row) => row.map((value, i) => cell(value, FORMATS[i]))),
  ];
  const dollars = '$#,##0.00';
  const totals = [
    ['Rx number', 'Drug', 'Quantity', 'Filled', 'Paid', 'Our cost', 'Short'].map((name) => text(name, true)),
    ...claims.map((c) => [
      cell(c.rx), cell(c.drug), cell(c.quantity), cell(new Date(`${c.filled}T00:00:00Z`)),
      cell(c.paid, dollars), cell(c.cost, dollars), cell(short(c), dollars),
    ]),
    [text('Total', true), null, null, null,
      cell(total(claims.map((c) => c.paid)), dollars), cell(total(claims.map((c) => c.cost)), dollars), cell(total(claims.map(short)), dollars)],
  ];

  const file = writeExcelFile([
    { data: form, sheet: 'OptumRx Appeals Template', columns: OPTUM_COLUMNS.map((_, i) => ({ width: { 8: 24, 9: 38, 14: 34 }[i] ?? 15 })) },
    { data: totals, sheet: 'Totals', columns: [14, 38, 10, 13, 12, 12, 12].map((width) => ({ width })) },
  ]);
  return new Uint8Array(await file.toArrayBuffer());
}

// --- Files ---

export async function appealFile(packet: Packet): Promise<DocumentFile> {
  if (packet.claims.length === 0) throw new Error('An appeal needs at least one claim');
  return packet.plan === 'OptumRx'
    ? { bytes: await optumSheet(packet), name: fileName(packet.plan, 'appeal', packet.day, 'xlsx'), type: XLSX }
    : { bytes: await appealLetter(packet), name: fileName(packet.plan, 'appeal', packet.day, 'pdf'), type: PDF, cover: PLAN_RULES[packet.plan].channel === 'fax' };
}

/** Asks for the money when a plan missed the state's time limit to answer. Only for states whose law says a late answer is a win. */
export async function lateAnswerFile(packet: Packet, sent: Day, due: Day): Promise<DocumentFile> {
  const { plan, claims, pharmacy, day, sample } = packet;
  const law = STATE_LAWS[pharmacy.state];
  if (!law?.lateAnswerWins || !law.answer) throw new Error(`${pharmacy.state} law does not decide late answers`);
  const letter = await Letter.create(`Late answer from ${plan}`);
  letter.letterhead(pharmacy, day);
  letter.line(ADDRESSEE[plan]);
  letter.line(sendTo(plan));
  letter.gap();
  letter.line('Re: No answer to our appeal within the time the law allows', { size: 11, bold: true });
  letter.gap(0.6);
  letter.paragraph(
    `On ${formatDay(sent, 'MMMM d, yyyy')} we sent you a price appeal on ${theClaims(claims)} below, with ${law.startsWith ? 'the completed appeal forms, our certification and ' : ''}the invoices. ` +
    `${law.name} gives you ${periodText(law.answer)} to answer. That time ended on ${formatDay(due, 'MMMM d, yyyy')}, and we have no final determination from you.`,
  );
  letter.paragraph(`Under ${law.lateAnswerWins.citation}, an appeal not answered in time is resolved in the pharmacy's favor. Please pay at least our actual cost and tell us how to reverse and rebill each claim.`);
  letter.table(claims);
  letter.paragraph('Attached: our original appeal with everything sent in it, and proof of the date it was sent.');
  letter.signOff(pharmacy);
  return { bytes: await letter.save(sample), name: fileName(plan, 'late-answer', day, 'pdf'), type: PDF };
}

/** What each state asks for with a request to review a refusal. Tennessee's list is in its rule; the others keep to what any review needs. */
export function reviewChecklist(state: string): string[] {
  return state === 'TN'
    ? ['The state\'s own form', 'The plan\'s written refusal', 'The invoice for each drug', 'A list of any discounts or rebates on those purchases, with proof of each']
    : ['The state\'s own complaint form', 'The plan\'s written refusal', 'The invoice for each drug'];
}

/**
 * One request for each drug and reason. Tennessee only takes claims together when their refusals raise the same
 * question (Rule 0780-01-95-.06(13)), and whether a drug was sold for less elsewhere is a new question for each drug.
 */
export function reviewRequests<T extends Claim>(claims: T[], answers: Record<string, Answer>): T[][] {
  const groups = new Map<string, T[]>();
  for (const claim of claims) {
    const key = [claim.ndc, answers[claim.id]?.result, answers[claim.id]?.reason].join('/');
    groups.set(key, [...(groups.get(key) ?? []), claim]);
  }
  return [...groups.values()];
}

/** The requests to the state, each starting on its own page. */
export async function reviewFile(packet: Packet, answered: Day, answers: Record<string, Answer>): Promise<DocumentFile> {
  const { plan, pharmacy, day, sample } = packet;
  const law = STATE_LAWS[pharmacy.state];
  if (!law?.review) throw new Error(`No state review was found for ${pharmacy.state}`);
  const { review, actualCost } = law;
  const letter = await Letter.create(`State review of ${plan} refusals`);
  reviewRequests(packet.claims, answers).forEach((claims, i) => {
    const answer = answers[claims[0]!.id];
    if (i > 0) letter.newPage();
    letter.letterhead(pharmacy, day);
    letter.line(`To ${review.who}`);
    letter.gap();
    letter.line(`Re: Request to review ${claims.length === 1 ? 'a price appeal' : 'price appeals'} refused by ${plan}`, { size: 11, bold: true });
    letter.gap(0.6);
    letter.paragraph(
      `Grounds: ${plan} paid less than our actual cost on ${theClaims(claims)} below. We appealed, and on ${formatDay(answered, 'MMMM d, yyyy')} ` +
      (answer?.result === 'paid' ? `it raised the payment, but not to our cost.` : `it refused to pay more${answer?.reason ? `. It said that ${REASONS[answer.reason]}` : ''}.`),
    );
    letter.paragraph(`Basis: our invoices show what ${claims.length === 1 ? 'the' : 'each'} drug cost us.${actualCost ? ` ${actualCost.rule}` : ''}`);
    letter.paragraph(`Relief requested: that ${plan} pay the difference, ${money(total(claims.map(short)))}. This request is made under ${review.citation}.`);
    letter.table(claims);
    letter.paragraph('We certify that all information in this request is true and accurate to the best of our knowledge.');
    letter.paragraph(`Attached: ${reviewChecklist(pharmacy.state).join('; ').toLowerCase()}.`);
    letter.signOff(pharmacy);
  });
  return { bytes: await letter.save(sample), name: fileName(plan, 'state-review', day, 'pdf'), type: PDF };
}
