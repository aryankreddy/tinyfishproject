'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { formatDay } from '@/lib/dates';
import type { Appeal, AppealStatus, PBMName } from '@/types';


type LoadState = 'loading' | 'loaded' | 'empty' | 'error';

interface SubmitModalState {
  appeal: Appeal;
  confirming: boolean;
}

const METHOD_LABELS: Record<string, string> = {
  fax: 'Fax',
  email: 'Email',
  portal: 'Portal Upload',
};

const METHOD_ICONS: Record<string, string> = {
  fax: 'Fax to',
  email: 'Email to',
  portal: 'Upload to',
};

export default function AppealsPage() {
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [submitModal, setSubmitModal] = useState<SubmitModalState | null>(null);
  const [filterPBM, setFilterPBM] = useState<PBMName | ''>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  useEffect(() => {
    async function fetchAppeals() {
      try {
        const params = new URLSearchParams();
        if (filterPBM) params.set('pbm_name', filterPBM);
        if (filterStatus) params.set('status', filterStatus);

        const res = await fetch(`/api/appeals?${params.toString()}`);
        const json = await res.json() as { data: Appeal[] | null; error: string | null };

        if (!res.ok || json.error) {
          setLoadState('error');
          return;
        }

        if (!json.data || json.data.length === 0) {
          setAppeals([]);
          setLoadState('empty');
          return;
        }

        setAppeals(json.data);
        setLoadState('loaded');
      } catch {
        setLoadState('error');
      }
    }

    fetchAppeals();
  }, [filterPBM, filterStatus]);

  const handleSubmit = useCallback(async (appeal: Appeal) => {
    setSubmitModal({ appeal, confirming: true });

    try {
      const res = await fetch('/api/appeals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appealId: appeal.id, status: 'submitted' }),
      });

      const json = await res.json() as { data: { submitted_at: string | null } | null; error: string | null };

      if (!res.ok || !json.data) {
        setSubmitModal(null);
        return;
      }

      // Update local state
      setAppeals(prev => prev.map(a =>
        a.id === appeal.id
          ? { ...a, status: 'submitted' as const, submitted_at: json.data!.submitted_at }
          : a
      ));
      setSubmitModal(null);
    } catch {
      setSubmitModal(null);
    }
  }, []);

  // Group appeals by PBM for organized display
  const groupedAppeals = appeals.reduce<Record<string, Appeal[]>>((acc, appeal) => {
    const key = appeal.pbm_name;
    if (!acc[key]) acc[key] = [];
    acc[key]!.push(appeal);
    return acc;
  }, {});

  const countOf = (status: AppealStatus) => appeals.filter(a => a.status === status).length;

  const PBM_OPTIONS: PBMName[] = ['OptumRx', 'Humana', 'Express Scripts', 'CVS Caremark', 'Prime Therapeutics'];

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Appeals</h1>
          <p className="mt-1 text-sm text-gray-500">
            Appeals written so far. Marking one as sent only records it here; this app does not send anything.
          </p>
        </div>

        {/* Summary strip */}
        {loadState === 'loaded' && (
          <div className="mb-6 flex flex-wrap gap-3">
            <div className="rounded-lg border border-gray-200 bg-white px-5 py-3 shadow-sm">
              <span className="text-sm text-gray-500">Total: </span>
              <span className="font-bold text-gray-900">{appeals.length}</span>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-5 py-3 shadow-sm">
              <span className="text-sm text-amber-700">Draft: </span>
              <span className="font-bold text-amber-700">{countOf('draft')}</span>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-5 py-3 shadow-sm">
              <span className="text-sm text-emerald-700">Submitted: </span>
              <span className="font-bold text-emerald-700">{countOf('submitted')}</span>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white px-5 py-3 shadow-sm">
              <span className="text-sm text-gray-500">Approved: </span>
              <span className="font-bold text-gray-900">{countOf('approved')}</span>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white px-5 py-3 shadow-sm">
              <span className="text-sm text-gray-500">Denied: </span>
              <span className="font-bold text-gray-900">{countOf('denied')}</span>
            </div>
          </div>
        )}

        {/* Filters */}
        {(loadState === 'loaded' || filterPBM || filterStatus) && (
          <div className="mb-6 flex items-center gap-3">
            <select
              aria-label="PBM"
              value={filterPBM}
              onChange={e => setFilterPBM(e.target.value as PBMName | '')}
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm"
            >
              <option value="">All PBMs</option>
              {PBM_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <select
              aria-label="Status"
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm"
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="submitted">Submitted</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="denied">Denied</option>
            </select>
          </div>
        )}

        {/* Loading */}
        {loadState === 'loading' && (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <p className="mt-4 text-sm text-gray-500">Loading appeals...</p>
          </div>
        )}

        {/* Error */}
        {loadState === 'error' && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm text-red-700">Failed to load appeals.</p>
            <button type="button" onClick={() => window.location.reload()} className="mt-3 text-sm font-medium text-red-600 underline">
              Retry
            </button>
          </div>
        )}

        {/* Empty */}
        {loadState === 'empty' && (
          <div className="rounded-lg border border-gray-200 bg-white p-12 text-center shadow-sm">
            <svg className="mx-auto mb-4 h-12 w-12 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
            </svg>
            <p className="text-sm text-gray-500 mb-4">{filterPBM || filterStatus ? 'No appeals match these filters.' : 'No appeals yet. Pick claims on the dashboard to write some.'}</p>
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
            >
              Go to Dashboard
            </Link>
          </div>
        )}

        {/* Appeals grouped by PBM */}
        {loadState === 'loaded' && Object.entries(groupedAppeals).map(([pbmName, pbmAppeals]) => (
          <div key={pbmName} className="mb-6 rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-5 py-3">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">{pbmName}</h3>
                <p className="text-xs text-gray-500">
                  {pbmAppeals.length} appeal{pbmAppeals.length !== 1 ? 's' : ''}, {METHOD_LABELS[pbmAppeals[0]?.submission_method ?? ''] ?? 'Unknown'}
                </p>
              </div>
              <p className="text-xs text-gray-500">
                {pbmAppeals[0]?.submission_channel_details}
              </p>
            </div>

            <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-100 text-sm">
              <thead>
                <tr className="bg-gray-50/50">
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Rx Number</th>
                  <th className="hidden px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase sm:table-cell">Method</th>
                  <th className="hidden px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase sm:table-cell">Target</th>
                  <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pbmAppeals.map(appeal => (
                  <tr key={appeal.id}>
                    <td className="px-4 py-2.5 text-gray-600 font-mono text-xs">{appeal.claim_id.split('-')[1]}</td>
                    <td className="hidden px-4 py-2.5 text-gray-600 capitalize sm:table-cell">{appeal.submission_method}</td>
                    <td className="hidden px-4 py-2.5 text-xs text-gray-600 sm:table-cell">{appeal.submission_channel_details}</td>
                    <td className="px-4 py-2.5 text-center">
                      <StatusBadge status={appeal.status} />
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {appeal.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => setSubmitModal({ appeal, confirming: false })}
                          className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
                        >
                          Mark as sent
                        </button>
                      )}
                      {appeal.status === 'submitted' && appeal.submitted_at && (
                        <span className="text-xs text-gray-400">
                          {formatDay(appeal.submitted_at)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        ))}
      </main>

      {/* Submit Confirmation Modal */}
      {submitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white shadow-xl">
            <div className="border-b border-gray-100 px-6 py-4">
              <h3 className="text-lg font-semibold text-gray-900">Mark as sent</h3>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div className="rounded-md bg-blue-50 border border-blue-100 p-4">
                <p className="text-sm text-blue-800">
                  The pharmacy sends this one itself:
                </p>
                <p className="mt-2 break-words text-lg font-semibold text-blue-900">
                  {METHOD_ICONS[submitModal.appeal.submission_method]} {submitModal.appeal.submission_channel_details}
                </p>
              </div>

              <div className="text-sm text-gray-500 space-y-1">
                <p><span className="font-medium text-gray-700">PBM:</span> {submitModal.appeal.pbm_name}</p>
                <p><span className="font-medium text-gray-700">Method:</span> {METHOD_LABELS[submitModal.appeal.submission_method]}</p>
              </div>

              <p className="text-xs text-gray-500">
                This only updates the list here. RxRecoup does not send anything.
              </p>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setSubmitModal(null)}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(submitModal.appeal)}
                disabled={submitModal.confirming}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:bg-gray-300 transition-colors"
              >
                {submitModal.confirming ? 'Saving...' : 'Mark as sent'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: 'bg-amber-100 text-amber-700',
    submitted: 'bg-emerald-100 text-emerald-700',
    pending: 'bg-blue-100 text-blue-700',
    approved: 'bg-green-100 text-green-700',
    denied: 'bg-red-100 text-red-700',
  };

  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${styles[status] ?? 'bg-gray-100 text-gray-600'}`}>
      {status}
    </span>
  );
}
