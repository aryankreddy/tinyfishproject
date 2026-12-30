// How long a pharmacy has to appeal in each state, how long the plan has to
// answer, and what comes after a refusal. Every number was read in the text of
// the law at the link given. Where the text is unclear, `note` says so and the
// app takes the reading that gives the earlier date.

import type { Period } from '@/lib/types';

export const LAWS_CHECKED = '2026-12-29';

export interface Link {
  label: string;
  url: string;
}

export interface Review {
  who: string;
  within: Period;
  /** Where to file, when it was found. */
  form?: Link;
  citation: string;
  url: string;
}

export interface StateLaw {
  name: string;
  /** Null when the state sets no window a pharmacy can count on. */
  window: Period | null;
  /** True when the plan's published window conflicts with the law, so neither gives a date to trust. */
  contractOnly?: true;
  /** True when the law sets a minimum, so the contract may give longer. */
  minimum?: boolean;
  /** What the law counts from. The app always counts from the fill date, the earliest of these. */
  countsFrom: string;
  /** Null when the law sets none, or counts it from something other than the appeal. */
  answer: Period | null;
  /** The law's own consequence when the plan answers late. */
  lateAnswerWins?: { citation: string; url: string };
  /** Who a pharmacy can turn to after a refusal. Only filled in where it was checked. */
  review?: Review;
  /** What must reach the plan with the appeal, besides the invoices, before its time to answer starts. */
  startsWith?: { form: Link; certify: string };
  /** Where the law bans paying below the pharmacy's own cost, what the letter asks for because of it. */
  actualCost?: { rule: string; ask: string };
  citation: string;
  url: string;
  also?: Link;
  note?: string;
}

const TN_TIMING = 'https://www.law.cornell.edu/regulations/tennessee/Tenn-Comp-R-Regs-0780-01-95-.05';

export const STATE_LAWS: Record<string, StateLaw> = {
  AL: {
    name: 'Alabama', window: null, countsFrom: '', answer: null,
    citation: 'Ala. Admin. Code 482-1-164', url: 'https://aldoi.gov/pdf/legal/164r-2026.pdf',
    note: 'No appeal window was found in the 2021 and 2025 acts or the 2026 insurance rule.',
  },
  AR: {
    name: 'Arkansas', window: { days: 30, unit: 'business' }, minimum: true, countsFrom: 'not stated',
    answer: { days: 30, unit: 'business' },
    citation: 'Ark. Code § 17-92-507(c)(4)', url: 'https://healthy.arkansas.gov/wp-content/uploads/Pharmacy-Statutes-5.12.25.pdf',
  },
  CA: {
    name: 'California', window: { days: 14, unit: 'business' }, minimum: true, countsFrom: 'payment',
    answer: { days: 7, unit: 'business' },
    citation: 'Cal. Bus. & Prof. Code § 4440(f)', url: 'https://california.public.law/codes/business_and_professions_code_section_4440',
    note: 'Read on an unofficial copy, because the official site was unavailable.',
  },
  GA: {
    name: 'Georgia', window: { days: 14, unit: 'calendar' }, countsFrom: 'payment', answer: { days: 14, unit: 'calendar' },
    citation: 'O.C.G.A. § 33-64-9(d)', url: 'https://law.onecle.com/georgia/title-33/33-64-9.html',
    note: 'Read on an unofficial 2016 copy. Check the current code before relying on it.',
  },
  IL: {
    name: 'Illinois', window: { days: 14, unit: 'calendar' }, countsFrom: 'the fill date', answer: null,
    citation: '215 ILCS 5/513b1(b)(4)', url: 'https://www.ilga.gov/Documents/legislation/ilcs/documents/021500050K513b1.htm',
    note: 'The plan has 14 calendar days to answer, counted from the claim and not the appeal, so the app sets no answer date.',
  },
  IA: {
    name: 'Iowa', window: { days: 30, unit: 'business' }, minimum: true, countsFrom: 'the claim',
    answer: { days: 7, unit: 'business' },
    citation: 'Iowa Code § 510B.8E', url: 'https://www.legis.iowa.gov/docs/code/510B.pdf',
    note: 'Part of a 2025 law that plans have challenged in court.',
  },
  KY: {
    name: 'Kentucky', window: { days: 60, unit: 'calendar' }, countsFrom: 'the claim', answer: { days: 10, unit: 'calendar' },
    review: {
      who: 'the Kentucky Department of Insurance', within: { days: 30, unit: 'calendar' },
      citation: '806 KAR 17:575 § 3', url: 'https://apps.legislature.ky.gov/law/kar/titles/806/017/575/',
    },
    citation: 'KRS 304.17A-162(1)(b)', url: 'https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=45114',
    note: 'The law says "days" without saying which kind. The app uses calendar days.',
  },
  LA: {
    name: 'Louisiana', window: { days: 15, unit: 'business' }, countsFrom: 'the fill date', answer: { days: 15, unit: 'business' },
    review: {
      who: 'the Louisiana Commissioner of Insurance', within: { days: 15, unit: 'business' },
      citation: 'La. R.S. 22:1865', url: 'https://legis.la.gov/legis/Law.aspx?d=919539',
    },
    citation: 'La. R.S. 22:1865', url: 'https://legis.la.gov/legis/Law.aspx?d=919539',
    also: { label: 'La. R.S. 22:1868', url: 'https://legis.la.gov/legis/Law.aspx?d=1430989' },
    note: 'Another section gives 15 days from payment, which usually comes after the fill.',
  },
  MN: {
    name: 'Minnesota', window: { days: 15, unit: 'business' }, countsFrom: 'the claim', answer: { days: 7, unit: 'business' },
    citation: 'Minn. Stat. § 62W.08(c)', url: 'https://www.revisor.mn.gov/statutes/cite/62W.08',
  },
  MS: {
    name: 'Mississippi', window: null, contractOnly: true, countsFrom: '', answer: { days: 30, unit: 'business' },
    citation: 'Miss. Code § 73-21-156(4)', url: 'https://www.mbp.ms.gov/sites/default/files/2023-09/73-21-156.pdf',
    note: 'The law says "less than thirty (30) business days", which caps the time and promises no minimum. Some plans publish a longer one, so the app shows no date. Look in the contract. Read on a 2023 copy.',
  },
  MO: {
    name: 'Missouri', window: { days: 14, unit: 'calendar' }, countsFrom: 'payment', answer: { days: 14, unit: 'calendar' },
    citation: 'Mo. Rev. Stat. § 376.388.5', url: 'https://revisor.mo.gov/main/OneSection.aspx?section=376.388',
  },
  NC: {
    name: 'North Carolina', window: { days: 10, unit: 'calendar' }, minimum: true, countsFrom: 'the fill date',
    answer: { days: 10, unit: 'calendar' },
    citation: 'N.C.G.S. § 58-56A-5(d)', url: 'https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_58/GS_58-56A-5.html',
  },
  OH: {
    name: 'Ohio', window: { days: 21, unit: 'calendar' }, countsFrom: 'the claim', answer: { days: 21, unit: 'calendar' },
    citation: 'Ohio R.C. 3957.25(A)(3)', url: 'https://codes.ohio.gov/ohio-revised-code/section-3957.25',
    note: 'The law says "days" without saying which kind. The app uses calendar days.',
  },
  OK: {
    name: 'Oklahoma', window: { days: 14, unit: 'calendar' }, countsFrom: 'the final adjusted payment', answer: { days: 10, unit: 'calendar' },
    citation: '59 O.S. § 360(A)(4)', url: 'https://www.oklegislature.gov/OK_Statutes/CompleteTitles/os59.pdf',
  },
  OR: {
    name: 'Oregon', window: { days: 30, unit: 'calendar' }, countsFrom: 'the claim', answer: { days: 7, unit: 'business' },
    citation: 'ORS 735.534', url: 'https://www.oregonlegislature.gov/bills_laws/ors/ors735.html',
    note: 'The law gives at least 60 days from payment, but also says an appeal must be completed within 30 calendar days of the claim. The app uses 30, the shorter.',
  },
  TN: {
    name: 'Tennessee', window: { days: 7, unit: 'business' }, countsFrom: 'the claim', answer: { days: 7, unit: 'business' },
    lateAnswerWins: { citation: 'Tenn. Comp. R. & Regs. 0780-01-95-.05(5)', url: TN_TIMING },
    review: {
      who: 'the Tennessee Department of Commerce and Insurance', within: { days: 30, unit: 'calendar' },
      citation: 'Tenn. Comp. R. & Regs. 0780-01-95-.06(2)', url: 'https://www.law.cornell.edu/regulations/tennessee/Tenn-Comp-R-Regs-0780-01-95-.06',
      form: { label: 'Where to file it', url: 'https://www.tn.gov/commerce/insurance/pbm.html' },
    },
    citation: 'Tenn. Comp. R. & Regs. 0780-01-95-.05', url: TN_TIMING,
    startsWith: {
      form: { label: 'Tennessee\'s standard appeal form', url: 'https://www.tn.gov/content/dam/tn/commerce/documents/insurance/pbm/StandardAppealForm012023.pdf' },
      certify: 'We certify that we have given you all invoices or other records showing our actual cost for each drug above, after all discounts, price concessions, rebates and other reductions received as of the date of this appeal.',
    },
    actualCost: {
      rule: 'Tennessee law does not allow a pharmacy benefits manager to pay a pharmacy less than its actual cost for a drug (Tenn. Code Ann. § 56-7-3206(c)(1)).',
      ask: 'Please raise each payment to at least our actual cost, and let us reverse and rebill each claim at no charge.',
    },
    note: 'The plan\'s 7 business days start once it has a completed appeal form, the invoices, and the pharmacy\'s statement that they show its true cost.',
  },
  TX: {
    name: 'Texas', window: { days: 10, unit: 'calendar' }, countsFrom: 'the claim', answer: { days: 10, unit: 'calendar' },
    citation: 'Tex. Ins. Code § 1369.357', url: 'https://tcss.legis.texas.gov/resources/IN/htm/IN.1369.htm',
    note: 'The law says "day" without saying which kind. The app uses calendar days.',
  },
  VA: {
    name: 'Virginia', window: { days: 14, unit: 'calendar' }, countsFrom: 'the claim', answer: { days: 14, unit: 'calendar' },
    citation: 'Va. Code § 38.2-3407.15:3(C)', url: 'https://law.lis.virginia.gov/vacode/title38.2/chapter34/section38.2-3407.15:3/',
    note: 'The law says "days" without saying which kind. The app uses calendar days.',
  },
};

export const OTHER_STATES: Record<string, string> = {
  AK: 'Alaska', AZ: 'Arizona', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida',
  HI: 'Hawaii', ID: 'Idaho', IN: 'Indiana', KS: 'Kansas', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  ND: 'North Dakota', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', UT: 'Utah',
  VT: 'Vermont', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

export function stateName(state: string): string {
  return STATE_LAWS[state]?.name ?? OTHER_STATES[state] ?? state;
}
