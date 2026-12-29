'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import RecoveryTracker from '@/components/RecoveryTracker';
import type { ApiResponse, DataContext, RecoveryMetrics } from '@/types';

type LoadState = 'loading' | 'loaded' | 'empty' | 'error';

export default function RecoveryPage() {
  const [metrics, setMetrics] = useState<RecoveryMetrics | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [loadState, setLoadState] = useState<LoadState>('loading');

  useEffect(() => {
    async function fetchMetrics() {
      try {
        const [res, contextRes] = await Promise.all([fetch('/api/recovery'), fetch('/api/context')]);
        const json = await res.json() as ApiResponse<RecoveryMetrics>;
        const context = await contextRes.json() as ApiResponse<DataContext>;

        if (!res.ok || json.error || !context.data) {
          setLoadState('error');
          return;
        }
        if (!json.data) {
          setLoadState('empty');
          return;
        }
        setIsSample(context.data.is_sample);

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
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Recovery Overview</h1>
          <p className="mt-1 text-sm text-gray-500">
            What was underpaid and what appeals have brought back.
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

        {loadState === 'empty' && (
          <div className="rounded-lg border border-gray-200 bg-white p-12 text-center shadow-sm">
            <p className="mb-4 text-sm text-gray-500">No claims loaded yet.</p>
            <Link href="/demo" className="inline-flex rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Load sample data
            </Link>
          </div>
        )}

        {loadState === 'loaded' && metrics && (
          <RecoveryTracker metrics={metrics} isSample={isSample} />
        )}
      </main>
    </div>
  );
}
