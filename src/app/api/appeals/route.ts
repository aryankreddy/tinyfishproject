import { NextRequest, NextResponse } from 'next/server';
import dataStore from '@/lib/data-store';
import { SAMPLE_PHARMACY } from '@/lib/demo-mode';
import { getSubmissionRequirements } from '@/lib/pbm-rules';
import type { PBMName, AppealStatus, ApiResponse, Appeal, AppealsFilter } from '@/types';

const VALID_PBM_NAMES: PBMName[] = ['OptumRx', 'Humana', 'Express Scripts', 'CVS Caremark', 'Prime Therapeutics'];
const VALID_STATUSES: AppealStatus[] = ['draft', 'submitted', 'pending', 'approved', 'denied'];

// GET — List appeals with optional filters
export async function GET(request: NextRequest): Promise<NextResponse<ApiResponse<Appeal[]>>> {
  const { searchParams } = request.nextUrl;
  const filters: AppealsFilter = {};

  const pbmName = searchParams.get('pbm_name');
  if (pbmName && VALID_PBM_NAMES.includes(pbmName as PBMName)) {
    filters.pbm_name = pbmName as PBMName;
  }

  const status = searchParams.get('status');
  if (status && VALID_STATUSES.includes(status as AppealStatus)) {
    filters.status = status as AppealStatus;
  }

  const appeals = dataStore.getAppeals(filters);
  return NextResponse.json({ data: appeals, error: null });
}

// POST — Create appeal records for a batch of claims grouped by PBM
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ created: number; appeals: Appeal[] }>>> {
  try {
    const body = await request.json() as { claimIds: string[]; pbmName: string };

    if (!body.pbmName || !VALID_PBM_NAMES.includes(body.pbmName as PBMName)) {
      return NextResponse.json(
        { data: null, error: `Invalid PBM name. Must be one of: ${VALID_PBM_NAMES.join(', ')}` },
        { status: 400 }
      );
    }
    const pbmName = body.pbmName as PBMName;

    if (!Array.isArray(body.claimIds) || body.claimIds.length === 0) {
      return NextResponse.json(
        { data: null, error: 'claimIds must be a non-empty array' },
        { status: 400 }
      );
    }

    const claims = dataStore.getClaimsByIds(body.claimIds);
    const pbmClaims = claims.filter(c => c.pbm_name === pbmName);

    if (pbmClaims.length === 0) {
      return NextResponse.json(
        { data: null, error: `No claims found for PBM: ${pbmName}` },
        { status: 404 }
      );
    }

    if (pbmClaims.some(c => !c.appeal_eligible)) {
      return NextResponse.json(
        { data: null, error: 'Some claims cannot be appealed: past the deadline, already sent, or not underpaid' },
        { status: 422 }
      );
    }

    const createdAppeals: Appeal[] = [];
    const rule = getSubmissionRequirements(pbmName, SAMPLE_PHARMACY.state);
    const drafted = new Set(dataStore.getAppeals({ pbm_name: pbmName, status: 'draft' }).map(a => a.claim_id));

    for (const claim of pbmClaims) {
      if (drafted.has(claim.id)) continue; // writing the document again keeps the existing record

      const appeal: Appeal = {
        id: `appeal-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}`,
        claim_id: claim.id,
        pharmacy_id: SAMPLE_PHARMACY.id,
        pbm_name: pbmName,
        submission_method: rule.submission_method,
        submission_channel_details: rule.submission_target,
        appeal_document_path: null,
        invoice_document_path: null,
        submitted_at: null,
        status: 'draft',
        recovery_amount: null,
        pbm_response_date: null,
      };

      dataStore.addAppeal(appeal);
      dataStore.updateClaimStatus(claim.id, 'appealing');
      createdAppeals.push(appeal);
    }

    return NextResponse.json({ data: { created: createdAppeals.length, appeals: createdAppeals }, error: null });
  } catch {
    return NextResponse.json(
      { data: null, error: 'Invalid request body' },
      { status: 400 }
    );
  }
}

// PATCH — Update appeal status
export async function PATCH(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ submitted_at: string | null }>>> {
  try {
    const body = await request.json() as { appealId: string; status: string };

    if (!body.appealId) {
      return NextResponse.json(
        { data: null, error: 'appealId is required' },
        { status: 400 }
      );
    }

    if (!body.status || !VALID_STATUSES.includes(body.status as AppealStatus)) {
      return NextResponse.json(
        { data: null, error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` },
        { status: 400 }
      );
    }

    const updated = dataStore.updateAppealStatus(body.appealId, body.status as AppealStatus);

    if (!updated) {
      return NextResponse.json(
        { data: null, error: 'Appeal not found' },
        { status: 404 }
      );
    }

    // If submitted, also update the linked claim status
    if (body.status === 'submitted') {
      const appeal = dataStore.getAppealById(body.appealId);
      if (appeal) {
        dataStore.updateClaimStatus(appeal.claim_id, 'submitted');
      }
    }

    return NextResponse.json({ data: { submitted_at: dataStore.getAppealById(body.appealId)?.submitted_at ?? null }, error: null });
  } catch {
    return NextResponse.json(
      { data: null, error: 'Invalid request body' },
      { status: 400 }
    );
  }
}
