import { NextRequest, NextResponse } from 'next/server';
import dataStore from '@/lib/data-store';
import { enrichClaimsWithDeadlines } from '@/lib/pbm-rules';
import type { Claim, PBMName, ClaimStatus, ApiResponse, ClaimsFilter } from '@/types';

// POST — Store parsed claims
export async function POST(request: NextRequest): Promise<NextResponse<ApiResponse<{ inserted: number }>>> {
  try {
    const body = await request.json() as { claims: Claim[]; pharmacyId: string };

    if (!Array.isArray(body.claims) || body.claims.length === 0) {
      return NextResponse.json(
        { data: null, error: 'claims must be a non-empty array' },
        { status: 400 }
      );
    }

    // Enrich with deadlines from the rules engine
    const enriched = enrichClaimsWithDeadlines(body.claims);
    const inserted = dataStore.addClaims(enriched);

    return NextResponse.json({ data: { inserted }, error: null });
  } catch {
    return NextResponse.json(
      { data: null, error: 'Invalid request body' },
      { status: 400 }
    );
  }
}

// GET — Query claims with filters
export async function GET(request: NextRequest): Promise<NextResponse<ApiResponse<Claim[]>>> {
  const { searchParams } = request.nextUrl;

  const filters: ClaimsFilter = {};

  const pbmName = searchParams.get('pbm_name');
  if (pbmName) {
    filters.pbm_name = pbmName as PBMName;
  }

  const status = searchParams.get('status');
  if (status) {
    filters.status = status as ClaimStatus;
  }

  const underwaterOnly = searchParams.get('underwater_only');
  if (underwaterOnly === 'true') {
    filters.underwater_only = true;
  }

  const fromDate = searchParams.get('from_date');
  if (fromDate) {
    filters.from_date = fromDate;
  }

  const toDate = searchParams.get('to_date');
  if (toDate) {
    filters.to_date = toDate;
  }

  const claims = dataStore.getClaims(filters);

  return NextResponse.json({ data: claims, error: null });
}
