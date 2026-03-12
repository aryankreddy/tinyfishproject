'use client';

import { useMemo } from 'react';
import { getDeadlineDaysRemaining } from '@/lib/pbm-rules';
import type { Claim } from '@/types';

interface DeadlineTrackerProps {
  claims: Claim[];
}

interface UrgencyBucket {
  label: string;
  count: number;
  totalAtRisk: number;
  colorBg: string;
  colorBorder: string;
  colorText: string;
  colorAmount: string;
}

export default function DeadlineTracker({ claims }: DeadlineTrackerProps) {
  const buckets = useMemo<UrgencyBucket[]>(() => {
    const underwaterEligible = claims.filter(c => c.underwater_amount > 0 && c.appeal_eligible);

    const urgent: Claim[] = [];
    const thisWeek: Claim[] = [];
    const thisMonth: Claim[] = [];

    for (const claim of underwaterEligible) {
      const days = getDeadlineDaysRemaining(claim.appeal_deadline);
      if (days < 0) continue; // expired
      if (days < 3) urgent.push(claim);
      else if (days < 7) thisWeek.push(claim);
      else thisMonth.push(claim);
    }

    const sumLoss = (arr: Claim[]) => Math.round(arr.reduce((s, c) => s + c.underwater_amount, 0) * 100) / 100;

    return [
      {
        label: 'URGENT',
        count: urgent.length,
        totalAtRisk: sumLoss(urgent),
        colorBg: 'bg-red-50',
        colorBorder: 'border-red-200',
        colorText: 'text-red-700',
        colorAmount: 'text-red-600',
      },
      {
        label: 'THIS WEEK',
        count: thisWeek.length,
        totalAtRisk: sumLoss(thisWeek),
        colorBg: 'bg-amber-50',
        colorBorder: 'border-amber-200',
        colorText: 'text-amber-700',
        colorAmount: 'text-amber-600',
      },
      {
        label: 'THIS MONTH',
        count: thisMonth.length,
        totalAtRisk: sumLoss(thisMonth),
        colorBg: 'bg-emerald-50',
        colorBorder: 'border-emerald-200',
        colorText: 'text-emerald-700',
        colorAmount: 'text-emerald-600',
      },
    ];
  }, [claims]);

  const hasAny = buckets.some(b => b.count > 0);

  if (!hasAny) return null;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-gray-900 mb-4">Appeal Deadlines</h3>
      <div className="grid grid-cols-3 gap-4">
        {buckets.map(bucket => (
          <div
            key={bucket.label}
            className={`rounded-lg border ${bucket.colorBorder} ${bucket.colorBg} p-4 text-center`}
          >
            <p className={`text-xs font-bold uppercase tracking-wide ${bucket.colorText}`}>
              {bucket.label}
            </p>
            <p className={`mt-2 text-2xl font-bold ${bucket.colorText}`}>
              {bucket.count}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              claim{bucket.count !== 1 ? 's' : ''}
            </p>
            <p className={`mt-2 text-sm font-semibold ${bucket.colorAmount}`}>
              {bucket.totalAtRisk.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
            </p>
            <p className="text-xs text-gray-500">at risk</p>
          </div>
        ))}
      </div>
    </div>
  );
}
