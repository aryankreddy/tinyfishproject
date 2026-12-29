import type { ReactNode } from 'react';
import type { DeskClaim } from '@/lib/desk';
import { money } from '@/lib/money';

/** Where something stands, in words. Color only marks what needs attention. */
export function Status({ urgent = false, children }: { urgent?: boolean; children: ReactNode }) {
  return <span className={`whitespace-nowrap ${urgent ? 'text-urgent' : 'text-soft'}`}>{children}</span>;
}

export function daysLeftText(days: number): string {
  if (days === 0) return 'Last day today';
  return days === 1 ? '1 day left' : `${days} days left`;
}

export function ClaimStatus({ claim }: { claim: DeskClaim }) {
  switch (claim.status) {
    case 'fine': return <Status>Paid in full</Status>;
    case 'late': return <Status>Too late</Status>;
    case 'sent': return <Status>Sent</Status>;
    case 'won': return <Status>Won {money(claim.won)}</Status>;
    case 'part': return <Status urgent>Paid {money(claim.won)} of {money(claim.short)}</Status>;
    case 'refused': return <Status urgent>Refused</Status>;
    case 'review': return <Status>With the state</Status>;
    case 'draft':
    case 'open':
      return claim.daysLeft === null ? <Status>No known deadline</Status> : <Status urgent={claim.daysLeft <= 1}>{daysLeftText(claim.daysLeft)}</Status>;
  }
}
