'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { PdfPreview, SheetPreview } from '@/components/DocumentPreview';
import { StatusSticker } from '@/components/Sticker';
import { useStore } from '@/components/store';
import type { Answer } from '@/lib/types';
import type { AppealView, DeskClaim } from '@/lib/desk';
import { shortTotal } from '@/lib/desk';
import { formatDay, periodText } from '@/lib/dates';
import { appealFile, lateAnswerFile, reviewChecklist, reviewFile, type DocumentFile } from '@/lib/documents';
import { downloadFile } from '@/lib/download';
import { count, money } from '@/lib/money';
import { PLAN_RULES, TENNESSEE_RECORD } from '@/lib/plans';
import { STATE_LAWS, stateName } from '@/lib/state-laws';

type Kind = 'appeal' | 'late' | 'review';

/** One appeal from draft to answer: what to do now on one side, the real document on the other. */
export default function AppealDetail({ view }: { view: AppealView }) {
  const { appeal, claims, stage } = view;
  const { workspace: { pharmacy, day, madeUp }, discard, markSent, markAnswered, markReviewAsked, markReviewAnswered, reopen } = useStore();
  const router = useRouter();
  const law = STATE_LAWS[pharmacy.state];
  const rule = PLAN_RULES[appeal.plan];
  const record = pharmacy.state === 'TN' ? TENNESSEE_RECORD[appeal.plan] : undefined;

  // A draft leaves out claims whose window has closed since it was written
  const included = stage === 'draft' ? claims.filter((claim) => claim.status === 'draft') : claims;
  const dropped = claims.length - included.length;
  const lateWins = stage === 'overdue' && law?.lateAnswerWins !== undefined;
  const stillRefused = view.refused.filter((claim) => claim.status === 'refused');
  const withState = appeal.reviewAsked !== null && appeal.reviewAnswered === null;
  const canReview = stage === 'answered' && view.reviewBy !== null && appeal.reviewAnswered === null && (withState || view.reviewBy >= day);
  const kind: Kind = lateWins ? 'late' : canReview ? 'review' : 'appeal';

  return (
    <article>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 className="text-3xl font-extrabold">{appeal.plan}</h2>
        <p className="text-lg"><strong>{money(shortTotal(included))}</strong> short on {count(included.length, 'claim')}</p>
      </div>

      <div className="mt-5 border-t-8 border-bottle bg-label p-5">
        {view.expired ? (
          <Step title="Too late to send">
            <p>The last day for these claims has passed.</p>
            <button type="button" onClick={() => { discard(appeal.id); router.push('/appeals'); }} className="press mt-4 h-11 rounded-md bg-bottle px-5 font-bold text-white">Delete this draft</button>
          </Step>
        ) : stage === 'draft' ? (
          <Step title={view.sendBy ? `Send it by ${formatDay(view.sendBy)}` : 'Send it soon'}>
            {dropped > 0 && <p className="mb-3 font-semibold text-stop">{count(dropped, 'claim')} left out, because the last day has passed.</p>}
            <p>{rule.steps}</p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-soft">{{ fax: 'Fax', email: 'Email', portal: 'Portal' }[rule.channel]}</dt>
              <dd className="font-semibold wrap-anywhere">{rule.channel === 'portal' ? <a href={rule.sendTo} target="_blank" rel="noreferrer" className="text-go underline">{rule.sendTo.replace('https://', '')}</a> : <Contact text={rule.sendTo} />}</dd>
              {rule.alsoTakes.length > 0 && <><dt className="text-soft">Or</dt><dd className="wrap-anywhere">{rule.alsoTakes.join(', ')}</dd></>}
            </dl>
            <Invoices claims={included} />
            <div className="mt-5 flex flex-wrap gap-3">
              <DownloadButton view={view} claims={included} kind="appeal" />
              <button type="button" onClick={() => markSent(appeal.id)} className="press h-12 rounded-md border-2 border-bottle px-5 font-bold hover:bg-page">{madeUp ? 'Pretend it was sent' : 'I sent it'}</button>
              <button type="button" onClick={() => { discard(appeal.id); router.push('/appeals'); }} className="h-12 px-3 font-medium text-soft underline">Delete draft</button>
            </div>
          </Step>
        ) : stage === 'answered' ? (
          <Step title={view.won > 0 ? `Won ${money(view.won)}` : 'Refused'}>
            <p>Answered {formatDay(appeal.answered!)}, {view.refused.length === 0 ? 'every claim paid' : `${view.refused.length} of ${count(claims.length, 'claim')} refused`}.</p>
            {view.refused.length > 0 && (
              appeal.reviewAnswered ? (
                <p className="mt-3">The state let the {count(view.refused.length, 'refusal')} stand on {formatDay(appeal.reviewAnswered)}.</p>
              ) : appeal.reviewAsked ? (
                <div className="mt-3">
                  <p>You asked {law?.review?.who ?? 'the state'} to review the {count(view.refused.length, 'refused claim')} on {formatDay(appeal.reviewAsked)}. What did it decide?</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button type="button" onClick={() => markReviewAnswered(appeal.id, true)} className="press h-11 rounded-md bg-go px-5 font-bold text-white hover:bg-bottle">The plan must pay</button>
                    <button type="button" onClick={() => markReviewAnswered(appeal.id, false)} className="press h-11 rounded-md border-2 border-bottle px-5 font-bold hover:bg-page">The refusal stands</button>
                  </div>
                </div>
              ) : canReview && law?.review ? (
                <div className="mt-4 border-t border-line pt-4">
                  <h4 className="text-lg font-bold">A refusal is not the end</h4>
                  <p className="mt-1">
                    You can ask {law.review.who} to look at the {count(stillRefused.length, 'refused claim')} until <strong>{formatDay(view.reviewBy!)}</strong>.
                    {record && ` In ${record.year}, it sided with the pharmacy on ${record.overturned} of the ${record.reviewed} ${appeal.plan} decisions it reviewed.`}{' '}
                    <a href={law.review.url} target="_blank" rel="noreferrer" className="text-go underline">{law.review.citation}</a>
                  </p>
                  <p className="mt-3 font-semibold">You will need</p>
                  <ul className="list-disc pl-5">{reviewChecklist(pharmacy.state).map((item) => <li key={item}>{item}</li>)}</ul>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <DownloadButton view={view} claims={stillRefused} kind="review" />
                    <button type="button" onClick={() => markReviewAsked(appeal.id)} className="press h-12 rounded-md border-2 border-bottle px-5 font-bold hover:bg-page">{madeUp ? 'Pretend it was sent' : 'I sent it to the state'}</button>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-soft">{law?.review ? `The time to ask ${law.review.who} for a review ended ${formatDay(view.reviewBy!)}.` : `Whether ${stateName(pharmacy.state)} reviews refusals has not been checked.`}</p>
              )
            )}
            <button type="button" onClick={() => reopen(appeal.id, 'sent')} className="mt-4 text-sm font-medium text-soft underline">Change the answer</button>
          </Step>
        ) : (
          <Step title={stage === 'overdue' ? `${appeal.plan} is late` : view.answerDue ? `Answer due by ${formatDay(view.answerDue)}` : 'Waiting for an answer'}>
            <p>
              Sent {formatDay(appeal.sent!)}.{' '}
              {law?.answer ? `${law.name} gives the plan ${periodText(law.answer)} to answer.` : 'The app has no answer deadline for this state.'}
            </p>
            {lateWins && law?.lateAnswerWins && (
              <div className="mt-3">
                <p>
                  <strong>In {law.name}, a late answer counts as a win for the pharmacy.</strong> That holds if the plan had everything it needed, including the invoices.{' '}
                  <a href={law.lateAnswerWins.url} target="_blank" rel="noreferrer" className="text-go underline">{law.lateAnswerWins.citation}</a>
                </p>
                <div className="mt-4"><DownloadButton view={view} claims={claims} kind="late" /></div>
              </div>
            )}
            <AnswerForm claims={claims} onSave={(answers) => markAnswered(appeal.id, answers)} />
            <button type="button" onClick={() => reopen(appeal.id, 'draft')} className="mt-4 text-sm font-medium text-soft underline">It was not sent</button>
          </Step>
        )}
      </div>

      {!view.expired && (
        <section className="mt-8">
          <h3 className="mb-3 text-lg font-bold">{{ appeal: appeal.plan === 'OptumRx' ? 'The rows for its spreadsheet' : 'The letter', late: 'The letter to send now', review: 'The summary for the state' }[kind]}</h3>
          <Preview view={view} claims={kind === 'review' ? view.refused : included} kind={kind} />
        </section>
      )}

      {stage === 'answered' && (
        <section className="mt-8">
          <h3 className="mb-2 text-lg font-bold">Claims</h3>
          <ul className="divide-y divide-line border-y border-line">
            {claims.map((claim) => (
              <li key={claim.id} className="flex items-center justify-between gap-4 py-2.5">
                <span className="min-w-0"><span className="block truncate font-semibold">{claim.drug}</span><span className="text-sm text-soft">Rx {claim.rx}, {money(claim.short)} short</span></span>
                <StatusSticker claim={claim} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/** Lets an email address break at the @ on a narrow screen. */
function Contact({ text }: { text: string }) {
  const [name, host] = text.split('@');
  return host ? <>{name}<wbr />@{host}</> : text;
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return <section className="leading-relaxed"><h3 className="mb-2 text-2xl font-extrabold">{title}</h3>{children}</section>;
}

/** Plans refuse appeals that arrive without the purchase invoice, so the list says exactly which ones to find. */
function Invoices({ claims }: { claims: DeskClaim[] }) {
  const drugs = [...new Map(claims.map((claim) => [claim.ndc, claim])).values()];
  return (
    <details className="mt-4 border-y border-line py-2">
      <summary className="cursor-pointer font-semibold">Attach {count(drugs.length, 'invoice')}</summary>
      <ul className="mt-2 mb-1 space-y-1 text-[15px]">
        {drugs.map((claim) => <li key={claim.ndc}>{claim.drug} <span className="text-soft">NDC {claim.ndc}, {money(claim.cost / claim.quantity)} each</span></li>)}
      </ul>
    </details>
  );
}

function useDocument(view: AppealView, claims: DeskClaim[], kind: Kind): () => Promise<DocumentFile> {
  const { workspace: { pharmacy, day, madeUp }, prices } = useStore();
  const { appeal, answerDue } = view;
  // A sent letter keeps the date it was sent
  const packet = { plan: appeal.plan, claims, pharmacy, prices, sample: madeUp, day: kind === 'appeal' ? (appeal.sent ?? day) : kind === 'review' ? (appeal.reviewAsked ?? day) : day };
  return () => {
    if (kind === 'late') return lateAnswerFile(packet, appeal.sent!, answerDue!);
    return kind === 'review' ? reviewFile(packet, appeal.answered!) : appealFile(packet);
  };
}

function DownloadButton({ view, claims, kind }: { view: AppealView; claims: DeskClaim[]; kind: Kind }) {
  const make = useDocument(view, claims, kind);
  const [failed, setFailed] = useState(false);
  const label = kind === 'late' ? 'Download the late-answer letter' : kind === 'review' ? 'Download the summary' : view.appeal.plan === 'OptumRx' ? 'Download the spreadsheet' : 'Download the letter';
  return (
    <>
      <button type="button" onClick={() => { setFailed(false); make().then(downloadFile, () => setFailed(true)); }} className="press h-12 rounded-md bg-go px-5 font-bold text-white hover:bg-bottle">{label}</button>
      {failed && <p role="alert" className="w-full text-stop">The file could not be made. Try again, or untick claims with missing details.</p>}
    </>
  );
}

function Preview({ view, claims, kind }: { view: AppealView; claims: DeskClaim[]; kind: Kind }) {
  const { workspace: { pharmacy }, prices } = useStore();
  const make = useDocument(view, claims, kind);
  const isSheet = kind === 'appeal' && view.appeal.plan === 'OptumRx';
  const [file, setFile] = useState<DocumentFile | null>(null);
  const [failed, setFailed] = useState(false);
  // The file only changes with these, and building it again on every render would redraw the pages
  const version = [kind, view.appeal.id, view.appeal.sent, pharmacy.state, prices?.week, ...claims.map((c) => c.id)].join();

  useEffect(() => {
    if (isSheet) return;
    let current = true;
    make().then((made) => { if (current) setFile(made); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, isSheet]);

  if (isSheet) return <SheetPreview claims={claims} pharmacy={pharmacy} />;
  if (failed) return <p role="alert">The letter could not be made.</p>;
  return file ? <PdfPreview file={file} /> : <div className="min-h-96 border border-line bg-label" aria-busy="true" />;
}

/** One answer per claim. Starts with everything paid in full, so the user only changes what differs. */
function AnswerForm({ claims, onSave }: { claims: DeskClaim[]; onSave: (answers: Record<string, Answer>) => void }) {
  const [refused, setRefused] = useState<Record<string, boolean>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const amountOf = (claim: DeskClaim) => Number(amounts[claim.id] ?? claim.short.toFixed(2));
  const bad = claims.some((claim) => !refused[claim.id] && !(amountOf(claim) > 0));

  function save() {
    onSave(Object.fromEntries(claims.map((claim): [string, Answer] => [
      claim.id,
      refused[claim.id] ? { result: 'refused' } : { result: 'paid', amount: Math.round(amountOf(claim) * 100) / 100 },
    ])));
  }

  return (
    <details className="mt-5 border-y border-line py-3">
      <summary className="cursor-pointer text-lg font-bold">Record the answer</summary>
      <div className="mt-2 flex gap-4 text-sm">
        <button type="button" onClick={() => setRefused({})} className="font-medium text-go underline">All paid</button>
        <button type="button" onClick={() => setRefused(Object.fromEntries(claims.map((c) => [c.id, true])))} className="font-medium text-go underline">All refused</button>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {claims.map((claim) => (
          <li key={claim.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <span className="min-w-40 flex-1 leading-tight"><span className="font-semibold">{claim.drug}</span><span className="block text-sm text-soft">Rx {claim.rx}, {money(claim.short)} short</span></span>
            <select value={refused[claim.id] ? 'refused' : 'paid'} onChange={(event) => setRefused({ ...refused, [claim.id]: event.target.value === 'refused' })} aria-label={`Answer for ${claim.drug}, Rx ${claim.rx}`} className="h-10 rounded-md border border-line bg-white px-2">
              <option value="paid">Paid</option>
              <option value="refused">Refused</option>
            </select>
            <label className={`flex items-center gap-1 ${refused[claim.id] ? 'invisible' : ''}`}>
              $<input type="number" min="0.01" step="0.01" inputMode="decimal" value={amounts[claim.id] ?? claim.short.toFixed(2)} onChange={(event) => setAmounts({ ...amounts, [claim.id]: event.target.value })} aria-label={`Extra paid for ${claim.drug}, Rx ${claim.rx}`} className="h-10 w-24 rounded-md border border-line px-2 text-right" />
            </label>
          </li>
        ))}
      </ul>
      {bad && <p className="mt-2 text-stop">Enter an amount for each paid claim, or mark it refused.</p>}
      <button type="button" disabled={bad} onClick={save} className="press mt-3 h-11 rounded-md bg-bottle px-5 font-bold text-white disabled:opacity-40">Save the answer</button>
    </details>
  );
}
