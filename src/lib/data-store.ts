// =============================================================================
// In-Memory Data Store — Singleton
// Replaces a database for the demo. Typed methods for claims and appeals CRUD.
// =============================================================================

import { readFileSync } from 'fs';
import { resolve } from 'path';
import type {
  Claim,
  ClaimStatus,
  ClaimsFilter,
  ClaimsSummary,
  Appeal,
  AppealStatus,
  AppealsFilter,
  PBMName,
} from '@/types';

// --- PBM deadline config (used for appeal_deadline calculation during CSV load) ---

const PBM_DEADLINES: Record<PBMName, { days: number; type: 'business' | 'calendar' }> = {
  'OptumRx':            { days: 30, type: 'business' },
  'Humana':             { days: 180, type: 'calendar' },
  'Prime Therapeutics':  { days: 30, type: 'calendar' },
  'CVS Caremark':       { days: 30, type: 'business' },
  'Express Scripts':    { days: 45, type: 'calendar' },
};

function addBusinessDays(date: Date, days: number): Date {
  const result = new Date(date);
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const dayOfWeek = result.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      added++;
    }
  }
  return result;
}

function addCalendarDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function calculateDeadline(fillDate: Date, pbmName: PBMName): Date {
  const config = PBM_DEADLINES[pbmName];
  if (config.type === 'business') {
    return addBusinessDays(fillDate, config.days);
  }
  return addCalendarDays(fillDate, config.days);
}

// --- PBM name normalization ---

const PBM_ALIASES: Record<string, PBMName> = {
  'OptumRx':            'OptumRx',
  'Optum':              'OptumRx',
  'Optum Rx':           'OptumRx',
  'Humana':             'Humana',
  'Express Scripts':    'Express Scripts',
  'ESI':                'Express Scripts',
  'Express':            'Express Scripts',
  'CVS Caremark':       'CVS Caremark',
  'Caremark':           'CVS Caremark',
  'CVS':                'CVS Caremark',
  'Prime Therapeutics':  'Prime Therapeutics',
  'Prime':              'Prime Therapeutics',
};

function normalizePBMName(raw: string): PBMName | null {
  const trimmed = raw.trim();
  return PBM_ALIASES[trimmed] ?? null;
}

// --- UUID generation (simple, no crypto dependency needed for demo) ---

let idCounter = 0;
function generateId(): string {
  idCounter++;
  const timestamp = Date.now().toString(36);
  const counter = idCounter.toString(36).padStart(6, '0');
  const rand = Math.random().toString(36).substring(2, 8);
  return `${timestamp}-${counter}-${rand}`;
}

// --- CSV Parsing (minimal, for demo data loading only) ---

function parseCSVLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseDateMMDDYYYY(dateStr: string): Date | null {
  const parts = dateStr.split('/');
  if (parts.length !== 3) return null;
  const month = parseInt(parts[0]!, 10);
  const day = parseInt(parts[1]!, 10);
  const year = parseInt(parts[2]!, 10);
  if (isNaN(month) || isNaN(day) || isNaN(year)) return null;
  return new Date(year, month - 1, day);
}

// --- Data Store Class ---

class DataStore {
  private claims: Claim[] = [];
  private appeals: Appeal[] = [];
  private loaded = false;

  // --- Claims ---

  addClaims(claims: Claim[]): number {
    this.claims.push(...claims);
    return claims.length;
  }

  getClaims(filters?: ClaimsFilter): Claim[] {
    let result = [...this.claims];

    if (filters) {
      if (filters.pbm_name) {
        result = result.filter((c) => c.pbm_name === filters.pbm_name);
      }
      if (filters.status) {
        result = result.filter((c) => c.status === filters.status);
      }
      if (filters.underwater_only) {
        result = result.filter((c) => c.underwater_amount > 0);
      }
      if (filters.from_date) {
        const from = new Date(filters.from_date);
        result = result.filter((c) => new Date(c.fill_date) >= from);
      }
      if (filters.to_date) {
        const to = new Date(filters.to_date);
        result = result.filter((c) => new Date(c.fill_date) <= to);
      }
    }

    // Sort by appeal deadline (most urgent first)
    result.sort((a, b) => new Date(a.appeal_deadline).getTime() - new Date(b.appeal_deadline).getTime());

    return result;
  }

  getClaimById(id: string): Claim | undefined {
    return this.claims.find((c) => c.id === id);
  }

  getClaimsByIds(ids: string[]): Claim[] {
    const idSet = new Set(ids);
    return this.claims.filter((c) => idSet.has(c.id));
  }

  updateClaimStatus(id: string, status: ClaimStatus): boolean {
    const claim = this.claims.find((c) => c.id === id);
    if (!claim) return false;
    claim.status = status;
    return true;
  }

  clearClaims(): void {
    this.claims = [];
  }

  // --- Appeals ---

  addAppeal(appeal: Appeal): void {
    this.appeals.push(appeal);
  }

  getAppeals(filters?: AppealsFilter): Appeal[] {
    let result = [...this.appeals];

    if (filters) {
      if (filters.pbm_name) {
        result = result.filter((a) => a.pbm_name === filters.pbm_name);
      }
      if (filters.status) {
        result = result.filter((a) => a.status === filters.status);
      }
      if (filters.pharmacy_id) {
        result = result.filter((a) => a.pharmacy_id === filters.pharmacy_id);
      }
    }

    return result;
  }

  getAppealById(id: string): Appeal | undefined {
    return this.appeals.find((a) => a.id === id);
  }

  updateAppealStatus(id: string, status: AppealStatus): boolean {
    const appeal = this.appeals.find((a) => a.id === id);
    if (!appeal) return false;
    appeal.status = status;
    if (status === 'submitted') {
      appeal.submitted_at = new Date().toISOString();
    }
    return true;
  }

  clearAppeals(): void {
    this.appeals = [];
  }

  // --- Summary ---

  getSummary(): ClaimsSummary {
    const underwaterClaims = this.claims.filter((c) => c.underwater_amount > 0);
    const totalRecoverable = underwaterClaims.reduce((sum, c) => sum + c.underwater_amount, 0);

    return {
      total: this.claims.length,
      underwater_count: underwaterClaims.length,
      total_recoverable: Math.round(totalRecoverable * 100) / 100,
      avg_loss: underwaterClaims.length > 0
        ? Math.round((totalRecoverable / underwaterClaims.length) * 100) / 100
        : 0,
    };
  }

  // --- Demo Data Loading ---

  isLoaded(): boolean {
    return this.loaded;
  }

  loadDemoData(): { claimsLoaded: number; errors: string[] } {
    const errors: string[] = [];
    const pharmacyId = process.env['NEXT_PUBLIC_DEMO_PHARMACY_ID'] ?? '00000000-0000-0000-0000-000000000001';

    // Read and parse CSV
    let csvContent: string;
    try {
      const csvPath = resolve(process.cwd(), 'public/sample-data/synthetic-claims.csv');
      csvContent = readFileSync(csvPath, 'utf-8');
    } catch {
      errors.push('Could not read synthetic-claims.csv');
      return { claimsLoaded: 0, errors };
    }

    const lines = csvContent.split('\n').filter((line) => line.trim().length > 0);
    if (lines.length < 2) {
      errors.push('CSV file is empty or has no data rows');
      return { claimsLoaded: 0, errors };
    }

    // Skip header row
    const dataLines = lines.slice(1);
    const claims: Claim[] = [];
    const now = new Date();

    for (let i = 0; i < dataLines.length; i++) {
      const line = dataLines[i]!;
      const fields = parseCSVLine(line);

      if (fields.length < 13) {
        errors.push(`Row ${i + 2}: expected 13 fields, got ${fields.length}`);
        continue;
      }

      const [
        _rxNumber, ndc, drugName, quantityStr, fillDateStr,
        pbmRaw, bin, pcn, groupNumber, memberId,
        state, paidAmountStr, acquisitionCostStr,
      ] = fields as [string, string, string, string, string, string, string, string, string, string, string, string, string];

      // Parse PBM name
      const pbmName = normalizePBMName(pbmRaw);
      if (!pbmName) {
        errors.push(`Row ${i + 2}: unknown PBM "${pbmRaw}"`);
        continue;
      }

      // Parse numeric fields
      const quantity = parseInt(quantityStr, 10);
      const macReimbursement = parseFloat(paidAmountStr.replace(/[$,]/g, ''));
      const acquisitionCost = parseFloat(acquisitionCostStr.replace(/[$,]/g, ''));

      if (isNaN(quantity) || isNaN(macReimbursement) || isNaN(acquisitionCost)) {
        errors.push(`Row ${i + 2}: invalid numeric value`);
        continue;
      }

      // Parse fill date
      const fillDate = parseDateMMDDYYYY(fillDateStr);
      if (!fillDate) {
        errors.push(`Row ${i + 2}: invalid date "${fillDateStr}"`);
        continue;
      }

      // Calculate underwater amount and deadline
      const underwaterAmount = Math.max(0, Math.round((acquisitionCost - macReimbursement) * 100) / 100);
      const deadline = calculateDeadline(fillDate, pbmName);
      const appealEligible = underwaterAmount > 0 && deadline > now;

      claims.push({
        id: generateId(),
        pharmacy_id: pharmacyId,
        ndc: ndc.replace(/-/g, '').padStart(11, '0'),
        drug_name: drugName,
        quantity,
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
        appeal_eligible: appealEligible,
        appeal_deadline: deadline.toISOString(),
        status: underwaterAmount > 0 ? 'identified' : ('identified' as ClaimStatus),
      });
    }

    // Clear existing data and load new
    this.clearClaims();
    this.clearAppeals();
    this.addClaims(claims);
    this.loaded = true;

    // Use rxNumber from CSV as a more stable claim ID reference
    // (the generateId() above is fine for demo purposes)

    return { claimsLoaded: claims.length, errors };
  }
}

// --- Singleton export ---

const dataStore = new DataStore();
export default dataStore;
