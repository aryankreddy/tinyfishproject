'use client';

import Header from '@/components/Header';
import { useStore } from '@/components/store';
import { formatDay, periodText } from '@/lib/dates';
import { money } from '@/lib/money';
import { PLANS_CHECKED, PLAN_RULES, TENNESSEE_RECORD } from '@/lib/plans';
import { LAWS_CHECKED, STATE_LAWS } from '@/lib/state-laws';
import { PLANS } from '@/lib/types';

const Source = ({ url, children }: { url: string; children: React.ReactNode }) => (
  <a href={url} target="_blank" rel="noreferrer" className="text-go underline">{children}</a>
);

export default function RulesPage() {
  const { workspace: { pharmacy } } = useStore();
  const states = Object.entries(STATE_LAWS);

  return (
    <>
      <Header />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
        <h1 className="wide max-w-4xl text-3xl leading-tight font-extrabold sm:text-4xl">The time to object runs from 7 business days to 60 days, depending on the state.</h1>
        <p className="mt-3 max-w-2xl text-lg text-soft">
          State law comes first, then the plan&apos;s own rule. Every number was read at its link on {formatDay(LAWS_CHECKED, 'MMMM d, yyyy')}. This is not legal advice, and these laws may not cover federal or self-funded plans.
        </p>

        <section className="mt-10">
          <h2 className="text-2xl font-extrabold">{states.length} states checked</h2>
          <div className="mt-3 hidden border-b border-line pb-2 text-sm text-soft md:grid md:grid-cols-[140px_170px_150px_1fr] md:gap-4">
            <span>State</span><span>Pharmacy must appeal in</span><span>Plan must answer in</span><span>Source and notes</span>
          </div>
          <ul className="divide-y divide-line border-b border-line">
            {states.map(([code, law]) => (
              <li key={code} className={`grid gap-x-4 gap-y-0.5 py-3 md:grid-cols-[140px_170px_150px_1fr] ${code === pharmacy.state ? 'bg-label shadow-[0_0_0_8px_var(--color-label)]' : ''}`}>
                <h3 className="font-bold">{law.name}</h3>
                <p><span className="text-soft md:hidden">Appeal in: </span>{law.window ? `${law.minimum ? 'At least ' : ''}${periodText(law.window)}` : 'No fixed time'}</p>
                <p><span className="text-soft md:hidden">Answer in: </span>{law.answer ? periodText(law.answer) : 'Not set'}</p>
                <div className="text-[15px]">
                  <Source url={law.url}>{law.citation}</Source>{law.also && <>, <Source url={law.also.url}>{law.also.label}</Source></>}
                  {law.startsWith && <>, <Source url={law.startsWith.form.url}>appeal form</Source></>}
                  {law.note && <p className="text-soft">{law.note}</p>}
                  {law.review && <p className="text-soft">After a refusal, {periodText(law.review.within)} to go to {law.review.who}. <Source url={law.review.url}>{law.review.citation}</Source></p>}
                  {law.lateAnswerWins && <p className="text-soft">A late answer counts as a win for the pharmacy.</p>}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-soft">The other states have not been checked. There, the app uses each plan&apos;s own deadline, or shows none.</p>
        </section>

        <section className="mt-12">
          <h2 className="text-2xl font-extrabold">How each plan takes an appeal</h2>
          <p className="mt-1 text-soft">Read on {formatDay(PLANS_CHECKED, 'MMMM d, yyyy')}.</p>
          <ul className="mt-4 grid gap-x-10 gap-y-8 md:grid-cols-2">
            {PLANS.map((plan) => {
              const rule = PLAN_RULES[plan];
              return (
                <li key={plan} className="border-t-4 border-bottle pt-3">
                  <h3 className="text-xl font-bold">{plan}</h3>
                  <p className="mt-1 font-semibold break-words">{{ fax: 'Fax ', email: '', portal: '' }[rule.channel]}{rule.sendTo}</p>
                  {rule.alsoTakes.length > 0 && <p className="break-words text-soft">Or {rule.alsoTakes.join(', ')}</p>}
                  <p className="mt-2"><span className="font-semibold">Its own deadline:</span> {rule.windowNote}</p>
                  {rule.unverified.map((text) => <p key={text} className="mt-2"><span className="font-semibold">Not confirmed:</span> {text}</p>)}
                  <ul className="mt-2 text-[15px]">{rule.sources.map((s) => <li key={s.url}><Source url={s.url}>{s.label}</Source></li>)}</ul>
                </li>
              );
            })}
          </ul>
        </section>

        <section id="record" className="mt-12 scroll-mt-6">
          <h2 className="text-2xl font-extrabold">What happened to real appeals in Tennessee</h2>
          <p className="mt-1 max-w-2xl text-soft">From the state&apos;s own audits. The years differ, so compare plans with care.</p>
          <ul className="mt-4 grid gap-x-10 gap-y-8 md:grid-cols-3">
            {PLANS.flatMap((plan) => {
              const r = TENNESSEE_RECORD[plan];
              return r ? [(
                <li key={plan} className="border-t-4 border-bottle pt-3">
                  <h3 className="text-xl font-bold">{plan}, {r.year}</h3>
                  <Share label={`refused of ${r.appeals.toLocaleString('en-US')} appeals`} part={r.refused} whole={r.appeals} color="bg-soon" />
                  <Share label={`overturned of ${r.reviewed} the state reviewed`} part={r.overturned} whole={r.reviewed} color="bg-sent" />
                  {r.repeat && <Share label={`cut again of ${r.repeat.appeals} repeat appeals won`} part={r.repeat.reset} whole={r.repeat.appeals} color="bg-soon" />}
                  <p className="mt-3 text-[15px]">The middle win was worth {money(r.medianGain)}. <Source url={r.url}>Audit report</Source></p>
                </li>
              )] : [];
            })}
          </ul>
        </section>
      </main>
    </>
  );
}

function Share({ label, part, whole, color }: { label: string; part: number; whole: number; color: string }) {
  const percent = (part / whole) * 100;
  return (
    <div className="mt-3">
      <p className="leading-tight"><strong className="text-2xl">{Math.round(percent)}%</strong> <span className="text-soft">{label}</span></p>
      <div className="mt-1 h-2.5 bg-line/60" aria-hidden><div className={`h-full ${color}`} style={{ width: `${percent}%` }} /></div>
    </div>
  );
}
