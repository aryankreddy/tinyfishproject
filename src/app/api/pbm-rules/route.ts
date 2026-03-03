import { NextRequest, NextResponse } from 'next/server';
import { getSubmissionRequirements, getAllPBMNames } from '@/lib/pbm-rules';
import type { PBMName, PBMRule, ApiResponse } from '@/types';

const VALID_PBM_NAMES = new Set<string>(getAllPBMNames());

// GET — Fetch PBM submission rules for a given PBM + state
export async function GET(request: NextRequest): Promise<NextResponse<ApiResponse<PBMRule>>> {
  const { searchParams } = request.nextUrl;

  const pbmName = searchParams.get('pbm_name');
  if (!pbmName) {
    return NextResponse.json(
      { data: null, error: 'pbm_name query parameter is required' },
      { status: 400 }
    );
  }

  if (!VALID_PBM_NAMES.has(pbmName)) {
    return NextResponse.json(
      { data: null, error: `Unknown PBM: "${pbmName}". Valid values: ${getAllPBMNames().join(', ')}` },
      { status: 400 }
    );
  }

  const state = searchParams.get('state') ?? 'default';
  const rule = getSubmissionRequirements(pbmName as PBMName, state);

  return NextResponse.json({ data: rule, error: null });
}
