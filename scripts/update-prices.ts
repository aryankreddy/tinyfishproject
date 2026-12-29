// Downloads one week of NADAC, the average prices US pharmacies pay for drugs,
// from the federal government's public data site. No key is needed.
//
//   npm run prices                 the newest week, for uploaded claims
//   npm run prices -- 2026-02-25   a given week, limited to the sample's drugs

import { readFileSync, writeFileSync } from 'fs';
import type { PriceFile } from '@/lib/prices';

const API = 'https://data.medicaid.gov/api/1/datastore/query/fbb83258-11c7-47f5-8b18-5f8e79f7e704/0'; // NADAC 2026
const PAGE = 5000;

interface Row {
  ndc: string;
  nadac_per_unit: string;
  as_of_date: string;
  classification_for_rate_setting: string;
}

async function query(body: object, tries = 4): Promise<{ results: Row[]; count: number }> {
  const response = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (response.status >= 500 && tries > 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    return query(body, tries - 1);
  }
  if (!response.ok) throw new Error(`data.medicaid.gov answered ${response.status}`);
  return response.json() as Promise<{ results: Row[]; count: number }>;
}

async function newestWeek(): Promise<string> {
  // The dates are text without an index, so try Wednesdays back from today
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 4) % 7));
  for (let tries = 0; tries < 8; tries++) {
    const week = day.toISOString().slice(0, 10);
    const { count } = await query({ conditions: [{ property: 'as_of_date', value: week, operator: '=' }], limit: 1 });
    if (count > 0) return week;
    day.setUTCDate(day.getUTCDate() - 7);
  }
  throw new Error('No NADAC week found in the last two months');
}

const requested = process.argv[2];
const week = requested ?? (await newestWeek());
const conditions = [{ property: 'as_of_date', value: week, operator: '=' }];
const sorts = [{ property: 'ndc', order: 'asc' }];
const first = await query({ conditions, sorts, limit: PAGE, offset: 0 });
const offsets = Array.from({ length: Math.ceil(first.count / PAGE) - 1 }, (_, i) => (i + 1) * PAGE);
const pages = [first];
for (const offset of offsets) pages.push(await query({ conditions, sorts, limit: PAGE, offset }));
let rows = pages.flatMap((page) => page.results).filter((row) => row.classification_for_rate_setting === 'G');

if (requested) {
  const sample = readFileSync('public/sample-data/claims.csv', 'utf-8');
  rows = rows.filter((row) => sample.includes(row.ndc));
}
if (rows.length === 0) throw new Error(`No prices for ${week}`);

const byPrice = new Map<string, string[]>();
for (const row of rows) byPrice.set(row.nadac_per_unit, [...(byPrice.get(row.nadac_per_unit) ?? []), row.ndc]);
const file: PriceFile = { week, prices: [...byPrice].map(([price, ndcs]) => [Number(price), ndcs.join(' ')]) };
const path = requested ? 'public/sample-data/prices.json' : 'public/prices.json';
writeFileSync(path, JSON.stringify(file));
console.log(`${path}: ${rows.length} generic drug codes, week of ${week}`);
