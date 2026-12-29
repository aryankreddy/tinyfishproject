// NADAC: the average price US pharmacies paid for each drug, surveyed by the
// federal government and published every week.

import type { Claim, Day } from '@/lib/types';
import { round } from '@/lib/money';

/** Grouped by price, because many package codes share one. Prices are per tablet, capsule, mL or gram. */
export interface PriceFile {
  week: Day;
  prices: [number, string][]; // [price, space-separated 11-digit codes]
}

export interface Prices {
  week: Day;
  perUnit: Map<string, number>;
}

export function readPrices(file: PriceFile): Prices {
  const perUnit = new Map<string, number>();
  for (const [price, ndcs] of file.prices) for (const ndc of ndcs.split(' ')) perUnit.set(ndc, price);
  return { week: file.week, perUnit };
}

/** What an average US pharmacy would have paid for this fill, or null when the drug is not in the survey. */
export function averageCost(claim: Pick<Claim, 'ndc' | 'quantity'>, prices: Prices | null): number | null {
  const price = prices?.perUnit.get(claim.ndc);
  return price === undefined ? null : round(price * claim.quantity);
}
