import { NextResponse } from 'next/server';
import dataStore from '@/lib/data-store';
import { getSubmissionRequirements } from '@/lib/pbm-rules';
import type { Appeal } from '@/types';

export const dynamic = 'force-dynamic';

function generateId(): string {
  return `demo-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}`;
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

export async function POST(): Promise<NextResponse> {
  try {
    // Clear existing data and load fresh demo data
    dataStore.clearClaims();
    dataStore.clearAppeals();

    const { claimsLoaded, errors } = dataStore.loadDemoData();

    if (claimsLoaded === 0) {
      return NextResponse.json(
        { data: null, error: `Failed to load demo data: ${errors.join(', ')}` },
        { status: 500 }
      );
    }

    const pharmacyId = '00000000-0000-0000-0000-000000000001';

    // Take first 30 underwater claims spread across PBMs
    const underwaterClaims = dataStore.getClaims({ underwater_only: true }).slice(0, 30);

    let created = 0;
    for (let i = 0; i < underwaterClaims.length; i++) {
      const claim = underwaterClaims[i];
      if (!claim) continue;

      const rule = getSubmissionRequirements(claim.pbm_name, claim.state);

      let status: Appeal['status'];
      let submittedAt: string | null = null;
      let recoveryAmount: number | null = null;
      let pbmResponseDate: string | null = null;

      if (i < 15) {
        // Approved — recovery 60-80% of underwater amount
        status = 'approved';
        submittedAt = daysAgo(20 + Math.floor(Math.random() * 30));
        recoveryAmount = Math.round(claim.underwater_amount * (0.6 + Math.random() * 0.2) * 100) / 100;
        pbmResponseDate = daysAgo(5 + Math.floor(Math.random() * 10));
      } else if (i < 23) {
        // Submitted — awaiting response
        status = 'submitted';
        submittedAt = daysAgo(1 + Math.floor(Math.random() * 7));
      } else if (i < 28) {
        // Draft — generated but not yet submitted
        status = 'draft';
      } else {
        // Denied
        status = 'denied';
        submittedAt = daysAgo(25 + Math.floor(Math.random() * 20));
        pbmResponseDate = daysAgo(3 + Math.floor(Math.random() * 8));
      }

      const appeal: Appeal = {
        id: generateId(),
        claim_id: claim.id,
        pharmacy_id: pharmacyId,
        pbm_name: claim.pbm_name,
        submission_method: rule.submission_method,
        submission_channel_details: rule.submission_target,
        appeal_document_path: null,
        invoice_document_path: null,
        submitted_at: submittedAt,
        status,
        recovery_amount: recoveryAmount,
        pbm_response_date: pbmResponseDate,
      };

      dataStore.addAppeal(appeal);
      created++;
    }

    return NextResponse.json({
      data: { claimsLoaded, appealsCreated: created },
      error: null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Demo load failed';
    return NextResponse.json({ data: null, error: message }, { status: 500 });
  }
}
