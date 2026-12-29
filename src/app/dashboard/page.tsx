'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import ClaimsDashboard from '@/components/ClaimsDashboard';
import type { ApiResponse, Claim, DataContext } from '@/types';

type LoadState = 'loading' | 'loaded' | 'empty' | 'error';

export default function DashboardPage() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [asOf, setAsOf] = useState('');
  const [loadState, setLoadState] = useState<LoadState>('loading');

  const loadClaims = useCallback(async () => {
    try {
      const [res, contextRes] = await Promise.all([fetch('/api/claims'), fetch('/api/context')]);
      const json = await res.json() as ApiResponse<Claim[]>;
      const context = await contextRes.json() as ApiResponse<DataContext>;

      if (!res.ok || json.error || !context.data) {
        setLoadState('error');
        return;
      }

      if (!json.data || json.data.length === 0) {
        setLoadState('empty');
        return;
      }

      setClaims(json.data);
      setAsOf(context.data.as_of);
      setLoadState('loaded');
    } catch {
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch returns
    void loadClaims();
  }, [loadClaims]);

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Claims Dashboard</h1>
          <p className="mt-1 text-sm text-gray-500">
            Find claims the plan paid below cost, and pick the ones to appeal.
          </p>
        </div>

        {loadState === 'loading' && (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <p className="mt-4 text-sm text-gray-500">Loading claims...</p>
          </div>
        )}

        {loadState === 'error' && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm text-red-700">Failed to load claims data.</p>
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
            <svg className="mx-auto mb-4 h-12 w-12 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m6.75 12H9.75m0 0l2.25 2.25M9.75 15l2.25-2.25M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-sm text-gray-500 mb-4">No claims loaded yet. Load the sample data or upload a CSV.</p>
            <div className="flex items-center justify-center gap-3">
              <Link
                href="/demo"
                className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
              >
                Load Sample Data
              </Link>
              <Link
                href="/upload"
                className="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 transition-colors"
              >
                Upload CSV
              </Link>
            </div>
          </div>
        )}

        {loadState === 'loaded' && <ClaimsDashboard claims={claims} asOf={asOf} onChange={loadClaims} />}
      </main>
    </div>
  );
}
