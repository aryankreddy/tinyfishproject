'use client';

import { useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import SummaryCard from '@/components/SummaryCard';
import AppealGenerator from '@/components/AppealGenerator';
import DeadlineTracker from '@/components/DeadlineTracker';
import { getDeadlineDaysRemaining } from '@/lib/pbm-rules';
import type { Claim, PBMName, ClaimStatus, PBMRule } from '@/types';

interface ClaimsDashboardProps {
  claims: Claim[];
}

type SortField = 'drug_name' | 'pbm_name' | 'fill_date' | 'mac_reimbursement' | 'acquisition_cost' | 'underwater_amount' | 'appeal_deadline' | 'status';
type SortDir = 'asc' | 'desc';

const PBM_OPTIONS: PBMName[] = ['OptumRx', 'Humana', 'Express Scripts', 'CVS Caremark', 'Prime Therapeutics'];
const STATUS_OPTIONS: ClaimStatus[] = ['identified', 'appealing', 'submitted', 'approved', 'denied', 'expired'];

function formatCurrency(amount: number): string {
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function deadlineColor(daysRemaining: number): string {
  if (daysRemaining < 3) return 'text-red-600 font-semibold';
  if (daysRemaining < 7) return 'text-amber-600 font-medium';
  return 'text-gray-600';
}

function deadlineBadge(daysRemaining: number): string {
  if (daysRemaining < 0) return 'bg-gray-100 text-gray-500';
  if (daysRemaining < 3) return 'bg-red-100 text-red-700';
  if (daysRemaining < 7) return 'bg-amber-100 text-amber-700';
  return 'bg-emerald-100 text-emerald-700';
}

export default function ClaimsDashboard({ claims }: ClaimsDashboardProps) {
  const router = useRouter();
  const [sortField, setSortField] = useState<SortField>('appeal_deadline');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [filterPBM, setFilterPBM] = useState<PBMName | ''>('');
  const [filterStatus, setFilterStatus] = useState<ClaimStatus | ''>('');
  const [underwaterOnly, setUnderwaterOnly] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState<Claim | null>(null);
  const [pbmRule, setPbmRule] = useState<PBMRule | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [panelLoading, setPanelLoading] = useState(false);
  const [showAppealGenerator, setShowAppealGenerator] = useState(false);

  // Summary calculations
  const summary = useMemo(() => {
    const underwater = claims.filter(c => c.underwater_amount > 0);
    const totalRecoverable = underwater.reduce((sum, c) => sum + c.underwater_amount, 0);
    return {
      total: claims.length,
      underwaterCount: underwater.length,
      totalRecoverable: Math.round(totalRecoverable * 100) / 100,
      avgLoss: underwater.length > 0
        ? Math.round((totalRecoverable / underwater.length) * 100) / 100
        : 0,
    };
  }, [claims]);

  // Filter + sort
  const filteredClaims = useMemo(() => {
    let result = [...claims];
    if (filterPBM) result = result.filter(c => c.pbm_name === filterPBM);
    if (filterStatus) result = result.filter(c => c.status === filterStatus);
    if (underwaterOnly) result = result.filter(c => c.underwater_amount > 0);

    result.sort((a, b) => {
      let aVal: string | number = '';
      let bVal: string | number = '';

      switch (sortField) {
        case 'drug_name': aVal = a.drug_name; bVal = b.drug_name; break;
        case 'pbm_name': aVal = a.pbm_name; bVal = b.pbm_name; break;
        case 'fill_date': aVal = a.fill_date; bVal = b.fill_date; break;
        case 'mac_reimbursement': aVal = a.mac_reimbursement; bVal = b.mac_reimbursement; break;
        case 'acquisition_cost': aVal = a.acquisition_cost; bVal = b.acquisition_cost; break;
        case 'underwater_amount': aVal = a.underwater_amount; bVal = b.underwater_amount; break;
        case 'appeal_deadline': aVal = a.appeal_deadline; bVal = b.appeal_deadline; break;
        case 'status': aVal = a.status; bVal = b.status; break;
      }

      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortDir === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });

    return result;
  }, [claims, filterPBM, filterStatus, underwaterOnly, sortField, sortDir]);

  const handleSort = useCallback((field: SortField) => {
    if (sortField === field) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  }, [sortField]);

  const handleRowClick = useCallback(async (claim: Claim) => {
    setSelectedClaim(claim);
    setPanelLoading(true);
    setPbmRule(null);

    try {
      const res = await fetch(`/api/pbm-rules?pbm_name=${encodeURIComponent(claim.pbm_name)}&state=${encodeURIComponent(claim.state)}`);
      const json = await res.json() as { data: PBMRule | null; error: string | null };
      if (json.data) setPbmRule(json.data);
    } catch {
      // silently fail — panel just won't show rule details
    } finally {
      setPanelLoading(false);
    }
  }, []);

  const handleCheckbox = useCallback((id: string, checked: boolean) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const handleSelectAll = useCallback((checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(filteredClaims.filter(c => c.underwater_amount > 0).map(c => c.id)));
    } else {
      setSelectedIds(new Set());
    }
  }, [filteredClaims]);

  const sortIcon = (field: SortField) => {
    if (sortField !== field) return <span className="text-gray-300 ml-1">&#x25B4;&#x25BE;</span>;
    return sortDir === 'asc'
      ? <span className="text-blue-600 ml-1">&#x25B4;</span>
      : <span className="text-blue-600 ml-1">&#x25BE;</span>;
  };

  const underwaterSelected = filteredClaims.filter(c => c.underwater_amount > 0);
  const allUnderwaterSelected = underwaterSelected.length > 0 && underwaterSelected.every(c => selectedIds.has(c.id));

  return (
    <div className="space-y-6">
      {/* Deadline Tracker */}
      <DeadlineTracker claims={claims} />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          label="Total Claims"
          value={summary.total.toLocaleString()}
        />
        <SummaryCard
          label="Underwater Claims"
          value={summary.underwaterCount.toLocaleString()}
          delta={`${((summary.underwaterCount / Math.max(summary.total, 1)) * 100).toFixed(1)}% of total`}
          variant="danger"
        />
        <SummaryCard
          label="Total Recoverable"
          value={formatCurrency(summary.totalRecoverable)}
          delta="Pending appeal"
          variant="warning"
        />
        <SummaryCard
          label="Avg Loss per Claim"
          value={formatCurrency(summary.avgLoss)}
          variant="default"
        />
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div>
          <label htmlFor="filter-pbm" className="block text-xs font-medium text-gray-500 mb-1">PBM</label>
          <select
            id="filter-pbm"
            value={filterPBM}
            onChange={e => setFilterPBM(e.target.value as PBMName | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
          >
            <option value="">All PBMs</option>
            {PBM_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="filter-status" className="block text-xs font-medium text-gray-500 mb-1">Status</label>
          <select
            id="filter-status"
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value as ClaimStatus | '')}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
          >
            <option value="">All Statuses</option>
            {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>

        <div className="flex items-end">
          <label className="flex items-center gap-2 cursor-pointer py-1.5">
            <input
              type="checkbox"
              checked={underwaterOnly}
              onChange={e => setUnderwaterOnly(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
            />
            <span className="text-sm text-gray-700">Underwater only</span>
          </label>
        </div>

        <div className="ml-auto flex items-center gap-3 text-sm text-gray-500">
          <span>
            {filteredClaims.length} claim{filteredClaims.length !== 1 ? 's' : ''}
            {selectedIds.size > 0 && (
              <span className="ml-2 font-medium text-blue-600">
                ({selectedIds.size} selected)
              </span>
            )}
          </span>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setShowAppealGenerator(true)}
              className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
            >
              Generate Appeals ({selectedIds.size})
            </button>
          )}
        </div>
      </div>

      {/* Table + Side Panel */}
      <div className="flex gap-4">
        {/* Claims Table */}
        <div className={`rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden ${selectedClaim ? 'flex-1' : 'w-full'}`}>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2.5 text-left">
                    <input
                      type="checkbox"
                      checked={allUnderwaterSelected}
                      onChange={e => handleSelectAll(e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                      title="Select all underwater claims"
                    />
                  </th>
                  {([
                    ['drug_name', 'Drug Name'],
                    ['pbm_name', 'PBM'],
                    ['fill_date', 'Fill Date'],
                    ['mac_reimbursement', 'Reimb.'],
                    ['acquisition_cost', 'Cost'],
                    ['underwater_amount', 'Loss'],
                    ['appeal_deadline', 'Deadline'],
                    ['status', 'Status'],
                  ] as [SortField, string][]).map(([field, label]) => (
                    <th
                      key={field}
                      onClick={() => handleSort(field)}
                      className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase cursor-pointer hover:text-gray-700 select-none whitespace-nowrap"
                    >
                      {label}{sortIcon(field)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredClaims.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-sm text-gray-400">
                      No claims match the current filters.
                    </td>
                  </tr>
                )}
                {filteredClaims.map(claim => {
                  const daysRemaining = getDeadlineDaysRemaining(claim.appeal_deadline);
                  const isSelected = selectedClaim?.id === claim.id;

                  return (
                    <tr
                      key={claim.id}
                      onClick={() => handleRowClick(claim)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50'
                          : claim.underwater_amount > 0
                            ? 'hover:bg-red-50/40'
                            : 'hover:bg-gray-50'
                      }`}
                    >
                      <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                        {claim.underwater_amount > 0 && (
                          <input
                            type="checkbox"
                            checked={selectedIds.has(claim.id)}
                            onChange={e => handleCheckbox(claim.id, e.target.checked)}
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                          />
                        )}
                      </td>
                      <td className="px-3 py-2 text-gray-900 whitespace-nowrap max-w-[180px] truncate" title={claim.drug_name}>
                        {claim.drug_name}
                      </td>
                      <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{claim.pbm_name}</td>
                      <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{formatDate(claim.fill_date)}</td>
                      <td className="px-3 py-2 text-right text-gray-600 whitespace-nowrap">{formatCurrency(claim.mac_reimbursement)}</td>
                      <td className="px-3 py-2 text-right text-gray-600 whitespace-nowrap">{formatCurrency(claim.acquisition_cost)}</td>
                      <td className={`px-3 py-2 text-right whitespace-nowrap ${claim.underwater_amount > 0 ? 'text-red-600 font-medium' : 'text-gray-400'}`}>
                        {claim.underwater_amount > 0 ? `-${formatCurrency(claim.underwater_amount)}` : '$0.00'}
                      </td>
                      <td className={`px-3 py-2 whitespace-nowrap ${deadlineColor(daysRemaining)}`}>
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${deadlineBadge(daysRemaining)}`}>
                          {daysRemaining < 0 ? 'Expired' : `${daysRemaining}d`}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 capitalize">
                          {claim.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Side Panel */}
        {selectedClaim && (
          <div className="w-80 shrink-0 rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-gray-900">Claim Details</h3>
              <button
                type="button"
                onClick={() => { setSelectedClaim(null); setPbmRule(null); }}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-4 space-y-4 text-sm max-h-[calc(100vh-280px)] overflow-y-auto">
              {/* Drug Info */}
              <div>
                <p className="text-xs font-medium text-gray-500 uppercase mb-1">Drug</p>
                <p className="font-medium text-gray-900">{selectedClaim.drug_name}</p>
                <p className="text-xs text-gray-500">NDC: {selectedClaim.ndc}</p>
              </div>

              {/* Financial */}
              <div className="rounded-md bg-gray-50 p-3 space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-500">Reimbursement</span>
                  <span className="text-gray-900">{formatCurrency(selectedClaim.mac_reimbursement)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Acquisition Cost</span>
                  <span className="text-gray-900">{formatCurrency(selectedClaim.acquisition_cost)}</span>
                </div>
                <div className="flex justify-between border-t border-gray-200 pt-2">
                  <span className="font-medium text-gray-700">Loss</span>
                  <span className={`font-bold ${selectedClaim.underwater_amount > 0 ? 'text-red-600' : 'text-gray-900'}`}>
                    {selectedClaim.underwater_amount > 0 ? `-${formatCurrency(selectedClaim.underwater_amount)}` : '$0.00'}
                  </span>
                </div>
              </div>

              {/* Claim Details */}
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-500">PBM</span>
                  <span className="text-gray-900">{selectedClaim.pbm_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">State</span>
                  <span className="text-gray-900">{selectedClaim.state}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Fill Date</span>
                  <span className="text-gray-900">{formatDate(selectedClaim.fill_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Qty</span>
                  <span className="text-gray-900">{selectedClaim.quantity}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">BIN / PCN</span>
                  <span className="text-gray-900">{selectedClaim.bin} / {selectedClaim.pcn}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Deadline</span>
                  <span className={deadlineColor(getDeadlineDaysRemaining(selectedClaim.appeal_deadline))}>
                    {formatDate(selectedClaim.appeal_deadline)}
                  </span>
                </div>
              </div>

              {/* PBM Submission Details */}
              {panelLoading && (
                <div className="flex items-center gap-2 text-gray-400">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />
                  <span className="text-xs">Loading submission details...</span>
                </div>
              )}

              {pbmRule && (
                <div className="rounded-md border border-blue-100 bg-blue-50 p-3 space-y-2">
                  <p className="text-xs font-semibold text-blue-800 uppercase">Submission Details</p>
                  <div className="flex justify-between">
                    <span className="text-blue-700">Method</span>
                    <span className="font-medium text-blue-900 capitalize">{pbmRule.submission_method}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-blue-700">Target</span>
                    <span className="font-medium text-blue-900 text-right break-all">{pbmRule.submission_target}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-blue-700">Format</span>
                    <span className="font-medium text-blue-900 capitalize">{pbmRule.template_format.replace('_', ' ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-blue-700">Deadline</span>
                    <span className="font-medium text-blue-900">
                      {pbmRule.deadline_days} {pbmRule.deadline_type === 'business_days' ? 'business' : 'calendar'} days
                    </span>
                  </div>
                  {pbmRule.state && (
                    <p className="text-xs text-blue-600 italic">
                      State-specific rule for {pbmRule.state}
                    </p>
                  )}
                  <p className="text-xs text-blue-600 mt-1">{pbmRule.notes}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Appeal Generator Modal */}
      {showAppealGenerator && (
        <AppealGenerator
          claims={claims}
          selectedIds={selectedIds}
          onClose={() => setShowAppealGenerator(false)}
          onComplete={() => {
            setShowAppealGenerator(false);
            setSelectedIds(new Set());
            router.push('/appeals');
          }}
        />
      )}
    </div>
  );
}
