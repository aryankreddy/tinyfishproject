import { NextResponse } from 'next/server';
import dataStore from '@/lib/data-store';
import { addToDay } from '@/lib/dates';
import { SAMPLE_PHARMACY } from '@/lib/demo-mode';
import { getAllPBMNames, getSubmissionRequirements } from '@/lib/pbm-rules';
import type { ApiResponse, Appeal, Claim } from '@/types';

export const dynamic = 'force-dynamic';

/** Share of the loss paid back on the made-up approved appeals. */
const SAMPLE_RECOVERY_SHARE = 0.7;

/** A made-up past appeal, sent two business days after the fill so it was on time. */
function sampleAppeal(claim: Claim, status: 'approved' | 'denied' | 'submitted'): Appeal {
  const rule = getSubmissionRequirements(claim.pbm_name, SAMPLE_PHARMACY.state);
  const submitted = addToDay(claim.fill_date, 2, 'business_days');
  return {
    id: `sample-${claim.id}`,
    claim_id: claim.id,
    pharmacy_id: SAMPLE_PHARMACY.id,
    pbm_name: claim.pbm_name,
    submission_method: rule.submission_method,
    submission_channel_details: rule.submission_target,
    appeal_document_path: null,
    invoice_document_path: null,
    submitted_at: submitted,
    status,
    recovery_amount: status === 'approved' ? Math.round(claim.underwater_amount * SAMPLE_RECOVERY_SHARE * 100) / 100 : null,
    pbm_response_date: status === 'submitted' ? null : addToDay(submitted, 5, 'business_days'),
  };
}

// POST: load the sample claims, plus 25 made-up past appeals (3 approved, 1 denied, 1 waiting per insurer).
// They only use claims whose deadline has passed, so every open claim is left for the visitor.
export async function POST(): Promise<NextResponse<ApiResponse<{ claimsLoaded: number; appealsCreated: number }>>> {
  try {
    const { claimsLoaded, errors } = dataStore.loadSampleClaims();
    if (claimsLoaded === 0) {
      return NextResponse.json({ data: null, error: `Could not load the sample claims: ${errors.join(', ')}` }, { status: 500 });
    }

    for (const pbmName of getAllPBMNames()) {
      const expired = dataStore.getClaims({ pbm_name: pbmName, status: 'expired' });
      const picks = [...expired.slice(0, 4), ...expired.slice(-1)];
      picks.forEach((claim, i) => {
        const status = i < 3 ? 'approved' : i === 3 ? 'denied' : 'submitted';
        dataStore.addAppeal(sampleAppeal(claim, status));
        dataStore.updateClaimStatus(claim.id, status);
      });
    }

    return NextResponse.json({ data: { claimsLoaded, appealsCreated: dataStore.getAppeals().length }, error: null });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Could not load the sample claims';
    return NextResponse.json({ data: null, error: message }, { status: 500 });
  }
}
