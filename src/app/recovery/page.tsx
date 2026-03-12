'use client';

import { useEffect, useState } from 'react';
import RecoveryTracker from '@/components/RecoveryTracker';
import type { RecoveryMetrics } from '@/types';

type LoadState = 'loading' | 'loaded' | 'error';

export default function RecoveryPage() {
  const [metrics, setMetrics] = useState<RecoveryMetrics | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');

  useEffect(() => {
    async function fetchMetrics() {
      try {
        const res = await fetch('/api/recovery');
        const json = await res.json() as { data: RecoveryMetrics | null; error: string | null };

        if (!res.ok || json.error || !json.data) {
          setLoadState('error');
          return;
        }

        setMetrics(json.data);
        setLoadState('loaded');
      } catch {
        setLoadState('error');
      }
    }

    fetchMetrics();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Recovery Overview</h1>
          <p className="mt-1 text-sm text-gray-500">
            Track recovered revenue across all PBMs and monitor appeal performance.
          </p>
        </div>

        {loadState === 'loading' && (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <p className="mt-4 text-sm text-gray-500">Loading recovery data...</p>
          </div>
        )}

        {loadState === 'error' && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm text-red-700">Failed to load recovery metrics.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 text-sm font-medium text-red-600 underline hover:text-red-800"
            >
              Retry
            </button>
          </div>
        )}

        {loadState === 'loaded' && metrics && (
          <RecoveryTracker metrics={metrics} />
        )}
      </main>
    </div>
  );
}
