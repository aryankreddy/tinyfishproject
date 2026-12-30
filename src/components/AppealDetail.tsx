'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { PdfPreview, SheetPreview } from '@/components/DocumentPreview';
import Picker from '@/components/Picker';
import { ClaimStatus } from '@/components/Status';
import { useStore } from '@/components/store';
import { REASONS, type Answer, type Day, type Plan, type Reason } from '@/lib/types';
import type { AppealView, DeskClaim } from '@/lib/desk';
import { sendable } from '@/lib/desk';
import { formatDay, periodText } from '@/lib/dates';
import { appealFile, lateAnswerFile, reviewChecklist, reviewFile, reviewRequests, type DocumentFile } from '@/lib/documents';
import { downloadFile } from '@/lib/download';
import { count, money, round } from '@/lib/money';
import { PLAN_RULES, TENNESSEE_RECORD } from '@/lib/plans';
import { STATE_LAWS, stateName } from '@/lib/state-laws';

type Kind = 'appeal' | 'late' | 'review';

/** One appeal from draft to answer: what to do now on one side, the real document on the other. */
export default function AppealDetail({ view }: { view: AppealView }) {
  const { appeal, claims, dropped, owed, stage } = view;
  const { workspace: { day, madeUp }, desk, discard, markSent, markAnswered, markReviewAsked, markReviewAnswered, undo } = useStore();
  const router = useRouter();
  const law = STATE_LAWS[view.state];
  const rule = PLAN_RULES[appeal.plan];
  const record = view.state === 'TN' ? TENNESSEE_RECORD[appeal.plan] : undefined;

  const lateWins = stage === 'overdue' && law?.lateAnswerWins !== undefined;
  const withState = appeal.reviewAsked !== null && appeal.reviewAnswered === null;
  const canReview = stage === 'answered' && view.reviewBy !== null && appeal.reviewAnswered === null && (withState || view.reviewBy >= day);
  const kind: Kind = lateWins ? 'late' : canReview ? 'review' : 'appeal';
  const forReview = owed.map((claim) => ({ ...claim, paid: round(claim.paid + claim.won) })); // what the plan has paid by now
  const requests = reviewRequests(forReview, appeal.answers).length;
  const inLetter = appeal.sentWith ? desk.filter((claim) => appeal.sentWith!.includes(claim.id)).sort((x, y) => y.short - x.short) : claims;
  const firstFill = claims.map((claim) => claim.filled).sort()[0] ?? day;
  const stay = () => router.replace(`/appeals?open=${appeal.id}`, { scroll: false }); // the list reorders, and must not switch to another appeal
  const drop = () => { discard(appeal.id); router.push('/appeals'); };

  return (
    <article className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 xl:grid-cols-[320px_minmax(0,1fr)]">
      <div className={stage === 'draft' ? 'xl:sticky xl:top-8' : ''}>
      <p className="text-soft">{view.name}, {money(view.short)} on {count(claims.length, 'claim')}</p>
      <div className="mt-1">
        {view.expired ? (
          <Step title="Too late to send">
            <div className="mt-4 flex flex-wrap items-end gap-3">
              {!madeUp && <DatedButton label="It was sent in time" min={firstFill} max={day} start={claims.map((claim) => claim.lastDay ?? day).sort().at(-1)!} allowed={(on) => sendable(appeal, desk, on).length > 0} refusal="That day was already too late." onPress={(on) => { stay(); markSent(appeal.id, on); }} />}
              <button type="button" onClick={drop} className="btn">Delete draft</button>
            </div>
          </Step>
        ) : stage === 'draft' ? (
          <Step title={view.sendBy ? `Send it by ${formatDay(view.sendBy)}` : 'Send it soon'}>
            {dropped > 0 && <p className="mb-3 text-urgent">{count(dropped, 'claim')} left out, because the last day has passed.</p>}
            <p>{rule.steps}</p>
            <SendTo rule={rule} />
            <Invoices claims={claims} />
            {law?.startsWith && (
              <div className="mt-4">
                <p>{law.name}&apos;s time limit for the plan only starts once it also has:</p>
                <ul className="list-disc pl-5">
                  <li>A completed appeal form for each claim, either the plan&apos;s approved one or <a href={law.startsWith.form.url} target="_blank" rel="noreferrer" className="link">{law.startsWith.form.label.replace(`${law.name}'s`, 'the state\'s')}</a></li>
                  <li>Your signed statement that the invoices show your cost after all discounts{appeal.plan !== 'OptumRx' && ', which is in the letter'}</li>
                </ul>
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-end gap-3">
              <DownloadButton view={view} claims={claims} kind="appeal" />
              <DatedButton label="Mark as sent" min={firstFill} max={day} start={day} allowed={(on) => sendable(appeal, desk, on).length > 0} refusal="None of these claims could be sent that day." onPress={(on) => { stay(); markSent(appeal.id, on); }} />
              <button type="button" onClick={drop} className="link h-9 text-soft">Delete</button>
            </div>
          </Step>
        ) : stage === 'answered' ? (
          <Step title={view.won > 0 ? `Won ${money(view.won)}` : 'Refused'}>
            {owed.length > 0 && <p>{owed.length} of {count(claims.length, 'claim')} refused or still paid below cost.</p>}
            {appeal.reviewAnswered && (
              <div className="mt-3">
                <p>{owed.length > 0 ? 'The state let the plan\'s answer stand' : 'The state made the plan pay'} on {formatDay(appeal.reviewAnswered)}.</p>
                <Undo onPress={() => { stay(); undo(appeal.id, 'reviewAnswered'); }}>Change the decision</Undo>
              </div>
            )}
            {owed.length > 0 && !appeal.reviewAnswered && (
              appeal.reviewAsked ? (
                <div className="mt-3">
                  <p>You asked {law?.review?.who ?? 'the state'} to review {count(owed.length, 'claim')} on {formatDay(appeal.reviewAsked)}. What did it decide?</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button type="button" onClick={() => { stay(); markReviewAnswered(appeal.id, true, day); }} className="btn">The plan must pay</button>
                    <button type="button" onClick={() => { stay(); markReviewAnswered(appeal.id, false, day); }} className="btn">The refusal stands</button>
                  </div>
                  <Undo onPress={() => { stay(); undo(appeal.id, 'reviewAsked'); }}>It was not sent to the state</Undo>
                </div>
              ) : canReview && law?.review ? (
                <div className="mt-3">
                  <p>
                    You can ask {law.review.who} to <a href={law.review.url} target="_blank" rel="noreferrer" className="link">review {owed.length === 1 ? 'it' : 'them'}</a> until <strong className="font-medium">{formatDay(view.reviewBy!)}</strong>.
                    {record && <> In {record.year}, it <a href={record.url} target="_blank" rel="noreferrer" className="link">sided with the pharmacy</a> on {record.overturned} of the {record.reviewed} {appeal.plan} refusals it reviewed.</>}
                  </p>
                  {requests > 1 && <p className="mt-3">The file has {requests} requests, one for each drug and reason. Send them separately.</p>}
                  <p className="mt-3">Send {requests > 1 ? 'each' : 'it'} with:</p>
                  <ul className="list-disc pl-5 text-soft">{reviewChecklist(view.state).map((item) => <li key={item}>{item}</li>)}</ul>
                  {law.review.form && <p className="mt-1"><a href={law.review.form.url} target="_blank" rel="noreferrer" className="link">{law.review.form.label}</a></p>}
                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <DownloadButton view={view} claims={forReview} kind="review" />
                    <DatedButton label="Mark as sent" min={appeal.answered!} max={day} start={day} onPress={(on) => { stay(); markReviewAsked(appeal.id, on); }} />
                  </div>
                </div>
              ) : law?.review ? (
                <div className="mt-3">
                  <p className="text-soft">The time to ask {law.review.who} to review it ended {formatDay(view.reviewBy!)}.</p>
                  {!madeUp && <div className="mt-3"><DatedButton label="It was sent in time" min={appeal.answered!} max={view.reviewBy!} start={view.reviewBy!} onPress={(on) => { stay(); markReviewAsked(appeal.id, on); }} /></div>}
                </div>
              ) : (
                <p className="mt-3 text-soft">{view.medicare ? 'State reviews may not cover Medicare plans.' : `Whether ${stateName(view.state)} reviews refusals has not been checked.`}</p>
              )
            )}
            {!appeal.reviewAsked && <AnswerForm key={JSON.stringify(appeal.answers)} title="Change the answer" claims={claims} saved={appeal.answers} min={appeal.sent!} max={day} start={appeal.answered!} onSave={(answers, on) => { stay(); markAnswered(appeal.id, answers, on); }} />}
          </Step>
        ) : (
          <Step title={stage === 'overdue' ? `${appeal.plan} is late` : view.answerDue ? `Answer due by ${formatDay(view.answerDue)}` : 'Waiting for an answer'}>
            <p>
              Sent {formatDay(appeal.sent!)}.{' '}
              {law?.answer ? `${law.name} gives the plan ${periodText(law.answer)} to answer.` : 'No answer deadline is known.'}
            </p>
            {lateWins && law?.lateAnswerWins && (
              <div className="mt-3">
                <p>
                  In {law.name}, <a href={law.lateAnswerWins.url} target="_blank" rel="noreferrer" className="link">a late answer counts as a win</a>, if the plan had the appeal form, the invoices and your signed statement, and asked for nothing more.
                </p>
                <SendTo rule={rule} />
                <div className="mt-4"><DownloadButton view={view} claims={claims} kind="late" /></div>
              </div>
            )}
            <AnswerForm title="Record the answer" claims={claims} saved={{}} min={appeal.sent!} max={day} start={day} onSave={(answers, on) => { stay(); markAnswered(appeal.id, answers, on); }} />
            {!appeal.sentWith && <Undo onPress={() => { stay(); undo(appeal.id, 'sent'); }}>It was not sent</Undo>}
          </Step>
        )}
      </div>

      {stage === 'answered' && (
        <ul className="mt-8 divide-y divide-line border-y border-line" aria-label="Claims">
          {claims.map((claim) => (
            <li key={claim.id} className="flex items-center justify-between gap-4 py-2.5">
              <span className="min-w-0"><span className="block truncate">{claim.drug}</span><span className="text-sm text-soft">Rx {claim.rx}, {money(claim.short)} short</span></span>
              <ClaimStatus claim={claim} />
            </li>
          ))}
        </ul>
      )}
      </div>

      {!view.expired && (
        <section className="rounded-xl bg-hover p-3 sm:p-6" aria-label={{ appeal: appeal.plan === 'OptumRx' ? 'Spreadsheet rows' : 'Letter', late: 'Late-answer letter', review: 'Request to the state' }[kind]}>
          <Preview view={view} claims={kind === 'review' ? forReview : kind === 'late' ? claims : inLetter} kind={kind} />
        </section>
      )}
    </article>
  );
}

function SendTo({ rule }: { rule: (typeof PLAN_RULES)[Plan] }) {
  return (
    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      <dt className="text-soft">{{ fax: 'Fax', email: 'Email', portal: 'Portal' }[rule.channel]}</dt>
      <dd className="wrap-anywhere">{rule.channel === 'portal' ? <a href={rule.sendTo} target="_blank" rel="noreferrer" className="link">{rule.sendTo.replace('https://', '')}</a> : <Contact text={rule.sendTo} />}</dd>
      {rule.alsoTakes.length > 0 && <><dt className="text-soft">Or</dt><dd className="wrap-anywhere">{rule.alsoTakes.map((text) => <span key={text} className="block"><Contact text={text} /></span>)}</dd></>}
    </dl>
  );
}

/** Lets an email address break at the @ on a narrow screen. */
function Contact({ text }: { text: string }) {
  const [name, host] = text.split('@');
  return host ? <>{name}<wbr />@{host}</> : text;
}

function Undo({ onPress, children }: { onPress: () => void; children: ReactNode }) {
  return <button type="button" onClick={onPress} className="link mt-2 block py-2 text-soft">{children}</button>;
}

interface Dated {
  min: Day;
  max: Day;
  start: Day;
}

function DateField({ label, value, min, max, onChange }: Omit<Dated, 'start'> & { label: string; value: Day; onChange: (day: Day) => void }) {
  return (
    <label className="text-sm text-soft">{label}
      <input type="date" required value={value} min={min} max={max} onChange={(event) => onChange(event.target.value)} className="mt-1 block h-9 rounded-lg border border-line bg-white px-3 text-base text-ink" />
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
      <button type="button" disabled={!inRange || !allowed(on)} onClick={() => onPress(on)} className="btn">{label}</button>
      {on && (!inRange ? <p className="w-full text-urgent">Pick a day from {formatDay(min)} to {formatDay(max)}.</p> : !allowed(on) && refusal && <p className="w-full text-urgent">{refusal}</p>)}
    </div>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return <section className="leading-relaxed"><h2 className="mb-3 text-2xl leading-tight font-medium tracking-tight">{title}</h2>{children}</section>;
}

/** Plans refuse appeals that arrive without the purchase invoice, so the list says exactly which ones to find. */
function Invoices({ claims }: { claims: DeskClaim[] }) {
  const drugs = [...new Map(claims.map((claim) => [claim.ndc, claim])).values()];
  return (
    <details className="mt-4">
      <summary className="cursor-pointer">Attach {count(drugs.length, 'invoice')}</summary>
      <ul className="mt-2 space-y-1 pl-5 text-soft">
        {drugs.map((claim) => <li key={claim.ndc}>{claim.drug}, NDC {claim.ndc}, {money(claim.cost / claim.quantity)} each</li>)}
      </ul>
    </details>
  );
}

function useDocument(view: AppealView, claims: DeskClaim[], kind: Kind): () => Promise<DocumentFile> {
  const { workspace: { pharmacy, day, madeUp }, prices } = useStore();
  const { appeal, answerDue } = view;
  // A sent letter keeps the date it was sent
  const packet = { plan: appeal.plan, claims, pharmacy: { ...pharmacy, state: view.state }, prices, sample: madeUp, day: kind === 'appeal' ? (appeal.sent ?? day) : kind === 'review' ? (appeal.reviewAsked ?? day) : day };
  return () => {
    if (kind === 'late') return lateAnswerFile(packet, appeal.sent!, answerDue!);
    return kind === 'review' ? reviewFile(packet, appeal.answered!, appeal.answers) : appealFile(packet);
  };
}

function DownloadButton({ view, claims, kind }: { view: AppealView; claims: DeskClaim[]; kind: Kind }) {
  const make = useDocument(view, claims, kind);
  const [failed, setFailed] = useState(false);
  const label = kind === 'late' ? 'Download the late-answer letter' : kind === 'review' ? 'Download for the state' : view.appeal.plan === 'OptumRx' ? 'Download the spreadsheet' : 'Download the letter';
  return (
    <>
      <button type="button" onClick={() => { setFailed(false); make().then(downloadFile, () => setFailed(true)); }} className="btn btn-main">{label}</button>
      {failed && <p role="alert" className="w-full text-urgent">The file could not be made. Try again, or untick claims with missing details.</p>}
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
  const version = [kind, view.appeal.id, view.appeal.sent, view.state, prices?.week, view.appeal.answered, ...claims.map((c) => `${c.id}/${c.paid}/${view.appeal.answers[c.id]?.reason}`)].join();

  useEffect(() => {
    if (isSheet) return;
    let current = true;
    make().then((made) => { if (current) setFile(made); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, isSheet]);

  if (isSheet) return <SheetPreview claims={claims} pharmacy={{ ...pharmacy, state: view.state }} sample={madeUp} />;
  if (failed) return <p role="alert">The letter could not be made.</p>;
  return file ? <PdfPreview file={file} /> : <div className="aspect-[8.5/11] bg-white" aria-busy="true" />;
}

type Result = 'paid' | 'refused' | 'waiting';
const RESULTS = [{ options: [{ value: 'paid', label: 'Paid' }, { value: 'refused', label: 'Refused' }, { value: 'waiting', label: 'No answer yet' }] }];

interface AnswerFormProps extends Dated {
  title: string;
  claims: DeskClaim[];
  saved: Record<string, Answer>;
  onSave: (answers: Record<string, Answer>, on: Day) => void;
}

const WHY = [{ options: [{ value: '', label: 'Reason not given' }, { value: 'cheaper', label: 'Cheaper elsewhere' }, { value: 'invoice', label: 'Invoice problem' }, { value: 'late', label: 'Sent too late' }] }];

/** One answer per claim. A new one starts as paid in full, so the user only changes what differs. */
function AnswerForm({ title, claims, saved, min, max, start, onSave }: AnswerFormProps) {
  const { workspace: { madeUp } } = useStore();
  const [results, setResults] = useState<Record<string, Result>>(() => Object.fromEntries(Object.entries(saved).map(([id, answer]) => [id, answer.result])));
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(saved).flatMap(([id, answer]) => (answer.result === 'paid' ? [[id, answer.amount.toFixed(2)]] : []))));
  const [reasons, setReasons] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(saved).map(([id, answer]) => [id, answer.reason ?? ''])));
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
      const reason = reasons[claim.id];
      if (result === 'refused') return [[claim.id, { result, ...(reason && reason in REASONS && { reason: reason as Reason }) }]];
      return [[claim.id, { result, amount: round(amountOf(claim)) }]];
    })), on);
  }

  return (
    <details className="mt-6">
      <summary className="cursor-pointer">{title}</summary>
      {!madeUp && <div className="mt-3"><DateField label="Date on the plan's answer" value={on} min={min} max={max} onChange={setOn} /></div>}
      <div className="mt-2 flex gap-4 text-sm">
        <button type="button" onClick={() => setAll('paid')} className="link py-2 text-soft">All paid</button>
        <button type="button" onClick={() => setAll('refused')} className="link py-2 text-soft">All refused</button>
      </div>
      <ul className="mt-1 divide-y divide-line">
        {claims.map((claim) => (
          <li key={claim.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <span className="w-full leading-tight"><span>{claim.drug}</span><span className="block text-sm text-soft">Rx {claim.rx}, {money(claim.short)} short</span></span>
            <Picker label={`Answer for ${claim.drug}, Rx ${claim.rx}`} value={resultOf(claim)} groups={RESULTS} onChange={(result) => setResults({ ...results, [claim.id]: result as Result })} className="w-36" />
            {resultOf(claim) === 'paid' && (
              <label className="flex items-center gap-1">
                $<input type="number" min="0.01" max={claim.short} step="0.01" inputMode="decimal" value={amounts[claim.id] ?? claim.short.toFixed(2)} onChange={(event) => setAmounts({ ...amounts, [claim.id]: event.target.value })} aria-label={`Extra paid for ${claim.drug}, Rx ${claim.rx}`} className="h-9 w-24 rounded-lg border border-line px-2 text-right" />
              </label>
            )}
            {resultOf(claim) === 'refused' && <Picker label={`Why it refused ${claim.drug}, Rx ${claim.rx}`} value={reasons[claim.id] ?? ''} groups={WHY} onChange={(reason) => setReasons({ ...reasons, [claim.id]: reason })} className="w-44" />}
          </li>
        ))}
      </ul>
      {badAmount && <p role="alert" className="mt-2 text-urgent">Enter $0.01 to {money(badAmount.short)} for {badAmount.drug}, Rx {badAmount.rx}. If nothing was paid, choose Refused.</p>}
      {badDay && <p role="alert" className="mt-2 text-urgent">Pick a day from {formatDay(min)} to {formatDay(max)}.</p>}
      {waiting > 0 && waiting < claims.length && <p className="mt-2 text-soft">{count(waiting, 'claim')} with no answer yet will move to a separate appeal.</p>}
      <button type="button" disabled={badAmount !== undefined || badDay || waiting === claims.length} onClick={save} className="btn btn-main mt-3">Save</button>
    </details>
  );
}
