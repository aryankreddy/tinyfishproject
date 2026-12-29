import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import dataStore from '@/lib/data-store';
import { toDay } from '@/lib/dates';
import { POST as saveAppeals } from '@/app/api/appeals/route';
import { POST as generate } from '@/app/api/appeals/generate/route';
import { makeClaims } from './helpers';

function request(claimIds: string[]) {
  return new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify({ claimIds, pbmName: 'Humana' }) });
}

const today = toDay(new Date()).replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1');

beforeEach(() => dataStore.clear());

test('no appeal is written for a claim past its deadline', async () => {
  const [expired] = makeClaims([{ filled: '01/05/2024' }]);
  dataStore.addClaims([expired!]);
  const response = await generate(request([expired!.id]));
  assert.equal(response.status, 422);
  assert.match(((await response.json()) as { error: string }).error, /deadline/i);
  assert.equal(dataStore.getClaims()[0]!.status, 'expired');
});

test('one expired claim blocks the whole file and its records', async () => {
  const claims = makeClaims([{ rx: 1, filled: '01/05/2024' }, { rx: 2, filled: today }]);
  dataStore.addClaims(claims);
  const ids = claims.map((c) => c.id);
  assert.equal((await generate(request(ids))).status, 422);
  assert.equal((await saveAppeals(request(ids))).status, 422);
  assert.equal(dataStore.getAppeals().length, 0);
});

test('an open claim is written, and writing it twice keeps one record', async () => {
  const [open] = makeClaims([{ filled: today }]);
  dataStore.addClaims([open!]);
  for (let i = 0; i < 2; i++) {
    assert.equal((await generate(request([open!.id]))).status, 200);
    assert.equal((await saveAppeals(request([open!.id]))).status, 200);
  }
  assert.equal(dataStore.getAppeals().length, 1);
});

test('claims that were paid enough or already sent are refused', async () => {
  const [covered, sent] = makeClaims([{ rx: 1, filled: today, paid: '20.00' }, { rx: 2, filled: today }]);
  dataStore.addClaims([covered!, sent!]);
  dataStore.updateClaimStatus(sent!.id, 'submitted');
  assert.equal((await generate(request([covered!.id]))).status, 422);
  assert.equal((await generate(request([sent!.id]))).status, 422);
});
