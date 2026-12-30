// The sample pharmacy. The pharmacy, its claims and its past appeals are made up.

import type { Answer, Appeal, Claim, Day, Pharmacy, Plan, Workspace } from '@/lib/types';
import { guessColumns, readClaims, readTable } from '@/lib/import';
import { lastDay } from '@/lib/desk';
import { round } from '@/lib/money';

/** The sample's claims end on February 25, 2026, so its story starts the next day. */
export const SAMPLE_DAY: Day = '2026-02-26';
export const SAMPLE_LAST_DAY: Day = '2026-04-30';

export const SAMPLE_PHARMACY: Pharmacy = {
  name: 'Main Street Pharmacy',
  npi: '1234567890',
  ncpdp: '0123456',
  state: 'TN',
  phone: '(615) 555-0142',
  fax: '(615) 555-0143',
  email: 'appeals@example.com',
  address: '1247 Main Street, Nashville, TN 37201',
  wholesaler: 'Example Drug Wholesale',
};

export function sampleClaims(csv: string): Claim[] {
  const table = readTable(csv);
  if (!table) throw new Error('The sample file is empty');
  return readClaims(table, guessColumns(table.headers)).claims;
}

/** Past appeals, so every stage has something in it. `refuse` says which of the answers were a no. */
const HISTORY: { plan: Plan; sent: Day; answered: Day | null; refuse?: (index: number) => boolean }[] = [
  { plan: 'CVS Caremark', sent: '2026-01-21', answered: '2026-01-29', refuse: (i) => i % 5 === 4 },
  { plan: 'Express Scripts', sent: '2026-01-23', answered: '2026-02-02', refuse: (i) => i !== 1 },
  { plan: 'Prime Therapeutics', sent: '2026-02-04', answered: '2026-02-12', refuse: (i) => i % 3 === 2 },
  { plan: 'OptumRx', sent: '2026-02-13', answered: null },
  { plan: 'Express Scripts', sent: '2026-02-20', answered: null },
];

function pastAppeal(claims: Claim[], { plan, sent, answered, refuse }: (typeof HISTORY)[number]): Appeal {
  const included = claims
    .filter((claim) => claim.plan === plan && claim.cost - claim.paid >= 1 && claim.filled < sent && lastDay(claim, SAMPLE_PHARMACY.state)! >= sent)
    .sort((a, b) => b.cost - b.paid - (a.cost - a.paid));
  const answers = included.map((claim, i): [string, Answer] => [
    claim.id,
    refuse?.(i) ? { result: 'refused', reason: 'cheaper' } : { result: 'paid', amount: round(claim.cost - claim.paid) },
  ]);
  return {
    id: `sample-${plan.toLowerCase().replaceAll(' ', '-')}-${sent}`,
    plan, claimIds: included.map((claim) => claim.id), created: sent, sent, answered,
    answers: answered ? Object.fromEntries(answers) : {}, reviewAsked: null, reviewAnswered: null,
  };
}

export function sampleWorkspace(claims: Claim[]): Workspace {
  return { madeUp: true, pharmacy: SAMPLE_PHARMACY, claims, appeals: HISTORY.map((past) => pastAppeal(claims, past)), day: SAMPLE_DAY };
}
