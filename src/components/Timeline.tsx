'use client';

// Every underpaid claim is a block standing on the last day it can be appealed.
// Its height is the money. Blocks left of the "today" line are lost.

import type { Day } from '@/lib/types';
import type { DeskClaim } from '@/lib/desk';
import { shortTotal } from '@/lib/desk';
import { addDay, daysBetween, formatDay } from '@/lib/dates';
import { count, dollars, money } from '@/lib/money';
import { stateName } from '@/lib/state-laws';
import { SAMPLE_LAST_DAY } from '@/lib/sample';
import { useStore } from '@/components/store';

const HEIGHT = 210;
const SOON = 1; // days left at which a block turns orange

function tone(claim: DeskClaim): string {
  if (claim.status === 'late') return 'bg-lost';
  if (claim.status !== 'open' && claim.status !== 'draft') return 'bg-sent';
  return claim.daysLeft !== null && claim.daysLeft <= SOON ? 'bg-soon' : 'bg-open';
}

function monthTicks(start: Day, end: Day): Day[] {
  const ticks: Day[] = [];
  for (let day = start; day <= end; day = addDay(day)) if (day.endsWith('-01') || day.endsWith('-15')) ticks.push(day);
  return ticks;
}

export default function Timeline({ onPick }: { onPick: (claim: DeskClaim) => void }) {
  const { mode, desk, workspace: { day, pharmacy }, earliestDay, setDay } = useStore();
  const placed = desk.filter((claim) => claim.short > 0 && claim.lastDay !== null);
  const undated = desk.filter((claim) => claim.status === 'open' && claim.lastDay === null).length;
  const deadlines = placed.map((claim) => claim.lastDay!).sort();

  // The sample keeps one scale, so moving to another state shows blocks moving and not the axis
  const start = mode === 'sample' ? '2026-01-10' : [addDay(day, -45), deadlines[0] ?? day].sort().at(-1)!;
  const firstShown = start > addDay(day, -7) ? addDay(day, -7) : start;
  const end = mode === 'sample' ? SAMPLE_LAST_DAY : [addDay(day, 21), deadlines.at(-1) ?? day].sort().at(-1)!;
  const span = daysBetween(firstShown, end) + 1;
  const at = (d: Day) => (daysBetween(firstShown, d) / span) * 100;

  const shown = placed.filter((claim) => claim.lastDay! >= firstShown);
  const before = placed.length - shown.length;
  const stacks = [...Map.groupBy(shown, (claim) => claim.lastDay!)].map(([last, claims]) => ({ last, claims: claims.sort((a, b) => b.short - a.short) }));
  const tallest = Math.max(1, ...stacks.map(({ claims }) => shortTotal(claims)));
  const scale = (HEIGHT - 24) / tallest;

  const blocks = stacks.flatMap(({ last, claims }) => {
    let y = 0;
    return claims.map((claim) => {
      const height = Math.max(1.5, claim.short * scale - 1);
      const block = { claim, x: at(last), y, height };
      y += height + 1;
      return block;
    });
  }).sort((a, b) => a.claim.id.localeCompare(b.claim.id)); // a steady order lets each block slide instead of being redrawn

  const today = at(day);
  const late = placed.filter((claim) => claim.status === 'late');
  const open = placed.filter((claim) => claim.status === 'open' || claim.status === 'draft');
  const appealed = placed.filter((claim) => tone(claim) === 'bg-sent');

  return (
    <figure>
      <div
        role="img"
        aria-label={`Underpaid claims by the last day to appeal. ${dollars(shortTotal(late))} is already too late and ${dollars(shortTotal(open))} is still open.`}
        className="relative @container"
        style={{ height: HEIGHT }}
      >
        {placed.length > 0 && <div className="absolute inset-y-0 left-0 bg-bottle-deep" style={{ width: `${today}%` }} />}
        {blocks.map(({ claim, x, y, height }) => (
          <div
            key={claim.id}
            title={`${claim.drug}, ${claim.plan}: ${money(claim.short)} short, last day ${formatDay(claim.lastDay!)}`}
            onClick={() => onPick(claim)}
            className={`money-block cursor-pointer rounded-[1px] hover:brightness-125 ${tone(claim)}`}
            style={{ '--x': x, '--y': y, height, width: `calc(${100 / span}cqw - 1px)`, minWidth: 2 } as React.CSSProperties}
          />
        ))}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: `${today}%` }}>
          {placed.length > 0 && <span className="absolute top-0 right-2 whitespace-nowrap text-sm font-medium text-bottle-soft">Too late</span>}
          <span className="absolute top-0 left-2 whitespace-nowrap text-sm font-semibold text-white">Today, {formatDay(day, 'MMM d')}</span>
        </div>
      </div>

      <div className="relative h-8 border-t border-bottle-line">
        {mode === 'sample' && (
          <input
            type="range"
            aria-label="Move the sample forward in time"
            aria-valuetext={formatDay(day)}
            min={0}
            max={daysBetween(earliestDay, end)}
            value={daysBetween(earliestDay, day)}
            onChange={(event) => setDay(addDay(earliestDay, event.target.valueAsNumber))}
            className="day-slider absolute -top-4"
            // Widened by one handle, so the handle's center sits on the day it stands for
            style={{ left: `calc(${at(earliestDay)}% - 13px)`, width: `calc(${at(end) - at(earliestDay)}% + 28px)` }}
          />
        )}
      </div>
      <div className="relative h-5 text-xs text-bottle-soft">
        {monthTicks(firstShown, end).map((tick) => (
          <span key={tick} className={`absolute -translate-x-1/2 whitespace-nowrap ${tick.endsWith('-15') ? 'hidden sm:inline' : ''}`} style={{ left: `clamp(16px, ${at(tick)}%, calc(100% - 18px))` }}>
            {formatDay(tick, 'MMM d')}
          </span>
        ))}
      </div>

      {placed.length === 0 && undated > 0 && <figcaption className="mt-3 text-white">Nothing can be drawn, because no last day is known for these claims in {stateName(pharmacy.state)}.</figcaption>}
      {placed.length > 0 && <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-bottle-soft">
        <span>Each block is one underpaid prescription, on its last day to appeal. Taller means more money.</span>
        {undated > 0 && <span className="text-white">{count(undated, 'open claim')} with no known deadline {undated === 1 ? 'is' : 'are'} not drawn.</span>}
        <Key color="bg-soon">Closes by tomorrow</Key>
        <Key color="bg-open">Still open</Key>
        <Key color="bg-sent">Appealed, {count(appealed.length, 'claim')}</Key>
        <Key color="bg-lost">Too late, {count(late.length, 'claim')}{before > 0 && ` (${before} before ${formatDay(firstShown, 'MMM d')})`}</Key>
      </figcaption>}
    </figure>
  );
}

function Key({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`size-2.5 rounded-[1px] ${color}`} aria-hidden />
      {children}
    </span>
  );
}
