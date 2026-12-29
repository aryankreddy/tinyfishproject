// Turns a pharmacy's claims export into claims. Exports differ by software, so
// this first guesses which column is which, then reads every row and says why
// any row was left out.

import Papa from 'papaparse';
import { isValid, parse } from 'date-fns';
import type { Claim, Day, Plan } from '@/lib/types';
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

/** A row that takes back a claim which is not in the same file. It may be one that was added before. */
export interface Cancel {
  key: string;
  paid: number;
  line: number;
}

export interface ImportResult {
  claims: Claim[];
  skipped: Skipped[];
  cancels: Cancel[];
  /** Claims that were in this file and cancelled in it. */
  removed: string[];
}

/** Which claim a cancelling row takes back. Several can share a key after a resubmission, so the same amount wins. */
function findCancelled(ids: string[], { key, paid }: Cancel, exactOnly = false): string | undefined {
  const exact = `${key}/${Math.abs(paid).toFixed(2)}`;
  return ids.includes(exact) ? exact : exactOnly ? undefined : ids.find((id) => id.startsWith(`${key}/`));
}

/** `planChoices` holds what the user picked for a plan name; null means skip its rows. */
export function readClaims(table: Table, columns: Columns, planChoices: Record<string, Plan | null> = {}, today: Day | null = null): ImportResult {
  const claims = new Map<string, Claim>();
  const lines = new Map<string, number>();
  const waiting: Cancel[] = [];
  const skipped: Skipped[] = [];
  const removed = new Set<string>();
  const byKey = new Map<string, Set<string>>();
  const days = table.rows.map(({ cells }) => (columns.filled === undefined ? null : readDay(cells[columns.filled] ?? ''))).filter((day) => day !== null);
  const newestFirst = days.length > 0 && days[0]! > days.at(-1)!;

  function cancel(row: Cancel, exactOnly: boolean): boolean {
    const { line } = row;
    const sameKey = [...(byKey.get(row.key) ?? [])].filter((id) => claims.has(id));
    const id = findCancelled(newestFirst ? sameKey.reverse() : sameKey, row, exactOnly);
    if (!id) return false;
    const original = lines.get(id)!;
    claims.delete(id);
    lines.delete(id);
    removed.add(id);
    skipped.push({ line: original, reason: `Cancelled by line ${line}` }, { line, reason: `Cancels line ${original}` });
    return true;
  }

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
    const patient = readNumber(cell('patient')) ?? 0;
    const cost = readNumber(cell('cost'));

    if (!cell('rx')) { skip('No prescription number'); continue; }
    if (!planName) { skip('No plan name'); continue; }
    if (!plan) { skip(`Plan "${planName}" was not matched to a company`); continue; }
    if (!filled) { skip(cell('filled') ? `"${cell('filled')}" is not a date` : 'No fill date'); continue; }
    if (!ndc) { skip(cell('ndc') ? `"${cell('ndc')}" is not a full drug code` : 'No drug code'); continue; }
    if (planPaid === null) { skip(cell('paid') ? `"${cell('paid')}" is not an amount paid` : 'No amount paid'); continue; }

    if (today && filled > today) { skip('Filled after today'); continue; }
    if (cell('patient') && readNumber(cell('patient')) === null) { skip(`"${cell('patient')}" is not an amount the patient paid`); continue; }

    const paid = round(planPaid + patient);
    const key = `${cell('rx')}/${filled}/${ndc}`;
    // A negative row takes back an earlier claim: the claim was cancelled, so there is nothing to appeal
    if (paid < 0 || (quantity !== null && quantity < 0)) {
      const row = { key, paid, line };
      if (!cancel(row, true)) waiting.push(row); // its claim may come later: some exports list the newest row first
      continue;
    }
    if (!quantity) { skip(cell('quantity') ? `"${cell('quantity')}" is not a quantity` : 'No quantity'); continue; }
    if (cost === null || cost <= 0) { skip(cell('cost') ? `"${cell('cost')}" is not a cost` : 'No cost, so a loss cannot be worked out'); continue; }

    const id = `${key}/${paid.toFixed(2)}`;
    const earlier = lines.get(id);
    if (earlier !== undefined) { skip(`Same claim as line ${earlier}`); continue; }
    lines.set(id, line);
    byKey.set(key, (byKey.get(key) ?? new Set()).add(id));
    claims.set(id, {
      id, rx: cell('rx'), ndc, drug: cell('drug') || ndc, quantity, filled, plan,
      bin: cell('bin'), pcn: cell('pcn'), paid, cost: round(cost),
      ...(patient > 0 && { patient: round(patient) }),
    });
  }

  const cancels = waiting.filter((row) => !cancel(row, false));
  return { claims: [...claims.values()], skipped: skipped.sort((a, b) => a.line - b.line), cancels, removed: [...removed].filter((id) => !claims.has(id)) };
}

export interface Merged {
  claims: Claim[];
  added: number;
  changed: number;
  same: number;
  cancelled: number;
  /** Cancelling rows that match nothing, here or in the file. */
  unmatched: number[];
}

/** Adds a file to the claims already saved: cancelled claims come out, and a corrected one replaces the old. */
export function mergeClaims(saved: Claim[], { claims, cancels, removed }: ImportResult): Merged {
  const kept = new Map(saved.map((claim) => [claim.id, claim]));
  const unmatched: number[] = [];
  for (const id of removed) kept.delete(id);
  for (const row of cancels) {
    const id = findCancelled([...kept.keys()], row);
    if (id) kept.delete(id);
    else unmatched.push(row.line);
  }
  const cancelled = saved.length - kept.size;
  let [added, changed, same] = [0, 0, 0];
  for (const claim of claims) {
    const before = kept.get(claim.id);
    if (!before) added++;
    else if (before.cost !== claim.cost || before.quantity !== claim.quantity || before.plan !== claim.plan) changed++;
    else same++;
    kept.set(claim.id, claim);
  }
  return { claims: [...kept.values()], added, changed, same, cancelled, unmatched };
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
