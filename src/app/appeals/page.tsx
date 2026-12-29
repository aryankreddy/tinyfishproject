'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AppealDetail from '@/components/AppealDetail';
import Header from '@/components/Header';
import { Sticker, daysLeftText } from '@/components/Sticker';
import { useStore } from '@/components/store';
import type { AppealView } from '@/lib/desk';
import { daysBetween, formatDay } from '@/lib/dates';
import { appealFile } from '@/lib/documents';
import { downloadAll } from '@/lib/download';
import { count, money, total } from '@/lib/money';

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
      const files = await Promise.all(drafts.map(({ appeal, claims }) => appealFile({ plan: appeal.plan, claims, pharmacy, day, prices, sample: madeUp })));
      await downloadAll(files, `appeals-${day}.zip`);
    } catch {
      setZipFailed(true);
    }
  }

  if (appeals.length === 0) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
        <h1 className="wide text-3xl font-extrabold">No appeals yet</h1>
        <p className="mt-3 text-lg text-soft">Tick claims on the desk and choose <strong>Write the appeals</strong>. They will appear here.</p>
        <Link href="/" className="press mt-6 inline-block rounded-md bg-go px-5 py-3 font-bold text-white">Go to the desk</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-8 px-4 py-6 sm:px-8 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className={opened ? 'hidden lg:block' : ''}>
        <h1 className="wide text-3xl font-extrabold">Appeals</h1>
        {won > 0 && <p className="mt-1 text-soft">{money(won)} won so far{madeUp && ', on made-up answers'}.</p>}
        {drafts.length > 1 && (
          <button type="button" onClick={downloadDrafts} className="press mt-4 h-11 w-full rounded-md bg-go px-4 font-bold text-white hover:bg-bottle">
            Download all {drafts.length} drafts
          </button>
        )}
        {zipFailed && <p role="alert" className="mt-2 text-stop">The files could not be made. Open each draft and download it there.</p>}
        {sections.map(({ title, list }) => (
          <section key={title} className="mt-6">
            <h2 className="pb-1.5 text-lg font-bold">{title}</h2>
            <ul className="divide-y divide-line border-y border-line">
              {list.map((view) => (
                <li key={view.appeal.id}>
                  <Link href={`/appeals?open=${view.appeal.id}`} aria-current={view === shown || undefined} className="block px-3 py-3 hover:bg-label lg:aria-[current=true]:bg-label">
                    <span className="flex items-baseline justify-between gap-3">
                      <strong className="text-lg">{view.appeal.plan}</strong>
                      <span className="font-bold">{money(view.short)}</span>
                    </span>
                    <span className="mt-1 flex items-center justify-between gap-3 text-sm text-soft">
                      {count(view.claims.length, 'claim')}
                      <StageSticker view={view} day={day} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {shown && (
        <div className={opened ? '' : 'hidden lg:block'}>
          <button type="button" onClick={() => router.push('/appeals')} className="mb-4 font-semibold text-go underline lg:hidden">All appeals</button>
          <AppealDetail key={shown.appeal.id} view={shown} />
        </div>
      )}
    </main>
  );
}

function StageSticker({ view, day }: { view: AppealView; day: string }) {
  if (view.expired) return <Sticker tone="plain">Too late to send</Sticker>;
  if (view.stage === 'draft') {
    const left = view.sendBy === null ? null : daysBetween(day, view.sendBy);
    return left === null ? <Sticker tone="open">No known deadline</Sticker> : <Sticker tone={left <= 1 ? 'soon' : 'open'}>{daysLeftText(left)}</Sticker>;
  }
  if (view.stage === 'overdue') return <Sticker tone="soon">Was due {formatDay(view.answerDue!, 'MMM d')}</Sticker>;
  if (view.stage === 'waiting') return <Sticker tone="plain">{view.answerDue ? `Due ${formatDay(view.answerDue, 'MMM d')}` : `Sent ${formatDay(view.appeal.sent!, 'MMM d')}`}</Sticker>;
  const canReview = view.owed.some((claim) => claim.status !== 'review') && !view.appeal.reviewAnswered && view.reviewBy !== null && view.reviewBy >= day;
  if (canReview) return <Sticker tone="soon">{view.owed.length} short, act by {formatDay(view.reviewBy!, 'MMM d')}</Sticker>;
  if (view.owed.some((claim) => claim.status === 'review')) return <Sticker tone="good">With the state</Sticker>;
  return view.won > 0 ? <Sticker tone="good">Won {money(view.won)}</Sticker> : <Sticker tone="stop">Refused</Sticker>;
}
