'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { formatDay } from '@/lib/dates';
import type { ApiResponse, DataContext } from '@/types';

export default function SampleBanner() {
  const pathname = usePathname();
  const [context, setContext] = useState<DataContext | null>(null);

  // Checked on every page change, because loading or uploading claims switches it
  useEffect(() => {
    let current = true;
    fetch('/api/context')
      .then((res) => res.json())
      .then((json: ApiResponse<DataContext>) => { if (current) setContext(json.data); })
      .catch(() => { if (current) setContext(null); });
    return () => { current = false; };
  }, [pathname]);

  if (!context?.is_sample) return null;
  return (
    <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
      Sample data: made-up claims for a made-up pharmacy. Demo date: <strong>{formatDay(context.as_of)}</strong>.
    </p>
  );
}
