// =============================================================================
// CSV Parser — Parses pharmacy claims CSVs into typed Claim objects
// Supports PioneerRx, QS/1, BestRx column header formats via aliases
// =============================================================================

import Papa from 'papaparse';
import { parse, isValid } from 'date-fns';
import type { Claim, PBMName, ParseError, ParseResult } from '@/types';
import { calculateAppealDeadline, isAppealEligible } from '@/lib/pbm-rules';

// --- Column Aliases ---
// Maps various PMS header names to our canonical field names

const COLUMN_ALIASES: Record<string, string[]> = {
  ndc: ['NDC Number', 'NDC', 'Drug NDC', 'ndc'],
  drug_name: ['Drug Name', 'Description', 'Drug'],
  quantity: ['Quantity', 'Qty', 'Quantity Dispensed'],
  fill_date: ['Fill Date', 'Date Filled', 'Service Date'],
  pbm_name: ['PBM', 'Payer', 'Insurance'],
  bin: ['BIN', 'Bin', 'RxBIN'],
  pcn: ['PCN', 'Pcn', 'Processor Control Number'],
  group_number: ['Group Number', 'Group', 'Group ID', 'Group No'],
  member_id: ['Member ID', 'Member', 'Cardholder ID', 'Patient ID'],
  state: ['Patient State', 'State', 'Dispensing State'],
  mac_reimbursement: ['Paid Amount', 'Reimbursement', 'Plan Paid', 'Amount Paid'],
  acquisition_cost: ['Acquisition Cost', 'AWP', 'Cost', 'Drug Cost'],
  rx_number: ['Rx Number', 'Rx No', 'Rx#', 'Prescription Number'],
};

// --- PBM Name Normalization ---

const PBM_NAME_MAP: Record<string, PBMName> = {
  'optumrx': 'OptumRx',
  'optum': 'OptumRx',
  'optum rx': 'OptumRx',
  'humana': 'Humana',
  'express scripts': 'Express Scripts',
  'esi': 'Express Scripts',
  'express': 'Express Scripts',
  'cvs caremark': 'CVS Caremark',
  'caremark': 'CVS Caremark',
  'cvs': 'CVS Caremark',
  'prime therapeutics': 'Prime Therapeutics',
  'prime': 'Prime Therapeutics',
};

function normalizePBMName(raw: string): PBMName | null {
  return PBM_NAME_MAP[raw.trim().toLowerCase()] ?? null;
}

// --- NDC Normalization ---

function normalizeNDC(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  return digits.padStart(11, '0');
}

// --- Date Parsing ---

const DATE_FORMATS = ['MM/dd/yyyy', 'yyyy-MM-dd', 'M/d/yyyy', 'MM-dd-yyyy'];

function parseDate(raw: string): Date | null {
  const trimmed = raw.trim();
  for (const fmt of DATE_FORMATS) {
    const result = parse(trimmed, fmt, new Date());
    if (isValid(result)) {
      return result;
    }
  }
  return null;
}

// --- Amount Cleaning ---

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '');
  const value = parseFloat(cleaned);
  return isNaN(value) ? null : Math.round(value * 100) / 100;
}

// --- Column Header Resolver ---

function resolveColumnMap(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  const normalizedHeaders = headers.map((h) => h.trim());

  for (const [canonical, aliases] of Object.entries(COLUMN_ALIASES)) {
    for (const alias of aliases) {
      const index = normalizedHeaders.findIndex(
        (h) => h.toLowerCase() === alias.toLowerCase()
      );
      if (index !== -1) {
        map[canonical] = index;
        break;
      }
    }
  }

  return map;
}

// --- UUID generation ---

let parseIdCounter = 0;
function generateClaimId(): string {
  parseIdCounter++;
  const timestamp = Date.now().toString(36);
  const counter = parseIdCounter.toString(36).padStart(6, '0');
  const rand = Math.random().toString(36).substring(2, 8);
  return `claim-${timestamp}-${counter}-${rand}`;
}

// --- Main Parser ---

export function parseClaimsCSV(
  input: string,
  pharmacyId: string
): ParseResult {
  const errors: ParseError[] = [];
  const claims: Claim[] = [];
  const now = new Date();

  const parsed = Papa.parse<string[]>(input, {
    header: false,
    skipEmptyLines: true,
  });

  if (parsed.data.length < 2) {
    return {
      claims: [],
      errors: [{ row: 0, field: '', message: 'CSV has no data rows', raw_value: '' }],
      summary: {
        total_rows: 0,
        parsed_successfully: 0,
        error_count: 1,
        underwater_count: 0,
        total_underwater_amount: 0,
      },
    };
  }

  const headers = parsed.data[0]!;
  const columnMap = resolveColumnMap(headers);

  // Validate required columns
  const requiredColumns = ['ndc', 'drug_name', 'fill_date', 'pbm_name', 'mac_reimbursement', 'acquisition_cost'];
  const missingColumns = requiredColumns.filter((col) => columnMap[col] === undefined);

  if (missingColumns.length > 0) {
    return {
      claims: [],
      errors: [{
        row: 0,
        field: missingColumns.join(', '),
        message: `Missing required columns: ${missingColumns.join(', ')}`,
        raw_value: headers.join(', '),
      }],
      summary: {
        total_rows: parsed.data.length - 1,
        parsed_successfully: 0,
        error_count: 1,
        underwater_count: 0,
        total_underwater_amount: 0,
      },
    };
  }

  const dataRows = parsed.data.slice(1);

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i]!;
    const rowNum = i + 2; // 1-indexed + header

    const getValue = (field: string): string => {
      const idx = columnMap[field];
      if (idx === undefined) return '';
      return (row[idx] ?? '').trim();
    };

    // Parse PBM name
    const pbmRaw = getValue('pbm_name');
    const pbmName = normalizePBMName(pbmRaw);
    if (!pbmName) {
      errors.push({ row: rowNum, field: 'pbm_name', message: `Unknown PBM "${pbmRaw}"`, raw_value: pbmRaw });
      continue;
    }

    // Parse NDC
    const ndcRaw = getValue('ndc');
    if (!ndcRaw) {
      errors.push({ row: rowNum, field: 'ndc', message: 'Missing NDC', raw_value: '' });
      continue;
    }
    const ndc = normalizeNDC(ndcRaw);
    if (ndc.length !== 11) {
      errors.push({ row: rowNum, field: 'ndc', message: `Invalid NDC length after normalization: ${ndc.length}`, raw_value: ndcRaw });
      continue;
    }

    // Parse drug name
    const drugName = getValue('drug_name');
    if (!drugName) {
      errors.push({ row: rowNum, field: 'drug_name', message: 'Missing drug name', raw_value: '' });
      continue;
    }

    // Parse quantity
    const quantityRaw = getValue('quantity');
    const quantity = quantityRaw ? parseInt(quantityRaw, 10) : 0;
    if (quantityRaw && isNaN(quantity)) {
      errors.push({ row: rowNum, field: 'quantity', message: 'Invalid quantity', raw_value: quantityRaw });
      continue;
    }

    // Parse fill date
    const fillDateRaw = getValue('fill_date');
    const fillDate = parseDate(fillDateRaw);
    if (!fillDate) {
      errors.push({ row: rowNum, field: 'fill_date', message: `Invalid date "${fillDateRaw}"`, raw_value: fillDateRaw });
      continue;
    }

    // Parse amounts
    const reimbRaw = getValue('mac_reimbursement');
    const macReimbursement = parseAmount(reimbRaw);
    if (macReimbursement === null) {
      errors.push({ row: rowNum, field: 'mac_reimbursement', message: 'Invalid reimbursement amount', raw_value: reimbRaw });
      continue;
    }

    const costRaw = getValue('acquisition_cost');
    const acquisitionCost = parseAmount(costRaw);
    if (acquisitionCost === null) {
      errors.push({ row: rowNum, field: 'acquisition_cost', message: 'Invalid acquisition cost', raw_value: costRaw });
      continue;
    }

    // Optional fields
    const state = getValue('state') || 'unknown';
    const bin = getValue('bin');
    const pcn = getValue('pcn');
    const groupNumber = getValue('group_number');
    const memberId = getValue('member_id');

    // Calculate underwater amount and deadline
    const underwaterAmount = Math.max(0, Math.round((acquisitionCost - macReimbursement) * 100) / 100);
    const deadline = calculateAppealDeadline(fillDate, pbmName, state);
    const eligible = underwaterAmount > 0 && isAppealEligible(fillDate, pbmName, state, now);

    claims.push({
      id: generateClaimId(),
      pharmacy_id: pharmacyId,
      ndc,
      drug_name: drugName,
      quantity: quantity || 1,
      fill_date: fillDate.toISOString(),
      pbm_name: pbmName,
      bin,
      pcn,
      group_number: groupNumber,
      member_id: memberId,
      state,
      mac_reimbursement: macReimbursement,
      acquisition_cost: acquisitionCost,
      underwater_amount: underwaterAmount,
      appeal_eligible: eligible,
      appeal_deadline: deadline.toISOString(),
      status: 'identified',
    });
  }

  const underwaterClaims = claims.filter((c) => c.underwater_amount > 0);

  return {
    claims,
    errors,
    summary: {
      total_rows: dataRows.length,
      parsed_successfully: claims.length,
      error_count: errors.length,
      underwater_count: underwaterClaims.length,
      total_underwater_amount: Math.round(
        underwaterClaims.reduce((sum, c) => sum + c.underwater_amount, 0) * 100
      ) / 100,
    },
  };
}
