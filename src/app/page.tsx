'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ClaimLabel from '@/components/ClaimLabel';
import Header from '@/components/Header';
import StateSelect from '@/components/StateSelect';
import { StatusSticker } from '@/components/Sticker';
import Timeline from '@/components/Timeline';
import Walkthrough from '@/components/Walkthrough';
import { useStore } from '@/components/store';
import { shortTotal, workOrder, type DeskClaim } from '@/lib/desk';
import { addDay, formatDay } from '@/lib/dates';
import { count, dollars, money } from '@/lib/money';
import { SAMPLE_LAST_DAY } from '@/lib/sample';

/** Claims worth less than this are listed last and left unticked. */
const SMALL = 1;

type View = 'open' | 'appealed' | 'late';
const VIEWS: { view: View; name: string }[] = [
  { view: 'open', name: 'To do' },
  { view: 'appealed', name: 'Appealed' },
  { view: 'late', name: 'Too late' },
];

export default function DeskPage() {
  const { mode, desk, workspace: { day, pharmacy, madeUp }, setState, setDay, resetSample, draft } = useStore();
  const router = useRouter();
  const [view, setView] = useState<View>('open');
  const [search, setSearch] = useState('');
  const [ticks, setTicks] = useState<Record<string, boolean>>({}); // only what the user changed
  const [pickedId, setPickedId] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const lists = useMemo<Record<View, DeskClaim[]>>(() => ({
    open: workOrder(desk),
    appealed: desk.filter((c) => c.appealId && c.status !== 'late' && c.short > 0).sort((a, b) => b.filled.localeCompare(a.filled)),
    late: desk.filter((c) => c.status === 'late').sort((a, b) => b.short - a.short),
  }), [desk]);

  const open = lists.open;
  const chosen = open.filter((claim) => ticks[claim.id] ?? claim.short >= SMALL);
  const chosenIds = new Set(chosen.map((claim) => claim.id));
  const underpaid = desk.filter((claim) => claim.short > 0);
  const drafted = desk.filter((claim) => claim.status === 'draft'); // written but not sent, so the money is still at risk
  const live = [...open, ...drafted];
  const winnable = shortTotal(live.filter((claim) => claim.lastDay !== null));
  const undated = shortTotal(live.filter((claim) => claim.lastDay === null)); // no source gives a deadline, so it may already be too late
  const goneTomorrow = shortTotal(live.filter((claim) => claim.daysLeft === 0));
  const words = search.trim().toLowerCase();
  const listed = lists[view].filter((c) => !words || `${c.drug} ${c.plan} ${c.rx}`.toLowerCase().includes(words));
  const picked = desk.find((claim) => claim.id === pickedId) ?? listed[0] ?? null;

  function pick(claim: DeskClaim) {
    setPickedId(claim.id);
    if (window.matchMedia('(max-width: 1023px)').matches) dialog.current?.showModal();
  }

  function writeAppeals() {
    draft(chosen);
    router.push('/appeals');
  }

  return (
    <>
      <Header />
      <section className="on-bottle overflow-x-clip bg-bottle pb-6 text-white">
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-8 sm:pt-6">
          {madeUp && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <p className="text-sm text-bottle-soft">
                <span className="narrow mr-2 rounded-[3px] bg-white px-2 py-0.5 font-bold text-ink">Sample data</span>
                The pharmacy and its claims are made up. The laws and average drug prices are real.
              </p>
              <Walkthrough />
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
            {/* Room for the full headline, so "Next day" stays under the cursor when the orange line comes and goes */}
            <div className={mode === 'sample' ? 'sm:min-h-42' : undefined}>
              <h1 className="wide text-3xl leading-[1.08] font-extrabold tracking-tight sm:text-5xl">
                {winnable > 0 ? `${dollars(winnable)} can still be won back.` : undated > 0 ? `${dollars(undated)} may still be won back.` : 'Nothing is left to appeal.'}
                {goneTomorrow >= 1 && <span className="block text-soon">{dollars(goneTomorrow)} of it is gone after today.</span>}
              </h1>
              <p className="mt-3 max-w-2xl text-lg leading-snug text-bottle-soft">
                {pharmacy.name} was paid less than the drug cost on {underpaid.length} of {count(desk.length, 'prescription')}.
                {lists.late.length > 0 && ` On ${lists.late.length} of them, worth ${dollars(shortTotal(lists.late))}, it is too late to object.`}
                {undated > 0 && (winnable > 0 ? ` Another ${dollars(undated)} has no known deadline, so check those contracts.` : ' None of it has a known deadline, so check the contracts.')}
              </p>
              {drafted.length > 0 && (
                <p className="mt-3 text-lg font-semibold">
                  {dollars(shortTotal(drafted))} is written up but not sent. <Link href="/appeals" className="text-open underline">Send the appeals</Link>
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <div>
                <label htmlFor="state" className="block text-sm text-bottle-soft">Pharmacy in</label>
                <StateSelect id="state" value={pharmacy.state} onChange={setState} className="mt-1 h-11 w-32 rounded-md bg-white px-2 sm:w-44 sm:px-3 font-semibold text-ink" />
              </div>
              {mode === 'sample' && (
                <div>
                  <span className="block text-sm text-bottle-soft">Today is {formatDay(day)}</span>
                  <div className="mt-1 flex gap-2">
                    <button type="button" disabled={day >= SAMPLE_LAST_DAY} onClick={() => setDay(addDay(day))} className="press h-11 rounded-md bg-open px-3 sm:px-4 font-bold text-ink hover:bg-white disabled:opacity-50">
                      Next day
                    </button>
                    <button type="button" onClick={() => { setTicks({}); resetSample(); }} className="press h-11 rounded-md border border-bottle-line px-3 font-semibold hover:bg-bottle-line">Start over</button>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="mt-7"><Timeline onPick={pick} /></div>
        </div>
      </section>

      <main className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-8 px-4 pt-6 pb-28 sm:px-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Claims">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex" role="group" aria-label="Which claims to list">
              {VIEWS.map(({ view: v, name }) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setPickedId(null); }}
                  className="border-b-4 border-transparent px-3 py-2 font-semibold text-soft first:pl-0 hover:text-ink aria-pressed:border-bottle aria-pressed:text-ink">
                  {name} <span className="font-normal">{lists[v].length}</span>
                </button>
              ))}
            </div>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Drug, plan or Rx number" aria-label="Search claims"
              className="h-10 w-full rounded-md border border-line bg-label px-3 sm:w-60" />
          </div>

          {listed.length === 0 && (
            <p className="mt-8 text-soft">{words ? `No claims match "${search.trim()}".` : view === 'open' ? 'Every open claim has been appealed.' : 'None yet.'}</p>
          )}
          {view === 'open' ? (
            <WorkList claims={listed} pickedId={picked?.id} onPick={pick} isTicked={(c) => chosenIds.has(c.id)} onTick={(claims, ticked) => setTicks({ ...ticks, ...Object.fromEntries(claims.map((c) => [c.id, ticked])) })} />
          ) : (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {listed.map((claim) => <Row key={claim.id} claim={claim} picked={claim.id === picked?.id} onPick={pick} sticker />)}
            </ul>
          )}
        </section>
        <aside className="hidden lg:block">
          {picked && <div className="sticky top-6 max-h-[calc(100dvh-7rem)] overflow-y-auto"><ClaimLabel claim={picked} /></div>}
        </aside>
      </main>

      {view === 'open' && open.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-label">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
            <p className="leading-tight" aria-live="polite">
              <strong className="text-lg">{money(shortTotal(chosen))}</strong>{' '}
              <span className="block text-sm text-soft sm:inline">{count(chosen.length, 'claim')}, {count(new Set(chosen.map((c) => c.plan)).size, 'plan')}</span>
            </p>
            <button type="button" disabled={chosen.length === 0} onClick={writeAppeals} className="press h-12 rounded-md bg-go px-6 text-lg font-bold text-white hover:bg-bottle disabled:opacity-40">
              Write the appeals
            </button>
          </div>
        </div>
      )}

      <dialog ref={dialog} aria-label="Claim" onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}
        className="m-auto mb-0 max-h-[88dvh] w-full max-w-lg overflow-y-auto bg-label sm:mb-auto">
        {picked && <ClaimLabel claim={picked} />}
        <form method="dialog" className="sticky bottom-0 bg-label p-4 pt-0"><button className="press h-12 w-full rounded-md bg-bottle font-bold text-white">Close</button></form>
      </dialog>
    </>
  );
}

interface ListProps {
  claims: DeskClaim[];
  pickedId: string | undefined;
  onPick: (claim: DeskClaim) => void;
  isTicked: (claim: DeskClaim) => boolean;
  onTick: (claims: DeskClaim[], ticked: boolean) => void;
}

function WorkList({ claims, ...rest }: ListProps) {
  const small = claims.filter((claim) => claim.short < SMALL);
  const days = [...Map.groupBy(claims.filter((claim) => claim.short >= SMALL), (claim) => claim.lastDay)];
  return (
    <>
      {days.map(([last, group]) => <Group key={last ?? 'none'} title={groupTitle(group[0]!)} claims={group} {...rest} />)}
      {small.length > 0 && <Group title={`Under ${dollars(SMALL)} each`} claims={small} {...rest} sticker />}
    </>
  );
}

function groupTitle({ lastDay, daysLeft }: DeskClaim): string {
  if (lastDay === null) return 'No known deadline';
  if (daysLeft === 0) return 'Closes today';
  return daysLeft === 1 ? `Closes tomorrow, ${formatDay(lastDay)}` : `Closes ${formatDay(lastDay)}`;
}

function Group({ title, claims, pickedId, onPick, isTicked, onTick, sticker }: ListProps & { title: string; sticker?: boolean }) {
  const all = claims.every(isTicked);
  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between gap-4 pb-1.5">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" onClick={() => onTick(claims, !all)} className="-my-2 shrink-0 py-2.5 text-sm font-medium text-go underline">{all ? 'Untick' : 'Tick'} all, {money(shortTotal(claims))}</button>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {claims.map((claim) => (
          <Row key={claim.id} claim={claim} picked={claim.id === pickedId} onPick={onPick} sticker={sticker} ticked={isTicked(claim)} onTick={(ticked) => onTick([claim], ticked)} />
        ))}
      </ul>
    </section>
  );
}

interface RowProps {
  claim: DeskClaim;
  picked: boolean;
  onPick: (claim: DeskClaim) => void;
  sticker?: boolean;
  ticked?: boolean;
  onTick?: (ticked: boolean) => void;
}

function Row({ claim, picked, onPick, sticker, ticked, onTick }: RowProps) {
  return (
    <li className={`flex items-center ${picked ? 'lg:bg-label' : ''}`}>
      {onTick && (
        <label className="flex size-12 shrink-0 cursor-pointer items-center justify-center">
          <input type="checkbox" checked={ticked} onChange={(event) => onTick(event.target.checked)} aria-label={`Appeal ${claim.drug}, Rx ${claim.rx}`} className="size-5 accent-go" />
        </label>
      )}
      <button type="button" onClick={() => onPick(claim)} aria-current={picked || undefined} className="flex min-w-0 flex-1 items-center gap-3 px-1 py-2.5 text-left hover:bg-label">
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-semibold">{claim.drug}</span>
          <span className="block text-sm text-soft">
            {claim.plan} paid {money(claim.paid)}, cost {money(claim.cost)}
            {claim.status === 'open' && claim.evidence === 'weak' && <span className="hidden sm:inline">. Weaker evidence</span>}
          </span>
        </span>
        {sticker && <StatusSticker claim={claim} />}
        <span className="w-20 shrink-0 pr-2 text-right text-lg font-bold">{money(claim.short)}</span>
      </button>
    </li>
  );
}
