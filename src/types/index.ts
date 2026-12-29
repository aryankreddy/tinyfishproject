// =============================================================================
// RxRecoup — Type Definitions (Single Source of Truth)
// =============================================================================

// --- Union Types (never use raw strings for these) ---

export type PBMName =
  | 'OptumRx'
  | 'Humana'
  | 'Express Scripts'
  | 'CVS Caremark'
  | 'Prime Therapeutics';

export type ClaimStatus =
  | 'identified'
  | 'appealing'
  | 'submitted'
  | 'approved'
  | 'denied'
  | 'expired';

export type AppealStatus =
  | 'draft'
  | 'submitted'
  | 'pending'
  | 'approved'
  | 'denied';

export type SubmissionMethod = 'fax' | 'email' | 'portal';

export type TemplateFormat = 'excel' | 'pdf' | 'online_form' | 'letter';

export type PMSType = 'PioneerRx' | 'QS1' | 'BestRx' | 'other';

export type DeadlineType = 'business_days' | 'calendar_days';

// --- Core Entities ---

export interface Pharmacy {
  id: string;
  name: string;
  npi: string;
  ncpdp: string;
  state: string;
  contact_info: {
    phone: string;
    fax: string;
    email: string;
    address: string;
  };
  pms_type: PMSType;
  created_at: string; // ISO 8601
}

export interface Claim {
  id: string;
  pharmacy_id: string;
  rx_number: string;
  ndc: string;
  drug_name: string;
  quantity: number;
  fill_date: string; // yyyy-MM-dd
  pbm_name: PBMName;
  bin: string;
  pcn: string;
  group_number: string;
  member_id: string;
  state: string; // patient's state, from the CSV
  mac_reimbursement: number; // dollars — what PBM paid
  acquisition_cost: number;  // dollars — what pharmacy paid
  underwater_amount: number; // dollars — acquisition_cost - mac_reimbursement (0 if not underwater)
  appeal_eligible: boolean;       // underpaid, inside the deadline, not already sent
  appeal_deadline: string | null; // yyyy-MM-dd, last day to appeal; null when no deadline could be sourced
  status: ClaimStatus;
}

export interface Appeal {
  id: string;
  claim_id: string;
  pharmacy_id: string;
  pbm_name: PBMName;
  submission_method: SubmissionMethod;
  submission_channel_details: string; // fax number, email address, or portal URL
  appeal_document_path: string | null;
  invoice_document_path: string | null;
  submitted_at: string | null;       // ISO 8601
  status: AppealStatus;
  recovery_amount: number | null;    // dollars, if approved
  pbm_response_date: string | null;  // ISO 8601
}

export interface RuleSource {
  label: string;
  url: string;
  supports: string;
  checked: string; // yyyy-MM-dd
}

export interface PBMRule {
  id: string;
  pbm_name: PBMName;
  submission_method: SubmissionMethod;
  submission_target: string; // fax number, email, or portal URL
  other_channels: string[];
  template_format: TemplateFormat;
  deadline_days: number | null; // null when no source gives one
  deadline_type: DeadlineType | null;
  deadline_basis: 'state law' | 'insurer' | 'not found';
  deadline_note: string;
  applies_to: string;
  notes: string;
  unverified: string[];
  sources: RuleSource[];
}

// --- CSV Parsing ---

export interface ParseError {
  row: number;
  field: string;
  message: string;
  raw_value: string;
}

export interface ParseResult {
  claims: Claim[];
  errors: ParseError[];
  summary: {
    total_rows: number;
    parsed_successfully: number;
    error_count: number;
    underwater_count: number;
    total_underwater_amount: number;
  };
}

// --- Data Store ---

export interface ClaimsFilter {
  pbm_name?: PBMName;
  status?: ClaimStatus;
  underwater_only?: boolean;
  from_date?: string; // yyyy-MM-dd
  to_date?: string;   // yyyy-MM-dd
}

export interface AppealsFilter {
  pbm_name?: PBMName;
  status?: AppealStatus;
  pharmacy_id?: string;
}

// --- Recovery Metrics ---

export interface PBMRecoveryMetrics {
  underpaid: number;
  recovered: number;
}

export interface RecoveryMetrics {
  underpaid_claims: number;
  total_underpaid: number;
  total_recovered: number;
  appeals_waiting: number;
  appeals_approved: number;
  by_pbm: Record<PBMName, PBMRecoveryMetrics>;
}

/** The date the app treats as today, and whether the loaded claims are the sample set. */
export interface DataContext {
  as_of: string; // yyyy-MM-dd
  is_sample: boolean;
}

// --- TinyFish SSE Events (matches docs.tinyfish.ai API spec) ---

export interface TinyFishStartedEvent {
  type: 'STARTED';
  runId: string;
  timestamp: string; // ISO 8601
}

export interface TinyFishStreamingUrlEvent {
  type: 'STREAMING_URL';
  runId: string;
  streamingUrl: string;
  timestamp: string; // ISO 8601
}

export interface TinyFishProgressEvent {
  type: 'PROGRESS';
  runId: string;
  purpose: string;
  timestamp: string; // ISO 8601
}

export interface TinyFishCompleteEvent {
  type: 'COMPLETE';
  runId: string;
  status: 'COMPLETED' | 'FAILED' | 'CANCELLED';
  error?: string;
  help_url?: string;
  help_message?: string;
  resultJson: unknown | null;
  timestamp: string; // ISO 8601
}

export interface TinyFishHeartbeatEvent {
  type: 'HEARTBEAT';
  timestamp: string; // ISO 8601
}

export type TinyFishEvent =
  | TinyFishStartedEvent
  | TinyFishStreamingUrlEvent
  | TinyFishProgressEvent
  | TinyFishCompleteEvent
  | TinyFishHeartbeatEvent;

// TinyFish API error response shape
export interface TinyFishApiError {
  error: {
    code: 'MISSING_API_KEY' | 'INVALID_API_KEY' | 'INVALID_INPUT'
      | 'RATE_LIMIT_EXCEEDED' | 'INTERNAL_ERROR' | 'UNAUTHORIZED'
      | 'FORBIDDEN' | 'NOT_FOUND';
    message: string;
    details: unknown | null;
  };
}

// --- API Response Shape ---

export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}
