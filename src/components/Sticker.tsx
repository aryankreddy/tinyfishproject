import type { ReactNode } from 'react';
import type { DeskClaim } from '@/lib/desk';
import { money } from '@/lib/money';

const TONES = {
  open: 'bg-open text-ink',
  soon: 'bg-soon text-ink',
  good: 'bg-sent text-ink',
  plain: 'bg-line text-ink',
  stop: 'bg-stop text-white',
};

export function Sticker({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return <span className={`narrow inline-block whitespace-nowrap rounded-[3px] px-2 py-0.5 text-sm font-bold ${TONES[tone]}`}>{children}</span>;
}

export function daysLeftText(days: number): string {
  if (days === 0) return 'Last day today';
  return days === 1 ? '1 day left' : `${days} days left`;
}

export function StatusSticker({ claim }: { claim: DeskClaim }) {
  switch (claim.status) {
    case 'fine': return <Sticker tone="plain">Paid in full</Sticker>;
    case 'late': return <Sticker tone="plain">Too late</Sticker>;
    case 'sent': return <Sticker tone="good">Appeal sent</Sticker>;
    case 'won': return <Sticker tone="good">Won {money(claim.won)}</Sticker>;
    case 'part': return <Sticker tone="stop">Paid {money(claim.won)} of {money(claim.short)}</Sticker>;
    case 'refused': return <Sticker tone="stop">Refused</Sticker>;
    case 'review': return <Sticker tone="good">With the state</Sticker>;
    case 'draft':
    case 'open':
      if (claim.daysLeft === null) return <Sticker tone="open">No known deadline</Sticker>;
      return <Sticker tone={claim.daysLeft <= 1 ? 'soon' : 'open'}>{daysLeftText(claim.daysLeft)}</Sticker>;
  }
}
