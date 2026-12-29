'use client';

// Every underpaid claim stands on its last day to appeal. Its height is the money.

import type { Day } from '@/lib/types';
import type { DeskClaim } from '@/lib/desk';
import { shortTotal } from '@/lib/desk';
import { addDay, daysBetween, formatDay } from '@/lib/dates';
import { dollars } from '@/lib/money';
import { STATE_LAWS } from '@/lib/state-laws';
import { SAMPLE_LAST_DAY } from '@/lib/sample';
import { useStore } from '@/components/store';

const HEIGHT = 170;

function monthTicks(start: Day, end: Day): Day[] {
  const ticks: Day[] = [];
  for (let day = start; day <= end; day = addDay(day)) if (day.endsWith('-01') || day.endsWith('-15')) ticks.push(day);
  return ticks;
}

export default function Timeline() {
  const { mode, desk, workspace: { day, pharmacy } } = useStore();
  const law = STATE_LAWS[pharmacy.state];
  const isOpen = (claim: DeskClaim) => claim.status === 'open' || claim.status === 'draft';
  const placed = desk.filter((claim) => claim.lastDay !== null && (isOpen(claim) || claim.status === 'late'));
  if (placed.length === 0) return null;
  const deadlines = placed.map((claim) => claim.lastDay!).sort();

  // The sample keeps one scale, so moving to another state moves the claims and not the axis
  const start = mode === 'sample' ? '2026-01-10' : [addDay(day, -45), deadlines[0]!].sort().at(-1)!;
  const firstShown = start > addDay(day, -7) ? addDay(day, -7) : start;
  const end = mode === 'sample' ? SAMPLE_LAST_DAY : [addDay(day, 21), deadlines.at(-1)!].sort().at(-1)!;
  const span = daysBetween(firstShown, end) + 1;
  const at = (d: Day) => (daysBetween(firstShown, d) / span) * 100;

  const today = at(day);
  const stacks = [...Map.groupBy(placed.filter((claim) => claim.lastDay! >= firstShown), (claim) => claim.lastDay!)]
    .map(([last, claims]) => ({ last, claims: claims.sort((a, b) => b.short - a.short) }));
  const scale = (HEIGHT - (today > 70 ? 48 : 28)) / Math.max(1, ...stacks.map(({ claims }) => shortTotal(claims)));

  const bars = stacks.flatMap(({ last, claims }) => {
    let y = 0;
    return claims.map((claim) => {
      const bottom = Math.round(y);
      y += claim.short * scale;
      return { claim, x: at(last), y: bottom, height: Math.round(y) - bottom };
    });
  }).sort((a, b) => a.claim.id.localeCompare(b.claim.id)); // a steady order lets each claim slide instead of being redrawn

  const late = shortTotal(placed.filter((claim) => claim.status === 'late'));
  const closing = shortTotal(placed.filter((claim) => isOpen(claim) && claim.daysLeft === 0));
  const color = (claim: DeskClaim) => (claim.status === 'late' ? 'bg-past' : claim.daysLeft === 0 ? 'bg-urgent' : 'bg-ink');

  return (
    <div className="text-sm text-soft">
      <p className="mb-3">Dollars by last day to appeal{law?.window && !placed.some((claim) => claim.medicare) && ` under ${law.name} law`}</p>
      <div
        role="img"
        aria-label={`Money by last day to appeal. ${dollars(late)} is too late and ${dollars(closing)} closes today.`}
        className="relative @container border-b border-ink"
        style={{ height: HEIGHT }}
      >
        {bars.map(({ claim, x, y, height }) => (
          <div key={claim.id} className={`claim-bar ${color(claim)}`} style={{ '--x': x, '--y': y, height, width: `max(2px, round(down, ${100 / span}cqw - 1px, 1px))` } as React.CSSProperties} />
        ))}
        <div className="absolute inset-y-0 w-px bg-ink" style={{ left: `calc(${today}% - 2px)` }}>
          {late > 0 && today > 9 && <span className={`absolute top-0 right-2 whitespace-nowrap ${today < 30 ? 'max-sm:hidden' : ''}`}>{dollars(late)} too late</span>}
          <span className={`absolute whitespace-nowrap text-ink ${today > 70 ? 'top-5 right-2' : 'top-0 left-2'}`}>
            Today, {formatDay(day, 'MMM d')}{closing >= 1 && <span className="text-urgent">, {dollars(closing)} closes</span>}
          </span>
        </div>
      </div>
      <div className="relative mt-1.5 h-5">
        {monthTicks(firstShown, end).map((tick) => (
          <span key={tick} className={`absolute whitespace-nowrap ${tick.endsWith('-15') ? 'hidden sm:inline' : ''}`} style={{ left: `min(${at(tick)}%, calc(100% - 42px))` }}>{formatDay(tick, 'MMM d')}</span>
        ))}
      </div>
    </div>
  );
}
