'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AppealDetail from '@/components/AppealDetail';
import Header from '@/components/Header';
import { Status, daysLeftText } from '@/components/Status';
import { useStore } from '@/components/store';
import type { AppealView } from '@/lib/desk';
import { daysBetween, formatDay } from '@/lib/dates';
import { appealFile } from '@/lib/documents';
import { downloadAll } from '@/lib/download';
import { money, total } from '@/lib/money';

export default function AppealsPage() {
  return (
    <>
      <Header />
      <Suspense><Appeals /></Suspense>
    </>
  );
}

const SECTIONS: { title: string; stages: AppealView['stage'][] }[] = [
  { title: 'Ready to send', stages: ['draft'] },
  { title: 'No answer in time', stages: ['overdue'] },
  { title: 'Waiting for an answer', stages: ['waiting'] },
  { title: 'Answered', stages: ['answered'] },
];

function Appeals() {
  const { appeals, workspace: { day, pharmacy, madeUp }, prices } = useStore();
  const router = useRouter();
  const openId = useSearchParams().get('open');
  const [zipFailed, setZipFailed] = useState(false);

  const sections = SECTIONS.map(({ title, stages }) => ({ title, list: appeals.filter((view) => stages.includes(view.stage)) })).filter(({ list }) => list.length > 0);
  const opened = appeals.find((view) => view.appeal.id === openId) ?? null;
  const shown = opened ?? sections[0]?.list[0] ?? null; // on a laptop something is always open beside the list
  const drafts = appeals.filter((view) => view.stage === 'draft' && !view.expired);
  const won = total(appeals.map((view) => view.won));

  async function downloadDrafts() {
    setZipFailed(false);
    try {
      const files = await Promise.all(drafts.map(({ appeal, claims, state }) => appealFile({ plan: appeal.plan, claims, pharmacy: { ...pharmacy, state }, day, prices, sample: madeUp })));
      await downloadAll(files, `appeals-${day}.zip`);
    } catch {
      setZipFailed(true);
    }
  }

  if (appeals.length === 0) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-8">
        <h1 className="text-3xl font-semibold tracking-tight">No appeals yet</h1>
        <p className="mt-2 text-lg text-soft">Choose claims and write their appeals, and they will appear here.</p>
        <Link href="/" className="btn btn-main mt-6 inline-flex items-center">Choose claims</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-14 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:grid-cols-[250px_minmax(0,1fr)]">
      <div className={opened ? 'hidden lg:block' : ''}>
        <h1 className="text-2xl leading-tight font-semibold tracking-tight">{won > 0 ? `${money(won)} won back` : 'Appeals'}</h1>
        {sections.map(({ title, list }) => (
          <section key={title} className="mt-8">
            <h2 className="pb-1 text-sm text-soft">{title}</h2>
            <ul className="-mx-3">
              {list.map((view) => (
                <li key={view.appeal.id}>
                  <Link href={`/appeals?open=${view.appeal.id}`} aria-current={view === shown || undefined} className="block rounded-md px-3 py-2 hover:bg-hover lg:aria-[current=true]:bg-hover">
                    <span className="flex justify-between gap-3">{view.name}<span className="font-semibold">{money(view.short)}</span></span>
                    <span className="text-sm"><StageStatus view={view} day={day} /></span>
                  </Link>
                </li>
              ))}
            </ul>
            {title === 'Ready to send' && drafts.length > 1 && <button type="button" onClick={downloadDrafts} className="link mt-2 py-1 text-soft">Download all {drafts.length}</button>}
            {title === 'Ready to send' && zipFailed && <p role="alert" className="mt-2 text-urgent">The files could not be made. Download each one on its own.</p>}
          </section>
        ))}
      </div>
      {shown && (
        <div className={opened ? '' : 'hidden lg:block'}>
          <button type="button" onClick={() => router.push('/appeals')} className="link mb-6 py-1 text-soft lg:hidden">All appeals</button>
          <AppealDetail key={shown.appeal.id} view={shown} />
        </div>
      )}
    </main>
  );
}

function StageStatus({ view, day }: { view: AppealView; day: string }) {
  if (view.expired) return <Status>Too late to send</Status>;
  if (view.stage === 'draft') {
    const left = view.sendBy === null ? null : daysBetween(day, view.sendBy);
    return left === null ? <Status>No known deadline</Status> : <Status urgent={left <= 1}>{daysLeftText(left)}</Status>;
  }
  if (view.stage === 'overdue') return <Status urgent>Was due {formatDay(view.answerDue!, 'MMM d')}</Status>;
  if (view.stage === 'waiting') return <Status>{view.answerDue ? `Due ${formatDay(view.answerDue, 'MMM d')}` : `Sent ${formatDay(view.appeal.sent!, 'MMM d')}`}</Status>;
  const canReview = view.owed.some((claim) => claim.status !== 'review') && !view.appeal.reviewAnswered && view.reviewBy !== null && view.reviewBy >= day;
  if (canReview) return <Status urgent={daysBetween(day, view.reviewBy!) <= 1}>Ask the state by {formatDay(view.reviewBy!, 'MMM d')}</Status>;
  if (view.owed.some((claim) => claim.status === 'review')) return <Status>With the state</Status>;
  return view.won > 0 ? <Status>Won {money(view.won)}</Status> : <Status urgent>Refused</Status>;
}
