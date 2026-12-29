'use client';

// Holds the claims and appeals, and saves them in this browser. Nothing is sent
// to a server. The sample and the user's own claims are kept apart, so looking
// at one never changes the other.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import type { Answer, Appeal, Claim, Day, Pharmacy, Workspace } from '@/lib/types';
import { toDay } from '@/lib/dates';
import { draftAppeals, readAppeal, readDesk, type AppealView, type DeskClaim } from '@/lib/desk';
import { readPrices, type PriceFile, type Prices } from '@/lib/prices';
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
  markSent: (appealId: string) => void;
  markAnswered: (appealId: string, answers: Record<string, Answer>) => void;
  markReviewAsked: (appealId: string) => void;
  markReviewAnswered: (appealId: string, overturned: boolean) => void;
  reopen: (appealId: string, to: 'draft' | 'sent') => void;
  own: Workspace | null;
  importOwn: (pharmacy: Pharmacy, claims: Claim[], madeUp: boolean) => void;
  switchTo: (mode: Mode) => void;
  resetSample: () => void;
  deleteOwn: () => void;
}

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

  useEffect(() => {
    load().then(setSaved, () => setFailed(true));
  }, []);

  useEffect(() => {
    if (saved) set(SAVED_AS, saved).catch(() => undefined);
  }, [saved]);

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

    const change = (next: Partial<Workspace>) => setSaved({ ...saved, [saved.mode]: { ...workspace, ...next } });
    const changeAppeal = (id: string, next: Partial<Appeal>) =>
      change({ appeals: appeals.map((appeal) => (appeal.id === id ? { ...appeal, ...next } : appeal)) });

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
      markSent: (id) => changeAppeal(id, { sent: day }),
      markAnswered: (id, answers) => changeAppeal(id, { answered: day, answers }),
      markReviewAsked: (id) => changeAppeal(id, { reviewAsked: day }),
      markReviewAnswered: (id, overturned) => {
        const refused = desk.filter((claim) => claim.appealId === id && claim.status === 'review');
        const paid = Object.fromEntries(refused.map((claim): [string, Answer] => [claim.id, { result: 'paid', amount: claim.short }]));
        const answers = appeals.find((appeal) => appeal.id === id)?.answers;
        changeAppeal(id, { reviewAnswered: day, answers: { ...answers, ...(overturned && paid) } });
      },
      reopen: (id, to) => changeAppeal(id, to === 'draft' ? { sent: null } : { answered: null, answers: {}, reviewAsked: null, reviewAnswered: null }),
      importOwn: (ownPharmacy, claims, madeUp) => {
        const kept = saved.own?.madeUp === madeUp ? saved.own : null; // practice claims are never mixed with real ones
        const known = new Set(kept?.claims.map((claim) => claim.id));
        const own = {
          madeUp,
          pharmacy: ownPharmacy,
          claims: [...(kept?.claims ?? []), ...claims.filter((claim) => !known.has(claim.id))],
          appeals: kept?.appeals ?? [],
          day: toDay(new Date()),
        };
        setSaved({ ...saved, mode: 'own', own });
      },
      switchTo: (next) => setSaved({ ...saved, mode: next === 'own' && !saved.own ? 'sample' : next }),
      resetSample: () => { freshSample().then((sample) => setSaved({ ...saved, sample }), () => setFailed(true)); },
      deleteOwn: () => setSaved({ ...saved, mode: 'sample', own: null }),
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
