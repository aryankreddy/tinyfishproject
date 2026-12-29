import { NextResponse } from 'next/server';
import dataStore from '@/lib/data-store';
import { getAllPBMNames } from '@/lib/pbm-rules';
import type { ApiResponse, PBMName, PBMRecoveryMetrics, RecoveryMetrics } from '@/types';

export const dynamic = 'force-dynamic';

const cents = (amount: number) => Math.round(amount * 100) / 100;

// GET: every figure is added up from the stored claims and appeals. `data` is null until claims are loaded.
export async function GET(): Promise<NextResponse<ApiResponse<RecoveryMetrics>>> {
  const underpaid = dataStore.getClaims({ underwater_only: true });
  if (underpaid.length === 0) return NextResponse.json({ data: null, error: null });

  const appeals = dataStore.getAppeals();
  const byPBM = Object.fromEntries(getAllPBMNames().map((pbm): [PBMName, PBMRecoveryMetrics] => [pbm, {
    underpaid: cents(underpaid.filter((c) => c.pbm_name === pbm).reduce((sum, c) => sum + c.underwater_amount, 0)),
    recovered: cents(appeals.filter((a) => a.pbm_name === pbm).reduce((sum, a) => sum + (a.recovery_amount ?? 0), 0)),
  }])) as Record<PBMName, PBMRecoveryMetrics>;

  return NextResponse.json({
    data: {
      underpaid_claims: underpaid.length,
      total_underpaid: cents(underpaid.reduce((sum, c) => sum + c.underwater_amount, 0)),
      total_recovered: cents(appeals.reduce((sum, a) => sum + (a.recovery_amount ?? 0), 0)),
      appeals_waiting: appeals.filter((a) => a.status === 'submitted' || a.status === 'pending').length,
      appeals_approved: appeals.filter((a) => a.status === 'approved').length,
      by_pbm: byPBM,
    },
    error: null,
  });
}
