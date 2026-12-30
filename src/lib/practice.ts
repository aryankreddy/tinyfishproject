// A practice file that looks like a real pharmacy report: a title above the
// headers, unfamiliar column names, dollar signs, and rows that cannot be used.
// It is the sample claims with their dates moved up to today, so some are still open.

import Papa from 'papaparse';
import type { Claim, Day } from '@/lib/types';
import { addDay, daysBetween, formatDay } from '@/lib/dates';
import { SAMPLE_DAY } from '@/lib/sample';

const PLAN_NAMES: Record<Claim['plan'], string> = {
  'CVS Caremark': 'CAREMARK PCS', 'Express Scripts': 'ESI COMMERCIAL', 'Humana': 'HUMANA PART D', 'OptumRx': 'OPTUM RX', 'Prime Therapeutics': 'BLUECROSS TN',
};

const dashed = (ndc: string) => `${ndc.slice(0, 5)}-${ndc.slice(5, 9)}-${ndc.slice(9)}`;

export function practiceFile(claims: Claim[], today: Day): string {
  const shift = daysBetween(SAMPLE_DAY, today);
  // Some Express Scripts claims become Humana Part D, so the file has Medicare claims in it.
  const planName = (claim: Claim) => (claim.plan === 'Express Scripts' && Number(claim.rx) % 2 ? PLAN_NAMES.Humana : PLAN_NAMES[claim.plan]);
  const row = (claim: Claim, change: Partial<Record<'paid' | 'cost' | 'filled', string>> = {}) => [
    change.filled ?? formatDay(addDay(claim.filled, shift), 'M/d/yy'), claim.rx, claim.drug.toUpperCase(), dashed(claim.ndc), String(claim.quantity),
    planName(claim), change.paid ?? `$${claim.paid.toFixed(2)}`, change.cost ?? `$${claim.cost.toFixed(2)}`,
  ];

  const recent = claims.slice(-160);
  const rows = recent.map((claim, i) => {
    if (i % 53 === 12) return row(claim, { cost: '' });
    if (i % 71 === 30) return row(claim, { filled: 'see note' });
    return row(claim);
  });
  const [cancelled, repeated, another] = [recent[5]!, recent[40]!, recent[90]!];
  rows.push(row(repeated), row(another), row(cancelled, { paid: `($${cancelled.paid.toFixed(2)})` }), ['TOTAL', '', '', '', '', '', '', '']);

  return Papa.unparse([
    ['THIRD PARTY REMITTANCE DETAIL'],
    [`Printed ${formatDay(today, 'MMM d, yyyy')}. Made-up claims for practice.`],
    [],
    ['Date Filled', 'Rx #', 'Item Description', 'NDC', 'Qty Disp', 'Third Party', 'TP Remit Amt', 'Acq Cost'],
    ...rows,
  ]);
}
