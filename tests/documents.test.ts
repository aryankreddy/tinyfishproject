import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import dataStore from '@/lib/data-store';
import { GET as recovery } from '@/app/api/recovery/route';
import { POST as loadSample } from '@/app/api/demo/load/route';
import { generateAppealDocument } from '@/lib/appeal-generator';
import { DEMO_DATE, SAMPLE_PHARMACY } from '@/lib/demo-mode';
import type { ApiResponse, PBMName, RecoveryMetrics } from '@/types';
import { makeClaims, readPDF } from './helpers';

const cents = (n: number) => Math.round(n * 100) / 100;
const total = (list: { underwater_amount: number }[]) => cents(list.reduce((sum, c) => sum + c.underwater_amount, 0));
const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

before(async () => { await loadSample(); });

test('the sample data gives the same numbers on any day', async () => {
  const underpaid = dataStore.getClaims({ underwater_only: true });
  const open = underpaid.filter((c) => c.appeal_eligible);
  assert.equal(dataStore.getClaims().length, 500);
  assert.deepEqual([underpaid.length, total(underpaid)], [217, 8300.27]);
  assert.deepEqual([open.length, total(open)], [25, 781.56]);

  const { data } = (await (await recovery()).json()) as ApiResponse<RecoveryMetrics>;
  const approved = dataStore.getAppeals({ status: 'approved' });
  assert.equal(data!.total_underpaid, 8300.27);
  assert.equal(data!.total_recovered, cents(approved.reduce((sum, a) => sum + a.recovery_amount!, 0)));
});

test('sample past appeals were sent on time and answered before the demo date', () => {
  const deadlines = new Map(dataStore.getClaims().map((c) => [c.id, c.appeal_deadline!]));
  const appeals = dataStore.getAppeals();
  assert.equal(appeals.length, 25);
  for (const a of appeals) {
    assert.ok(a.submitted_at! <= deadlines.get(a.claim_id)!);
    assert.ok((a.pbm_response_date ?? a.submitted_at!) <= DEMO_DATE);
  }
});

for (const pbm of ['Humana', 'Prime Therapeutics', 'CVS Caremark', 'Express Scripts'] as PBMName[]) {
  test(`${pbm} letter lists every open claim and the right total`, async () => {
    const claims = dataStore.getClaims({ pbm_name: pbm }).filter((c) => c.appeal_eligible);
    assert.ok(claims.length > 0);
    const { bytes } = await generateAppealDocument(claims, SAMPLE_PHARMACY, pbm, DEMO_DATE);
    const pages = await readPDF(bytes);
    const text = pages.join('\n');
    for (const c of claims) assert.ok(text.includes(c.rx_number), `missing Rx ${c.rx_number}`);
    assert.ok(text.includes(`The total underpaid is ${money(total(claims))}.`));
    assert.match(text, /TOTAL\n\$[\d,.]+\n\$[\d,.]+\n/);
    assert.equal(text.match(/TOTAL\n\S+\n\S+\n(\S+)/)![1], money(total(claims)));
  });
}

test('OptumRx file follows the OptumRx columns and its totals match the claims', async () => {
  const claims = dataStore.getClaims({ pbm_name: 'OptumRx' }).filter((c) => c.appeal_eligible);
  const { bytes } = await generateAppealDocument(claims, SAMPLE_PHARMACY, 'OptumRx', DEMO_DATE);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes.buffer as ArrayBuffer);
  const form = workbook.worksheets[0]!;
  assert.deepEqual(['A', 'D', 'E', 'F', 'G', 'K', 'N', 'R'].map((col) => form.getCell(`${col}9`).value),
    ['BIN', 'NCPDP', 'RX Number', 'Filled Date', 'NDC 11', 'Provider per unit drug acquisition cost 1', 'Total Reimbursement', 'Internal use only']);

  claims.forEach((c, i) => {
    const row = form.getRow(13 + i);
    assert.equal(row.getCell('E').value, c.rx_number.padStart(12, '0'));
    assert.equal((row.getCell('F').value as Date).toISOString().slice(0, 10), c.fill_date);
    assert.equal(cents((row.getCell('K').value as number) * c.quantity), c.acquisition_cost);
    assert.equal(row.getCell('N').value, c.mac_reimbursement);
  });
  assert.equal(form.getRow(13 + claims.length).getCell('A').value, null);
  assert.equal(workbook.getWorksheet('Totals')!.getRow(claims.length + 2).getCell('G').result, total(claims));
});

test('long appeals keep every row and the sign-off, and the fax cover counts the pages', async () => {
  for (const count of [1, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 65, 66, 67, 100]) {
    const claims = makeClaims(Array.from({ length: count }, (_, i) => ({ rx: 2000000 + i })));
    const { bytes } = await generateAppealDocument(claims, SAMPLE_PHARMACY, 'Humana', DEMO_DATE);
    const pages = await readPDF(bytes);
    assert.match(pages[0]!, new RegExp(`\\n${pages.length} including cover`));
    assert.equal(new Set(pages.join('\n').match(/\b2000\d{3}\b/g)).size, count);
    assert.match(pages.at(-1)!, /TOTAL[\s\S]*Sincerely,/);
  }
});
