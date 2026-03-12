'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type DemoState = 'loading' | 'ready' | 'error';

interface DemoResult {
  claimsLoaded: number;
  appealsCreated: number;
}

const LOADING_STEPS = [
  'Loading 500 pharmacy claims from CSV...',
  'Identifying underwater reimbursements...',
  'Applying PBM deadline rules...',
  'Pre-generating 30 sample appeals...',
  'Seeding recovery metrics...',
];

export default function DemoPage() {
  const [demoState, setDemoState] = useState<DemoState>('loading');
  const [result, setResult] = useState<DemoResult | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  // Advance the animated step labels
  useEffect(() => {
    if (demoState !== 'loading') return;

    const interval = setInterval(() => {
      setStepIndex((prev) => Math.min(prev + 1, LOADING_STEPS.length - 1));
    }, 600);

    return () => clearInterval(interval);
  }, [demoState]);

  // Kick off the demo load on mount
  useEffect(() => {
    async function loadDemo() {
      try {
        const res = await fetch('/api/demo/load', { method: 'POST' });
        const json = await res.json() as { data: DemoResult | null; error: string | null };

        if (!res.ok || json.error || !json.data) {
          setErrorMsg(json.error ?? 'Unknown error loading demo data');
          setDemoState('error');
          return;
        }

        setResult(json.data);
        setDemoState('ready');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Network error');
        setDemoState('error');
      }
    }

    loadDemo();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-lg">

        {/* Loading state */}
        {demoState === 'loading' && (
          <div className="rounded-xl border border-gray-200 bg-white p-10 shadow-md text-center">
            <div className="mx-auto mb-6 h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
            <h2 className="text-xl font-bold text-gray-900 mb-2">Setting up Demo</h2>
            <p className="text-sm text-gray-500 mb-6">Preparing Main Street Pharmacy data...</p>
            <div className="space-y-2">
              {LOADING_STEPS.map((step, idx) => (
                <div
                  key={step}
                  className={`flex items-center gap-2 text-sm transition-opacity duration-300 ${
                    idx <= stepIndex ? 'opacity-100' : 'opacity-20'
                  }`}
                >
                  {idx < stepIndex ? (
                    <span className="text-emerald-500 font-bold">&#10003;</span>
                  ) : idx === stepIndex ? (
                    <span className="inline-block h-3 w-3 rounded-full bg-blue-500 animate-pulse" />
                  ) : (
                    <span className="inline-block h-3 w-3 rounded-full bg-gray-200" />
                  )}
                  <span className={idx <= stepIndex ? 'text-gray-700' : 'text-gray-400'}>{step}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error state */}
        {demoState === 'error' && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-10 text-center shadow-md">
            <p className="text-lg font-semibold text-red-800 mb-2">Demo load failed</p>
            <p className="text-sm text-red-600 mb-6">{errorMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Ready state */}
        {demoState === 'ready' && result && (
          <div className="rounded-xl border border-gray-200 bg-white p-10 shadow-md text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
              <span className="text-2xl text-emerald-600 font-bold">&#10003;</span>
            </div>
            <h2 className="text-xl font-bold text-gray-900 mb-1">Demo Ready</h2>
            <p className="text-sm text-gray-500 mb-6">Main Street Pharmacy · Nashville, TN</p>

            <div className="grid grid-cols-2 gap-3 mb-8 text-left">
              <div className="rounded-lg border border-gray-100 bg-gray-50 px-4 py-3">
                <p className="text-xs text-gray-500">Claims Loaded</p>
                <p className="text-2xl font-bold text-gray-900">{result.claimsLoaded.toLocaleString()}</p>
              </div>
              <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3">
                <p className="text-xs text-blue-600">Sample Appeals</p>
                <p className="text-2xl font-bold text-blue-700">{result.appealsCreated}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Link
                href="/dashboard"
                className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
              >
                <span>&#128202;</span> Dashboard
              </Link>
              <Link
                href="/appeals"
                className="flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 transition-colors"
              >
                <span>&#128196;</span> Appeals
              </Link>
              <Link
                href="/recovery"
                className="flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 transition-colors"
              >
                <span>&#128176;</span> Recovery
              </Link>
              <Link
                href="/portal-demo"
                className="flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 transition-colors"
              >
                <span>&#129302;</span> Portal Demo
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
