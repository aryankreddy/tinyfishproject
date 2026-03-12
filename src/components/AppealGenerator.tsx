'use client';

import { useState, useMemo, useCallback } from 'react';
import type { Claim, PBMName } from '@/types';

interface AppealGeneratorProps {
  claims: Claim[];
  selectedIds: Set<string>;
  onClose: () => void;
  onComplete: () => void;
}

interface PBMGroup {
  pbmName: PBMName;
  claims: Claim[];
  totalLoss: number;
  method: string;
  target: string;
}

type GenerateState = 'idle' | 'generating' | 'done' | 'error';

interface GroupStatus {
  state: GenerateState;
  filename: string | null;
  blobUrl: string | null;
  error: string | null;
  appealsCreated: number;
}

export default function AppealGenerator({ claims, selectedIds, onClose, onComplete }: AppealGeneratorProps) {
  const [groupStatuses, setGroupStatuses] = useState<Record<string, GroupStatus>>({});
  const [generatingAll, setGeneratingAll] = useState(false);

  // Group selected underwater claims by PBM
  const groups = useMemo<PBMGroup[]>(() => {
    const selected = claims.filter(c => selectedIds.has(c.id) && c.underwater_amount > 0);
    const byPBM = new Map<PBMName, Claim[]>();

    for (const claim of selected) {
      const existing = byPBM.get(claim.pbm_name) ?? [];
      existing.push(claim);
      byPBM.set(claim.pbm_name, existing);
    }

    return Array.from(byPBM.entries()).map(([pbmName, pbmClaims]) => ({
      pbmName,
      claims: pbmClaims,
      totalLoss: Math.round(pbmClaims.reduce((sum, c) => sum + c.underwater_amount, 0) * 100) / 100,
      method: '',
      target: '',
    }));
  }, [claims, selectedIds]);

  // Fetch submission details for display
  const [submissionDetails, setSubmissionDetails] = useState<Record<string, { method: string; target: string }>>({});

  // Load submission details on mount
  useMemo(() => {
    for (const group of groups) {
      const firstClaim = group.claims[0];
      if (!firstClaim || submissionDetails[group.pbmName]) continue;

      fetch(`/api/pbm-rules?pbm_name=${encodeURIComponent(group.pbmName)}&state=${encodeURIComponent(firstClaim.state)}`)
        .then(r => r.json())
        .then((json: { data: { submission_method: string; submission_target: string } | null }) => {
          if (json.data) {
            setSubmissionDetails(prev => ({
              ...prev,
              [group.pbmName]: { method: json.data!.submission_method, target: json.data!.submission_target },
            }));
          }
        })
        .catch(() => { /* silent */ });
    }
    return undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length]);

  const generateForPBM = useCallback(async (group: PBMGroup) => {
    const claimIds = group.claims.map(c => c.id);

    setGroupStatuses(prev => ({
      ...prev,
      [group.pbmName]: { state: 'generating', filename: null, blobUrl: null, error: null, appealsCreated: 0 },
    }));

    try {
      // 1. Generate the document file
      const genRes = await fetch('/api/appeals/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimIds, pbmName: group.pbmName }),
      });

      if (!genRes.ok) {
        const errJson = await genRes.json() as { error: string };
        throw new Error(errJson.error || 'Document generation failed');
      }

      const filename = genRes.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ?? `appeal-${group.pbmName}.pdf`;
      const blob = await genRes.blob();
      const blobUrl = URL.createObjectURL(blob);

      // 2. Create appeal records in the data store
      const appealRes = await fetch('/api/appeals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimIds, pbmName: group.pbmName }),
      });

      const appealJson = await appealRes.json() as { data: { created: number } | null; error: string | null };
      const appealsCreated = appealJson.data?.created ?? 0;

      setGroupStatuses(prev => ({
        ...prev,
        [group.pbmName]: { state: 'done', filename, blobUrl, error: null, appealsCreated },
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Generation failed';
      setGroupStatuses(prev => ({
        ...prev,
        [group.pbmName]: { state: 'error', filename: null, blobUrl: null, error: message, appealsCreated: 0 },
      }));
    }
  }, []);

  const handleGenerateAll = useCallback(async () => {
    setGeneratingAll(true);
    for (const group of groups) {
      await generateForPBM(group);
    }
    setGeneratingAll(false);
  }, [groups, generateForPBM]);

  const handleDownload = useCallback((blobUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.click();
  }, []);

  const allDone = groups.length > 0 && groups.every(g => groupStatuses[g.pbmName]?.state === 'done');
  const totalAppealsCreated = Object.values(groupStatuses).reduce((sum, s) => sum + s.appealsCreated, 0);
  const totalSelected = Array.from(selectedIds).filter(id => claims.find(c => c.id === id)?.underwater_amount ?? 0 > 0).length;
  const totalLoss = groups.reduce((sum, g) => sum + g.totalLoss, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="mx-4 w-full max-w-2xl rounded-lg border border-gray-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Generate Appeals</h2>
            <p className="text-sm text-gray-500">
              {totalSelected} claim{totalSelected !== 1 ? 's' : ''} selected across {groups.length} PBM{groups.length !== 1 ? 's' : ''} — {formatCurrency(totalLoss)} total loss
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* PBM Groups Table */}
        <div className="px-6 py-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="pb-2 text-left text-xs font-medium text-gray-500 uppercase">PBM</th>
                <th className="pb-2 text-left text-xs font-medium text-gray-500 uppercase">Method</th>
                <th className="pb-2 text-left text-xs font-medium text-gray-500 uppercase">Target</th>
                <th className="pb-2 text-right text-xs font-medium text-gray-500 uppercase">Claims</th>
                <th className="pb-2 text-right text-xs font-medium text-gray-500 uppercase">Amount</th>
                <th className="pb-2 text-center text-xs font-medium text-gray-500 uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {groups.map(group => {
                const status = groupStatuses[group.pbmName];
                const details = submissionDetails[group.pbmName];

                return (
                  <tr key={group.pbmName}>
                    <td className="py-3 font-medium text-gray-900">{group.pbmName}</td>
                    <td className="py-3 text-gray-600 capitalize">{details?.method ?? '...'}</td>
                    <td className="py-3 text-gray-600 text-xs break-all max-w-[140px]">{details?.target ?? '...'}</td>
                    <td className="py-3 text-right text-gray-900">{group.claims.length}</td>
                    <td className="py-3 text-right font-medium text-red-600">{formatCurrency(group.totalLoss)}</td>
                    <td className="py-3 text-center">
                      {!status && <span className="text-gray-400 text-xs">Ready</span>}
                      {status?.state === 'generating' && (
                        <div className="inline-flex items-center gap-1.5">
                          <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                          <span className="text-xs text-blue-600">Generating</span>
                        </div>
                      )}
                      {status?.state === 'done' && status.blobUrl && status.filename && (
                        <button
                          type="button"
                          onClick={() => handleDownload(status.blobUrl!, status.filename!)}
                          className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 transition-colors"
                        >
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          Download
                        </button>
                      )}
                      {status?.state === 'error' && (
                        <span className="text-xs text-red-600" title={status.error ?? ''}>Failed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-gray-100 px-6 py-4">
          {allDone ? (
            <p className="text-sm text-emerald-600 font-medium">
              {totalAppealsCreated} appeal record{totalAppealsCreated !== 1 ? 's' : ''} created — {groups.length} file{groups.length !== 1 ? 's' : ''} ready
            </p>
          ) : (
            <p className="text-xs text-gray-400">
              Documents will be generated per PBM in the correct format
            </p>
          )}

          <div className="flex gap-3">
            {allDone ? (
              <button
                type="button"
                onClick={onComplete}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
              >
                View Appeals
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGenerateAll}
                disabled={generatingAll || groups.length === 0}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                {generatingAll ? 'Generating...' : `Generate All (${groups.length} PBM${groups.length !== 1 ? 's' : ''})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function formatCurrency(amount: number): string {
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
