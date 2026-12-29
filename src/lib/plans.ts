// How each plan takes a price appeal, and where that was read.
// Anything without a source is null or listed in `unverified`.

import type { Period, Plan } from '@/lib/types';

export const PLANS_CHECKED = '2026-12-29';

interface Source {
  label: string;
  url: string;
}

export interface PlanRule {
  channel: 'fax' | 'email' | 'portal';
  sendTo: string;
  alsoTakes: string[];
  /** The plan's own window. State law replaces it where there is one. */
  window: Period | null;
  windowNote: string;
  steps: string;
  unverified: string[];
  sources: Source[];
}

export const PLAN_RULES: Record<Plan, PlanRule> = {
  'CVS Caremark': {
    channel: 'portal',
    sendTo: 'https://rxservices.cvscaremark.com',
    alsoTakes: [],
    window: null,
    windowNote: 'Its manual gives no number of days, only "the period required by applicable Law".',
    steps: 'Sign in to the portal and copy the details from this letter into its appeal form.',
    unverified: [],
    sources: [{
      label: 'Caremark Provider Manual 2026, section 6.04',
      url: 'https://www.caremark.com/content/dam/enterprise/caremark/pdfs/pharmacists-and-medical-professionals/2026_caremark_provider_manual.pdf',
    }],
  },
  'Express Scripts': {
    channel: 'email',
    sendTo: 'MACDepartment@express-scripts.com',
    alsoTakes: ['https://prc.express-scripts.com'],
    window: null,
    windowNote: 'No published deadline was found.',
    steps: 'Email the letter with the wholesaler invoices attached.',
    unverified: ['The contacts come from Mississippi documents. Whether email is enough elsewhere is not confirmed.'],
    sources: [
      {
        label: 'Mississippi Board of Pharmacy, PBM appeal contacts, March 2026',
        url: 'https://www.mbp.ms.gov/sites/default/files/inline-images/PBM%20CONTACT%20INFORMATION%20FOR%20REIMBURSEMENT%20APPEALS_1.pdf',
      },
      {
        label: 'Express Scripts notice to Mississippi pharmacies, November 2024',
        url: 'https://mbp.ms.gov/sites/default/files/inline-images/Express%20Scripts%20Notice%20to%20Mississippi%20Pharmacies.pdf',
      },
    ],
  },
  'Humana': {
    channel: 'fax',
    sendTo: '855-381-1332',
    alsoTakes: ['PharmacyPricingReview@humana.com', 'Humana Pharmacist Portal'],
    window: { days: 60, unit: 'calendar' },
    windowNote: '60 calendar days from the first claim. Humana says this may vary by state.',
    steps: 'Fax the cover sheet, the letter and the invoices together.',
    unverified: ['The 60 days were read in Indiana Medicaid and Michigan Medicare-Medicaid documents. Other Humana plans were not confirmed.'],
    sources: [
      {
        label: 'Humana Indiana Medicaid pharmacy training 2027, page 10',
        url: 'https://assets.humana.com/is/content/humana/Medicaid%20Pharmacy%20Orientation%20and%20Annual%20Provider%20Training_Indianapdf',
      },
      { label: 'Humana Pharmacy Manual, Michigan, page 31', url: 'https://assets.humana.com/is/content/humana/MIHKJ6YENpdf' },
      { label: 'Humana Pharmacy Pricing Review Request form', url: 'https://assets.humana.com/is/content/humana/Pharmacy%20Pricing%20Review%20Request%20Formpdf' },
    ],
  },
  'OptumRx': {
    channel: 'portal',
    sendTo: 'https://professionals.optumrx.com',
    alsoTakes: [],
    window: { days: 30, unit: 'calendar' },
    windowNote: '30 days from the fill date, unless state law sets another period.',
    steps: 'OptumRx only takes its own spreadsheet. Paste these rows into it from row 13, then upload it to the portal.',
    unverified: ['OptumRx says "30 days" without saying which kind. The app uses calendar days, the shorter reading.'],
    sources: [
      {
        label: 'OptumRx MAC appeal submission guide',
        url: 'https://business.optum.com/en/support/professionalrx-resources/appeals-submission-guide.html',
      },
      {
        label: 'OptumRx MAC Reimbursement Review Form, revised March 25, 2026',
        url: 'https://business.optum.com/content/dam/noindex-resources/business/support-documents/manuals-guides/mac-appeal-submission-032526.xlsx',
      },
    ],
  },
  'Prime Therapeutics': {
    channel: 'email',
    sendTo: 'MACAppeals@primetherapeutics.com',
    alsoTakes: ['Fax 877-823-6373'],
    window: { days: 30, unit: 'business' },
    windowNote: '30 business days from the claim, unless state law sets another period.',
    steps: 'Email the letter with the original invoices attached.',
    unverified: [],
    sources: [
      {
        label: 'Prime Therapeutics Provider Manual, July 2026, page 26',
        url: 'https://www.primetherapeutics.com/documents/d/primetherapeutics/document-primeprovidermanual-july2026',
      },
      { label: 'Prime Therapeutics pharmacy tools', url: 'https://www.primetherapeutics.com/pharmacy-provider-tools' },
    ],
  },
};

/** What Tennessee's audits counted. Read in each report's "Observations" section. */
export interface TrackRecord {
  year: number;
  appeals: number;
  refused: number;
  reviewed: number;
  overturned: number;
  /** Price appeals on the same prescription in later months, and how many went back below the price just won. */
  repeat?: { appeals: number; reset: number };
  medianGain: number;
  url: string;
}

const TN_REPORTS = 'https://www.tn.gov/content/dam/tn/commerce/documents/insurance';

export const TENNESSEE_RECORD: Partial<Record<Plan, TrackRecord>> = {
  'Express Scripts': {
    year: 2023, appeals: 8714, refused: 7266, reviewed: 245, overturned: 209, repeat: { appeals: 480, reset: 355 }, medianGain: 21.36,
    url: `${TN_REPORTS}/companyexam/ExpressScriptsAdminLLC%20-EXAM04102025.pdf`,
  },
  'OptumRx': {
    year: 2024, appeals: 17405, refused: 8793, reviewed: 154, overturned: 56, medianGain: 12.64,
    url: `${TN_REPORTS}/pbm/pbm-audit-actions/OptumAuditReport_20260220.pdf`,
  },
  'CVS Caremark': {
    year: 2024, appeals: 11402, refused: 1710, reviewed: 259, overturned: 54, repeat: { appeals: 135, reset: 86 }, medianGain: 14.45,
    url: `${TN_REPORTS}/pbm/pbm-audit-actions/CaremarkReportAuditPackage_20260212.pdf`,
  },
};
