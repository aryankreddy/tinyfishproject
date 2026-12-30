// Writes the sample claims: 500 made-up fills at a made-up pharmacy.
//
// Real: the drug codes, and `price`, the national average cost of one unit from
// the federal NADAC file for the week of February 25, 2026.
// Made up: who filled what, what this pharmacy paid, and what each plan paid.
// The mix leans toward costlier generics, and how often claims are underpaid
// says nothing about the real plans.
//
//   npx tsx scripts/make-sample.ts   (same output every time)

import { writeFileSync } from 'fs';
import type { Plan } from '@/lib/types';

const DRUGS: { name: string; ndc: string; price: number; quantities: number[]; weight: number }[] = [
  { name: 'Lisinopril 10 mg tablet', ndc: '00591040701', price: 0.01884, quantities: [90, 90, 30], weight: 3 },
  { name: 'Amlodipine 5 mg tablet', ndc: '00480716710', price: 0.01085, quantities: [90, 30], weight: 3 },
  { name: 'Metformin 500 mg tablet', ndc: '00378718505', price: 0.01395, quantities: [180, 60], weight: 3 },
  { name: 'Atorvastatin 20 mg tablet', ndc: '00093505910', price: 0.02955, quantities: [90, 30], weight: 3 },
  { name: 'Losartan 50 mg tablet', ndc: '00904704861', price: 0.03181, quantities: [90, 30], weight: 3 },
  { name: 'Omeprazole 20 mg capsule', ndc: '00781286801', price: 0.02921, quantities: [90, 30], weight: 2 },
  { name: 'Sertraline 50 mg tablet', ndc: '00904692561', price: 0.03624, quantities: [90, 30], weight: 3 },
  { name: 'Gabapentin 300 mg capsule', ndc: '00480349505', price: 0.03342, quantities: [90, 270], weight: 3 },
  { name: 'Levothyroxine 50 mcg tablet', ndc: '00378180310', price: 0.0461, quantities: [90, 30], weight: 3 },
  { name: 'Metoprolol ER 50 mg tablet', ndc: '00378459610', price: 0.05456, quantities: [90, 30], weight: 2 },
  { name: 'Montelukast 10 mg tablet', ndc: '00904680806', price: 0.04433, quantities: [90, 30], weight: 2 },
  { name: 'Pantoprazole 40 mg tablet', ndc: '00378668910', price: 0.03549, quantities: [90, 30], weight: 2 },
  { name: 'Rosuvastatin 10 mg tablet', ndc: '13668018005', price: 0.03828, quantities: [90, 30], weight: 2 },
  { name: 'Lamotrigine 200 mg tablet', ndc: '13668004905', price: 0.08077, quantities: [60], weight: 2 },
  { name: 'Doxycycline 100 mg tablet', ndc: '00143211205', price: 0.11683, quantities: [20, 14], weight: 1 },
  { name: 'Bupropion XL 150 mg tablet', ndc: '00591333105', price: 0.07856, quantities: [30, 90], weight: 2 },
  { name: 'Duloxetine 60 mg capsule', ndc: '00228289203', price: 0.10237, quantities: [30, 90], weight: 2 },
  { name: 'Venlafaxine ER 150 mg capsule', ndc: '00093738605', price: 0.12387, quantities: [30, 90], weight: 2 },
  { name: 'Lisdexamfetamine 40 mg capsule', ndc: '00054037225', price: 3.09944, quantities: [30], weight: 12 },
  { name: 'Methylphenidate ER 36 mg tablet', ndc: '00406013601', price: 0.7119, quantities: [30], weight: 9 },
  { name: 'Sacubitril-valsartan 97-103 mg tablet', ndc: '00904758104', price: 0.6963, quantities: [60, 180], weight: 9 },
  { name: 'Valacyclovir 1 g tablet', ndc: '00378427677', price: 0.40668, quantities: [21, 30], weight: 6 },
  { name: 'Icosapent ethyl 1 g capsule', ndc: '00054050823', price: 0.46116, quantities: [120], weight: 6 },
  { name: 'Desvenlafaxine ER 50 mg tablet', ndc: '00054040013', price: 0.42556, quantities: [30, 90], weight: 6 },
  { name: 'Mesalamine DR 1.2 g tablet', ndc: '00527301248', price: 0.86822, quantities: [60, 120], weight: 6 },
  { name: 'Buprenorphine-naloxone 8-2 mg tablet', ndc: '00054018913', price: 0.68042, quantities: [60, 30], weight: 6 },
  { name: 'Lidocaine 5% patch', ndc: '00378905516', price: 2.04549, quantities: [30], weight: 6 },
  { name: 'Colchicine 0.6 mg capsule', ndc: '00143301801', price: 2.34853, quantities: [30], weight: 6 },
  { name: 'Varenicline 1 mg tablet', ndc: '00378509073', price: 0.42775, quantities: [56], weight: 3 },
  { name: 'Naltrexone 50 mg tablet', ndc: '00406117001', price: 1.22924, quantities: [30], weight: 3 },
  { name: 'Emtricitabine-tenofovir 200-300 mg tablet', ndc: '00093770456', price: 0.47598, quantities: [30], weight: 6 },
  { name: 'Oseltamivir 75 mg capsule', ndc: '00527459313', price: 0.88849, quantities: [10], weight: 12 },
  { name: 'Modafinil 200 mg tablet', ndc: '00904679204', price: 0.36766, quantities: [30], weight: 1 },
  { name: 'Rizatriptan 10 mg tablet', ndc: '00093747219', price: 0.48193, quantities: [9, 18], weight: 3 },
  { name: 'Dextroamphetamine-amphetamine ER 20 mg capsule', ndc: '00115148901', price: 0.60523, quantities: [30], weight: 9 },
  { name: 'Ranolazine ER 1,000 mg tablet', ndc: '27241012602', price: 0.27574, quantities: [60], weight: 1 },
];

// Express Scripts is here twice because it pays from more than one price list.
const PLANS: { plan: Plan; bin: string; pcn: string; weight: number }[] = [
  { plan: 'OptumRx', bin: '610494', pcn: '9999', weight: 22 },
  { plan: 'Express Scripts', bin: '003858', pcn: 'A4', weight: 24 },
  { plan: 'Express Scripts', bin: '003858', pcn: 'A4', weight: 20 },
  { plan: 'CVS Caremark', bin: '004336', pcn: 'ADV', weight: 20 },
  { plan: 'Prime Therapeutics', bin: '011552', pcn: 'ILDR', weight: 14 },
];

const FIRST = Date.UTC(2026, 0, 2);
const DAYS = 55; // through February 25
const CLAIMS = 500;

let seed = 2026;
function random(): number {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (low: number, high: number) => low + random() * (high - low);
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
function weighted<T extends { weight: number }>(items: readonly T[]): T {
  let roll = random() * items.reduce((sum, item) => sum + item.weight, 0);
  return items.find((item) => (roll -= item.weight) <= 0) ?? items.at(-1)!;
}

const isSunday = (offset: number) => new Date(FIRST + offset * 86_400_000).getUTCDay() === 0;
const cents = (amount: number) => amount.toFixed(2);

// The pharmacy buys each drug at one price. Now and then it overpays.
const pharmacyPrice = new Map(DRUGS.map((d) => [d.ndc, d.price * (random() < 0.12 ? between(1.35, 1.7) : between(0.92, 1.12))]));
// Each list keeps one price per drug. Some sit below what the drug costs.
const planPrice = new Map(PLANS.flatMap((list) => DRUGS.map((d) => [`${PLANS.indexOf(list)}/${d.ndc}`, d.price * (random() < 0.3 ? between(0.4, 0.9) : between(1.18, 1.6))])));

const rows: { day: number; line: string }[] = [];
while (rows.length < CLAIMS) {
  const list = weighted(PLANS);
  const { plan, bin, pcn } = list;
  const drug = weighted(DRUGS);
  const quantity = pick(drug.quantities);
  const rx = String(Math.floor(between(1_000_000, 9_999_999)));
  const member = `${String.fromCharCode(65 + Math.floor(random() * 26))}${Math.floor(between(100_000_000, 999_999_999))}`;
  const refills = quantity <= 60 ? 28 + Math.floor(random() * 4) : DAYS;
  for (let day = Math.floor(random() * DAYS); day < DAYS && rows.length < CLAIMS; day += refills) {
    if (isSunday(day)) day += 1;
    if (day >= DAYS) break;
    const cost = pharmacyPrice.get(drug.ndc)! * quantity;
    const paid = planPrice.get(`${PLANS.indexOf(list)}/${drug.ndc}`)! * quantity * between(0.98, 1.02);
    const date = new Date(FIRST + day * 86_400_000).toISOString().slice(0, 10);
    const [year, month, dayOfMonth] = date.split('-');
    rows.push({
      day,
      line: [rx, drug.ndc, `"${drug.name}"`, quantity, `${month}/${dayOfMonth}/${year}`, plan, bin, pcn, member, cents(paid), cents(cost)].join(','),
    });
  }
}

rows.sort((a, b) => a.day - b.day);
const header = 'Rx Number,NDC Number,Drug Name,Quantity,Fill Date,PBM,BIN,PCN,Member ID,Paid Amount,Acquisition Cost';
writeFileSync('public/sample-data/claims.csv', `${[header, ...rows.map((r) => r.line)].join('\n')}\n`);
console.log(`Wrote ${rows.length} claims to public/sample-data/claims.csv`);
