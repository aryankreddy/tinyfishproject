// =============================================================================
// In-memory data store. Nothing is saved: restarting the server clears it.
// =============================================================================

import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { Appeal, AppealStatus, AppealsFilter, Claim, ClaimStatus, ClaimsFilter, DataContext } from '@/types';
import { parseClaimsCSV } from '@/lib/csv-parser';
import { toDay } from '@/lib/dates';
import { DEMO_DATE, SAMPLE_PHARMACY } from '@/lib/demo-mode';
import { applyDeadline } from '@/lib/pbm-rules';

class DataStore {
  private claims: Claim[] = [];
  private appeals: Appeal[] = [];
  private isSample = false;

  /** Sample claims are judged on the fixed demo date. Uploaded claims are judged on today's date. */
  getContext(): DataContext {
    return { as_of: this.isSample ? DEMO_DATE : toDay(new Date()), is_sample: this.isSample };
  }

  // --- Claims ---

  /** Adds claims not already stored and returns how many were new. */
  addClaims(claims: Claim[]): number {
    const known = new Set(this.claims.map((c) => c.id));
    const added = claims.filter((c) => !known.has(c.id));
    this.claims.push(...added);
    return added.length;
  }

  /** Adds uploaded claims, first clearing the sample set so the two never mix. */
  importClaims(claims: Claim[]): number {
    if (this.isSample) this.clear();
    return this.addClaims(claims);
  }

  private current(): Claim[] {
    const { as_of } = this.getContext();
    return this.claims.map((c) => applyDeadline(c, SAMPLE_PHARMACY.state, as_of));
  }

  getClaims(filters: ClaimsFilter = {}): Claim[] {
    return this.current()
      .filter((c) => !filters.pbm_name || c.pbm_name === filters.pbm_name)
      .filter((c) => !filters.status || c.status === filters.status)
      .filter((c) => !filters.underwater_only || c.underwater_amount > 0)
      .filter((c) => !filters.from_date || c.fill_date >= filters.from_date)
      .filter((c) => !filters.to_date || c.fill_date <= filters.to_date)
      .sort((a, b) => (a.appeal_deadline ?? '9999').localeCompare(b.appeal_deadline ?? '9999'));
  }

  getClaimsByIds(ids: string[]): Claim[] {
    const idSet = new Set(ids);
    return this.current().filter((c) => idSet.has(c.id));
  }

  updateClaimStatus(id: string, status: ClaimStatus): boolean {
    const claim = this.claims.find((c) => c.id === id);
    if (!claim) return false;
    claim.status = status;
    return true;
  }

  // --- Appeals ---

  addAppeal(appeal: Appeal): void {
    this.appeals.push(appeal);
  }

  getAppeals(filters: AppealsFilter = {}): Appeal[] {
    return this.appeals
      .filter((a) => !filters.pbm_name || a.pbm_name === filters.pbm_name)
      .filter((a) => !filters.status || a.status === filters.status)
      .filter((a) => !filters.pharmacy_id || a.pharmacy_id === filters.pharmacy_id);
  }

  getAppealById(id: string): Appeal | undefined {
    return this.appeals.find((a) => a.id === id);
  }

  updateAppealStatus(id: string, status: AppealStatus): boolean {
    const appeal = this.appeals.find((a) => a.id === id);
    if (!appeal) return false;
    appeal.status = status;
    if (status === 'submitted') appeal.submitted_at = this.getContext().as_of;
    return true;
  }

  // --- Loading ---

  clear(): void {
    this.claims = [];
    this.appeals = [];
    this.isSample = false;
  }

  loadSampleClaims(): { claimsLoaded: number; errors: string[] } {
    const csv = readFileSync(resolve(process.cwd(), 'public/sample-data/synthetic-claims.csv'), 'utf-8');
    const { claims, errors } = parseClaimsCSV(csv, SAMPLE_PHARMACY.id);
    this.clear();
    this.isSample = true;
    return {
      claimsLoaded: this.addClaims(claims),
      errors: errors.map((e) => `Row ${e.row}: ${e.message}`),
    };
  }
}

// Next.js can load this module once per route, so the one store lives on globalThis.
const shared = globalThis as typeof globalThis & { rxrecoupStore?: DataStore };
const dataStore = (shared.rxrecoupStore ??= new DataStore());
export default dataStore;
