'use client';

import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ClaimFacts from '@/components/ClaimFacts';
import Header from '@/components/Header';
import StateSelect from '@/components/StateSelect';
import { ClaimStatus } from '@/components/Status';
import Timeline from '@/components/Timeline';
import { useStore } from '@/components/store';
import { shortTotal, workOrder, type DeskClaim } from '@/lib/desk';
import { addDay, formatDay } from '@/lib/dates';
import { count, dollars, money } from '@/lib/money';
import { SAMPLE_LAST_DAY } from '@/lib/sample';

/** Claims worth less than this are listed last and left unticked. */
const SMALL = 1;

type View = 'open' | 'appealed' | 'late';
const VIEWS: { view: View; name: string }[] = [
  { view: 'open', name: 'To appeal' },
  { view: 'appealed', name: 'Appealed' },
  { view: 'late', name: 'Too late' },
];

export default function ClaimsPage() {
  const { mode, desk, workspace: { day, pharmacy }, setState, setDay, resetSample, draft } = useStore();
  const router = useRouter();
  const [view, setView] = useState<View>('open');
  const [search, setSearch] = useState('');
  const [ticks, setTicks] = useState<Record<string, boolean>>({}); // only what the user changed
  const [shownId, setShownId] = useState<string | null>(null);

  const lists = useMemo<Record<View, DeskClaim[]>>(() => ({
    open: workOrder(desk),
    appealed: desk.filter((c) => c.appealId && c.status !== 'late' && c.status !== 'draft' && c.short > 0).sort((a, b) => b.filled.localeCompare(a.filled)),
    late: desk.filter((c) => c.status === 'late').sort((a, b) => b.short - a.short),
  }), [desk]);

  const isTicked = (claim: DeskClaim) => ticks[claim.id] ?? claim.short >= SMALL;
  const tick = (claims: DeskClaim[], ticked: boolean) => setTicks({ ...ticks, ...Object.fromEntries(claims.map((c) => [c.id, ticked])) });
  const chosen = lists.open.filter(isTicked);
  const plans = new Set(chosen.map((claim) => claim.plan)).size;

  const underpaid = desk.filter((claim) => claim.short > 0);
  const drafted = desk.filter((claim) => claim.status === 'draft'); // written but not sent, so the money is still at risk
  const live = [...lists.open, ...drafted];
  const winnable = shortTotal(live.filter((claim) => claim.lastDay !== null));
  const undated = shortTotal(live.filter((claim) => claim.lastDay === null)); // no source gives a deadline, so it may already be too late

  const words = search.trim().toLowerCase();
  const listed = lists[view].filter((c) => !words || `${c.drug} ${c.plan} ${c.rx}`.toLowerCase().includes(words));
  const groups = view === 'open' ? byDeadline(listed) : [{ title: null, claims: listed }];

  function writeAppeals() {
    draft(chosen);
    router.push('/appeals');
  }

  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-4 pt-8 pb-16 sm:px-8 sm:pt-12">
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <div className="max-w-xl">
            <h1 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
              {winnable > 0 ? `${dollars(winnable)} can still be won back` : undated > 0 ? `${dollars(undated)} may still be won back` : 'Nothing left to appeal'}
            </h1>
            <p className="mt-2 text-lg leading-snug text-soft">
              Drug plans paid {pharmacy.name} less than the drug cost on {underpaid.length} of {count(desk.length, 'prescription')}.
              {undated > 0 && (winnable > 0 ? ` Another ${dollars(undated)} has no known deadline.` : ' None of it has a known deadline.')}
            </p>
            {drafted.length > 0 && <p className="mt-2 text-lg">{dollars(shortTotal(drafted))} is written up but not sent. <Link href="/appeals" className="link">Send it</Link></p>}
          </div>
          <div className="flex items-center gap-2">
            <StateSelect label="State" value={pharmacy.state} onChange={setState} className="w-40" />
            {mode === 'sample' && (
              <button type="button" disabled={day >= SAMPLE_LAST_DAY} onClick={() => setDay(addDay(day))} className="btn h-10 px-3">Next day</button>
            )}
          </div>
        </div>

        <div className="mt-8"><Timeline /></div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-5" role="group" aria-label="Which claims to list">
            {VIEWS.map(({ view: v, name }) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setShownId(null); }} className="py-2 text-soft hover:text-ink aria-pressed:font-semibold aria-pressed:text-ink">
                {name} <span className="font-normal text-soft">{lists[v].length}</span>
              </button>
            ))}
          </div>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" aria-label="Search claims by drug, plan or Rx number" className="h-10 w-full rounded-md border border-line px-3 sm:w-52" />
        </div>

        {listed.length === 0 ? (
          <p className="mt-8 text-soft">{words ? `No claims match "${search.trim()}".` : 'None.'}</p>
        ) : (
          <table className="mt-2 w-full text-left">
            <thead className="hidden text-sm text-soft sm:table-header-group">
              <tr className="*:py-2 *:font-normal">
                {view === 'open' && <th className="w-9"><span className="sr-only">Appeal</span></th>}
                <th>Drug</th>
                <th className="w-40">Plan</th>
                {view !== 'open' && <th className="w-40">Status</th>}
                <th className="w-24 text-right">Paid</th><th className="w-24 text-right">Cost</th><th className="w-24 text-right">Short</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(({ title, claims }, i) => (
                <Fragment key={title ?? 'all'}>
                  {title && (
                    <tr className="border-b border-line">
                      <td className={`w-9 pb-2 ${i > 0 ? 'pt-8' : 'pt-2'}`}><Tick label={`Appeal every claim under ${title}`} claims={claims} isTicked={isTicked} onTick={tick} /></td>
                      <th colSpan={5} scope="rowgroup" className={`pb-2 font-semibold ${i > 0 ? 'pt-8' : 'pt-2'} ${claims[0]!.daysLeft === 0 && claims[0]!.short >= SMALL ? 'text-urgent' : ''}`}>{title}</th>
                    </tr>
                  )}
                  {claims.map((claim) => (
                    <Fragment key={claim.id}>
                      <tr onClick={() => setShownId(shownId === claim.id ? null : claim.id)} className={`cursor-pointer border-line hover:bg-hover *:py-2.5 *:align-top ${shownId === claim.id ? '' : 'border-b'}`}>
                        {view === 'open' && <td onClick={(event) => event.stopPropagation()}><Tick label={`Appeal ${claim.drug}, Rx ${claim.rx}`} claims={[claim]} isTicked={isTicked} onTick={tick} /></td>}
                        <td className="pr-4">
                          <button type="button" aria-expanded={shownId === claim.id} className="text-left">{claim.drug}</button>
                          <span className="block text-sm text-soft sm:hidden">
                            {claim.plan} paid {money(claim.paid)}, cost {money(claim.cost)}
                            {view !== 'open' && <span className="block"><ClaimStatus claim={claim} /></span>}
                          </span>
                        </td>
                        <td className="hidden text-soft sm:table-cell">{claim.plan}</td>
                        {view !== 'open' && <td className="hidden sm:table-cell"><ClaimStatus claim={claim} /></td>}
                        <td className="hidden text-right text-soft sm:table-cell">{money(claim.paid)}</td>
                        <td className="hidden text-right text-soft sm:table-cell">{money(claim.cost)}</td>
                        <td className="text-right font-semibold">{money(claim.short)}</td>
                      </tr>
                      {shownId === claim.id && (
                        <tr className="border-b border-line">
                          {view === 'open' && <td />}
                          <td colSpan={view === 'open' ? 5 : 6} className="pb-4"><ClaimFacts claim={claim} /></td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}

        <footer className="mt-12 flex gap-5 text-soft">
          <Link href="/rules" className="link">Deadlines by state</Link>
          {mode === 'sample' && <button type="button" onClick={() => { setTicks({}); resetSample(); }} className="link">Reset the sample</button>}
        </footer>
      </main>

      {view === 'open' && chosen.length > 0 && (
        <div className="sticky bottom-0 border-t border-line bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
            <p aria-live="polite">{count(chosen.length, 'claim')}, {money(shortTotal(chosen))}</p>
            <button type="button" onClick={writeAppeals} className="btn btn-main">Write {count(plans, 'appeal')}</button>
          </div>
        </div>
      )}
    </>
  );
}

function byDeadline(claims: DeskClaim[]): { title: string; claims: DeskClaim[] }[] {
  const small = claims.filter((claim) => claim.short < SMALL);
  const days = [...Map.groupBy(claims.filter((claim) => claim.short >= SMALL), (claim) => claim.lastDay).values()];
  return [
    ...days.map((group) => ({ title: deadlineTitle(group[0]!), claims: group })),
    ...(small.length > 0 ? [{ title: `Under ${dollars(SMALL)} each`, claims: small }] : []),
  ];
}

function deadlineTitle({ lastDay, daysLeft }: DeskClaim): string {
  if (lastDay === null) return 'No known deadline';
  return daysLeft === 0 ? 'Closes today' : daysLeft === 1 ? 'Closes tomorrow' : `Closes ${formatDay(lastDay)}`;
}

interface TickProps {
  label: string;
  claims: DeskClaim[];
  isTicked: (claim: DeskClaim) => boolean;
  onTick: (claims: DeskClaim[], ticked: boolean) => void;
}

/** Ticks one claim or a whole group. A group with only some ticked shows a dash. */
function Tick({ label, claims, isTicked, onTick }: TickProps) {
  const all = claims.every(isTicked);
  const some = claims.some(isTicked);
  return (
    <label className="-m-2 flex cursor-pointer p-2">
      <input type="checkbox" aria-label={label} checked={all} ref={(box) => { if (box) box.indeterminate = some && !all; }} onChange={() => onTick(claims, !all)} className="my-1 size-4" />
    </label>
  );
}
