import assert from 'node:assert/strict';
import { test } from 'node:test';
import readExcelFile from 'read-excel-file/node';
import { OPTUM_COLUMNS, appealFile, lateAnswerFile, reviewFile, type Packet } from '@/lib/documents';
import { PLANS } from '@/lib/types';
import { PHARMACY, PRICES, claim, pdfPages } from './helpers';

const packet = (change: Partial<Packet> = {}): Packet => ({
  plan: 'CVS Caremark', claims: [claim(), claim({ rx: '1000002', paid: 1.1, cost: 3.3 })], pharmacy: PHARMACY, day: '2026-02-26', prices: PRICES, sample: true, ...change,
});

test('every letter states each claim, the total, the law and that it is a sample', async () => {
  for (const plan of PLANS.filter((p) => p !== 'OptumRx')) {
    const file = await appealFile(packet({ plan }));
    const text = (await pdfPages(file.bytes)).join(' ');
    for (const part of ['1000001', '1000002', '$9.70', '0780-01-95', 'Not for sending']) assert.ok(text.includes(part), `${plan} letter lacks ${part}`);
    assert.match(file.name, /\.pdf$/);
  }
});

test('a letter made from real claims does not call itself a sample', async () => {
  const text = (await pdfPages((await appealFile(packet({ sample: false }))).bytes)).join(' ');
  assert.ok(text.includes('Check every line before sending'));
  assert.ok(!/sample|made-up/i.test(text));
});

test('a long letter repeats its headers, keeps every claim and keeps the total with the signature', async () => {
  for (const size of [18, 24, 25, 26, 60, 97]) {
    const claims = Array.from({ length: size }, (_, i) => claim({ rx: String(2000000 + i) }));
    const pages = await pdfPages((await appealFile(packet({ claims }))).bytes);
    for (const c of claims) assert.ok(pages.join(' ').includes(c.rx));
    assert.match(pages.at(-1)!, /Total.*Sincerely/);
  }
});

test('odd characters in a drug name do not break a letter', async () => {
  const text = (await pdfPages((await appealFile(packet({ claims: [claim({ drug: 'Café ≥ 5 µg 药' })] }))).bytes)).join(' ');
  assert.ok(text.includes('Cafe'));
});

test('the OptumRx file keeps its columns, start row and amounts', async () => {
  const file = await appealFile(packet({ plan: 'OptumRx' }));
  const sheets = await readExcelFile(Buffer.from(file.bytes));
  const [form, totals] = [sheets[0]!.data, sheets[1]!.data];
  assert.deepEqual(form[8], OPTUM_COLUMNS);
  const first = form[12]!;
  assert.equal(first[4], '000001000001');
  assert.equal((first[5] as Date).toISOString().slice(0, 10), '2026-02-20');
  assert.equal(first[6], '00093720198');
  assert.equal(first[10], 0.4167);
  assert.equal(first[13], 5);
  assert.match(String(first[9]), /WHOLESALER/); // Tennessee needs it
  assert.equal(totals.at(-1)!.at(-1), 9.7);
});

test('the late-answer letter names both dates and the rule, and only exists where the law says so', async () => {
  const text = (await pdfPages((await lateAnswerFile(packet(), '2026-02-13', '2026-02-25')).bytes)).join(' ');
  for (const part of ['February 13, 2026', 'February 25, 2026', '7 business days', "pharmacy's favor"]) assert.ok(text.includes(part), part);
  await assert.rejects(lateAnswerFile(packet({ pharmacy: { ...PHARMACY, state: 'OH' } }), '2026-02-13', '2026-02-25'));
});

test('the state summary gives grounds, basis and relief', async () => {
  const text = (await pdfPages((await reviewFile(packet(), '2026-02-20')).bytes)).join(' ');
  for (const part of ['Grounds:', 'Basis:', 'Relief requested:', '$9.70', 'To attach:']) assert.ok(text.includes(part), part);
  await assert.rejects(reviewFile(packet({ pharmacy: { ...PHARMACY, state: 'OH' } }), '2026-02-20'));
});

test('a Tennessee letter carries the certification the plan\'s clock waits for, and others do not', async () => {
  const text = async (state: string) => (await pdfPages((await appealFile(packet({ pharmacy: { ...PHARMACY, state } }))).bytes)).join(' ');
  assert.match(await text('TN'), /We certify that we have given you all invoices.*appeal form for each claim/);
  assert.doesNotMatch(await text('OH'), /certify/);
});

test('sample rows for OptumRx say so in the row itself, because rows get pasted elsewhere', async () => {
  const note = async (sample: boolean) => String((await readExcelFile(Buffer.from((await appealFile(packet({ plan: 'OptumRx', sample }))).bytes)))[0]!.data[12]![9]);
  assert.match(await note(true), /SAMPLE/);
  assert.doesNotMatch(await note(false), /SAMPLE/);
});

test('a letter says when the amounts include the patient\'s share', async () => {
  const text = (await pdfPages((await appealFile(packet({ claims: [claim({ patient: 2 })] }))).bytes)).join(' ');
  assert.ok(text.includes('include what the patient paid'));
});
