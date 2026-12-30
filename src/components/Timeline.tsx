'use client';

// Every underpaid claim stands on its last day to appeal. Its height is the money.
// In the sample, today can be dragged to see what runs out.

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Day } from '@/lib/types';
import type { DeskClaim } from '@/lib/desk';
import { shortTotal } from '@/lib/desk';
import { addDay, daysBetween, formatDay } from '@/lib/dates';
import { count, dollars, money } from '@/lib/money';
import { SAMPLE_LAST_DAY } from '@/lib/sample';
import { useStore } from '@/components/store';

const HEIGHT = 160;
const LABEL = 116;

const KEYS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 7, PageDown: -7, Home: -Infinity, End: Infinity };

function monthTicks(start: Day, end: Day): Day[] {
  const ticks: Day[] = [];
  for (let day = start; day <= end; day = addDay(day)) if (day.endsWith('-01') || day.endsWith('-15')) ticks.push(day);
  return ticks;
}

/** Round dollar amounts for the lines behind the bars, three at most. */
function amountLines(highest: number): number[] {
  const step = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000].find((size) => highest / size < 4) ?? 10_000;
  return [1, 2, 3].map((n) => n * step).filter((amount) => amount <= highest);
}

export default function Timeline() {
  const { mode, desk, workspace: { day }, earliestDay, setDay } = useStore();
  const plot = useRef<HTMLDivElement>(null);
  const [grabbed, setGrabbed] = useState<{ x: number; day: Day } | null>(null);
  const [pointed, setPointed] = useState<Day | null>(null);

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
    .map(([last, claims]) => ({ last, claims: claims.sort((a, b) => b.short - a.short), sum: shortTotal(claims) }));
  const highest = Math.max(1, ...stacks.map(({ sum }) => sum));
  const scale = (HEIGHT - 12) / highest;

  const bars = stacks.flatMap(({ last, claims }) => {
    let y = 0;
    return claims.map((claim) => {
      const bottom = Math.round(y);
      y += claim.short * scale;
      const overlap = bottom > 0 ? 1 : 0; // hides the hairline between stacked claims on fractional screens
      return { claim, x: at(last), y: bottom - overlap, height: Math.round(y) - bottom + overlap };
    });
  }).sort((a, b) => a.claim.id.localeCompare(b.claim.id)); // a steady order lets each claim slide instead of being redrawn

  const late = shortTotal(placed.filter((claim) => claim.status === 'late'));
  const closing = shortTotal(placed.filter((claim) => isOpen(claim) && claim.daysLeft === 0));
  const shown = grabbed ? undefined : stacks.find(({ last }) => last === pointed);

  const moveTo = (from: Day, by: number) => {
    const lowest = daysBetween(from, earliestDay);
    const next = addDay(from, Math.max(lowest, Math.min(daysBetween(from, SAMPLE_LAST_DAY), by)));
    if (next !== day) setDay(next);
  };
  const dayWidth = () => (plot.current?.clientWidth ?? 1) / span;

  const label = 'flex h-6 items-center justify-center gap-2 font-medium whitespace-nowrap text-ink';
  const grip = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setGrabbed({ x: event.clientX, day });
    },
    onPointerMove: (event: PointerEvent) => { if (grabbed) moveTo(grabbed.day, Math.round((event.clientX - grabbed.x) / dayWidth())); },
    onPointerUp: () => setGrabbed(null),
    onPointerCancel: () => setGrabbed(null),
    onKeyDown: (event: KeyboardEvent) => {
      const by = KEYS[event.key];
      if (by === undefined) return;
      event.preventDefault();
      moveTo(day, by);
    },
  };

  return (
    <div className="text-sm text-soft">
      <div className="relative h-7">
        <div className="absolute z-10" style={{ width: LABEL, left: `clamp(0px, calc(${today}% - ${LABEL / 2}px), calc(100% - ${LABEL}px))` }}>
          {mode === 'sample' ? (
            <div
              role="slider"
              tabIndex={0}
              aria-label="Today"
              aria-valuemin={0}
              aria-valuemax={daysBetween(earliestDay, SAMPLE_LAST_DAY)}
              aria-valuenow={daysBetween(earliestDay, day)}
              aria-valuetext={formatDay(day, 'MMMM d')}
              title="Drag to change the day"
              className={`${label} touch-none rounded select-none before:absolute before:-inset-2 ${grabbed ? 'cursor-grabbing' : 'cursor-grab'}`}
              {...grip}
            >
              <Arrow className="rotate-180" />Today, {formatDay(day, 'MMM d')}<Arrow />
            </div>
          ) : <div className={label}>Today, {formatDay(day, 'MMM d')}</div>}
          {late > 0 && today > 18 && <span className={`absolute top-0.5 right-full mr-2 whitespace-nowrap ${today < 50 ? 'max-sm:hidden' : ''}`}>{dollars(late)} too late</span>}
          {closing >= 1 && today < 82 && <span className={`absolute top-0.5 left-full ml-2 whitespace-nowrap text-urgent ${today > 48 ? 'max-sm:hidden' : ''}`}>{dollars(closing)} closes today</span>}
        </div>
      </div>

      <div
        ref={plot}
        role="img"
        aria-label={`Money by last day to appeal. ${dollars(late)} is too late and ${dollars(closing)} closes today.`}
        className="relative @container border-b border-past"
        style={{ height: HEIGHT }}
        onPointerMove={(event) => setPointed(addDay(firstShown, Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / dayWidth())))}
        onPointerLeave={() => setPointed(null)}
      >
        {amountLines(highest).map((amount) => (
          <div key={amount} className="absolute inset-x-0 border-t border-line" style={{ bottom: Math.round(amount * scale) }}>
            <span className="absolute right-0 bottom-0.5 text-xs">{dollars(amount)}</span>
          </div>
        ))}
        {bars.map(({ claim, x, y, height }) => (
          <div key={claim.id} className={`claim-bar ${claim.status === 'late' ? 'bg-past' : claim.daysLeft === 0 ? 'bg-urgent' : 'bg-blue'}`} style={{ '--x': x, '--y': y, height, width: `max(2px, round(down, ${100 / span}cqw - 3px, 1px))` } as React.CSSProperties} />
        ))}
        <div className="absolute inset-y-0 w-px bg-ink" style={{ left: `calc(${today}% - 2px)` }} />
        {shown && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border border-line bg-white px-3 py-2 whitespace-nowrap text-ink shadow-[0_8px_24px_rgb(17_17_19/0.08)]"
            style={{ bottom: Math.min(HEIGHT - 50, shown.sum * scale + 8), ...(at(shown.last) > 60 ? { right: `calc(${100 - at(shown.last)}% + 6px)` } : { left: `calc(${at(shown.last)}% + 18px)` }) }}
          >
            {money(shown.sum)} on {count(shown.claims.length, 'claim')}
            <span className="block text-soft">{shown.last < day ? 'Closed' : 'Closes'} {formatDay(shown.last)}</span>
          </div>
        )}
      </div>
      <div className="relative mt-2 h-5">
        {monthTicks(firstShown, end).map((tick) => (
          <span key={tick} className={`absolute whitespace-nowrap ${tick.endsWith('-15') ? 'hidden sm:inline' : ''}`} style={{ left: `min(${at(tick)}%, calc(100% - 42px))` }}>{formatDay(tick, 'MMM d')}</span>
        ))}
      </div>
    </div>
  );
}

function Arrow({ className = '' }: { className?: string }) {
  return <svg width="5" height="8" viewBox="0 0 5 8" fill="none" stroke="currentColor" strokeWidth="1.25" className={`text-soft ${className}`} aria-hidden><path d="M1 1l3 3-3 3" /></svg>;
}
