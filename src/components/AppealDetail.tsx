'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { PdfPreview, SheetPreview } from '@/components/DocumentPreview';
import { StatusSticker } from '@/components/Sticker';
import { useStore } from '@/components/store';
import type { Answer, Day } from '@/lib/types';
import type { AppealView, DeskClaim } from '@/lib/desk';
import { sendable } from '@/lib/desk';
import { formatDay, periodText } from '@/lib/dates';
import { appealFile, lateAnswerFile, reviewChecklist, reviewFile, type DocumentFile } from '@/lib/documents';
import { downloadFile } from '@/lib/download';
import { count, money, round } from '@/lib/money';
import { PLAN_RULES, TENNESSEE_RECORD } from '@/lib/plans';
import { STATE_LAWS, stateName } from '@/lib/state-laws';

type Kind = 'appeal' | 'late' | 'review';

/** One appeal from draft to answer: what to do now on one side, the real document on the other. */
export default function AppealDetail({ view }: { view: AppealView }) {
  const { appeal, claims, dropped, owed, stage } = view;
  const { workspace: { pharmacy, day, madeUp }, desk, discard, markSent, markAnswered, markReviewAsked, markReviewAnswered, undo } = useStore();
  const router = useRouter();
  const law = STATE_LAWS[pharmacy.state];
  const rule = PLAN_RULES[appeal.plan];
  const record = pharmacy.state === 'TN' ? TENNESSEE_RECORD[appeal.plan] : undefined;

  const lateWins = stage === 'overdue' && law?.lateAnswerWins !== undefined;
  const withState = appeal.reviewAsked !== null && appeal.reviewAnswered === null;
  const canReview = stage === 'answered' && view.reviewBy !== null && appeal.reviewAnswered === null && (withState || view.reviewBy >= day);
  const kind: Kind = lateWins ? 'late' : canReview ? 'review' : 'appeal';
  const forReview = owed.map((claim) => ({ ...claim, paid: round(claim.paid + claim.won) })); // what the plan has paid by now
  const inLetter = appeal.sentWith ? desk.filter((claim) => appeal.sentWith!.includes(claim.id)).sort((x, y) => y.short - x.short) : claims;
  const firstFill = claims.map((claim) => claim.filled).sort()[0] ?? day;
  const drop = () => { discard(appeal.id); router.push('/appeals'); };

  return (
    <article>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 className="text-3xl font-extrabold">{appeal.plan}</h2>
        <p className="text-lg"><strong>{money(view.short)}</strong> short on {count(claims.length, 'claim')}</p>
      </div>

      <div className="mt-5 border-t-8 border-bottle bg-label p-5">
        {view.expired ? (
          <Step title="Too late to send">
            <p>The last day for these claims has passed.</p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              {!madeUp && <DatedButton label="It was sent in time" min={firstFill} max={day} start={claims.map((claim) => claim.lastDay ?? day).sort().at(-1)!} allowed={(on) => sendable(appeal, desk, on).length > 0} refusal="That day was already too late." onPress={(on) => markSent(appeal.id, on)} />}
              <button type="button" onClick={drop} className="press h-12 rounded-md bg-bottle px-5 font-bold text-white">Delete this draft</button>
            </div>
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
            <Invoices claims={claims} />
            {law?.startsWith && (
              <div className="mt-4">
                <p>{law.name}&apos;s time limit for the plan only starts once it also has:</p>
                <ul className="list-disc pl-5">
                  <li>A completed appeal form for each claim, either the plan&apos;s approved one or <a href={law.startsWith.form.url} target="_blank" rel="noreferrer" className="text-go underline">{law.startsWith.form.label.replace(`${law.name}'s`, 'the state\'s')}</a></li>
                  <li>Your signed statement that the invoices show your cost after all discounts{appeal.plan !== 'OptumRx' && ', which is in the letter'}</li>
                </ul>
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-end gap-3">
              <DownloadButton view={view} claims={claims} kind="appeal" />
              <DatedButton label={madeUp ? 'Pretend it was sent' : 'I sent it'} min={firstFill} max={day} start={day} allowed={(on) => sendable(appeal, desk, on).length > 0} refusal="None of these claims could be sent that day." onPress={(on) => markSent(appeal.id, on)} />
              <button type="button" onClick={drop} className="h-12 px-3 font-medium text-soft underline">Delete draft</button>
            </div>
          </Step>
        ) : stage === 'answered' ? (
          <Step title={view.won > 0 ? `Won ${money(view.won)}` : 'Refused'}>
            <p>Answered {formatDay(appeal.answered!)}, {owed.length === 0 ? 'every claim paid in full' : `${owed.length} of ${count(claims.length, 'claim')} refused or still paid below cost`}.</p>
            {owed.length > 0 && (
              appeal.reviewAnswered ? (
                <p className="mt-3">
                  The state let the plan&apos;s answer stand on {formatDay(appeal.reviewAnswered)}.{' '}
                  <Undo onPress={() => undo(appeal.id, 'reviewAnswered')}>Change the decision</Undo>
                </p>
              ) : appeal.reviewAsked ? (
                <div className="mt-3">
                  <p>You asked {law?.review?.who ?? 'the state'} to review {count(owed.length, 'claim')} on {formatDay(appeal.reviewAsked)}. What did it decide?</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button type="button" onClick={() => markReviewAnswered(appeal.id, true, day)} className="press h-11 rounded-md bg-go px-5 font-bold text-white hover:bg-bottle">The plan must pay</button>
                    <button type="button" onClick={() => markReviewAnswered(appeal.id, false, day)} className="press h-11 rounded-md border-2 border-bottle px-5 font-bold hover:bg-page">The answer stands</button>
                  </div>
                  <Undo onPress={() => undo(appeal.id, 'reviewAsked')}>It was not sent to the state</Undo>
                </div>
              ) : canReview && law?.review ? (
                <div className="mt-4 border-t border-line pt-4">
                  <h4 className="text-lg font-bold">This is not the end</h4>
                  <p className="mt-1">
                    You can ask {law.review.who} to look at {owed.length === 1 ? 'this claim' : `these ${owed.length} claims`} until <strong>{formatDay(view.reviewBy!)}</strong>.
                    {record && ` In ${record.year}, it sided with the pharmacy on ${record.overturned} of the ${record.reviewed} ${appeal.plan} decisions it reviewed.`}{' '}
                    <a href={law.review.url} target="_blank" rel="noreferrer" className="text-go underline">{law.review.citation}</a>
                  </p>
                  <p className="mt-3 font-semibold">You will need</p>
                  <ul className="list-disc pl-5">{reviewChecklist(pharmacy.state).map((item) => <li key={item}>{item}</li>)}</ul>
                  {law.review.form && <p className="mt-1"><a href={law.review.form.url} target="_blank" rel="noreferrer" className="text-go underline">{law.review.form.label}</a></p>}
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <DownloadButton view={view} claims={forReview} kind="review" />
                    <DatedButton label={madeUp ? 'Pretend it was sent' : 'I sent it to the state'} min={appeal.answered!} max={day} start={day} onPress={(on) => markReviewAsked(appeal.id, on)} />
                  </div>
                </div>
              ) : law?.review ? (
                <div className="mt-3">
                  <p className="text-soft">The time to ask {law.review.who} for a review ended {formatDay(view.reviewBy!)}.</p>
                  {!madeUp && <div className="mt-3"><DatedButton label="It was sent in time" min={appeal.answered!} max={view.reviewBy!} start={view.reviewBy!} onPress={(on) => markReviewAsked(appeal.id, on)} /></div>}
                </div>
              ) : (
                <p className="mt-3 text-soft">Whether {stateName(pharmacy.state)} reviews refusals has not been checked.</p>
              )
            )}
            {!withState && <AnswerForm key={JSON.stringify(appeal.answers)} title="Change the answer" claims={claims} saved={appeal.answers} min={appeal.sent!} max={day} start={appeal.answered!} onSave={(answers, on) => markAnswered(appeal.id, answers, on)} />}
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
                  <strong>In {law.name}, a late answer counts as a win for the pharmacy.</strong> That holds only if the plan had a completed appeal form, the invoices and your signed statement, and did not ask for anything missing.{' '}
                  <a href={law.lateAnswerWins.url} target="_blank" rel="noreferrer" className="text-go underline">{law.lateAnswerWins.citation}</a>
                </p>
                <div className="mt-4"><DownloadButton view={view} claims={claims} kind="late" /></div>
              </div>
            )}
            <AnswerForm title="Record the answer" claims={claims} saved={{}} min={appeal.sent!} max={day} start={day} onSave={(answers, on) => markAnswered(appeal.id, answers, on)} />
            {!appeal.sentWith && <Undo onPress={() => undo(appeal.id, 'sent')}>It was not sent</Undo>}
          </Step>
        )}
      </div>

      {!view.expired && (
        <section className="mt-8">
          <h3 className="mb-3 text-lg font-bold">{{ appeal: appeal.plan === 'OptumRx' ? 'The rows for its spreadsheet' : stage === 'draft' ? 'The letter' : 'The letter that was sent', late: 'The letter to send now', review: 'The summary for the state' }[kind]}</h3>
          <Preview view={view} claims={kind === 'review' ? forReview : kind === 'late' ? claims : inLetter} kind={kind} />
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

function Undo({ onPress, children }: { onPress: () => void; children: ReactNode }) {
  return <button type="button" onClick={onPress} className="mt-2 block py-2 text-sm font-medium text-soft underline">{children}</button>;
}

interface Dated {
  min: Day;
  max: Day;
  start: Day;
}

function DateField({ label, value, min, max, onChange }: Omit<Dated, 'start'> & { label: string; value: Day; onChange: (day: Day) => void }) {
  return (
    <label className="text-sm text-soft">{label}
      <input type="date" required value={value} min={min} max={max} onChange={(event) => onChange(event.target.value)} className="mt-1 block h-12 rounded-md border border-line bg-white px-3 text-base text-ink" />
    </label>
  );
}

/** A button for something that happened, with the day it happened. Made-up appeals always happen on the day being shown. */
function DatedButton({ label, min, max, start, allowed = () => true, refusal, onPress }: Dated & { label: string; allowed?: (on: Day) => boolean; refusal?: string; onPress: (on: Day) => void }) {
  const { workspace: { madeUp } } = useStore();
  const [picked, setPicked] = useState<Day | null>(null);
  const on = picked ?? start;
  const inRange = on >= min && on <= max;
  return (
    <div className="flex flex-wrap items-end gap-2">
      {!madeUp && <DateField label="Sent on" value={on} min={min} max={max} onChange={setPicked} />}
      <button type="button" disabled={!inRange || !allowed(on)} onClick={() => onPress(on)} className="press h-12 rounded-md border-2 border-bottle px-5 font-bold hover:bg-page disabled:opacity-40">{label}</button>
      {on && (!inRange ? <p className="w-full text-stop">Pick a day from {formatDay(min)} to {formatDay(max)}.</p> : !allowed(on) && refusal && <p className="w-full text-stop">{refusal}</p>)}
    </div>
  );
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
  const { workspace: { pharmacy, madeUp }, prices } = useStore();
  const make = useDocument(view, claims, kind);
  const isSheet = kind === 'appeal' && view.appeal.plan === 'OptumRx';
  const [file, setFile] = useState<DocumentFile | null>(null);
  const [failed, setFailed] = useState(false);
  // The file only changes with these, and building it again on every render would redraw the pages
  const version = [kind, view.appeal.id, view.appeal.sent, pharmacy.state, prices?.week, view.appeal.answered, ...claims.map((c) => `${c.id}/${c.paid}`)].join();

  useEffect(() => {
    if (isSheet) return;
    let current = true;
    make().then((made) => { if (current) setFile(made); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, isSheet]);

  if (isSheet) return <SheetPreview claims={claims} pharmacy={pharmacy} sample={madeUp} />;
  if (failed) return <p role="alert">The letter could not be made.</p>;
  return file ? <PdfPreview file={file} /> : <div className="min-h-96 border border-line bg-label" aria-busy="true" />;
}

type Result = 'paid' | 'refused' | 'waiting';

interface AnswerFormProps extends Dated {
  title: string;
  claims: DeskClaim[];
  saved: Record<string, Answer>;
  onSave: (answers: Record<string, Answer>, on: Day) => void;
}

/** One answer per claim. A new one starts as paid in full, so the user only changes what differs. */
function AnswerForm({ title, claims, saved, min, max, start, onSave }: AnswerFormProps) {
  const { workspace: { madeUp } } = useStore();
  const [results, setResults] = useState<Record<string, Result>>(() => Object.fromEntries(Object.entries(saved).map(([id, answer]) => [id, answer.result])));
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(saved).flatMap(([id, answer]) => (answer.result === 'paid' ? [[id, answer.amount.toFixed(2)]] : []))));
  const [on, setOn] = useState(start);
  const resultOf = (claim: DeskClaim) => results[claim.id] ?? 'paid';
  const amountOf = (claim: DeskClaim) => Number(amounts[claim.id] ?? claim.short.toFixed(2));
  const badAmount = claims.find((claim) => resultOf(claim) === 'paid' && !(amountOf(claim) > 0 && amountOf(claim) <= claim.short));
  const badDay = !(on >= min && on <= max);
  const waiting = claims.filter((claim) => resultOf(claim) === 'waiting').length;
  const setAll = (result: Result) => setResults(Object.fromEntries(claims.map((claim) => [claim.id, result])));

  function save() {
    onSave(Object.fromEntries(claims.flatMap((claim): [string, Answer][] => {
      const result = resultOf(claim);
      if (result === 'waiting') return [];
      if (result === 'refused') return [[claim.id, { result }]];
      const before = saved[claim.id];
      const amount = round(amountOf(claim));
      return [[claim.id, before?.result === 'paid' && before.amount === amount ? before : { result, amount }]];
    })), on);
  }

  return (
    <details className="mt-5 border-y border-line py-3">
      <summary className="cursor-pointer text-lg font-bold">{title}</summary>
      {!madeUp && <div className="mt-3"><DateField label="Answered on" value={on} min={min} max={max} onChange={setOn} /></div>}
      <div className="mt-2 flex gap-4 text-sm">
        <button type="button" onClick={() => setAll('paid')} className="py-2 font-medium text-go underline">All paid</button>
        <button type="button" onClick={() => setAll('refused')} className="py-2 font-medium text-go underline">All refused</button>
      </div>
      <ul className="mt-1 divide-y divide-line">
        {claims.map((claim) => (
          <li key={claim.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <span className="min-w-40 flex-1 leading-tight"><span className="font-semibold">{claim.drug}</span><span className="block text-sm text-soft">Rx {claim.rx}, {money(claim.short)} short</span></span>
            <select value={resultOf(claim)} onChange={(event) => setResults({ ...results, [claim.id]: event.target.value as Result })} aria-label={`Answer for ${claim.drug}, Rx ${claim.rx}`} className="h-10 rounded-md border border-line bg-white px-2">
              <option value="paid">Paid</option>
              <option value="refused">Refused</option>
              <option value="waiting">Not answered yet</option>
            </select>
            <label className={`flex items-center gap-1 ${resultOf(claim) === 'paid' ? '' : 'invisible'}`}>
              $<input type="number" min="0.01" max={claim.short} step="0.01" inputMode="decimal" value={amounts[claim.id] ?? claim.short.toFixed(2)} onChange={(event) => setAmounts({ ...amounts, [claim.id]: event.target.value })} aria-label={`Extra paid for ${claim.drug}, Rx ${claim.rx}`} className="h-10 w-24 rounded-md border border-line px-2 text-right" />
            </label>
          </li>
        ))}
      </ul>
      {badAmount && <p role="alert" className="mt-2 text-stop">Enter $0.01 to {money(badAmount.short)} for {badAmount.drug}, Rx {badAmount.rx}. If nothing was paid, choose Refused.</p>}
      {badDay && <p role="alert" className="mt-2 text-stop">Pick a day from {formatDay(min)} to {formatDay(max)}.</p>}
      {waiting > 0 && waiting < claims.length && <p className="mt-2 text-soft">The {count(waiting, 'claim')} not answered yet will move to a separate appeal, still waiting.</p>}
      <button type="button" disabled={badAmount !== undefined || badDay || waiting === claims.length} onClick={save} className="press mt-3 h-11 rounded-md bg-bottle px-5 font-bold text-white disabled:opacity-40">Save the answer</button>
    </details>
  );
}
