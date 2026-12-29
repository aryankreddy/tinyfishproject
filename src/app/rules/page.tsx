'use client';

import type { ReactNode } from 'react';
import Header from '@/components/Header';
import { formatDay, periodText } from '@/lib/dates';
import { PLAN_RULES } from '@/lib/plans';
import { LAWS_CHECKED, STATE_LAWS } from '@/lib/state-laws';
import { PLANS } from '@/lib/types';

const Source = ({ url, children }: { url: string; children: ReactNode }) => (
  <a href={url} target="_blank" rel="noreferrer" className="link">{children}</a>
);

export default function RulesPage() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-4 pt-8 pb-16 sm:px-8 sm:pt-12">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Deadlines by state</h1>
        <p className="mt-2 max-w-2xl text-lg leading-snug text-soft">
          State law comes first, then the plan&apos;s own rule. Read on {formatDay(LAWS_CHECKED, 'MMMM d, yyyy')}. Not legal advice, and federal or self-funded plans may be exempt.
        </p>

        <div className="mt-10 hidden border-b border-line pb-2 text-sm text-soft md:grid md:grid-cols-[140px_170px_150px_1fr] md:gap-4">
          <span>State</span><span>Appeal within</span><span>Plan answers within</span><span>Law</span>
        </div>
        <ul className="divide-y divide-line border-b border-line max-md:mt-6">
          {Object.entries(STATE_LAWS).map(([code, law]) => (
            <li key={code} className="grid gap-x-4 gap-y-0.5 py-3 md:grid-cols-[140px_170px_150px_1fr]">
              <h2 className="font-semibold">{law.name}</h2>
              <p><span className="text-soft md:hidden">Appeal within </span>{law.window ? `${law.minimum ? 'At least ' : ''}${periodText(law.window)}` : 'No fixed time'}</p>
              <p><span className="text-soft md:hidden">Plan answers within </span>{law.answer ? periodText(law.answer) : 'Not set'}</p>
              <div className="text-soft">
                <Source url={law.url}>{law.citation}</Source>{law.also && <>, <Source url={law.also.url}>{law.also.label}</Source></>}
                {law.startsWith && <>, <Source url={law.startsWith.form.url}>appeal form</Source></>}
                {law.note && <p>{law.note}</p>}
                {law.review && <p>After a refusal, {periodText(law.review.within)} to <Source url={law.review.url}>ask {law.review.who}</Source>.</p>}
                {law.lateAnswerWins && <p>A <Source url={law.lateAnswerWins.url}>late answer counts as a win</Source> for the pharmacy.</p>}
              </div>
            </li>
          ))}
        </ul>

        <h2 className="mt-14 text-xl font-semibold">Where state law sets nothing, or was not checked</h2>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {PLANS.map((plan) => {
            const rule = PLAN_RULES[plan];
            return (
              <li key={plan} className="grid gap-x-4 gap-y-0.5 py-3 md:grid-cols-[140px_1fr]">
                <h3 className="font-semibold">{plan}</h3>
                <div>
                  <p>{rule.windowNote}</p>
                  {rule.unverified.map((text) => <p key={text} className="text-soft">{text}</p>)}
                  {rule.sources.map((source) => <p key={source.url} className="text-soft"><Source url={source.url}>{source.label}</Source></p>)}
                </div>
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
