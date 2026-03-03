'use client';

import { useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { parseClaimsCSV } from '@/lib/csv-parser';
import type { ParseResult, Claim } from '@/types';

type UploadState = 'idle' | 'parsed' | 'importing' | 'error';

export default function CSVUploader() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<UploadState>('idle');
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [importError, setImportError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const pharmacyId = process.env['NEXT_PUBLIC_DEMO_PHARMACY_ID'] ?? '00000000-0000-0000-0000-000000000001';

  const handleFile = useCallback(async (file: File) => {
    if (!file.name.endsWith('.csv')) {
      setImportError('Please upload a CSV file.');
      setState('error');
      return;
    }

    setFileName(file.name);
    setImportError('');

    try {
      const text = await file.text();
      const result = parseClaimsCSV(text, pharmacyId);
      setParseResult(result);
      setState('parsed');
    } catch {
      setImportError('Failed to parse CSV file.');
      setState('error');
    }
  }, [pharmacyId]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleImport = useCallback(async () => {
    if (!parseResult || parseResult.claims.length === 0) return;

    setState('importing');
    setImportError('');

    try {
      const res = await fetch('/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claims: parseResult.claims, pharmacyId }),
      });

      const json = await res.json() as { data: { inserted: number } | null; error: string | null };

      if (!res.ok || json.error) {
        setImportError(json.error ?? 'Import failed');
        setState('error');
        return;
      }

      router.push('/dashboard');
    } catch {
      setImportError('Network error during import.');
      setState('error');
    }
  }, [parseResult, pharmacyId, router]);

  const handleReset = useCallback(() => {
    setState('idle');
    setParseResult(null);
    setFileName('');
    setImportError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const previewClaims = parseResult?.claims.slice(0, 10) ?? [];

  return (
    <div className="space-y-6">
      {/* Drop Zone */}
      {state === 'idle' && (
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-12 transition-colors ${
            isDragging
              ? 'border-blue-400 bg-blue-50'
              : 'border-gray-300 bg-gray-50 hover:border-gray-400'
          }`}
        >
          <svg className="mb-4 h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
          </svg>
          <p className="mb-2 text-sm font-medium text-gray-700">
            Drag and drop your claims CSV here
          </p>
          <p className="mb-4 text-xs text-gray-500">
            Supports PioneerRx, QS/1, BestRx export formats
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
          >
            Browse Files
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileInput}
            className="hidden"
          />
        </div>
      )}

      {/* Error */}
      {importError && (
        <div className="rounded-md bg-red-50 border border-red-200 p-4">
          <p className="text-sm text-red-700">{importError}</p>
          <button
            type="button"
            onClick={handleReset}
            className="mt-2 text-sm font-medium text-red-600 underline hover:text-red-800"
          >
            Try again
          </button>
        </div>
      )}

      {/* Parse Results */}
      {state === 'parsed' && parseResult && (
        <div className="space-y-4">
          {/* Summary */}
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">File: {fileName}</h3>
                <p className="text-xs text-gray-500 mt-1">
                  {parseResult.summary.total_rows} rows parsed
                </p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="text-sm text-gray-500 hover:text-gray-700 underline"
              >
                Choose different file
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-md bg-gray-50 p-3 text-center">
                <p className="text-xl font-bold text-gray-900">{parseResult.summary.parsed_successfully}</p>
                <p className="text-xs text-gray-500">Claims Parsed</p>
              </div>
              <div className="rounded-md bg-red-50 p-3 text-center">
                <p className="text-xl font-bold text-red-700">{parseResult.summary.underwater_count}</p>
                <p className="text-xs text-gray-500">Underwater</p>
              </div>
              <div className="rounded-md bg-amber-50 p-3 text-center">
                <p className="text-xl font-bold text-amber-700">
                  ${parseResult.summary.total_underwater_amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <p className="text-xs text-gray-500">Total Loss</p>
              </div>
              <div className="rounded-md bg-gray-50 p-3 text-center">
                <p className="text-xl font-bold text-gray-900">{parseResult.summary.error_count}</p>
                <p className="text-xs text-gray-500">Errors</p>
              </div>
            </div>

            {parseResult.errors.length > 0 && (
              <div className="mt-4 rounded-md bg-amber-50 border border-amber-200 p-3">
                <p className="text-xs font-medium text-amber-800 mb-1">
                  {parseResult.errors.length} row(s) skipped due to parsing errors:
                </p>
                <ul className="text-xs text-amber-700 space-y-0.5 max-h-24 overflow-y-auto">
                  {parseResult.errors.slice(0, 5).map((err, i) => (
                    <li key={i}>Row {err.row}: {err.message}</li>
                  ))}
                  {parseResult.errors.length > 5 && (
                    <li>...and {parseResult.errors.length - 5} more</li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Preview Table */}
          {previewClaims.length > 0 && (
            <div className="rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-900">
                  Preview (first {previewClaims.length} of {parseResult.claims.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Drug</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">PBM</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Fill Date</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">Reimb.</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">Cost</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">Loss</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {previewClaims.map((claim: Claim) => (
                      <tr key={claim.id} className={claim.underwater_amount > 0 ? 'bg-red-50/50' : ''}>
                        <td className="px-4 py-2 text-gray-900 whitespace-nowrap">{claim.drug_name}</td>
                        <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{claim.pbm_name}</td>
                        <td className="px-4 py-2 text-gray-600 whitespace-nowrap">
                          {new Date(claim.fill_date).toLocaleDateString('en-US')}
                        </td>
                        <td className="px-4 py-2 text-right text-gray-600 whitespace-nowrap">
                          ${claim.mac_reimbursement.toFixed(2)}
                        </td>
                        <td className="px-4 py-2 text-right text-gray-600 whitespace-nowrap">
                          ${claim.acquisition_cost.toFixed(2)}
                        </td>
                        <td className={`px-4 py-2 text-right whitespace-nowrap font-medium ${
                          claim.underwater_amount > 0 ? 'text-red-600' : 'text-gray-400'
                        }`}>
                          {claim.underwater_amount > 0
                            ? `-$${claim.underwater_amount.toFixed(2)}`
                            : '$0.00'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Import Button */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleImport}
              disabled={parseResult.claims.length === 0}
              className="rounded-md bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
            >
              Import {parseResult.claims.length.toLocaleString()} Claims
            </button>
          </div>
        </div>
      )}

      {/* Importing State */}
      {state === 'importing' && (
        <div className="flex flex-col items-center justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">
            Importing {parseResult?.claims.length.toLocaleString()} claims...
          </p>
        </div>
      )}
    </div>
  );
}
