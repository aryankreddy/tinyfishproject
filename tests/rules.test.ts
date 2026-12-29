import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDeadline, calculateAppealDeadline, getAllPBMNames, getSubmissionRequirements } from '@/lib/pbm-rules';
import { makeClaims } from './helpers';

test('underpayment is cost minus what the plan paid, to the cent, and never negative', () => {
  const amounts = makeClaims([
    { paid: '8.58', cost: '24.66' },
    { paid: '0.10', cost: '0.30' }, // 0.30 - 0.10 is 0.19999999999999998 in floating point
    { paid: '"$1,000.10"', cost: '"$1,200.00"' },
    { paid: '15.68', cost: '13.19' },
    { paid: '5.00', cost: '5.00' },
  ]).map((c) => c.underwater_amount);
  assert.deepEqual(amounts, [16.08, 0.2, 199.9, 0, 0]);
});

test('Tennessee pharmacies get 7 business days with every insurer', () => {
  for (const pbm of getAllPBMNames()) {
    // Tuesday Feb 17 plus 7 business days skips one weekend
    assert.equal(calculateAppealDeadline('2026-02-17', pbm, 'TN'), '2026-02-26');
    assert.equal(getSubmissionRequirements(pbm, 'TN').deadline_basis, 'state law');
  }
});

test('elsewhere the insurer deadline applies, and a missing one stays missing', () => {
  assert.equal(calculateAppealDeadline('2026-01-05', 'Humana', 'KY'), '2026-03-06');
  assert.equal(calculateAppealDeadline('2026-01-05', 'OptumRx', 'KY'), '2026-02-04');
  assert.equal(calculateAppealDeadline('2026-01-05', 'Prime Therapeutics', 'KY'), '2026-02-16');
  assert.equal(calculateAppealDeadline('2026-01-05', 'CVS Caremark', 'KY'), null);
  assert.equal(calculateAppealDeadline('2026-01-05', 'Express Scripts', 'KY'), null);
});

test('a claim is open through its deadline day and expired the day after', () => {
  const [claim] = makeClaims([{ filled: '02/17/2026' }]);
  const lastDay = applyDeadline(claim!, 'TN', '2026-02-26');
  const dayAfter = applyDeadline(claim!, 'TN', '2026-02-27');
  assert.deepEqual([lastDay.appeal_eligible, lastDay.status], [true, 'identified']);
  assert.deepEqual([dayAfter.appeal_eligible, dayAfter.status], [false, 'expired']);
});

test('a claim with no known deadline is not offered for appeal or called expired', () => {
  const [claim] = makeClaims([{ pbm: 'CVS Caremark' }]);
  const result = applyDeadline(claim!, 'KY', '2026-02-26');
  assert.deepEqual([result.appeal_eligible, result.status], [false, 'identified']);
});

test('every rule names a source and the date it was read', () => {
  for (const pbm of getAllPBMNames()) {
    const { sources } = getSubmissionRequirements(pbm, 'KY');
    assert.ok(sources.length > 0);
    for (const s of sources) {
      assert.match(s.url, /^https:\/\//);
      assert.match(s.checked, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
});
