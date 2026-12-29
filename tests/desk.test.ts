import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addPeriodWithHolidays } from '@/lib/dates';
import { draftAppeals, lastDay, paidShortAgain, readAppeal, readDesk, shortTotal, workOrder } from '@/lib/desk';
import { STATE_LAWS } from '@/lib/state-laws';
import type { Appeal, Claim, Workspace } from '@/lib/types';
import { CSV, PHARMACY, PRICES, claim, sample } from './helpers';

const desk = (claims: Claim[], appeals: Appeal[] = [], day = '2026-02-26', state = 'TN') =>
  readDesk({ madeUp: true, pharmacy: { ...PHARMACY, state }, claims, appeals, day } satisfies Workspace, PRICES);

const appeal = (change: Partial<Appeal> = {}): Appeal => ({
  id: 'a', plan: 'CVS Caremark', claimIds: ['1000001'], created: '2026-02-20', sent: null, answered: null, answers: {}, reviewAsked: null, reviewAnswered: null, ...change,
});

test('the sample totals match a separate count of the raw file', () => {
  // Columns: ..., paid is second to last, cost is last. Counted in cents, without any of the app's code.
  const cents = CSV.trim().split('\n').slice(1).map((line) => line.split(',').slice(-2).map((n) => Math.round(Number(n) * 100)) as [number, number]);
  const under = cents.filter(([paid, cost]) => cost > paid);
  const claims = readDesk(sample(), PRICES);
  assert.equal(claims.length, cents.length);
  assert.equal(claims.filter((c) => c.short > 0).length, under.length);
  assert.equal(Math.round(shortTotal(claims) * 100), under.reduce((sum, [paid, cost]) => sum + cost - paid, 0));
});

test('state law sets the deadline, and business days skip weekends', () => {
  assert.equal(lastDay(claim({ filled: '2026-02-20' }), 'TN'), '2026-03-03'); // Friday plus 7 business days
  assert.equal(lastDay(claim({ filled: '2026-02-20' }), 'KY'), '2026-04-21'); // 60 calendar days
});

test('a state that was not checked uses the plan\'s own deadline, and an unknown one stays unknown', () => {
  assert.notEqual(lastDay(claim({ plan: 'OptumRx' }), 'NY'), null);
  assert.equal(STATE_LAWS.NY, undefined);
  const [none] = desk([claim({ plan: 'CVS Caremark' })], [], '2027-01-01', 'AL');
  assert.equal(none!.lastDay, null);
  assert.equal(none!.status, 'open');
});

test('the last day still counts, and the next day is too late', () => {
  assert.equal(desk([claim()], [], '2026-03-03')[0]!.status, 'open');
  assert.equal(desk([claim()], [], '2026-03-03')[0]!.daysLeft, 0);
  assert.equal(desk([claim()], [], '2026-03-04')[0]!.status, 'late');
});

test('a claim paid at cost or above has nothing to appeal', () => {
  assert.deepEqual(desk([claim({ paid: 12.5 }), claim({ rx: '2', paid: 20 })]).map((c) => c.status), ['fine', 'fine']);
});

test('late claims never reach a draft', () => {
  const claims = desk([claim(), claim({ rx: '2', filled: '2026-01-02' })]);
  const [draft] = draftAppeals(claims, '2026-02-26', () => 'x');
  assert.deepEqual(draft!.claimIds, ['1000001']);
});

test('one draft for each plan, soonest deadline first in the work list', () => {
  const claims = desk([claim(), claim({ rx: '2', plan: 'Humana', filled: '2026-02-18' })]);
  assert.equal(draftAppeals(claims, '2026-02-26', () => crypto.randomUUID()).length, 2);
  assert.deepEqual(workOrder(claims).map((c) => c.rx), ['2', '1000001']);
});

test('a draft whose claims have all closed can no longer be sent', () => {
  const view = (day: string) => readAppeal(appeal(), desk([claim()], [appeal()], day), 'TN', day);
  assert.equal(view('2026-03-03').expired, false);
  assert.equal(view('2026-03-04').expired, true);
});

test('an appeal is overdue only after the state\'s time to answer, holidays included', () => {
  assert.equal(addPeriodWithHolidays('2026-02-13', { days: 7, unit: 'business' }), '2026-02-25'); // skips Presidents' Day
  assert.equal(addPeriodWithHolidays('2026-07-01', { days: 2, unit: 'business' }), '2026-07-06'); // July 4 is a Saturday, observed on Friday
  assert.equal(addPeriodWithHolidays('2026-11-25', { days: 1, unit: 'business' }), '2026-11-27'); // Thanksgiving
  const sent = appeal({ sent: '2026-02-13' });
  const stage = (day: string) => readAppeal(sent, desk([claim({ filled: '2026-02-10' })], [sent], day), 'TN', day).stage;
  assert.equal(stage('2026-02-25'), 'waiting');
  assert.equal(stage('2026-02-26'), 'overdue');
});

test('a refusal can go to the state until its deadline, then ends as won or refused', () => {
  const refused = appeal({ sent: '2026-02-21', answered: '2026-02-26', answers: { 1000001: { result: 'refused' } } });
  const read = (a: Appeal) => readAppeal(a, desk([claim()], [a]), 'TN', '2026-02-26');
  assert.equal(read(refused).reviewBy, '2026-03-28');
  assert.equal(read(refused).claims[0]!.status, 'refused');
  assert.equal(read({ ...refused, reviewAsked: '2026-02-26' }).claims[0]!.status, 'review');
  assert.equal(read({ ...refused, reviewAsked: '2026-02-26', reviewAnswered: '2026-02-26' }).claims[0]!.status, 'refused');
});

test('a win counts what was paid, not what was asked', () => {
  const won = appeal({ sent: '2026-02-21', answered: '2026-02-26', answers: { 1000001: { result: 'paid', amount: 4 } } });
  assert.equal(readAppeal(won, desk([claim()], [won]), 'TN', '2026-02-26').won, 4);
});

test('underpaying a drug again after a win is noticed', () => {
  const won = appeal({ sent: '2026-02-11', answered: '2026-02-18', answers: { 1000001: { result: 'paid', amount: 7.5 } } });
  const claims = desk([claim({ filled: '2026-02-10' }), claim({ rx: '2', filled: '2026-02-20' }), claim({ rx: '3', filled: '2026-02-12' })], [won]);
  const [again] = paidShortAgain(claims, [won]);
  assert.deepEqual(again!.again.map((c) => c.rx), ['2']); // the February 12 fill came before the answer
});
