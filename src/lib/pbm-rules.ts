// =============================================================================
// Insurer rules: how each plan takes a price appeal, by when, and where that
// was read. Anything without a source is null or listed in `unverified`.
// All links were opened and read on the date in CHECKED.
// =============================================================================

import type { Claim, DeadlineType, PBMName, PBMRule, RuleSource } from '@/types';
import { addToDay, daysUntil } from '@/lib/dates';

const CHECKED = '2026-12-29';

function source(label: string, url: string, supports: string): RuleSource {
  return { label, url, supports, checked: CHECKED };
}

const MISSISSIPPI_ROSTER_URL =
  'https://www.mbp.ms.gov/sites/default/files/inline-images/PBM%20CONTACT%20INFORMATION%20FOR%20REIMBURSEMENT%20APPEALS_1.pdf';

function mississippiRoster(supports: string): RuleSource {
  return source('Mississippi Board of Pharmacy, PBM appeal contacts (updated Mar 17, 2026)', MISSISSIPPI_ROSTER_URL, supports);
}

interface Deadline {
  days: number;
  type: DeadlineType;
}

type InsurerRule = Pick<
  PBMRule,
  'submission_method' | 'submission_target' | 'other_channels' | 'template_format' | 'applies_to' | 'notes' | 'unverified' | 'sources'
> & { deadline: Deadline | null; deadline_note: string };

const INSURER_RULES: Record<PBMName, InsurerRule> = {
  'OptumRx': {
    submission_method: 'portal',
    submission_target: 'https://professionals.optumrx.com',
    other_channels: [],
    template_format: 'excel',
    deadline: { days: 30, type: 'calendar_days' },
    deadline_note: '30 days from the fill date, unless state law sets another period.',
    applies_to: 'All states, with extra fields for some. OptumRx only reviews its own spreadsheet, and reviews each claim once.',
    notes: 'Sign in with an OptumID and upload the spreadsheet. Tennessee also needs the wholesaler name in column J, and invoices can be emailed to MAC@Optum.com.',
    unverified: ['OptumRx says "30 days" without saying calendar or business. The app uses calendar days, the shorter reading.'],
    sources: [
      source('OptumRx MAC Appeal Submission Guide and FAQ', 'https://business.optum.com/en/support/professionalrx-resources/appeals-submission-guide.html', 'Deadline, portal, one review per claim, state fields'),
      source('OptumRx MAC Reimbursement Review Form (revised Mar 25, 2026)', 'https://business.optum.com/content/dam/noindex-resources/business/support-documents/manuals-guides/mac-appeal-submission-032526.xlsx', 'Columns A to R'),
    ],
  },

  'Humana': {
    submission_method: 'fax',
    submission_target: '855-381-1332',
    other_channels: ['PharmacyPricingReview@humana.com', 'Humana Pharmacist Portal'],
    template_format: 'pdf',
    deadline: { days: 60, type: 'calendar_days' },
    deadline_note: '60 calendar days from the initial claim. Humana says timelines may vary by state.',
    applies_to: 'Read in the Indiana Medicaid and Michigan dual-eligible (Medicare and Medicaid) pharmacy documents.',
    notes: 'Humana also has its own Pharmacy Pricing Review Request form.',
    unverified: ['The 60-day window for other Humana plans.'],
    sources: [
      source('Humana Indiana Medicaid pharmacy training 2027, page 10', 'https://assets.humana.com/is/content/humana/Medicaid%20Pharmacy%20Orientation%20and%20Annual%20Provider%20Training_Indianapdf', 'Deadline, fax, email, portal'),
      source('Humana Pharmacy Manual, Michigan dual-eligible plan, page 31', 'https://assets.humana.com/is/content/humana/MIHKJ6YENpdf', 'Deadline, fax, email, required details'),
      source('Humana Pharmacy Pricing Review Request form', 'https://assets.humana.com/is/content/humana/Pharmacy%20Pricing%20Review%20Request%20Formpdf', 'Fax, email'),
    ],
  },

  'Prime Therapeutics': {
    submission_method: 'email',
    submission_target: 'MACAppeals@primetherapeutics.com',
    other_channels: ['Fax 877-823-6373 (include an email address for the reply)'],
    template_format: 'pdf',
    deadline: { days: 30, type: 'business_days' },
    deadline_note: '30 business days from the claim date when state law sets no period.',
    applies_to: 'All states. Prime follows the state period where there is one.',
    notes: 'Attach the original invoice. Claims paid under an Express Scripts contract go to prc.express-scripts.com instead.',
    unverified: [],
    sources: [
      source('Prime Therapeutics Provider Manual, July 2026, page 26', 'https://www.primetherapeutics.com/documents/d/primetherapeutics/document-primeprovidermanual-july2026', 'Deadline, email, fax'),
      source('Prime Therapeutics pharmacy and provider tools', 'https://www.primetherapeutics.com/pharmacy-provider-tools', 'Email, fax, required details, Express Scripts exception'),
    ],
  },

  'CVS Caremark': {
    submission_method: 'portal',
    submission_target: 'https://rxservices.cvscaremark.com',
    other_channels: [],
    template_format: 'online_form',
    deadline: null,
    deadline_note: 'Caremark gives no number of days. Its manual says "the period required by applicable Law".',
    applies_to: 'Independent pharmacies in all states. Chains can file through their headquarters.',
    notes: 'Caremark takes appeals on a form inside its portal. The letter holds the details to enter there.',
    unverified: ['The deadline in states whose law has not been checked.'],
    sources: [
      source('Caremark Provider Manual 2026, section 6.04', 'https://www.caremark.com/content/dam/enterprise/caremark/pdfs/pharmacists-and-medical-professionals/2026_caremark_provider_manual.pdf', 'Portal, deadline wording, required details'),
    ],
  },

  'Express Scripts': {
    submission_method: 'email',
    submission_target: 'MACDepartment@express-scripts.com',
    other_channels: ['https://prc.express-scripts.com'],
    template_format: 'pdf',
    deadline: null,
    deadline_note: 'No published Express Scripts deadline was found.',
    applies_to: 'Contacts come from Mississippi documents.',
    notes: 'Attach the wholesaler invoice.',
    unverified: ['Whether email alone is enough outside Mississippi.', 'The deadline in states whose law has not been checked.'],
    sources: [
      mississippiRoster('Email, portal'),
      source('Express Scripts notice to Mississippi pharmacies, Nov 2024', 'https://mbp.ms.gov/sites/default/files/inline-images/Express%20Scripts%20Notice%20to%20Mississippi%20Pharmacies.pdf', 'Email, invoice requirement (a one-time process for older claims)'),
    ],
  },
};

// State law replaces the insurer's own deadline. The pharmacy's state decides, not the patient's.
// Only Tennessee has been checked, because the sample pharmacy is there.

interface StateLaw {
  name: string;
  citation: string;
  deadline: Deadline;
  note: string;
  source: RuleSource;
}

const STATE_LAWS: Record<string, StateLaw> = {
  TN: {
    name: 'Tennessee',
    citation: 'Tenn. Comp. R. & Regs. 0780-01-95-.05',
    deadline: { days: 7, type: 'business_days' },
    note: 'Tennessee gives a pharmacy 7 business days from submitting the claim. The app counts from the fill date and does not know whether a claim is under a federal plan, where state law may not apply.',
    source: source('Tenn. Comp. R. & Regs. 0780-01-95-.05', 'https://www.law.cornell.edu/regulations/tennessee/Tenn-Comp-R-Regs-0780-01-95-.05', 'Deadline for every pharmacy doing business in Tennessee'),
  },
};

// --- Public API ---

export function getStateLaw(pharmacyState: string): StateLaw | null {
  return STATE_LAWS[pharmacyState.trim().toUpperCase()] ?? null;
}

export function getSubmissionRequirements(pbmName: PBMName, pharmacyState: string): PBMRule {
  const { deadline: insurerDeadline, deadline_note, sources, ...rule } = INSURER_RULES[pbmName];
  const law = getStateLaw(pharmacyState);
  const deadline = law?.deadline ?? insurerDeadline;

  return {
    ...rule,
    id: `${pbmName}-${law ? pharmacyState.trim().toUpperCase() : 'default'}`,
    pbm_name: pbmName,
    deadline_days: deadline?.days ?? null,
    deadline_type: deadline?.type ?? null,
    deadline_basis: law ? 'state law' : insurerDeadline ? 'insurer' : 'not found',
    deadline_note: law?.note ?? deadline_note,
    sources: law ? [law.source, ...sources] : sources,
  };
}

/** The last day an appeal can be filed, or null when no source gives a deadline. */
export function calculateAppealDeadline(fillDay: string, pbmName: PBMName, pharmacyState: string): string | null {
  const { deadline_days, deadline_type } = getSubmissionRequirements(pbmName, pharmacyState);
  if (deadline_days === null || deadline_type === null) return null;
  return addToDay(fillDay, deadline_days, deadline_type);
}

/** Sets the deadline, and whether the claim can still be appealed on `asOf`. The deadline day itself counts. */
export function applyDeadline(claim: Claim, pharmacyState: string, asOf: string): Claim {
  const deadline = calculateAppealDeadline(claim.fill_date, claim.pbm_name, pharmacyState);
  const underpaid = claim.underwater_amount > 0;
  const open = deadline !== null && daysUntil(deadline, asOf) >= 0;
  const unsent = claim.status === 'identified' || claim.status === 'appealing';

  return {
    ...claim,
    appeal_deadline: deadline,
    appeal_eligible: underpaid && open && unsent,
    status: underpaid && unsent && deadline !== null && !open ? 'expired' : claim.status,
  };
}

export function getAllPBMNames(): PBMName[] {
  return Object.keys(INSURER_RULES) as PBMName[];
}
