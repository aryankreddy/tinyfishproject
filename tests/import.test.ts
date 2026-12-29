import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guessColumns, missingColumns, readClaims, readTable, tableFrom, unknownPlans } from '@/lib/import';
import { practiceFile } from '@/lib/practice';
import { sampleClaims } from '@/lib/sample';
import { CSV } from './helpers';

const HEAD = 'Rx Number,NDC,Drug,Qty,Fill Date,Insurance,Paid Amount,Cost';
const read = (...rows: string[]) => {
  const table = readTable([HEAD, ...rows].join('\n'))!;
  return readClaims(table, guessColumns(table.headers));
};

test('reads the ways exports write dates, money and drug codes', () => {
  const { claims, skipped } = read(
    '1,93-7201-98,A,30,2/3/26,OPTUM RX,"$1,002.50","$1,100.00"',
    '2,93720198,B,30,2026-02-03 14:22,ESI COMM,5,10',
    '3,00093-7201-98,C,30,02/03/2026,Caremark,0,10',
  );
  assert.deepEqual(skipped, []);
  assert.deepEqual(claims.map((c) => c.filled), ['2026-02-03', '2026-02-03', '2026-02-03']);
  assert.deepEqual(claims.map((c) => c.ndc), ['00093720198', '00093720198', '00093720198']);
  assert.deepEqual(claims.map((c) => c.plan), ['OptumRx', 'Express Scripts', 'CVS Caremark']);
  assert.equal(claims[0]!.paid, 1002.5);
  assert.equal(claims[2]!.paid, 0); // a plan that paid nothing still counts
});

test('says which line was skipped and why', () => {
  const { claims, skipped } = read(
    '1,00093720198,A,30,02/03/2026,Humana,5,10',
    '1,00093720198,A,30,02/03/2026,Humana,5,10',
    '2,00093720198,A,30,soon,Humana,5,10',
    '3,123,A,30,02/03/2026,Humana,5,10',
    '4,00093720198,A,30,02/03/2026,Humana,5,',
    '5,00093720198,A,30,02/03/2026,Unknown Co,5,10',
    ',,TOTAL,,,,20,40',
  );
  assert.equal(claims.length, 1);
  assert.deepEqual(skipped.map((s) => s.line), [3, 4, 5, 6, 7, 8]);
  assert.match(skipped[0]!.reason, /line 2/);
  assert.match(skipped[1]!.reason, /"soon" is not a date/);
});

test('a cancelled claim is taken out, and billing it again brings it back', () => {
  const sale = '1,00093720198,A,30,02/03/2026,Humana,5.00,10';
  const cancel = '1,00093720198,A,-30,02/03/2026,Humana,(5.00),10';
  assert.equal(read(sale, cancel).claims.length, 0);
  assert.equal(read(cancel, sale).claims.length, 0); // newest first
  assert.equal(read(sale, cancel, sale).claims.length, 1);
});

test('cancels the claim with the same amount when there are two', () => {
  const { claims } = read(
    '1,00093720198,A,30,02/03/2026,Humana,5.00,10', '1,00093720198,A,30,02/03/2026,Humana,6.00,10', '1,00093720198,A,-30,02/03/2026,Humana,-6.00,10',
  );
  assert.deepEqual(claims.map((c) => c.paid), [5]);
});

test('finds the headers under a report title, and asks for what it cannot find', () => {
  const table = readTable('CLAIMS REPORT\nPrinted today\n\nRx #,NDC,Drug,Qty,Date Filled,Third Party,Mystery,Cost\n1,00093720198,A,30,02/03/2026,Humana,5,10')!;
  const columns = guessColumns(table.headers);
  assert.equal(table.headers[0], 'Rx #');
  assert.deepEqual(missingColumns(columns), ['paid']);
  assert.equal(readClaims(table, { ...columns, paid: 6 }).claims.length, 1);
});

test('files with nothing in them are refused', () => {
  assert.equal(readTable(''), null);
  assert.equal(readTable('just some words'), null);
  assert.equal(tableFrom([['Rx', 'NDC', 'Drug']]), null);
});

test('the practice file needs a person to match two things, and then accounts for every row', () => {
  const table = readTable(practiceFile(sampleClaims(CSV), '2026-12-29'))!;
  const columns = guessColumns(table.headers);
  assert.deepEqual(missingColumns(columns), ['paid']);
  const matched = { ...columns, paid: table.headers.indexOf('TP Remit Amt') };
  assert.deepEqual(unknownPlans(table, matched).map((p) => p.name), ['BLUECROSS TN']);
  const { claims, skipped } = readClaims(table, matched, { 'BLUECROSS TN': 'Prime Therapeutics' });
  assert.equal(claims.length + skipped.length, table.rows.length);
  assert.ok(claims.length > 145);
  assert.ok(claims.every((claim) => claim.filled < '2026-12-29'));
});
