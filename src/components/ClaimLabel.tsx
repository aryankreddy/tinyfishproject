'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { StatusSticker } from '@/components/Sticker';
import { useStore } from '@/components/store';
import { appealWindow, shortTotal, type DeskClaim } from '@/lib/desk';
import { formatDay, periodText } from '@/lib/dates';
import { count, money } from '@/lib/money';
import { PLAN_RULES } from '@/lib/plans';
import { STATE_LAWS, stateName } from '@/lib/state-laws';

/** One claim explained in plain words, laid out like the label on a pill bottle. */
export default function ClaimLabel({ claim }: { claim: DeskClaim }) {
  const { desk, workspace: { pharmacy }, prices } = useStore();
  const same = desk.filter((other) => other.plan === claim.plan && other.ndc === claim.ndc && other.short > 0);
  const most = Math.max(claim.paid, claim.cost, claim.average ?? 0);

  return (
    <article className="border-t-8 border-bottle bg-label p-5" aria-label={`${claim.drug}, prescription ${claim.rx}`}>
      <StatusSticker claim={claim} />
      <h2 className="mt-3 text-2xl leading-tight font-extrabold">{claim.drug}</h2>
      <p className="mt-1 text-sm text-soft">
        Quantity {claim.quantity.toLocaleString('en-US')}, filled {formatDay(claim.filled, 'MMM d, yyyy')}. Rx {claim.rx}
      </p>

      <dl className="mt-5 space-y-3">
        <Bar label={claim.patient ? `${claim.plan} and the patient paid` : `${claim.plan} paid`} amount={claim.paid} most={most} color="bg-soon" />
        {claim.average !== null && <Bar label="Average US pharmacy's cost" amount={claim.average} most={most} color="bg-soft/50" />}
        <Bar label="Your cost" amount={claim.cost} most={most} color="bg-bottle" />
      </dl>
      {claim.short > 0 && (
        <p className="mt-4 flex items-baseline justify-between border-t-2 border-ink pt-2 text-lg font-bold">
          You lost <span className="text-2xl font-extrabold">{money(claim.short)}</span>
        </p>
      )}

      {claim.short > 0 && (
        <div className="mt-5 space-y-4 text-[15px] leading-relaxed">
          {claim.evidence === 'strong' && prices && (
            <Point title="Strong evidence">
              The plan paid less than the average US pharmacy pays for this drug, in the federal price survey for the week of {formatDay(prices.week, 'MMM d')}.
            </Point>
          )}
          {claim.evidence === 'weak' && (
            <Point title="Weaker evidence">You paid more than the average pharmacy does. Check the invoice before you appeal.</Point>
          )}
          <Deadline claim={claim} state={pharmacy.state} />
          {same.length > 1 && (
            <Point title="Not the first time">
              {claim.plan} has underpaid this drug on {count(same.length, 'fill')}, {money(shortTotal(same))} in all.{' '}
              <Link href="/patterns" className="font-semibold text-go underline">See patterns</Link>
            </Point>
          )}
          {claim.appealId && (
            <Link href={`/appeals?open=${claim.appealId}`} className="inline-block font-semibold text-go underline">Open its appeal</Link>
          )}
        </div>
      )}
    </article>
  );
}

function Bar({ label, amount, most, color }: { label: string; amount: number; most: number; color: string }) {
  return (
    <div>
      <div className="flex justify-between text-[15px]"><dt>{label}</dt><dd className="font-bold">{money(amount)}</dd></div>
      <div className={`mt-1 h-2.5 ${color}`} style={{ width: `${(amount / most) * 100}%` }} aria-hidden />
    </div>
  );
}

function Point({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3 className="font-bold">{title}</h3><p className="text-soft">{children}</p></section>;
}

function Deadline({ claim, state }: { claim: DeskClaim; state: string }) {
  const { period, from } = appealWindow(claim.plan, state);
  const law = STATE_LAWS[state];
  const rule = PLAN_RULES[claim.plan];

  if (!period || !claim.lastDay) {
    return (
      <Point title="No known deadline">
        {law ? `${law.name} law gives no date to rely on. ` : `${stateName(state)} law has not been checked. `}{rule.windowNote} Look in your contract, and send it soon.
      </Point>
    );
  }
  const source = from === 'state' && law ? { label: law.citation, url: law.url } : rule.sources[0]!;
  return (
    <Point title={`Last day ${claim.daysLeft! < 0 ? 'was' : 'is'} ${formatDay(claim.lastDay)}`}>
      {from === 'state' && law
        ? `${law.name} gives a pharmacy ${law.minimum ? 'at least ' : ''}${periodText(period)}, counted here from the fill date.${law.minimum ? ' Your contract may allow longer.' : ''}`
        : `${claim.plan} gives ${periodText(period)}. ${stateName(state)} law ${law ? 'sets no usable window' : 'has not been checked'}.`}{' '}
      <a href={source.url} target="_blank" rel="noreferrer" className="text-go underline">{source.label}</a>
    </Point>
  );
}
