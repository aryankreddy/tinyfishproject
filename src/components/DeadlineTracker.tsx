'use client';

import { daysUntil } from '@/lib/dates';
import type { Claim } from '@/types';

interface DeadlineTrackerProps {
  claims: Claim[];
  asOf: string;
}

const STYLES = {
  red: { box: 'border-red-200 bg-red-50', text: 'text-red-700' },
  amber: { box: 'border-amber-200 bg-amber-50', text: 'text-amber-700' },
  green: { box: 'border-emerald-200 bg-emerald-50', text: 'text-emerald-700' },
  gray: { box: 'border-gray-200 bg-gray-50', text: 'text-gray-600' },
};

export default function DeadlineTracker({ claims, asOf }: DeadlineTrackerProps) {
  const openWithin = (from: number, to: number) => claims.filter((c) => {
    if (!c.appeal_eligible || c.appeal_deadline === null) return false;
    const days = daysUntil(c.appeal_deadline, asOf);
    return days >= from && days <= to;
  });

  const buckets = [
    { label: '0 to 2 days left', claims: openWithin(0, 2), style: STYLES.red },
    { label: '3 to 6 days left', claims: openWithin(3, 6), style: STYLES.amber },
    { label: '7 or more days left', claims: openWithin(7, Infinity), style: STYLES.green },
    { label: 'Expired', claims: claims.filter((c) => c.status === 'expired'), style: STYLES.gray },
  ];

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="mb-4 text-sm font-semibold text-gray-900">Appeal Deadlines</h3>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {buckets.map(({ label, claims: inBucket, style }) => (
          <div key={label} className={`rounded-lg border p-4 text-center ${style.box}`}>
            <p className={`text-xs font-bold ${style.text}`}>{label}</p>
            <p className={`mt-2 text-2xl font-bold ${style.text}`}>{inBucket.length}</p>
            <p className="mt-0.5 text-xs text-gray-500">claim{inBucket.length !== 1 ? 's' : ''}</p>
            <p className={`mt-2 text-sm font-semibold ${style.text}`}>
              {inBucket.reduce((sum, c) => sum + c.underwater_amount, 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
