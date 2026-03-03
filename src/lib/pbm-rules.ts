// =============================================================================
// PBM Rules Engine — Deadlines, submission methods, and state exceptions
// Source of truth for all PBM-specific appeal requirements
// =============================================================================

import type { PBMName, PBMRule, Claim, DeadlineType, SubmissionMethod, TemplateFormat } from '@/types';

// --- Static Rules Database ---

interface PBMRuleConfig {
  pbm_name: PBMName;
  default: {
    submission_method: SubmissionMethod;
    submission_target: string;
    template_format: TemplateFormat;
    deadline_days: number;
    deadline_type: DeadlineType;
    required_fields: string[];
    notes: string;
  };
  state_overrides?: Record<string, {
    submission_method: SubmissionMethod;
    submission_target: string;
    notes: string;
  }>;
}

const PBM_RULES_DB: Record<PBMName, PBMRuleConfig> = {
  'OptumRx': {
    pbm_name: 'OptumRx',
    default: {
      submission_method: 'portal',
      submission_target: 'https://business.optumrx.com',
      template_format: 'excel',
      deadline_days: 30,
      deadline_type: 'business_days',
      required_fields: [
        'Pharmacy NPI', 'Pharmacy Name', 'NDC', 'Drug Name', 'Quantity',
        'Fill Date', 'Rx Number', 'BIN', 'PCN', 'Group Number',
        'Member ID', 'MAC Reimbursement', 'Acquisition Cost', 'Difference',
        'Invoice Date', 'Invoice Number', 'Wholesaler Name', 'Notes',
      ],
      notes: 'Excel template upload via OptumID portal. 18 columns A-R. One review per claim — final and non-reviewable. Template must be exact format.',
    },
    state_overrides: {
      'AR': {
        submission_method: 'email',
        submission_target: 'MAC@Optum.com',
        notes: 'Arkansas state exception — submit via email to MAC@Optum.com instead of portal.',
      },
      'TN': {
        submission_method: 'email',
        submission_target: 'MAC@Optum.com',
        notes: 'Tennessee state exception — submit via email to MAC@Optum.com instead of portal.',
      },
    },
  },

  'Humana': {
    pbm_name: 'Humana',
    default: {
      submission_method: 'fax',
      submission_target: '855-381-1332',
      template_format: 'pdf',
      deadline_days: 180,
      deadline_type: 'calendar_days',
      required_fields: [
        'Pharmacy NPI', 'Pharmacy Name', 'NDC', 'Drug Name', 'Quantity',
        'Fill Date', 'MAC Reimbursement', 'Acquisition Cost', 'Wholesale Invoice',
      ],
      notes: 'Fax only to 855-381-1332. Expedited appeals: download form, check expedited box, fax. Mail alternative: Humana Expedited Appeals Unit, PO Box 14165, Lexington KY 40512-4165.',
    },
  },

  'Prime Therapeutics': {
    pbm_name: 'Prime Therapeutics',
    default: {
      submission_method: 'email',
      submission_target: 'macappeals@primetherapeutics.com',
      template_format: 'pdf',
      deadline_days: 30,
      deadline_type: 'calendar_days',
      required_fields: [
        'Pharmacy NPI', 'Pharmacy Name', 'NDC', 'Drug Name', 'Quantity',
        'Fill Date', 'MAC Reimbursement', 'Acquisition Cost', 'Wholesale Invoice',
      ],
      notes: 'Email or fax with standardized appeal form. 30 calendar days from fill date.',
    },
  },

  'CVS Caremark': {
    pbm_name: 'CVS Caremark',
    default: {
      submission_method: 'portal',
      submission_target: 'https://rxservices.cvscaremark.com',
      template_format: 'online_form',
      deadline_days: 30,
      deadline_type: 'business_days',
      required_fields: [
        'Pharmacy NPI', 'NDC', 'Drug Name', 'Fill Date',
        'MAC Reimbursement', 'Acquisition Cost', 'Wholesale Invoice',
      ],
      notes: 'Online form via rxservices.cvscaremark.com. Requires authenticated session. 30 business days from fill date.',
    },
  },

  'Express Scripts': {
    pbm_name: 'Express Scripts',
    default: {
      submission_method: 'fax',
      submission_target: '800-753-2851',
      template_format: 'pdf',
      deadline_days: 45,
      deadline_type: 'calendar_days',
      required_fields: [
        'Pharmacy NPI', 'Pharmacy Name', 'NDC', 'Drug Name', 'Quantity',
        'Fill Date', 'MAC Reimbursement', 'Acquisition Cost',
        'Wholesale Invoice', 'Fax Cover Sheet',
      ],
      notes: 'Hybrid — online form + printed fax cover sheet with wholesale invoice. Most-cited offender (54% of pharmacists name ESI as worst). 45 calendar days from fill date.',
    },
  },
};

// --- Business Day Calculation ---

function addBusinessDays(date: Date, days: number): Date {
  const result = new Date(date);
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const dayOfWeek = result.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      added++;
    }
  }
  return result;
}

function addCalendarDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

// --- Public API ---

let ruleIdCounter = 0;
function generateRuleId(): string {
  ruleIdCounter++;
  return `rule-${ruleIdCounter}`;
}

export function getSubmissionRequirements(pbmName: PBMName, state: string): PBMRule {
  const config = PBM_RULES_DB[pbmName];
  const stateUpper = state.toUpperCase().trim();
  const override = config.state_overrides?.[stateUpper];

  const method = override?.submission_method ?? config.default.submission_method;
  const target = override?.submission_target ?? config.default.submission_target;
  const notes = override?.notes ?? config.default.notes;

  return {
    id: generateRuleId(),
    pbm_name: pbmName,
    state: override ? stateUpper : null,
    submission_method: method,
    submission_target: target,
    required_fields: config.default.required_fields,
    template_format: config.default.template_format,
    deadline_days: config.default.deadline_days,
    deadline_type: config.default.deadline_type,
    notes,
  };
}

export function calculateAppealDeadline(fillDate: Date, pbmName: PBMName, _state: string): Date {
  const config = PBM_RULES_DB[pbmName];
  if (config.default.deadline_type === 'business_days') {
    return addBusinessDays(fillDate, config.default.deadline_days);
  }
  return addCalendarDays(fillDate, config.default.deadline_days);
}

export function isAppealEligible(
  fillDate: Date,
  pbmName: PBMName,
  state: string,
  referenceDate?: Date
): boolean {
  const now = referenceDate ?? new Date();
  const deadline = calculateAppealDeadline(fillDate, pbmName, state);
  return deadline > now;
}

export function enrichClaimsWithDeadlines(claims: Claim[]): Claim[] {
  const now = new Date();
  return claims.map((claim) => {
    const fillDate = new Date(claim.fill_date);
    const deadline = calculateAppealDeadline(fillDate, claim.pbm_name, claim.state);
    const eligible = claim.underwater_amount > 0 && deadline > now;

    return {
      ...claim,
      appeal_deadline: deadline.toISOString(),
      appeal_eligible: eligible,
    };
  });
}

export function getAllPBMNames(): PBMName[] {
  return Object.keys(PBM_RULES_DB) as PBMName[];
}

export function getDeadlineDaysRemaining(deadlineISO: string, referenceDate?: Date): number {
  const now = referenceDate ?? new Date();
  const deadline = new Date(deadlineISO);
  const diffMs = deadline.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}
