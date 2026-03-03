'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import ClaimsDashboard from '@/components/ClaimsDashboard';
import type { Claim } from '@/types';

type LoadState = 'loading' | 'loaded' | 'empty' | 'error';

export default function DashboardPage() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');

  useEffect(() => {
    async function fetchClaims() {
      try {
        const res = await fetch('/api/claims');
        const json = await res.json() as { data: Claim[] | null; error: string | null };

        if (!res.ok || json.error) {
          setLoadState('error');
          return;
        }

        if (!json.data || json.data.length === 0) {
          setLoadState('empty');
          return;
        }

        setClaims(json.data);
        setLoadState('loaded');
      } catch {
        setLoadState('error');
      }
    }

    fetchClaims();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <Link href="/" className="text-lg font-bold text-gray-900">
            RxRecoup
          </Link>
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/upload" className="text-gray-500 hover:text-gray-700">Upload</Link>
            <Link href="/dashboard" className="font-medium text-blue-600">Dashboard</Link>
            <Link href="/appeals" className="text-gray-500 hover:text-gray-700">Appeals</Link>
            <Link href="/portal-demo" className="text-gray-500 hover:text-gray-700">Portal Demo</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Claims Dashboard</h1>
          <p className="mt-1 text-sm text-gray-500">
            Review claims, identify underwater reimbursements, and select claims for appeal generation.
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
            <p className="text-sm text-gray-500 mb-4">No claims loaded yet. Upload a CSV to get started.</p>
            <Link
              href="/upload"
              className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
            >
              Upload Claims CSV
            </Link>
          </div>
        )}

        {loadState === 'loaded' && <ClaimsDashboard claims={claims} />}
      </main>
    </div>
  );
}
