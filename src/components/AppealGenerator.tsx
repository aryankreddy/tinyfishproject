'use client';

import { useState, useMemo, useCallback } from 'react';
import { SAMPLE_PHARMACY } from '@/lib/demo-mode';
import { getSubmissionRequirements } from '@/lib/pbm-rules';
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

  // Group selected claims by PBM
  const groups = useMemo<PBMGroup[]>(() => {
    const selected = claims.filter(c => selectedIds.has(c.id) && c.appeal_eligible);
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
    }));
  }, [claims, selectedIds]);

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
      if (!appealRes.ok || !appealJson.data) throw new Error(appealJson.error ?? 'Could not save the appeal record');
      const appealsCreated = appealJson.data.created;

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
  const totalSelected = groups.reduce((sum, g) => sum + g.claims.length, 0);
  const totalLoss = groups.reduce((sum, g) => sum + g.totalLoss, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg border border-gray-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Generate Appeals</h2>
            <p className="text-sm text-gray-500">
              {totalSelected} claim{totalSelected !== 1 ? 's' : ''} selected across {groups.length} PBM{groups.length !== 1 ? 's' : ''}, {formatCurrency(totalLoss)} underpaid
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* PBM Groups Table */}
        <div className="overflow-auto px-4 py-4 sm:px-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="pb-2 text-left text-xs font-medium text-gray-500 uppercase">PBM</th>
                <th className="hidden pb-2 text-left text-xs font-medium text-gray-500 uppercase sm:table-cell">Method</th>
                <th className="hidden pb-2 text-left text-xs font-medium text-gray-500 uppercase sm:table-cell">Target</th>
                <th className="px-2 pb-2 text-right text-xs font-medium text-gray-500 uppercase">Claims</th>
                <th className="pb-2 text-right text-xs font-medium text-gray-500 uppercase">Amount</th>
                <th className="pb-2 text-center text-xs font-medium text-gray-500 uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {groups.map(group => {
                const status = groupStatuses[group.pbmName];
                const rule = getSubmissionRequirements(group.pbmName, SAMPLE_PHARMACY.state);

                return (
                  <tr key={group.pbmName}>
                    <td className="py-3 font-medium text-gray-900">
                      {group.pbmName}
                      <span className="block break-all text-xs font-normal text-gray-500 sm:hidden">{rule.submission_target}</span>
                    </td>
                    <td className="hidden py-3 text-gray-600 capitalize sm:table-cell">{rule.submission_method}</td>
                    <td className="hidden max-w-[160px] py-3 text-xs break-all text-gray-600 sm:table-cell">{rule.submission_target}</td>
                    <td className="px-2 py-3 text-right text-gray-900">{group.claims.length}</td>
                    <td className="py-3 text-right font-medium text-red-600">{formatCurrency(group.totalLoss)}</td>
                    <td className="py-3 pl-2 text-center">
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
                        <span className="text-xs text-red-600">{status.error ?? 'Failed'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-6 py-4">
          {allDone ? (
            <p className="text-sm text-emerald-600 font-medium">
              {groups.length} file{groups.length !== 1 ? 's' : ''} ready, {totalAppealsCreated} draft{totalAppealsCreated !== 1 ? 's' : ''} added to Appeals
            </p>
          ) : (
            <p className="text-xs text-gray-500">
              One file per PBM. Nothing is sent. The pharmacy adds its invoices.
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
