import { NextRequest, NextResponse } from 'next/server';
import dataStore from '@/lib/data-store';
import { generateAppealDocument } from '@/lib/appeal-generator';
import type { PBMName, ApiResponse, Pharmacy } from '@/types';

const VALID_PBM_NAMES: PBMName[] = ['OptumRx', 'Humana', 'Express Scripts', 'CVS Caremark', 'Prime Therapeutics'];

// Hardcoded demo pharmacy (no auth in MVP)
const DEMO_PHARMACY: Pharmacy = {
  id: process.env['NEXT_PUBLIC_DEMO_PHARMACY_ID'] ?? '00000000-0000-0000-0000-000000000001',
  name: 'Main Street Pharmacy',
  npi: '1234567890',
  state: 'TN',
  contact_info: {
    phone: '(615) 555-0142',
    fax: '(615) 555-0143',
    email: 'appeals@mainstreetpharmacy.com',
    address: '1247 Main Street, Nashville, TN 37203',
  },
  pms_type: 'PioneerRx',
  created_at: new Date().toISOString(),
};

export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ filename: string }>> | NextResponse> {
  try {
    const body = await request.json() as { claimIds: string[]; pbmName: string };

    // Validate PBM name
    if (!body.pbmName || !VALID_PBM_NAMES.includes(body.pbmName as PBMName)) {
      return NextResponse.json(
        { data: null, error: `Invalid PBM name. Must be one of: ${VALID_PBM_NAMES.join(', ')}` },
        { status: 400 }
      );
    }
    const pbmName = body.pbmName as PBMName;

    // Validate claim IDs
    if (!Array.isArray(body.claimIds) || body.claimIds.length === 0) {
      return NextResponse.json(
        { data: null, error: 'claimIds must be a non-empty array' },
        { status: 400 }
      );
    }

    // Fetch claims from data store
    const claims = dataStore.getClaimsByIds(body.claimIds);
    if (claims.length === 0) {
      return NextResponse.json(
        { data: null, error: 'No claims found for the provided IDs' },
        { status: 404 }
      );
    }

    // Filter to only claims for this PBM
    const pbmClaims = claims.filter(c => c.pbm_name === pbmName);
    if (pbmClaims.length === 0) {
      return NextResponse.json(
        { data: null, error: `No claims found for PBM: ${pbmName}` },
        { status: 404 }
      );
    }

    // Generate document
    const { bytes, filename, contentType } = await generateAppealDocument(
      pbmClaims,
      DEMO_PHARMACY,
      pbmName
    );

    // Return file as download (Buffer is accepted as BodyInit)
    return new NextResponse(Buffer.from(bytes) as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': bytes.length.toString(),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate appeal document';
    return NextResponse.json(
      { data: null, error: message },
      { status: 500 }
    );
  }
}
