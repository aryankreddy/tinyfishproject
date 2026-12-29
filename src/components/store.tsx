'use client';

// Holds the claims and appeals, and saves them in this browser. Nothing is sent
// to a server. The sample and the user's own claims are kept apart, so looking
// at one never changes the other.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import type { Answer, Appeal, Day, Pharmacy, Workspace } from '@/lib/types';
import { toDay } from '@/lib/dates';
import { decideReview, draftAppeals, readAppeal, readDesk, recordAnswers, sendable, undoReview, type AppealView, type DeskClaim } from '@/lib/desk';
import { readPrices, type PriceFile, type Prices } from '@/lib/prices';
import type { Merged } from '@/lib/import';
import { SAMPLE_DAY, sampleClaims, sampleWorkspace } from '@/lib/sample';

const SAVED_AS = 'rxrecoup-3';

type Mode = 'sample' | 'own';

interface Saved {
  mode: Mode;
  sample: Workspace;
  own: Workspace | null;
}

interface Store {
  mode: Mode;
  workspace: Workspace;
  desk: DeskClaim[];
  appeals: AppealView[];
  prices: Prices | null;
  /** The earliest day the sample clock can go back to: nothing that already happened can be undone by it. */
  earliestDay: Day;
  setState: (state: string) => void;
  setDay: (day: Day) => void;
  draft: (claims: DeskClaim[]) => void;
  discard: (appealId: string) => void;
  /** Each of these takes the day it really happened, which can be before today. */
  markSent: (appealId: string, on: Day) => void;
  markAnswered: (appealId: string, answers: Record<string, Answer>, on: Day) => void;
  markReviewAsked: (appealId: string, on: Day) => void;
  markReviewAnswered: (appealId: string, overturned: boolean, on: Day) => void;
  /** Takes back the last step, for a button pressed by mistake. */
  undo: (appealId: string, step: 'sent' | 'reviewAsked' | 'reviewAnswered') => void;
  own: Workspace | null;
  importOwn: (pharmacy: Pharmacy, merged: Merged, madeUp: boolean) => void;
  switchTo: (mode: Mode) => void;
  resetSample: () => void;
  deleteOwn: () => void;
}

const tabs = typeof window === 'undefined' ? null : new BroadcastChannel(SAVED_AS);

const StoreContext = createContext<Store | null>(null);

async function fetchText(path: string): Promise<string> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.text();
}

async function freshSample(): Promise<Workspace> {
  return sampleWorkspace(sampleClaims(await fetchText('/sample-data/claims.csv')));
}

async function load(): Promise<Saved> {
  const saved = await get<Saved>(SAVED_AS).catch(() => undefined); // private windows can refuse storage
  if (!saved) return { mode: 'sample', sample: await freshSample(), own: null };
  return { ...saved, own: saved.own && { ...saved.own, day: toDay(new Date()) } };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [failed, setFailed] = useState(false);
  const [prices, setPrices] = useState<Partial<Record<Mode, Prices>>>({});

  // Another tab may have saved something newer, so this one reads it again instead of writing over it
  useEffect(() => {
    const read = () => { load().then(setSaved, () => setFailed(true)); };
    read();
    tabs?.addEventListener('message', read);
    return () => tabs?.removeEventListener('message', read);
  }, []);

  // A tab left open overnight must not show yesterday's deadlines
  useEffect(() => {
    const check = () => setSaved((now) => {
      const today = toDay(new Date());
      return now?.own && now.own.day !== today ? { ...now, own: { ...now.own, day: today } } : now;
    });
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);

  const mode = saved?.mode;
  useEffect(() => {
    if (!mode) return;
    let current = true;
    fetchText(mode === 'sample' ? '/sample-data/prices.json' : '/prices.json')
      .then((text) => { if (current) setPrices((all) => ({ ...all, [mode]: readPrices(JSON.parse(text) as PriceFile) })); })
      .catch(() => undefined); // without prices the desk still works, it only leaves out the comparison
    return () => { current = false; };
  }, [mode]);

  const store = useMemo<Store | null>(() => {
    const workspace = saved && (saved.mode === 'own' ? saved.own : saved.sample);
    if (!saved || !workspace) return null;
    const { appeals, day, pharmacy } = workspace;
    const currentPrices = prices[saved.mode] ?? null;
    const desk = readDesk(workspace, currentPrices);

    const save = (next: Saved) => {
      setSaved(next);
      set(SAVED_AS, next).then(() => tabs?.postMessage('saved')).catch(() => undefined);
    };
    const change = (next: Partial<Workspace>) => save({ ...saved, [saved.mode]: { ...workspace, ...next } });
    const changeAppeal = (id: string, to: (appeal: Appeal) => Appeal | Appeal[]) =>
      change({ appeals: appeals.flatMap((appeal) => (appeal.id === id ? to(appeal) : appeal)) });

    return {
      mode: saved.mode,
      own: saved.own,
      workspace,
      desk,
      appeals: appeals.map((appeal) => readAppeal(appeal, desk, pharmacy.state, day)),
      prices: currentPrices,
      earliestDay: appeals.flatMap((a) => [a.created, a.sent, a.answered, a.reviewAsked, a.reviewAnswered]).reduce<Day>((latest, d) => (d && d > latest ? d : latest), SAMPLE_DAY),
      setState: (state) => change({ pharmacy: { ...pharmacy, state } }),
      setDay: (next) => change({ day: next }),
      draft: (claims) => change({ appeals: [...draftAppeals(claims, day, () => crypto.randomUUID()), ...appeals] }),
      discard: (id) => change({ appeals: appeals.filter((appeal) => appeal.id !== id) }),
      markSent: (id, on) => changeAppeal(id, (appeal) => ({ ...appeal, sent: on, claimIds: sendable(appeal, desk, on) })),
      markAnswered: (id, answers, on) => changeAppeal(id, (appeal) => recordAnswers(appeal, answers, on, () => crypto.randomUUID())),
      markReviewAsked: (id, on) => changeAppeal(id, (appeal) => ({ ...appeal, reviewAsked: on })),
      markReviewAnswered: (id, overturned, on) => changeAppeal(id, (appeal) => decideReview(appeal, desk, overturned, on)),
      undo: (id, step) => changeAppeal(id, (appeal) => (step === 'reviewAnswered' ? undoReview(appeal) : { ...appeal, [step]: null })),
      importOwn: (ownPharmacy, { claims }, madeUp) => {
        const kept = saved.own?.madeUp === madeUp ? saved.own.appeals : []; // practice claims are never mixed with real ones
        const known = new Set(claims.map((claim) => claim.id));
        const left = kept.map((appeal) => ({ ...appeal, claimIds: appeal.claimIds.filter((id) => known.has(id)) })).filter((appeal) => appeal.claimIds.length > 0);
        save({ ...saved, mode: 'own', own: { madeUp, pharmacy: ownPharmacy, claims, appeals: left, day: toDay(new Date()) } });
      },
      switchTo: (next) => save({ ...saved, mode: next === 'own' && !saved.own ? 'sample' : next }),
      resetSample: () => { freshSample().then((sample) => save({ ...saved, sample }), () => setFailed(true)); },
      deleteOwn: () => save({ ...saved, mode: 'sample', own: null }),
    };
  }, [saved, prices]);

  if (failed) {
    return <p role="alert" className="mx-auto max-w-xl p-8 text-lg">The sample claims did not load. Check that the app is still running, then reload this page.</p>;
  }
  if (!store) return <div className="min-h-dvh bg-bottle" aria-busy="true" aria-label="Loading claims" />;
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore needs a StoreProvider above it');
  return store;
}
