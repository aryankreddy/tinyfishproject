#!/usr/bin/env tsx
// =============================================================================
// Synthetic Claims Data Generator — v2
// Produces 500 pharmacy claims for "Main Street Pharmacy" in Nashville, TN.
//
// Key realism rules:
//   1. Acquisition cost = per-unit NADAC-based cost × quantity dispensed
//   2. Per-unit cost variance is 1.0–1.8x per drug (different manufacturers)
//   3. State distribution reflects a Nashville TN pharmacy's patient base
//   4. Quantities are drug-appropriate (acute vs maintenance, schedule constraints)
//   5. PBM underwater patterns reflect real MAC pricing behavior
//
// Usage: npx tsx scripts/generate-synthetic-data.ts
// Output: public/sample-data/synthetic-claims.csv
// =============================================================================

import { writeFileSync } from 'fs';
import { resolve } from 'path';

type PBMName = 'OptumRx' | 'Humana' | 'Express Scripts' | 'CVS Caremark' | 'Prime Therapeutics';

// =============================================================================
// DRUG CATALOG — NADAC-sourced per-unit acquisition costs
// =============================================================================
// Per-unit costs sourced from CMS NADAC survey data and pharmacy industry
// references. Each drug has a base NADAC per-unit cost; actual pharmacy
// acquisition varies ~1.0–1.8x based on wholesaler, buying group, and volume.
//
// Drug types:
//   maintenance — chronic, typically 30/90-day fills
//   acute       — short course, typically 7/10/14/20/21-day fills
//   controlled  — schedule II-V, typically 30-day max per fill

interface Drug {
  name: string;
  ndcPrefix: string;        // labeler code (first 5 digits)
  nadacPerUnit: number;     // base NADAC per-unit cost in dollars
  type: 'maintenance' | 'acute' | 'controlled';
  tier: 'low' | 'mid' | 'high'; // cost tier for underwater weighting
}

const DRUGS: Drug[] = [
  // --- Low-cost maintenance generics (NADAC < $0.15/unit) ---
  { name: 'Lisinopril 10mg',           ndcPrefix: '68180', nadacPerUnit: 0.03,  type: 'maintenance', tier: 'low' },
  { name: 'Amlodipine 5mg',            ndcPrefix: '00093', nadacPerUnit: 0.03,  type: 'maintenance', tier: 'low' },
  { name: 'Metformin 500mg',           ndcPrefix: '00591', nadacPerUnit: 0.03,  type: 'maintenance', tier: 'low' },
  { name: 'Atorvastatin 20mg',         ndcPrefix: '00378', nadacPerUnit: 0.05,  type: 'maintenance', tier: 'low' },
  { name: 'Losartan 50mg',             ndcPrefix: '00781', nadacPerUnit: 0.05,  type: 'maintenance', tier: 'low' },
  { name: 'Hydrochlorothiazide 25mg',  ndcPrefix: '00591', nadacPerUnit: 0.02,  type: 'maintenance', tier: 'low' },
  { name: 'Omeprazole 20mg',           ndcPrefix: '62175', nadacPerUnit: 0.04,  type: 'maintenance', tier: 'low' },
  { name: 'Sertraline 50mg',           ndcPrefix: '16714', nadacPerUnit: 0.04,  type: 'maintenance', tier: 'low' },
  { name: 'Fluoxetine 20mg',           ndcPrefix: '00591', nadacPerUnit: 0.03,  type: 'maintenance', tier: 'low' },
  { name: 'Trazodone 50mg',            ndcPrefix: '50111', nadacPerUnit: 0.03,  type: 'maintenance', tier: 'low' },
  { name: 'Carvedilol 12.5mg',         ndcPrefix: '65862', nadacPerUnit: 0.04,  type: 'maintenance', tier: 'low' },
  { name: 'Allopurinol 100mg',         ndcPrefix: '00781', nadacPerUnit: 0.03,  type: 'maintenance', tier: 'low' },
  { name: 'Clopidogrel 75mg',          ndcPrefix: '68180', nadacPerUnit: 0.05,  type: 'maintenance', tier: 'low' },

  // --- Mid-cost generics (NADAC $0.15–$0.80/unit) ---
  { name: 'Escitalopram 10mg',         ndcPrefix: '65862', nadacPerUnit: 0.08,  type: 'maintenance', tier: 'mid' },
  { name: 'Gabapentin 300mg',          ndcPrefix: '27241', nadacPerUnit: 0.06,  type: 'maintenance', tier: 'mid' },
  { name: 'Levothyroxine 50mcg',       ndcPrefix: '00378', nadacPerUnit: 0.15,  type: 'maintenance', tier: 'mid' },
  { name: 'Metoprolol Succinate 50mg', ndcPrefix: '68382', nadacPerUnit: 0.10,  type: 'maintenance', tier: 'mid' },
  { name: 'Montelukast 10mg',          ndcPrefix: '00093', nadacPerUnit: 0.12,  type: 'maintenance', tier: 'mid' },
  { name: 'Pantoprazole 40mg',         ndcPrefix: '00093', nadacPerUnit: 0.07,  type: 'maintenance', tier: 'mid' },
  { name: 'Rosuvastatin 10mg',         ndcPrefix: '43547', nadacPerUnit: 0.08,  type: 'maintenance', tier: 'mid' },
  { name: 'Tamsulosin 0.4mg',          ndcPrefix: '00591', nadacPerUnit: 0.08,  type: 'maintenance', tier: 'mid' },
  { name: 'Meloxicam 15mg',            ndcPrefix: '68382', nadacPerUnit: 0.05,  type: 'maintenance', tier: 'mid' },
  { name: 'Topiramate 100mg',          ndcPrefix: '65862', nadacPerUnit: 0.09,  type: 'maintenance', tier: 'mid' },
  { name: 'Lamotrigine 200mg',         ndcPrefix: '68382', nadacPerUnit: 0.18,  type: 'maintenance', tier: 'mid' },
  { name: 'Finasteride 5mg',           ndcPrefix: '00781', nadacPerUnit: 0.10,  type: 'maintenance', tier: 'mid' },
  { name: 'Prednisone 10mg',           ndcPrefix: '00591', nadacPerUnit: 0.06,  type: 'acute',       tier: 'mid' },
  { name: 'Amoxicillin 500mg',         ndcPrefix: '65862', nadacPerUnit: 0.07,  type: 'acute',       tier: 'mid' },
  { name: 'Doxycycline 100mg',         ndcPrefix: '62175', nadacPerUnit: 0.18,  type: 'acute',       tier: 'mid' },

  // --- High-cost generics ---
  // "High" = per-fill acquisition cost typically > $15 at standard quantities
  // These are the drugs PBMs most aggressively under-reimburse via MAC
  { name: 'Pregabalin 75mg',           ndcPrefix: '00591', nadacPerUnit: 1.42,  type: 'maintenance', tier: 'high' },
  { name: 'Venlafaxine ER 150mg',      ndcPrefix: '68382', nadacPerUnit: 0.85,  type: 'maintenance', tier: 'high' },
  { name: 'Aripiprazole 10mg',         ndcPrefix: '65862', nadacPerUnit: 0.48,  type: 'maintenance', tier: 'high' },
  { name: 'Quetiapine 100mg',          ndcPrefix: '00591', nadacPerUnit: 0.30,  type: 'maintenance', tier: 'high' },
  { name: 'Bupropion XL 150mg',        ndcPrefix: '29300', nadacPerUnit: 0.38,  type: 'maintenance', tier: 'high' },
  { name: 'Methylphenidate ER 36mg',   ndcPrefix: '00378', nadacPerUnit: 2.85,  type: 'controlled',  tier: 'high' },
  { name: 'Amphetamine Salt Combo 20mg', ndcPrefix: '00555', nadacPerUnit: 0.58, type: 'controlled',  tier: 'high' },
  { name: 'Lisdexamfetamine 40mg',     ndcPrefix: '59148', nadacPerUnit: 3.20,  type: 'controlled',  tier: 'high' },
  { name: 'Ezetimibe 10mg',            ndcPrefix: '68180', nadacPerUnit: 0.38,  type: 'maintenance', tier: 'high' },
  { name: 'Olmesartan 40mg',           ndcPrefix: '65862', nadacPerUnit: 0.42,  type: 'maintenance', tier: 'high' },
  { name: 'Sumatriptan 50mg',          ndcPrefix: '16714', nadacPerUnit: 0.92,  type: 'acute',       tier: 'high' },
  { name: 'Valacyclovir 1g',           ndcPrefix: '68180', nadacPerUnit: 0.65,  type: 'acute',       tier: 'high' },

  // Reclassified to mid (per-fill < $15 at standard quantities)
  { name: 'Atorvastatin 80mg',         ndcPrefix: '00378', nadacPerUnit: 0.12,  type: 'maintenance', tier: 'mid' },
  { name: 'Duloxetine 60mg',           ndcPrefix: '00228', nadacPerUnit: 0.14,  type: 'maintenance', tier: 'mid' },
  { name: 'Duloxetine 30mg',           ndcPrefix: '00228', nadacPerUnit: 0.11,  type: 'maintenance', tier: 'mid' },
  { name: 'Metformin ER 750mg',        ndcPrefix: '00591', nadacPerUnit: 0.22,  type: 'maintenance', tier: 'mid' },
];

// =============================================================================
// QUANTITY RULES — drug-type-appropriate dispensing quantities
// =============================================================================

const MAINTENANCE_QUANTITIES = [30, 30, 30, 60, 90, 90]; // 30 most common, 90 for mail-order/refills
const ACUTE_QUANTITIES = [7, 10, 14, 14, 20, 21, 28];     // short courses
const CONTROLLED_QUANTITIES = [30, 30, 30, 28];            // max 30-day per fill (schedule II)

function getQuantity(drugType: Drug['type']): number {
  switch (drugType) {
    case 'maintenance': return pick(MAINTENANCE_QUANTITIES);
    case 'acute':       return pick(ACUTE_QUANTITIES);
    case 'controlled':  return pick(CONTROLLED_QUANTITIES);
  }
}

// =============================================================================
// STATE DISTRIBUTION — Nashville TN pharmacy patient base
// =============================================================================
// A Nashville independent pharmacy serves mostly Tennessee patients, with some
// from neighboring states (KY, AL, GA, AR, MS, VA) and occasional out-of-state.
// AR patients are important for OptumRx email exception demo.

const STATE_POOL: string[] = [
  // TN dominant (~45%)
  ...Array<string>(45).fill('TN'),
  // Neighboring states (~30%)
  ...Array<string>(8).fill('KY'),
  ...Array<string>(6).fill('AL'),
  ...Array<string>(5).fill('GA'),
  ...Array<string>(5).fill('AR'),  // important for OptumRx email exception
  ...Array<string>(3).fill('MS'),
  ...Array<string>(3).fill('VA'),
  // Regional/other (~25%)
  ...Array<string>(3).fill('NC'),
  ...Array<string>(2).fill('SC'),
  ...Array<string>(2).fill('FL'),
  ...Array<string>(2).fill('OH'),
  ...Array<string>(2).fill('IN'),
  ...Array<string>(2).fill('TX'),
  ...Array<string>(2).fill('MO'),
  ...Array<string>(1).fill('IL'),
  ...Array<string>(1).fill('CA'),
  ...Array<string>(1).fill('NY'),
  ...Array<string>(1).fill('PA'),
  ...Array<string>(1).fill('WA'),
  ...Array<string>(1).fill('CO'),
  ...Array<string>(1).fill('AZ'),
  ...Array<string>(1).fill('LA'),
  ...Array<string>(1).fill('WI'),
  ...Array<string>(1).fill('MI'),
];

// =============================================================================
// PBM CONFIG
// =============================================================================

const PBM_CONFIG: Array<{
  name: PBMName;
  bin: string;
  pcn: string;
  groupPrefix: string;
  weight: number; // relative frequency — some PBMs are more common in TN market
}> = [
  { name: 'OptumRx',            bin: '610014', pcn: 'OHPBLUE',  groupPrefix: 'RX', weight: 22 },
  { name: 'Humana',             bin: '610279', pcn: 'HUMPRA',   groupPrefix: 'HM', weight: 24 }, // Humana HQ in Louisville, strong TN presence
  { name: 'Express Scripts',    bin: '003858', pcn: 'A4',       groupPrefix: 'ES', weight: 20 },
  { name: 'CVS Caremark',       bin: '004336', pcn: 'ADV',      groupPrefix: 'CV', weight: 20 },
  { name: 'Prime Therapeutics', bin: '600428', pcn: 'PRIME',    groupPrefix: 'PT', weight: 14 },
];

// =============================================================================
// HELPERS
// =============================================================================

function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const random = seededRandom(42);

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(random() * arr.length)]!;
}

function pickWeighted<T extends { weight: number }>(arr: readonly T[]): T {
  const totalWeight = arr.reduce((sum, item) => sum + item.weight, 0);
  let r = random() * totalWeight;
  for (const item of arr) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return arr[arr.length - 1]!;
}

function randBetween(min: number, max: number): number {
  return min + random() * (max - min);
}

function roundTo(n: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(n * factor) / factor;
}

function generateNDC(prefix: string): string {
  const product = String(Math.floor(random() * 10000)).padStart(4, '0');
  const pkg = String(Math.floor(random() * 100)).padStart(2, '0');
  return `${prefix}${product}${pkg}`;
}

function generateRxNumber(): string {
  return String(Math.floor(random() * 9000000) + 1000000);
}

function generateMemberId(): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const l1 = letters[Math.floor(random() * 26)]!;
  const l2 = letters[Math.floor(random() * 26)]!;
  const num = String(Math.floor(random() * 900000000) + 100000000);
  return `${l1}${l2}${num}`;
}

function formatDateMMDDYYYY(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}/${dd}/${yyyy(d)}`;
}

function yyyy(d: Date): number {
  return d.getFullYear();
}

function generateFillDate(daysAgo: number): Date {
  const now = new Date(2026, 1, 28); // Feb 28, 2026
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  return d;
}

// =============================================================================
// CLAIM GENERATION
// =============================================================================

interface RawClaim {
  rxNumber: string;
  ndc: string;
  drugName: string;
  quantity: number;
  fillDate: Date;
  pbmName: PBMName;
  bin: string;
  pcn: string;
  groupNumber: string;
  memberId: string;
  state: string;
  macReimbursement: number;
  acquisitionCost: number;
}

function generateClaims(count: number): RawClaim[] {
  const claims: RawClaim[] = [];

  const lowDrugs = DRUGS.filter((d) => d.tier === 'low');
  const midDrugs = DRUGS.filter((d) => d.tier === 'mid');
  const highDrugs = DRUGS.filter((d) => d.tier === 'high');

  for (let i = 0; i < count; i++) {
    const pbm = pickWeighted(PBM_CONFIG);
    const daysAgo = Math.floor(randBetween(3, 60));
    const state = pick(STATE_POOL);

    // ~40% of claims are underwater
    // NCPA data shows pharmacies can see 10-20 underwater claims daily;
    // for an independent filling 25-35 scripts/day, 30-40%+ underwater is realistic
    // in markets with aggressive PBM MAC pricing
    const isUnderwater = random() < 0.40;

    // Drug selection: underwater claims skew toward higher-cost generics
    // because PBMs under-reimburse expensive generics most aggressively
    let drug: Drug;
    if (isUnderwater) {
      const tierRoll = random();
      if (tierRoll < 0.70) {
        drug = pick(highDrugs);
      } else if (tierRoll < 0.92) {
        drug = pick(midDrugs);
      } else {
        drug = pick(lowDrugs);
      }
    } else {
      // Non-underwater: realistic distribution — most scripts are cheap generics
      const tierRoll = random();
      if (tierRoll < 0.50) {
        drug = pick(lowDrugs);
      } else if (tierRoll < 0.80) {
        drug = pick(midDrugs);
      } else {
        drug = pick(highDrugs);
      }
    }

    // Quantity: appropriate to drug type
    // Underwater maintenance claims tend to be larger fills (90-day)
    // because the loss multiplies with quantity — pharmacies get hit hardest
    // on large fills where the MAC hasn't been updated
    let quantity: number;
    if (isUnderwater && drug.type === 'maintenance') {
      // 60% chance of 90-day, 25% chance of 60-day, 15% chance of 30-day
      const qtyRoll = random();
      if (qtyRoll < 0.60) quantity = 90;
      else if (qtyRoll < 0.85) quantity = 60;
      else quantity = 30;
    } else {
      quantity = getQuantity(drug.type);
    }

    // Acquisition cost = per-unit cost × quantity
    // Per-unit cost varies from NADAC base based on wholesaler, buying power
    // Independent pharmacies typically pay NADAC to ~1.5x NADAC
    // Underwater situations often arise when pharmacy paid above NADAC but
    // PBM's MAC is set to NADAC or below
    const wholesalerMultiplier = isUnderwater
      ? randBetween(1.2, 2.2) // pharmacy paid above NADAC (common for independents)
      : randBetween(1.0, 1.6); // normal range
    const perUnitCost = roundTo(drug.nadacPerUnit * wholesalerMultiplier, 4);
    const acquisitionCost = roundTo(perUnitCost * quantity, 2);

    // MAC reimbursement
    let macReimbursement: number;

    if (isUnderwater) {
      // PBMs set MAC below pharmacy's acquisition cost
      // Real-world data shows reimbursement can be 29–92% of acquisition cost
      // (source: PBM Watch MAC study, 2024 TechTarget analysis)
      // Higher-cost drugs get deeper cuts (PBMs are most aggressive on these)
      let reimbursementRatio: number;
      if (drug.tier === 'high') {
        // Heavy underwater: 12–55% of acquisition
        // PBMs set MACs based on lowest available NADAC but pharmacy
        // may have paid 1.5–2x NADAC from their wholesaler
        reimbursementRatio = randBetween(0.12, 0.55);
      } else if (drug.tier === 'mid') {
        // Moderate underwater: 35–78% of acquisition
        reimbursementRatio = randBetween(0.35, 0.78);
      } else {
        // Light underwater: 50–88% of acquisition
        reimbursementRatio = randBetween(0.50, 0.88);
      }
      macReimbursement = roundTo(acquisitionCost * reimbursementRatio, 2);
    } else {
      // Above water: PBM reimburses at or above acquisition cost
      // Typical spread is 100–135% (pharmacy margin on the claim)
      const reimbursementRatio = randBetween(1.00, 1.35);
      macReimbursement = roundTo(acquisitionCost * reimbursementRatio, 2);
    }

    const groupNumber = `${pbm.groupPrefix}${String(Math.floor(random() * 90000) + 10000)}`;

    claims.push({
      rxNumber: generateRxNumber(),
      ndc: generateNDC(drug.ndcPrefix),
      drugName: drug.name,
      quantity,
      fillDate: generateFillDate(daysAgo),
      pbmName: pbm.name,
      bin: pbm.bin,
      pcn: pbm.pcn,
      groupNumber,
      memberId: generateMemberId(),
      state,
      macReimbursement,
      acquisitionCost,
    });
  }

  return claims;
}

// =============================================================================
// CSV OUTPUT
// =============================================================================

function claimsToCSV(claims: RawClaim[]): string {
  // PioneerRx-style column headers
  const headers = [
    'Rx Number',
    'NDC Number',
    'Drug Name',
    'Quantity',
    'Fill Date',
    'PBM',
    'BIN',
    'PCN',
    'Group Number',
    'Member ID',
    'Patient State',
    'Paid Amount',
    'Acquisition Cost',
  ];

  const rows = claims.map((c) => [
    c.rxNumber,
    c.ndc,
    `"${c.drugName}"`,
    c.quantity.toString(),
    formatDateMMDDYYYY(c.fillDate),
    c.pbmName,
    c.bin,
    c.pcn,
    c.groupNumber,
    c.memberId,
    c.state,
    c.macReimbursement.toFixed(2),
    c.acquisitionCost.toFixed(2),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

// =============================================================================
// RUN + STATS
// =============================================================================

console.log('Generating 500 synthetic pharmacy claims...');
console.log('Pharmacy: Main Street Pharmacy, Nashville TN\n');

const claims = generateClaims(500);
const csv = claimsToCSV(claims);

const outputPath = resolve(__dirname, '../public/sample-data/synthetic-claims.csv');
writeFileSync(outputPath, csv, 'utf-8');

// --- Stats ---

const underwaterClaims = claims.filter((c) => c.acquisitionCost > c.macReimbursement);
const totalUnderwaterAmount = underwaterClaims.reduce(
  (sum, c) => sum + (c.acquisitionCost - c.macReimbursement),
  0
);

const pbmBreakdown: Record<string, { total: number; underwater: number; amount: number }> = {};
for (const c of claims) {
  if (!pbmBreakdown[c.pbmName]) {
    pbmBreakdown[c.pbmName] = { total: 0, underwater: 0, amount: 0 };
  }
  const entry = pbmBreakdown[c.pbmName]!;
  entry.total++;
  if (c.acquisitionCost > c.macReimbursement) {
    entry.underwater++;
    entry.amount += c.acquisitionCost - c.macReimbursement;
  }
}

// State distribution
const stateCounts: Record<string, number> = {};
for (const c of claims) {
  stateCounts[c.state] = (stateCounts[c.state] ?? 0) + 1;
}

// AR/TN OptumRx claims
const artnOptum = claims.filter(
  (c) => c.pbmName === 'OptumRx' && (c.state === 'AR' || c.state === 'TN')
);

// Per-unit cost consistency check
const drugStats: Record<string, { perUnits: number[]; quantities: number[] }> = {};
for (const c of claims) {
  if (!drugStats[c.drugName]) {
    drugStats[c.drugName] = { perUnits: [], quantities: [] };
  }
  const entry = drugStats[c.drugName]!;
  entry.perUnits.push(c.acquisitionCost / c.quantity);
  entry.quantities.push(c.quantity);
}

console.log(`Output: ${outputPath}`);
console.log(`\n--- Summary ---`);
console.log(`Total claims: ${claims.length}`);
console.log(`Underwater claims: ${underwaterClaims.length} (${((underwaterClaims.length / claims.length) * 100).toFixed(1)}%)`);
console.log(`Total underwater amount: $${totalUnderwaterAmount.toFixed(2)}`);
console.log(`Avg loss per underwater claim: $${(totalUnderwaterAmount / underwaterClaims.length).toFixed(2)}`);

console.log(`\n--- PBM Breakdown ---`);
for (const [pbm, data] of Object.entries(pbmBreakdown).sort((a, b) => b[1].amount - a[1].amount)) {
  console.log(`  ${pbm}: ${data.total} claims, ${data.underwater} underwater, $${data.amount.toFixed(2)} recoverable`);
}

console.log(`\n--- State Distribution (top 10) ---`);
const sortedStates = Object.entries(stateCounts).sort((a, b) => b[1] - a[1]);
for (const [st, ct] of sortedStates.slice(0, 10)) {
  console.log(`  ${st}: ${ct} (${((ct / claims.length) * 100).toFixed(1)}%)`);
}

console.log(`\nOptumRx AR/TN claims (email exception): ${artnOptum.length}`);

console.log(`\n--- Per-Unit Cost Consistency (sample) ---`);
const sampleDrugs = ['Atorvastatin 20mg', 'Metformin 500mg', 'Pregabalin 75mg', 'Methylphenidate ER 36mg'];
for (const drugName of sampleDrugs) {
  const stats = drugStats[drugName];
  if (stats) {
    const min = Math.min(...stats.perUnits);
    const max = Math.max(...stats.perUnits);
    console.log(`  ${drugName}: $${min.toFixed(4)}–$${max.toFixed(4)}/unit (${(max/min).toFixed(1)}x spread, ${stats.perUnits.length} claims)`);
  }
}

const fillDates = claims.map((c) => c.fillDate.getTime());
const earliest = new Date(Math.min(...fillDates));
const latest = new Date(Math.max(...fillDates));
console.log(`\nDate range: ${formatDateMMDDYYYY(earliest)} – ${formatDateMMDDYYYY(latest)}`);
console.log('\nDone.');
