// Works out where every claim stands on a given day: what it lost, how long is
// left to appeal, and what happened to it since. Nothing here is stored, so
// changing the state or the day changes everything at once.

import type { Appeal, Claim, Day, Period, Plan, Workspace } from '@/lib/types';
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
  | 'refused'
  | 'review'; // refused, then taken to the state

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

function statusOf(claim: Claim, appeal: Appeal | undefined, last: Day | null, day: Day): Status {
  const answer = appeal?.answers[claim.id];
  if (answer?.result === 'paid') return 'won';
  if (answer?.result === 'refused') return appeal?.reviewAsked && !appeal.reviewAnswered ? 'review' : 'refused';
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
        status: short === 0 ? 'fine' : statusOf(claim, appeal, last, day),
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
  claims: DeskClaim[];
  short: number;
  won: number;
  stage: Stage;
  /** A draft whose claims have all closed can no longer be sent. */
  expired: boolean;
  /** The first deadline among a draft's claims. */
  sendBy: Day | null;
  answerDue: Day | null;
  refused: DeskClaim[];
  /** The last day to take a refusal to the state, where that was checked. */
  reviewBy: Day | null;
}

export function readAppeal(appeal: Appeal, desk: DeskClaim[], state: string, day: Day): AppealView {
  const ids = new Set(appeal.claimIds);
  const claims = desk.filter((claim) => ids.has(claim.id)).sort((a, b) => b.short - a.short);
  const law: StateLaw | undefined = STATE_LAWS[state];
  const answerDue = appeal.sent && law?.answer ? addPeriodWithHolidays(appeal.sent, law.answer) : null;
  const live = claims.filter((claim) => claim.status === 'draft');
  const refused = claims.filter((claim) => claim.status === 'refused' || claim.status === 'review');

  return {
    appeal,
    claims,
    short: shortTotal(claims),
    won: total(claims.map((claim) => claim.won)),
    stage: appeal.answered ? 'answered' : !appeal.sent ? 'draft' : answerDue && answerDue < day ? 'overdue' : 'waiting',
    expired: !appeal.sent && live.length === 0,
    sendBy: live.map((claim) => claim.lastDay).filter((last) => last !== null).sort()[0] ?? null,
    answerDue,
    refused,
    reviewBy: refused.length > 0 && appeal.answered && law?.review ? addPeriod(appeal.answered, law.review.within) : null,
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
        open: under.filter((claim) => claim.status === 'open').length,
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
