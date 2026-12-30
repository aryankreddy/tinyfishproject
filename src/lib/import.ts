// Turns a pharmacy's claims export into claims. Exports differ by software, so
// this first guesses which column is which, then reads every row and says why
// any row was left out.

import Papa from 'papaparse';
import { isValid, parse } from 'date-fns';
import type { Appeal, Claim, Day, Plan } from '@/lib/types';
import { toDay } from '@/lib/dates';
import { count, round } from '@/lib/money';

export type Field = 'rx' | 'ndc' | 'drug' | 'quantity' | 'filled' | 'plan' | 'paid' | 'patient' | 'cost' | 'bin' | 'pcn';

/** Column names seen in pharmacy exports, compared without case, spaces or punctuation. */
export const FIELDS: Record<Field, { label: string; required: boolean; names: string[] }> = {
  filled: { label: 'Fill date', required: true, names: ['filldate', 'datefilled', 'servicedate', 'dateofservice', 'dos', 'filled', 'dispensedate', 'datedispensed'] },
  drug: { label: 'Drug name', required: true, names: ['drugname', 'drug', 'drugdescription', 'description', 'medication', 'itemdescription', 'productname'] },
  ndc: { label: 'Drug code (NDC)', required: true, names: ['ndcnumber', 'ndc', 'drugndc', 'ndc11', 'ndcdispensed', 'dispensedndc'] },
  quantity: { label: 'Quantity', required: true, names: ['quantity', 'qty', 'quantitydispensed', 'qtydispensed', 'qtydisp', 'metricquantity'] },
  plan: { label: 'Plan', required: true, names: ['pbm', 'payer', 'payor', 'insurance', 'plan', 'planname', 'thirdparty', 'carrier', 'primaryinsurance'] },
  paid: { label: 'What the plan paid', required: true, names: ['paidamount', 'amountpaid', 'reimbursement', 'planpaid', 'tppaid', 'totalpaid', 'insurancepaid', 'thirdpartypaid', 'remit'] },
  cost: { label: 'What the drug cost you', required: true, names: ['acquisitioncost', 'cost', 'drugcost', 'acqcost', 'actualcost', 'invoicecost', 'purchasecost', 'aac'] },
  rx: { label: 'Prescription number', required: true, names: ['rxnumber', 'rxno', 'rx', 'rxnbr', 'prescriptionnumber', 'scriptnumber', 'rxnum'] },
  patient: { label: 'What the patient paid', required: false, names: ['copay', 'copayamount', 'patientpaid', 'patientpay', 'patientpayamount', 'patientamount', 'patpay', 'patpaid', 'ptpay', 'patientcopay'] },
  bin: { label: 'BIN', required: false, names: ['bin', 'rxbin', 'binnumber'] },
  pcn: { label: 'PCN', required: false, names: ['pcn', 'rxpcn', 'processorcontrolnumber'] },
};

export type Columns = Partial<Record<Field, number>>;

export interface Table {
  headers: string[];
  rows: { line: number; cells: string[] }[];
}

const simplify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export function readTable(csv: string): Table | null {
  return tableFrom(Papa.parse<string[]>(csv.replace(/^\uFEFF/, ''), { skipEmptyLines: false }).data);
}

/** Finds the header row, skipping any report title above it. */
export function tableFrom(data: string[][]): Table | null {
  const known = new Set(Object.values(FIELDS).flatMap((field) => field.names));
  const matches = (row: string[]) => row.filter((cell) => known.has(simplify(cell))).length;

  const top = data.slice(0, 20);
  const best = Math.max(0, ...top.map(matches));
  const headerIndex = best >= 2 ? top.findIndex((row) => matches(row) === best) : data.findIndex((row) => row.filter((c) => c.trim()).length > 1);
  if (headerIndex === -1) return null;

  const rows = data
    .map((cells, i) => ({ line: i + 1, cells: cells.map((cell) => cell.trim()) }))
    .slice(headerIndex + 1)
    .filter(({ cells }) => cells.some(Boolean));
  return rows.length ? { headers: data[headerIndex]!.map((h) => h.trim()), rows } : null;
}

/** A workbook can open with a cover page, so this takes the sheet that looks most like a claims list. */
export function bestTable(sheets: string[][][]): Table | null {
  const matched = (table: Table) => Object.keys(guessColumns(table.headers)).length;
  return sheets.map(tableFrom).filter((table) => table !== null).reduce<Table | null>((best, table) => (best && matched(best) >= matched(table) ? best : table), null);
}

export function guessColumns(headers: string[]): Columns {
  const simple = headers.map(simplify);
  const columns: Columns = {};
  for (const [field, { names }] of Object.entries(FIELDS) as [Field, (typeof FIELDS)[Field]][]) {
    const name = names.find((n) => simple.includes(n));
    if (name) columns[field] = simple.indexOf(name);
  }
  return columns;
}

export function missingColumns(columns: Columns): Field[] {
  return (Object.keys(FIELDS) as Field[]).filter((field) => FIELDS[field].required && columns[field] === undefined);
}

// --- Plan names ---

const PLAN_WORDS: [RegExp, Plan][] = [
  [/optum/i, 'OptumRx'],
  [/humana/i, 'Humana'],
  [/express\s*scripts|\besi\b/i, 'Express Scripts'],
  [/caremark|\bcvs\b/i, 'CVS Caremark'],
  [/prime\s*therapeutics|^\s*prime\s*$/i, 'Prime Therapeutics'], // not any "Prime": TRICARE Prime is a different plan
];

export function guessPlan(name: string): Plan | null {
  return PLAN_WORDS.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

/**
 * "HUMANA PART D" and the like, or a processor code that starts with MEDD. Humana left employer
 * insurance in 2025 (its 2025 annual report), so its claims count as Medicare unless they say Medicaid.
 */
export function isMedicare(name: string, pcn: string): boolean {
  return (/humana/i.test(name) && !/medicaid/i.test(name)) || /medicare|\bpart\s*d\b|\bpdp\b|\bmapd\b/i.test(name) || /^medd/i.test(pcn);
}

/** Every plan name in the file with the company the app takes it for, most common first. */
export function planNames(table: Table, columns: Columns): { name: string; rows: number; guess: Plan | null }[] {
  const tally = new Map<string, number>();
  for (const { cells } of table.rows) {
    const name = columns.plan === undefined ? '' : (cells[columns.plan] ?? '');
    if (name) tally.set(name, (tally.get(name) ?? 0) + 1);
  }
  return [...tally].map(([name, rows]) => ({ name, rows, guess: guessPlan(name) })).sort((a, b) => b.rows - a.rows);
}

// --- Cells ---

const DATE_FORMATS = ['MM/dd/yyyy', 'M/d/yyyy', 'yyyy-MM-dd', 'MM-dd-yyyy', 'M/d/yy', 'yyyyMMdd', 'MMM d, yyyy', 'dd-MMM-yyyy'];

function readDay(text: string): Day | null {
  const date = text.replace(/[ T]\d{1,2}:\d{2}.*$/, '');
  for (const format of DATE_FORMATS) {
    const parsed = parse(date, format, new Date(2000, 0, 1));
    if (isValid(parsed) && parsed.getFullYear() >= 2000 && parsed.getFullYear() < 2100) return toDay(parsed);
  }
  return null;
}

/** Reads "$1,234.50", "1234.5", "(12.00)" and "12.00-". The last two are how software prints negatives. */
function readNumber(text: string): number | null {
  const bare = text.replace(/[$,\s]/g, '');
  const negative = /^\(.*\)$|-$|^-/.test(bare);
  const digits = bare.replace(/[()-]/g, '');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(digits)) return null;
  return negative ? -Number(digits) : Number(digits);
}

/** Pads a dashed code to 5-4-2 digits. */
function readNdc(text: string): string | null {
  const parts = text.split('-');
  if (parts.length === 3) {
    const [labeler, product, pack] = parts as [string, string, string];
    const ndc = labeler.padStart(5, '0') + product.padStart(4, '0') + pack.padStart(2, '0');
    return /^\d{11}$/.test(ndc) ? ndc : null;
  }
  // Without dashes, a short code is one whose leading zeros a spreadsheet dropped
  if (!/^\d{8,11}$/.test(text)) return null;
  return text.padStart(11, '0');
}

// --- Rows ---

export interface Skipped {
  line: number;
  reason: string;
}

/** A row that takes a claim back. `amount` is what the plan had paid, or 0 when the row does not say. */
export interface Cancel {
  id: string;
  amount: number;
  line: number;
  /** True when the claim it takes back was in the same file. */
  settled: boolean;
}

export interface ImportResult {
  claims: Claim[];
  skipped: Skipped[];
  cancels: Cancel[];
}

const planPart = (claim: Claim) => round(claim.paid - (claim.patient ?? 0));

/** A cancelling row and its claim show the same amount, with or without the patient's share. */
function takesBack(cancel: Pick<Cancel, 'amount'>, claim: Claim): boolean {
  return cancel.amount === planPart(claim) || cancel.amount === claim.paid;
}

/**
 * One prescription filled on one day is one claim, whatever it was paid. It can be billed, cancelled
 * and billed again, so all of its rows are read together and only what still stands is kept.
 * `planChoices` holds what the user picked for a plan name; null means skip its rows.
 */
export function readClaims(table: Table, columns: Columns, planChoices: Record<string, Plan | null> = {}, today: Day | null = null): ImportResult {
  const skipped: Skipped[] = [];
  const billed = new Map<string, { claim: Claim; line: number }[]>();
  const taken: Omit<Cancel, 'settled'>[] = [];

  for (const { line, cells } of table.rows) {
    const cell = (field: Field) => (columns[field] === undefined ? '' : (cells[columns[field]] ?? ''));
    const skip = (reason: string) => skipped.push({ line, reason });

    if (!cell('rx') && !cell('ndc')) {
      skip('Not a claim, such as a total or a note');
      continue;
    }
    const planName = cell('plan');
    const plan = Object.hasOwn(planChoices, planName) ? planChoices[planName] : guessPlan(planName);
    const filled = readDay(cell('filled'));
    const ndc = readNdc(cell('ndc'));
    const quantity = readNumber(cell('quantity'));
    const planPaid = readNumber(cell('paid'));
    const patient = cell('patient') ? readNumber(cell('patient')) : 0;
    const cost = readNumber(cell('cost'));

    if (!cell('rx')) { skip('No prescription number'); continue; }
    if (!planName) { skip('No plan name'); continue; }
    if (!plan) { skip(`Plan "${planName}" was not matched to a company`); continue; }
    if (!filled) { skip(cell('filled') ? `"${cell('filled')}" is not a date` : 'No fill date'); continue; }
    if (!ndc) { skip(cell('ndc') ? `"${cell('ndc')}" is not a full drug code` : 'No drug code'); continue; }
    if (planPaid === null) { skip(cell('paid') ? `"${cell('paid')}" is not an amount paid` : 'No amount paid'); continue; }
    if (patient === null) { skip(`"${cell('patient')}" is not an amount the patient paid`); continue; }
    if (today && filled > today) { skip('Filled after today'); continue; }

    const id = `${cell('rx')}/${filled}/${ndc}`;
    const paid = round(planPaid + patient);
    if (paid < 0 || (quantity !== null && quantity < 0)) {
      taken.push({ id, amount: Math.abs(round(planPaid)), line });
      continue;
    }
    if (!quantity) { skip(cell('quantity') ? `"${cell('quantity')}" is not a quantity` : 'No quantity'); continue; }
    if (cost === null || cost <= 0) { skip(cell('cost') ? `"${cell('cost')}" is not a cost` : 'No cost, so a loss cannot be worked out'); continue; }

    const claim: Claim = {
      id, rx: cell('rx'), ndc, drug: cell('drug') || ndc, quantity, filled, plan,
      bin: cell('bin'), pcn: cell('pcn'), paid, cost: round(cost), ...(isMedicare(planName, cell('pcn')) && { medicare: true as const }), ...(patient > 0 && { patient: round(patient) }),
    };
    billed.set(id, [...(billed.get(id) ?? []), { claim, line }]);
  }

  const newestFirst = isNewestFirst(table, columns);
  const cancels = taken.map((row): Cancel => {
    const rows = billed.get(row.id) ?? [];
    // With no amount to go by, it takes back the claim billed just before it
    const before = rows.filter(({ line }) => (newestFirst ? line > row.line : line < row.line));
    const match = row.amount > 0 ? rows.find(({ claim }) => takesBack(row, claim)) : newestFirst ? before[0] : before.at(-1);
    if (!match) return { ...row, settled: false };
    billed.set(row.id, rows.filter((other) => other !== match));
    skipped.push({ line: match.line, reason: `Cancelled by line ${row.line}` }, { line: row.line, reason: `Cancels line ${match.line}` });
    return { ...row, amount: planPart(match.claim), settled: true };
  });

  const claims: Claim[] = [];
  for (const rows of billed.values()) {
    const latest = newestFirst ? rows[0] : rows.at(-1);
    if (!latest) continue;
    if (rows.some(({ claim }) => claim.plan !== latest.claim.plan)) {
      for (const { line } of rows) skipped.push({ line, reason: 'Billed to two plans, so the loss cannot be worked out' });
      continue;
    }
    claims.push(latest.claim);
    for (const { claim, line } of rows) {
      if (line !== latest.line) skipped.push({ line, reason: claim.paid === latest.claim.paid ? `Same claim as line ${latest.line}` : `Replaced by line ${latest.line}` });
    }
  }
  return { claims, skipped: skipped.sort((a, b) => a.line - b.line), cancels };
}

function isNewestFirst({ rows }: Table, columns: Columns): boolean {
  const days = rows.map(({ cells }) => (columns.filled === undefined ? null : readDay(cells[columns.filled] ?? ''))).filter((day) => day !== null);
  return days.length > 0 && days[0]! > days.at(-1)!;
}

export interface Merged {
  claims: Claim[];
  added: number;
  changed: number;
  same: number;
  cancelled: number;
  /** Claims the file would change or cancel, left alone because their appeal was already sent. */
  locked: number;
  /** Cancelling rows that match nothing, here or in the file. */
  unmatched: number[];
}

/**
 * Adds a file to the claims already saved. Cancelled claims come out and a new version of a claim
 * replaces the old one, except in `sent`: those stay as they were when the plan was asked to pay them.
 */
export function mergeClaims(saved: Claim[], { claims, cancels }: ImportResult, sent: ReadonlySet<string> = new Set()): Merged {
  const before = new Map(saved.map((claim) => [claim.id, claim]));
  const merged = new Map(before);
  const locked = new Set<string>();
  const unmatched: number[] = [];

  for (const cancel of cancels) {
    const claim = before.get(cancel.id);
    if (!claim || !(cancel.amount === 0 || takesBack(cancel, claim))) {
      if (!cancel.settled) unmatched.push(cancel.line);
    } else if (sent.has(claim.id)) locked.add(claim.id);
    else merged.delete(claim.id);
  }
  let [added, changed, same] = [0, 0, 0];
  for (const claim of claims) {
    const old = before.get(claim.id);
    const isSame = old && old.paid === claim.paid && old.cost === claim.cost && old.quantity === claim.quantity && old.plan === claim.plan;
    if (old && !isSame && sent.has(claim.id)) { locked.add(claim.id); continue; }
    if (!old) added++;
    else if (isSame) same++;
    else changed++;
    merged.set(claim.id, claim);
  }
  return { claims: [...merged.values()], added, changed, same, locked: locked.size, unmatched, cancelled: saved.filter((claim) => !merged.has(claim.id)).length };
}

/** Drops from unsent drafts what a file changed: cancelled claims, ones now paid in full, and ones that belong to another plan. */
export function tidyDrafts(appeals: Appeal[], claims: Claim[]): Appeal[] {
  const byId = new Map(claims.map((claim) => [claim.id, claim]));
  const fits = (appeal: Appeal, id: string) => {
    const claim = byId.get(id);
    return claim !== undefined && claim.plan === appeal.plan && claim.cost > claim.paid;
  };
  return appeals
    .map((appeal) => (appeal.sent ? appeal : { ...appeal, claimIds: appeal.claimIds.filter((id) => fits(appeal, id)) }))
    .filter((appeal) => appeal.claimIds.length > 0);
}

/** Skipped rows grouped by reason, most common first. */
export function skippedSummary(skipped: Skipped[]): { reason: string; lines: number[] }[] {
  const groups = new Map<string, number[]>();
  for (const { line, reason } of skipped) {
    const general = reason.replace(/(line) \d+/, 'another line').replace(/^"[^"]*" is/, 'The value is');
    groups.set(general, [...(groups.get(general) ?? []), line]);
  }
  return [...groups].map(([reason, lines]) => ({ reason, lines })).sort((a, b) => b.lines.length - a.lines.length);
}

export function lineList(lines: number[], most = 6): string {
  const shown = lines.slice(0, most).join(', ');
  return lines.length > most ? `Lines ${shown} and ${count(lines.length - most, 'more', 'more')}` : `${lines.length === 1 ? 'Line' : 'Lines'} ${shown}`;
}
