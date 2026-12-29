'use client';

import Link from 'next/link';
import Header from '@/components/Header';
import { useStore } from '@/components/store';
import { drugPatterns, paidShortAgain, planPatterns, shortTotal } from '@/lib/desk';
import { formatDay } from '@/lib/dates';
import { count, dollars, money, total } from '@/lib/money';
import { TENNESSEE_RECORD } from '@/lib/plans';

const TOP = 10;

export default function PatternsPage() {
  const { desk, workspace: { appeals, madeUp } } = useStore();
  const plans = planPatterns(desk);
  const drugs = drugPatterns(desk);
  const again = paidShortAgain(desk, appeals).filter(({ again: fills }) => shortTotal(fills) >= 1);
  const lost = total(plans.map((plan) => plan.short));
  const repeat = total(drugs.map((drug) => drug.short));
  const most = plans[0]?.short ?? 1;

  return (
    <>
      <Header />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
        <h1 className="wide max-w-4xl text-3xl leading-tight font-extrabold sm:text-4xl">
          {drugs.length > 0 ? `${Math.round((repeat / lost) * 100)}% of the money lost is on drugs a plan underpaid more than once.` : 'No drug has been underpaid twice yet.'}
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-soft">
          A plan sets its own price for each drug. When that price is too low, every refill loses money until someone objects.
          {madeUp && ' These patterns come from made-up claims and say nothing about the real plans.'}
        </p>

        {drugs.length > 0 && (
          <section className="mt-10">
            <h2 className="text-2xl font-extrabold">Prices to go after first</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left">
                <thead className="text-sm text-soft">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-4 font-medium">Drug and plan</th>
                    <th scope="col" className="hidden py-2 pr-4 text-right font-medium md:table-cell">Plan pays per unit</th>
                    <th scope="col" className="hidden py-2 pr-4 text-right font-medium md:table-cell">Average cost</th>
                    <th scope="col" className="hidden py-2 pr-4 text-right font-medium md:table-cell">Your cost</th>
                    <th scope="col" className="py-2 pr-4 text-right font-medium">Underpaid</th>
                    <th scope="col" className="py-2 text-right font-medium">Lost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {drugs.slice(0, TOP).map((d) => (
                    <tr key={`${d.plan}/${d.ndc}`}>
                      <th scope="row" className="py-2.5 pr-4 font-semibold">{d.drug}<span className="block text-sm font-normal text-soft">{d.plan}{d.open > 0 && `, ${d.open} still open`}</span></th>
                      <td className="hidden py-2.5 pr-4 text-right md:table-cell">{money(d.paidPerUnit)}</td>
                      <td className="hidden py-2.5 pr-4 text-right md:table-cell">{d.averagePerUnit === null ? 'Not listed' : money(d.averagePerUnit)}</td>
                      <td className="hidden py-2.5 pr-4 text-right md:table-cell">{money(d.costPerUnit)}</td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">{d.underpaid} of {d.fills}</td>
                      <td className="py-2.5 text-right text-lg font-bold">{money(d.short)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <div className="mt-12 grid gap-12 lg:grid-cols-2">
          <section>
            <h2 className="text-2xl font-extrabold">Lost to each plan</h2>
            <ul className="mt-4 space-y-4">
              {plans.map((p) => (
                <li key={p.plan}>
                  <div className="flex items-baseline justify-between"><strong>{p.plan}</strong><strong>{dollars(p.short)}</strong></div>
                  <div className="mt-1 flex h-4 bg-line/50" aria-hidden>
                    <div className="bg-sent" style={{ width: `${(p.won / most) * 100}%` }} />
                    <div className="bg-soon" style={{ width: `${(p.late / most) * 100}%` }} />
                    <div className="bg-open" style={{ width: `${(Math.max(0, p.short - p.won - p.late) / most) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-sm text-soft">
                    {p.underpaid} of {count(p.claims, 'claim')} underpaid. {dollars(p.late)} went past the deadline{p.won > 0 && `, ${dollars(p.won)} won back`}.
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">
              <Key color="bg-sent">Won back</Key><Key color="bg-soon">Too late</Key><Key color="bg-open">Open, waiting or refused</Key>
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-extrabold">Won once, underpaid again</h2>
            {again.length === 0 ? (
              <p className="mt-3 text-soft">No drug has been underpaid after an appeal on it was won.</p>
            ) : (
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {again.slice(0, TOP / 2).map(({ won, again: fills }) => {
                  const open = fills.filter((claim) => claim.status === 'open' || claim.status === 'draft');
                  const first = open.map((claim) => claim.lastDay).filter((last) => last !== null).sort()[0];
                  return (
                    <li key={won.id} className="py-3">
                      <div className="flex items-baseline justify-between gap-4"><strong>{won.drug}</strong><strong>{money(shortTotal(fills))}</strong></div>
                      <p className="text-sm text-soft">
                        {won.plan} paid up after an appeal, then underpaid {count(fills.length, 'later fill')}. {open.length > 0 ? `${open.length} ${first ? `can still be appealed, the first by ${formatDay(first, 'MMM d')}` : 'may still be open, with no known deadline'}.` : 'Nothing is left to appeal.'}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-4 text-[15px] leading-relaxed text-soft">
              This happens for real. Tennessee&apos;s auditors found that Express Scripts put the old price back in {TENNESSEE_RECORD['Express Scripts']!.repeat!.reset} of {TENNESSEE_RECORD['Express Scripts']!.repeat!.appeals} repeat appeals.{' '}
              <Link href="/rules#record" className="font-semibold text-go underline">See the audits</Link>
            </p>
          </section>
        </div>
      </main>
    </>
  );
}

function Key({ color, children }: { color: string; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><span className={`size-3 ${color}`} aria-hidden />{children}</span>;
}
