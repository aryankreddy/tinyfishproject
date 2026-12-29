'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PdfPreview } from '@/components/DocumentPreview';
import { useStore } from '@/components/store';
import { workOrder } from '@/lib/desk';
import { daysBetween, formatDay } from '@/lib/dates';
import { appealFile, type DocumentFile } from '@/lib/documents';
import { money } from '@/lib/money';
import { PLAN_RULES, TENNESSEE_RECORD } from '@/lib/plans';
import { STATE_LAWS } from '@/lib/state-laws';

/** The whole idea in four steps, told with one claim from the desk. */
export default function Walkthrough() {
  const { desk, prices, workspace: { day, pharmacy, madeUp } } = useStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<DocumentFile | null>(null);

  // A claim whose plan takes a plain letter, with days to spare, tells the story best
  const open = workOrder(desk).filter((c) => c.lastDay && c.plan !== 'OptumRx').sort((a, b) => b.short - a.short);
  const claim = open.find((c) => PLAN_RULES[c.plan].channel !== 'fax' && c.evidence === 'strong' && c.daysLeft! > 1) ?? open[0];
  const claimId = claim?.id;

  useEffect(() => {
    if (!claim || step !== 2) return;
    let current = true;
    appealFile({ plan: claim.plan, claims: [claim], pharmacy, day, prices, sample: madeUp }).then((made) => { if (current) setFile(made); }, () => undefined);
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claimId, step]);

  if (!claim) return null;
  const law = STATE_LAWS[pharmacy.state];
  const record = pharmacy.state === 'TN' ? TENNESSEE_RECORD[claim.plan] : undefined;
  const whole = daysBetween(claim.filled, claim.lastDay!);
  const gone = daysBetween(claim.filled, day);

  const steps: { title: string; body: ReactNode }[] = [
    {
      title: `The pharmacy lost ${money(claim.short)} on one prescription.`,
      body: (
        <>
          <p>It bought {claim.drug} for {money(claim.cost)}. The patient&apos;s drug plan paid it back only {money(claim.paid)}.</p>
          <div className="mt-6 space-y-3" aria-hidden>
            <Amount label="Drug cost" amount={claim.cost} of={claim.cost} color="bg-bottle text-white" />
            <Amount label="Plan paid" amount={claim.paid} of={claim.cost} color="bg-soon text-ink" />
          </div>
        </>
      ),
    },
    {
      title: `It has until ${formatDay(claim.lastDay!)} to object.`,
      body: (
        <>
          <p>After that day the money is gone, even if the plan was wrong. The deadline changes with the state.</p>
          <div className="mt-8" aria-hidden>
            <div className="relative h-4 bg-open"><div className="h-full bg-line" style={{ width: `${(gone / whole) * 100}%` }} /></div>
            <div className="mt-2 flex justify-between text-sm font-semibold"><span>Filled {formatDay(claim.filled, 'MMM d')}</span><span>{claim.daysLeft === 1 ? '1 day' : `${claim.daysLeft} days`} left</span></div>
          </div>
        </>
      ),
    },
    {
      title: 'The app writes the letter.',
      body: (
        <>
          <p>It has the prices, the law and where to send it. The pharmacy checks it, adds the invoice and sends it.</p>
          <div className="mt-4 max-h-[46dvh] overflow-y-auto border border-line" tabIndex={0} role="region" aria-label="The letter">{file && <PdfPreview file={file} />}</div>
        </>
      ),
    },
    {
      title: 'A no is not the end.',
      body: (
        <>
          {law?.review
            ? <p>In {law.name}, a pharmacy can ask {law.review.who} to look at a refusal.{record && ` In ${record.year}, it sided with the pharmacy on ${record.overturned} of ${record.reviewed} ${claim.plan} decisions it reviewed.`}</p>
            : <p>Some states review refusals. Tennessee&apos;s overturned {TENNESSEE_RECORD['Express Scripts']!.overturned} of {TENNESSEE_RECORD['Express Scripts']!.reviewed} Express Scripts decisions it reviewed in {TENNESSEE_RECORD['Express Scripts']!.year}.</p>}
          <p className="mt-3">The app tracks each answer, the day it is due, and what to do next.</p>
        </>
      ),
    },
  ];
  const { title, body } = steps[step]!;
  const last = step === steps.length - 1;

  return (
    <>
      <button type="button" onClick={() => { setStep(0); dialog.current?.showModal(); }} className="press rounded-md border border-bottle-soft px-3 py-1 text-sm font-semibold text-white hover:bg-bottle-line">
        How it works
      </button>
      <dialog ref={dialog} aria-labelledby="walkthrough-title" className="m-auto w-[calc(100%-2rem)] max-w-xl bg-label p-6 text-lg leading-relaxed text-ink sm:p-8">
        <p className="text-sm text-soft">{step + 1} of {steps.length}</p>
        <h2 id="walkthrough-title" aria-live="polite" className="mt-1 mb-3 text-3xl leading-tight font-extrabold">{title}</h2>
        {body}
        <div className="mt-8 flex items-center justify-between gap-3">
          <button type="button" onClick={() => dialog.current?.close()} className={`h-12 font-medium text-soft underline ${last ? 'invisible' : ''}`}>Close</button>
          <div className="flex gap-3">
            {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="press h-12 rounded-md border-2 border-bottle px-5 font-bold">Back</button>}
            <button type="button" onClick={() => (last ? dialog.current?.close() : setStep(step + 1))} className="press h-12 rounded-md bg-go px-6 font-bold text-white hover:bg-bottle">{last ? 'Done' : 'Next'}</button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function Amount({ label, amount, of, color }: { label: string; amount: number; of: number; color: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 shrink-0 text-base">{label}</span>
      <span className="flex-1"><span className={`block min-w-fit px-3 py-2 text-xl font-extrabold ${color}`} style={{ width: `${(amount / of) * 100}%` }}>{money(amount)}</span></span>
    </div>
  );
}
