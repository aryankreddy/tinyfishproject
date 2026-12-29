// Works out where every claim stands on a given day: what it lost, how long is
// left to appeal, and what happened to it since. Nothing here is stored, so
// changing the state or the day changes everything at once.

import type { Answer, Appeal, Claim, Day, Period, Plan, Workspace } from '@/lib/types';
import { addPeriod, addPeriodWithHolidays, daysBetween } from '@/lib/dates';
import { round, total } from '@/lib/money';
import { averageCost, type Prices } from '@/lib/prices';
import { PLAN_RULES } from '@/lib/plans';
import { STATE_LAWS, type StateLaw } from '@/lib/state-laws';

// --- Deadlines ---

export interface Window {
  period: Period | null;
  from: 'state' | 'plan' | null;
}

/** State law comes first, because the plans' own rules give way to it. */
export function appealWindow(plan: Plan, state: string): Window {
  const law = STATE_LAWS[state];
  if (law?.window) return { period: law.window, from: 'state' };
  if (law?.contractOnly) return { period: null, from: null };
  const own = PLAN_RULES[plan].window;
  return { period: own, from: own ? 'plan' : null };
}

/** The last day to appeal. That day still counts. Null when no source gives one. */
export function lastDay(claim: Pick<Claim, 'plan' | 'filled'>, state: string): Day | null {
  const { period } = appealWindow(claim.plan, state);
  return period && addPeriod(claim.filled, period);
}

// --- Claims ---

export type Status =
  | 'fine' // paid at or above cost
  | 'open' // can still be appealed
  | 'late' // the window closed before anything was sent
  | 'draft' // in an appeal that has not been sent
  | 'sent'
  | 'won'
  | 'part' // the plan paid some of it, but still less than the drug cost
  | 'refused'
  | 'review'; // refused or paid in part, then taken to the state

export interface DeskClaim extends Claim {
  short: number; // what the pharmacy lost, 0 when it lost nothing
  lastDay: Day | null;
  daysLeft: number | null;
  status: Status;
  appealId: string | null;
  won: number; // dollars paid after an appeal
  average: number | null; // what an average pharmacy would have paid
  /** Strong when the plan paid less than the national average cost. Weak when this pharmacy paid more than average. */
  evidence: 'strong' | 'weak' | null;
}

function statusOf(claim: Claim, short: number, appeal: Appeal | undefined, last: Day | null, day: Day): Status {
  const answer = appeal?.answers[claim.id];
  if (answer?.result === 'paid' && answer.amount >= short) return 'won';
  if (answer) return appeal?.reviewAsked && !appeal.reviewAnswered ? 'review' : answer.result === 'paid' ? 'part' : 'refused';
  if (appeal?.sent) return 'sent';
  if (last !== null && last < day) return 'late';
  return appeal ? 'draft' : 'open';
}

export function readDesk({ claims, appeals, pharmacy, day }: Workspace, prices: Prices | null): DeskClaim[] {
  const appealOf = new Map(appeals.flatMap((appeal) => appeal.claimIds.map((id) => [id, appeal] as const)));
  return claims
    .filter((claim) => claim.filled <= day)
    .map((claim) => {
      const short = Math.max(0, round(claim.cost - claim.paid));
      const appeal = appealOf.get(claim.id);
      const last = lastDay(claim, pharmacy.state);
      const average = averageCost(claim, prices);
      const answer = appeal?.answers[claim.id];
      return {
        ...claim,
        short,
        lastDay: last,
        daysLeft: last === null ? null : daysBetween(day, last),
        status: short === 0 ? 'fine' : statusOf(claim, short, appeal, last, day),
        appealId: appeal?.id ?? null,
        won: answer?.result === 'paid' ? answer.amount : 0,
        average,
        evidence: average === null || short === 0 ? null : claim.paid < average ? 'strong' : 'weak',
      };
    });
}

export function shortTotal(claims: DeskClaim[]): number {
  return total(claims.map((claim) => claim.short));
}

/** Open claims in the order to work them: what closes first, then what is worth most. */
export function workOrder(claims: DeskClaim[]): DeskClaim[] {
  return claims
    .filter((claim) => claim.status === 'open')
    .sort((a, b) => (a.lastDay ?? '9999').localeCompare(b.lastDay ?? '9999') || b.short - a.short);
}

// --- Appeals ---

export type Stage = 'draft' | 'waiting' | 'overdue' | 'answered';

export interface AppealView {
  appeal: Appeal;
  /** For a draft, only the claims that can still be sent. */
  claims: DeskClaim[];
  /** How many claims a draft lost because their last day passed. */
  dropped: number;
  short: number;
  won: number;
  stage: Stage;
  /** A draft whose claims have all closed can no longer be sent. */
  expired: boolean;
  /** The first deadline among a draft's claims. */
  sendBy: Day | null;
  answerDue: Day | null;
  /** Claims the plan refused, or paid but still below cost. */
  owed: DeskClaim[];
  /** The last day to take a refusal to the state, where that was checked. */
  reviewBy: Day | null;
}

export function readAppeal(appeal: Appeal, desk: DeskClaim[], state: string, day: Day): AppealView {
  const ids = new Set(appeal.claimIds);
  const all = desk.filter((claim) => ids.has(claim.id)).sort((a, b) => b.short - a.short);
  const law: StateLaw | undefined = STATE_LAWS[state];
  const answerDue = appeal.sent && law?.answer ? addPeriodWithHolidays(appeal.sent, law.answer) : null;
  const live = all.filter((claim) => claim.status === 'draft');
  const expired = !appeal.sent && live.length === 0;
  const claims = appeal.sent || expired ? all : live;
  const owed = claims.filter((claim) => claim.status === 'refused' || claim.status === 'part' || claim.status === 'review');

  return {
    appeal,
    claims,
    dropped: all.length - claims.length,
    short: shortTotal(claims),
    won: total(claims.map((claim) => claim.won)),
    stage: appeal.answered ? 'answered' : !appeal.sent ? 'draft' : answerDue && answerDue < day ? 'overdue' : 'waiting',
    expired,
    sendBy: live.map((claim) => claim.lastDay).filter((last) => last !== null).sort()[0] ?? null,
    answerDue,
    owed,
    reviewBy: owed.length > 0 && appeal.answered && law?.review ? addPeriod(appeal.answered, law.review.within) : null,
  };
}

/** One new appeal for each plan among the chosen claims. */
export function draftAppeals(claims: DeskClaim[], day: Day, newId: () => string): Appeal[] {
  const byPlan = Map.groupBy(claims.filter((claim) => claim.status === 'open'), (claim) => claim.plan);
  return [...byPlan].map(([plan, group]) => ({
    id: newId(), plan, claimIds: group.map((claim) => claim.id),
    created: day, sent: null, answered: null, answers: {}, reviewAsked: null, reviewAnswered: null,
  }));
}

/** The claims of an appeal that could be sent on a day: filled by then, and not past their last day. */
export function sendable(appeal: Appeal, desk: DeskClaim[], on: Day): string[] {
  const ids = new Set(appeal.claimIds);
  return desk.filter((claim) => ids.has(claim.id) && claim.short > 0 && claim.filled <= on && (claim.lastDay === null || claim.lastDay >= on)).map((claim) => claim.id);
}

/** Records the plan's answers. Claims it has not answered yet become an appeal of their own, so each one keeps its own dates. */
export function recordAnswers(appeal: Appeal, answers: Record<string, Answer>, on: Day, newId: () => string): Appeal[] {
  const answered = appeal.claimIds.filter((id) => answers[id]);
  const waiting = appeal.claimIds.filter((id) => !answers[id]);
  if (answered.length === 0) return [appeal];
  const sentWith = waiting.length > 0 ? { sentWith: appeal.sentWith ?? appeal.claimIds } : {};
  const done: Appeal = {
    ...appeal, ...sentWith, claimIds: answered, answered: on, answers: Object.fromEntries(answered.map((id) => [id, answers[id]!])),
  };
  return waiting.length === 0 ? [done] : [done, { ...appeal, ...sentWith, id: newId(), claimIds: waiting, answered: null, answers: {}, reviewAsked: null, reviewAnswered: null }];
}

/** What the state's decision does to an appeal. A win pays the rest of what each claim was short. */
export function decideReview(appeal: Appeal, desk: DeskClaim[], overturned: boolean, on: Day): Appeal {
  const paid = desk
    .filter((claim) => claim.appealId === appeal.id && claim.status === 'review')
    .map((claim): [string, Answer] => [claim.id, { result: 'paid', amount: claim.short, byState: claim.won }]);
  return { ...appeal, reviewAnswered: on, answers: { ...appeal.answers, ...(overturned && Object.fromEntries(paid)) } };
}

export function undoReview(appeal: Appeal): Appeal {
  const before = ([id, answer]: [string, Answer]): [string, Answer] => {
    if (answer.result === 'refused' || answer.byState === undefined) return [id, answer];
    return [id, answer.byState > 0 ? { result: 'paid', amount: answer.byState } : { result: 'refused' }];
  };
  return { ...appeal, reviewAnswered: null, answers: Object.fromEntries(Object.entries(appeal.answers).map(before)) };
}

// --- Patterns ---

export interface PlanPattern {
  plan: Plan;
  claims: number;
  underpaid: number;
  short: number;
  won: number;
  late: number; // dollars whose window closed with nothing sent
}

export function planPatterns(desk: DeskClaim[]): PlanPattern[] {
  return [...Map.groupBy(desk, (claim) => claim.plan)]
    .map(([plan, claims]) => ({
      plan,
      claims: claims.length,
      underpaid: claims.filter((claim) => claim.short > 0).length,
      short: shortTotal(claims),
      won: total(claims.map((claim) => claim.won)),
      late: shortTotal(claims.filter((claim) => claim.status === 'late')),
    }))
    .sort((a, b) => b.short - a.short);
}

export interface DrugPattern {
  plan: Plan;
  drug: string;
  ndc: string;
  fills: number;
  underpaid: number;
  short: number;
  open: number;
  paidPerUnit: number;
  costPerUnit: number;
  averagePerUnit: number | null;
}

/** Drugs one plan has underpaid at least twice. The same low price keeps coming back until it is appealed. */
export function drugPatterns(desk: DeskClaim[]): DrugPattern[] {
  return [...Map.groupBy(desk, (claim) => `${claim.plan}/${claim.ndc}`).values()]
    .map((fills) => {
      const under = fills.filter((claim) => claim.short > 0);
      const units = under.reduce((sum, claim) => sum + claim.quantity, 0);
      const first = fills[0]!;
      const average = under[0]?.average ?? null;
      return {
        plan: first.plan, drug: first.drug, ndc: first.ndc, fills: fills.length, underpaid: under.length, short: shortTotal(under),
        open: under.filter((claim) => claim.status === 'open' && claim.lastDay !== null).length,
        paidPerUnit: total(under.map((claim) => claim.paid)) / units,
        costPerUnit: total(under.map((claim) => claim.cost)) / units,
        averagePerUnit: average === null ? null : average / under[0]!.quantity,
      };
    })
    .filter((pattern) => pattern.underpaid >= 2)
    .sort((a, b) => b.short - a.short);
}

export interface PaidShortAgain {
  won: DeskClaim;
  again: DeskClaim[];
}

/** Fills underpaid by the same plan on the same drug after an appeal on it was won. */
export function paidShortAgain(desk: DeskClaim[], appeals: Appeal[]): PaidShortAgain[] {
  const answered = new Map(appeals.map((appeal) => [appeal.id, appeal.answered]));
  const wins = new Map<string, DeskClaim>();
  for (const claim of desk) {
    const key = `${claim.plan}/${claim.ndc}`;
    const earlier = wins.get(key);
    if (claim.status === 'won' && (!earlier || answered.get(claim.appealId!)! < answered.get(earlier.appealId!)!)) wins.set(key, claim);
  }
  return [...wins.entries()]
    .map(([key, won]) => {
      const since = answered.get(won.appealId!)!;
      return { won, again: desk.filter((claim) => claim.short > 0 && claim.filled >= since && `${claim.plan}/${claim.ndc}` === key) };
    })
    .filter(({ again }) => again.length > 0)
    .sort((a, b) => shortTotal(b.again) - shortTotal(a.again));
}
