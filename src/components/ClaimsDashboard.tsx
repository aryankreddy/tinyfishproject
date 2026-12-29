'use client';

import { useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import SummaryCard from '@/components/SummaryCard';
import AppealGenerator from '@/components/AppealGenerator';
import DeadlineTracker from '@/components/DeadlineTracker';
import { daysUntil, formatDay } from '@/lib/dates';
import { SAMPLE_PHARMACY } from '@/lib/demo-mode';
import { getSubmissionRequirements } from '@/lib/pbm-rules';
import type { Claim, PBMName, ClaimStatus } from '@/types';

interface ClaimsDashboardProps {
  claims: Claim[];
  asOf: string;
  onChange: () => void;
}

type SortField = 'drug_name' | 'pbm_name' | 'fill_date' | 'mac_reimbursement' | 'acquisition_cost' | 'underwater_amount' | 'appeal_deadline' | 'status';
type SortDir = 'asc' | 'desc';

const PBM_OPTIONS: PBMName[] = ['OptumRx', 'Humana', 'Express Scripts', 'CVS Caremark', 'Prime Therapeutics'];
const STATUS_OPTIONS: ClaimStatus[] = ['identified', 'appealing', 'submitted', 'approved', 'denied', 'expired'];

function formatCurrency(amount: number): string {
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

/** Expired, days left, or a dash when there is nothing left to appeal. */
function DeadlineBadge({ claim, asOf }: { claim: Claim; asOf: string }) {
  let label = '\u2013';
  let style = 'text-gray-400';

  if (claim.status === 'expired') {
    label = 'Expired';
    style = 'bg-gray-100 text-gray-500';
  } else if (claim.underwater_amount > 0 && claim.appeal_deadline === null) {
    label = 'Not found';
    style = 'bg-gray-100 text-gray-500';
  } else if (claim.appeal_eligible && claim.appeal_deadline !== null) {
    const days = daysUntil(claim.appeal_deadline, asOf);
    label = days === 0 ? 'Today' : `${days}d`;
    style = days < 3 ? 'bg-red-100 text-red-700' : days < 7 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700';
  }
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>{label}</span>;
}

/** Claims that can still be appealed sort ahead of the rest. */
function deadlineSortKey(claim: Claim): string {
  return `${claim.appeal_eligible ? 0 : 1}${claim.appeal_deadline ?? '9999'}`;
}

export default function ClaimsDashboard({ claims, asOf, onChange }: ClaimsDashboardProps) {
  const router = useRouter();
  const [sortField, setSortField] = useState<SortField>('appeal_deadline');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [filterPBM, setFilterPBM] = useState<PBMName | ''>('');
  const [filterStatus, setFilterStatus] = useState<ClaimStatus | ''>('');
  const [underwaterOnly, setUnderwaterOnly] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState<Claim | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showAppealGenerator, setShowAppealGenerator] = useState(false);

  // Summary calculations
  const summary = useMemo(() => {
    const underwater = claims.filter(c => c.underwater_amount > 0);
    const open = claims.filter(c => c.appeal_eligible);
    const addUp = (list: Claim[]) => list.reduce((sum, c) => sum + c.underwater_amount, 0);
    return {
      total: claims.length,
      underwaterCount: underwater.length,
      totalUnderpaid: addUp(underwater),
      openCount: open.length,
      openAmount: addUp(open),
    };
  }, [claims]);

  // Filter + sort
  const filteredClaims = useMemo(() => {
    let result = [...claims];
    if (filterPBM) result = result.filter(c => c.pbm_name === filterPBM);
    if (filterStatus) result = result.filter(c => c.underwater_amount > 0 && c.status === filterStatus);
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
        case 'appeal_deadline': aVal = deadlineSortKey(a); bVal = deadlineSortKey(b); break;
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
      setSelectedIds(new Set(filteredClaims.filter(c => c.appeal_eligible).map(c => c.id)));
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

  const appealable = filteredClaims.filter(c => c.appeal_eligible);
  const allSelected = appealable.length > 0 && appealable.every(c => selectedIds.has(c.id));
  const selectedRule = selectedClaim && getSubmissionRequirements(selectedClaim.pbm_name, SAMPLE_PHARMACY.state);

  return (
    <div className="space-y-6">
      {/* Deadline Tracker */}
      <DeadlineTracker claims={claims} asOf={asOf} />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          label="Total Claims"
          value={summary.total.toLocaleString()}
        />
        <SummaryCard
          label="Underpaid Claims"
          value={summary.underwaterCount.toLocaleString()}
          delta={`${((summary.underwaterCount / Math.max(summary.total, 1)) * 100).toFixed(1)}% of total`}
          variant="danger"
        />
        <SummaryCard
          label="Total Underpaid"
          value={formatCurrency(summary.totalUnderpaid)}
          delta="Cost above what the plan paid"
          variant="warning"
        />
        <SummaryCard
          label="Still Open to Appeal"
          value={formatCurrency(summary.openAmount)}
          delta={`${summary.openCount} claim${summary.openCount !== 1 ? 's' : ''} inside the deadline`}
          variant="success"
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
            <span className="text-sm text-gray-700">Underpaid only</span>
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
      <div className="flex items-start gap-4">
        {/* Claims Table */}
        <div className={`rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden min-w-0 ${selectedClaim ? 'flex-1' : 'w-full'}`}>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2.5 text-left">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      disabled={appealable.length === 0}
                      onChange={e => handleSelectAll(e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-400"
                      aria-label="Select all claims that can be appealed"
                      title="Select all claims that can be appealed"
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
                  const isSelected = selectedClaim?.id === claim.id;

                  return (
                    <tr
                      key={claim.id}
                      onClick={() => setSelectedClaim(claim)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50'
                          : claim.underwater_amount > 0
                            ? 'hover:bg-red-50/40'
                            : 'hover:bg-gray-50'
                      }`}
                    >
                      <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                        {claim.appeal_eligible && (
                          <input
                            type="checkbox"
                            aria-label={`Select Rx ${claim.rx_number}, ${claim.drug_name}`}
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
                      <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{formatDay(claim.fill_date)}</td>
                      <td className="px-3 py-2 text-right text-gray-600 whitespace-nowrap">{formatCurrency(claim.mac_reimbursement)}</td>
                      <td className="px-3 py-2 text-right text-gray-600 whitespace-nowrap">{formatCurrency(claim.acquisition_cost)}</td>
                      <td className={`px-3 py-2 text-right whitespace-nowrap ${claim.underwater_amount > 0 ? 'text-red-600 font-medium' : 'text-gray-400'}`}>
                        {claim.underwater_amount > 0 ? `-${formatCurrency(claim.underwater_amount)}` : '$0.00'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <DeadlineBadge claim={claim} asOf={asOf} />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 capitalize">
                          {claim.underwater_amount > 0 ? claim.status : 'Not underpaid'}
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
          <div className="fixed inset-x-0 bottom-0 z-40 rounded-t-lg border border-gray-200 bg-white shadow-xl overflow-hidden lg:sticky lg:inset-x-auto lg:bottom-auto lg:top-20 lg:z-auto lg:w-80 lg:shrink-0 lg:rounded-lg lg:shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-gray-900">Claim Details</h3>
              <button
                type="button"
                onClick={() => setSelectedClaim(null)}
                aria-label="Close claim details"
                className="text-gray-400 hover:text-gray-600"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-4 space-y-4 text-sm max-h-[60vh] lg:max-h-[calc(100vh-160px)] overflow-y-auto">
              {/* Drug Info */}
              <div>
                <p className="text-xs font-medium text-gray-500 uppercase mb-1">Drug</p>
                <p className="font-medium text-gray-900">{selectedClaim.drug_name}</p>
                <p className="text-xs text-gray-500">Rx {selectedClaim.rx_number} · NDC {selectedClaim.ndc}</p>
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
                  <span className="text-gray-500">Patient State</span>
                  <span className="text-gray-900">{selectedClaim.state}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Fill Date</span>
                  <span className="text-gray-900">{formatDay(selectedClaim.fill_date)}</span>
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
                  <span className="text-gray-900">
                    {selectedClaim.underwater_amount === 0
                      ? 'Nothing to appeal'
                      : selectedClaim.appeal_deadline === null
                        ? 'Not found'
                        : `${formatDay(selectedClaim.appeal_deadline)}${selectedClaim.status === 'expired' ? ' (expired)' : ''}`}
                  </span>
                </div>
              </div>

              {/* How this insurer takes appeals */}
              {selectedRule && (
                <div className="space-y-2 rounded-md border border-blue-100 bg-blue-50 p-3">
                  <p className="text-xs font-semibold uppercase text-blue-800">Submission Details</p>
                  <div className="flex justify-between gap-3">
                    <span className="text-blue-700">Method</span>
                    <span className="font-medium capitalize text-blue-900">{selectedRule.submission_method}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-blue-700">Target</span>
                    <span className="break-all text-right font-medium text-blue-900">{selectedRule.submission_target}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-blue-700">Deadline</span>
                    <span className="text-right font-medium text-blue-900">
                      {selectedRule.deadline_days === null
                        ? 'Not found'
                        : `${selectedRule.deadline_days} ${selectedRule.deadline_type === 'business_days' ? 'business' : 'calendar'} days`}
                    </span>
                  </div>
                  <p className="text-xs text-blue-800">{selectedRule.deadline_note}</p>
                  <p className="text-xs text-blue-800">{selectedRule.notes}</p>
                  {selectedRule.unverified.length > 0 && (
                    <div className="text-xs text-amber-800">
                      <p className="font-semibold">Not verified</p>
                      {selectedRule.unverified.map(item => <p key={item}>{item}</p>)}
                    </div>
                  )}
                  <div className="text-xs">
                    <p className="font-semibold text-blue-800">Sources, read {formatDay(selectedRule.sources[0]!.checked)}</p>
                    {selectedRule.sources.map(s => (
                      <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="mt-1 block text-blue-700 underline">
                        {s.label}
                      </a>
                    ))}
                  </div>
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
          onClose={() => {
            setShowAppealGenerator(false);
            setSelectedIds(new Set());
            onChange(); // files may have been written, which changes claim statuses
          }}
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
