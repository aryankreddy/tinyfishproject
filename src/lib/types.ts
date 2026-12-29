/** The companies that run drug plans. The trade calls them PBMs; the app calls them plans. */
export type Plan = 'OptumRx' | 'Humana' | 'Express Scripts' | 'CVS Caremark' | 'Prime Therapeutics';

export const PLANS: readonly Plan[] = ['CVS Caremark', 'Express Scripts', 'Humana', 'OptumRx', 'Prime Therapeutics'];

/** Calendar days with no time, 'yyyy-MM-dd'. They sort and compare correctly as text. */
export type Day = string;

export type DayUnit = 'calendar' | 'business';

export interface Period {
  days: number;
  unit: DayUnit;
}

export interface Pharmacy {
  name: string;
  npi: string;
  ncpdp: string;
  state: string; // two letters; decides which state law applies
  phone: string;
  fax: string;
  email: string;
  address: string;
}

export interface Claim {
  id: string;
  rx: string;
  ndc: string; // 11 digits
  drug: string;
  quantity: number;
  filled: Day;
  plan: Plan;
  bin: string;
  pcn: string;
  medicare?: true; // the plan is run under Medicare, where state appeal laws may not apply
  paid: number; // dollars the pharmacy received, the patient's share included when the export lists it
  patient?: number; // the patient's share of `paid`
  cost: number; // dollars the pharmacy paid for the drug
}

/** `byState` marks a win the state ordered, and holds what the plan had paid before that. */
export type Answer = { result: 'paid'; amount: number; byState?: number } | { result: 'refused' };

/** One file sent to one plan. It can cover many claims, and each claim gets its own answer. */
export interface Appeal {
  id: string;
  plan: Plan;
  claimIds: string[];
  /** Every claim in the letter that went out. Differs from `claimIds` once a partly answered appeal is split. */
  sentWith?: string[];
  created: Day;
  sent: Day | null;
  answered: Day | null;
  answers: Record<string, Answer>;
  reviewAsked: Day | null; // the day refused claims went to the state
  reviewAnswered: Day | null;
}

/** What the user is working on: the sample pharmacy, or their own file. */
export interface Workspace {
  madeUp: boolean; // true for the sample and the practice file, so nothing made from them passes as real
  pharmacy: Pharmacy;
  claims: Claim[];
  appeals: Appeal[];
  day: Day;
}
