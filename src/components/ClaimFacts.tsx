'use client';

import type { ReactNode } from 'react';
import { useStore } from '@/components/store';
import { appealWindow, type DeskClaim } from '@/lib/desk';
import { formatDay, periodText } from '@/lib/dates';
import { money } from '@/lib/money';
import { PLAN_RULES } from '@/lib/plans';
import { STATE_LAWS, stateName } from '@/lib/state-laws';

/** What the row above it does not say: the fill, the average cost, and why the deadline is what it is. */
export default function ClaimFacts({ claim }: { claim: DeskClaim }) {
  const { workspace: { pharmacy } } = useStore();
  const { period, from } = appealWindow(claim, pharmacy.state);
  const law = STATE_LAWS[pharmacy.state];
  const rule = PLAN_RULES[claim.plan];
  const source = from === 'state' && law ? law.url : rule.sources[0]!.url;

  return (
    <dl className="grid gap-x-10 gap-y-3 pr-4 sm:grid-cols-[auto_auto_1fr]">
      <Fact name="Filled">{formatDay(claim.filled, 'MMM d')}, quantity {claim.quantity.toLocaleString('en-US')}, Rx {claim.rx}</Fact>
      {claim.average !== null && (
        <Fact name="US average cost">{money(claim.average)}{claim.evidence === 'weak' && <><br />You paid more, so check the invoice.</>}</Fact>
      )}
      <Fact name="Deadline">
        {claim.medicare && 'State law may not cover Medicare plans. '}
        {!period ? `${claim.medicare ? `${claim.plan} publishes no deadline.` : law ? `${law.name} law gives no usable deadline.` : `${stateName(pharmacy.state)} law has not been checked.`} Look in your contract.`
          : from === 'state' && law ? `${law.name} gives ${law.minimum ? 'at least ' : ''}${periodText(period)} from the fill.`
          : `${claim.plan} gives ${periodText(period)} from the fill.`}{' '}
        <a href={source} target="_blank" rel="noreferrer" className="link">{from === 'state' && law ? 'Read the law' : 'Source'}</a>
      </Fact>
    </dl>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return <div><dt className="text-sm text-soft">{name}</dt><dd>{children}</dd></div>;
}
