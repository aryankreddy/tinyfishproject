import { NextResponse } from 'next/server';
import { readFileSync } from 'fs';
import { join } from 'path';
import dataStore from '@/lib/data-store';
import type { RecoveryMetrics } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const seedPath = join(process.cwd(), 'public', 'sample-data', 'synthetic-recovery.json');
    const seedData = JSON.parse(readFileSync(seedPath, 'utf-8')) as RecoveryMetrics;

    const liveSummary = dataStore.getSummary();

    // If store has live data, blend: use live totals for claims counts, seed for recovered amounts
    if (liveSummary.total > 0) {
      const metrics: RecoveryMetrics = {
        total_analyzed: liveSummary.total,
        underwater_identified: liveSummary.underwater_count,
        total_recoverable_amount: liveSummary.total_recoverable,
        total_recovered_amount: seedData.total_recovered_amount,
        appeals_pending: seedData.appeals_pending,
        appeals_approved: seedData.appeals_approved,
        recovery_by_pbm: seedData.recovery_by_pbm,
      };
      return NextResponse.json({ data: metrics, error: null });
    }

    // Fall back entirely to seed data when store is empty
    return NextResponse.json({ data: seedData, error: null });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load recovery metrics';
    return NextResponse.json({ data: null, error: message }, { status: 500 });
  }
}
