import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestTable, guessColumns, mergeClaims, missingColumns, planNames, readClaims, readTable, tableFrom, tidyDrafts, isMedicare } from '@/lib/import';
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
  assert.deepEqual(skipped.map((s) => s.line), [2, 4, 5, 6, 7, 8]); // the latest copy of a repeated row is the one kept
  assert.match(skipped[0]!.reason, /line 3/);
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
  assert.deepEqual(planNames(table, matched).filter((p) => !p.guess).map((p) => p.name), ['BLUECROSS TN']);
  const { claims, skipped } = readClaims(table, matched, { 'BLUECROSS TN': 'Prime Therapeutics' });
  assert.equal(claims.length + skipped.length, table.rows.length);
  assert.ok(claims.length > 145);
  assert.ok(claims.every((claim) => claim.filled < '2026-12-29'));
});

test('a rebilled claim survives when the newest row comes first', () => {
  const row = (paid: string, quantity = 30) => `1,00093720198,A,${quantity},02/03/2026,Humana,${paid},10`;
  assert.deepEqual(read(row('7.00'), row('-5.00', -30), row('5.00')).claims.map((c) => c.paid), [7]);
  assert.deepEqual(read(row('5.00'), row('-5.00', -30), row('7.00')).claims.map((c) => c.paid), [7]);
  // With no amount to match on, the order of the dates says which claim is the older one
  const newer = '9,00093720198,B,30,02/09/2026,Humana,5,10';
  const older = '8,00093720198,B,30,02/01/2026,Humana,5,10';
  assert.ok(read(newer, row('7.00'), row('0', -30), row('5.00'), older).claims.some((c) => c.paid === 7));
  assert.ok(read(older, row('5.00'), row('0', -30), row('7.00'), newer).claims.some((c) => c.paid === 7));
});

test('a second file cancels, corrects and repeats what is already saved', () => {
  const saved = read('1,00093720198,A,30,02/03/2026,Humana,5,10', '2,00093720198,A,30,02/03/2026,Humana,5,60', '3,00093720198,A,30,02/03/2026,Humana,5,10', '4,00093720198,A,30,02/03/2026,Humana,5,10').claims;
  const next = read(
    '1,00093720198,A,-30,02/03/2026,Humana,-5,10', // cancelled on its own
    '2,00093720198,A,30,02/03/2026,Humana,5,20.5', // cost corrected
    '3,00093720198,A,30,02/03/2026,Humana,5,10', // the same again
    '4,00093720198,A,30,02/03/2026,Humana,5,10', '4,00093720198,A,-30,02/03/2026,Humana,-5,10', // repeated and cancelled in the new file
    '5,00093720198,A,30,02/03/2026,Humana,5,10', // new
    '6,00093720198,A,-30,02/03/2026,Humana,-5,10', // cancels nothing
  );
  const merged = mergeClaims(saved, next);
  assert.deepEqual([merged.added, merged.changed, merged.same, merged.cancelled, merged.unmatched], [1, 1, 1, 2, [8]]);
  assert.deepEqual(merged.claims.map((c) => c.rx), ['2', '3', '5']);
  assert.equal(merged.claims[0]!.cost, 20.5);
});

test('the patient\'s share counts as money the pharmacy received', () => {
  const table = readTable(`${HEAD},Copay\n1,00093720198,A,30,02/03/2026,Humana,1.00,5.00,10.00\n2,00093720198,A,30,02/03/2026,Humana,1.00,5.00,\n3,00093720198,A,30,02/03/2026,Humana,1.00,5.00,free`)!;
  const { claims, skipped } = readClaims(table, guessColumns(table.headers));
  assert.deepEqual(claims.map((c) => [c.paid, c.patient]), [[11, 10], [1, undefined]]);
  assert.match(skipped[0]!.reason, /"free"/);
});

test('only Prime Therapeutics itself is taken for Prime, and a guess can be overruled', () => {
  const row = (rx: number, plan: string) => `${rx},00093720198,A,30,02/03/2026,${plan},5,10`;
  const table = readTable([HEAD, row(1, 'TRICARE PRIME'), row(2, 'PRIME THERAPEUTICS'), row(3, 'Prime'), row(4, 'HUMANA MILITARY')].join('\n'))!;
  assert.deepEqual(planNames(table, guessColumns(table.headers)).map((p) => p.guess), [null, 'Prime Therapeutics', 'Prime Therapeutics', 'Humana']);
  assert.deepEqual(readClaims(table, guessColumns(table.headers), { 'HUMANA MILITARY': null }).claims.map((c) => c.rx), ['2', '3']);
});

test('a claim filled after today is named, not hidden', () => {
  const table = readTable(`${HEAD}\n1,00093720198,A,30,02/03/2026,Humana,1,5`)!;
  assert.match(readClaims(table, guessColumns(table.headers), {}, '2026-02-02').skipped[0]!.reason, /after today/);
});

test('a workbook with a cover page still finds the claims', () => {
  const table = bestTable([[['Main Street', 'Report'], ['Printed', 'today']], [HEAD.split(','), ['1', '00093720198', 'A', '30', '2026-02-03', 'Humana', '1', '5']]]);
  assert.equal(table!.headers[0], 'Rx Number');
});

const row = (rx: string, paid: string, change: { quantity?: number; cost?: string; plan?: string } = {}) =>
  `${rx},00093720198,A,${change.quantity ?? 30},02/03/2026,${change.plan ?? 'Humana'},${paid},${change.cost ?? '20'}`;
const back = (rx: string, paid: string) => row(rx, paid, { quantity: -30 });

test('a rebill in a later file replaces the claim it cancelled', () => {
  const later = read(back('1', '-10'), row('1', '15'));
  const merged = mergeClaims(read(row('1', '10')).claims, later);
  assert.deepEqual(merged.claims.map((c) => c.paid), [15]);
  assert.deepEqual([merged.changed, merged.cancelled, merged.unmatched], [1, 0, []]);
});

test('overlapping files never take out the claim that still stands', () => {
  const first = read(row('1', '10'), back('1', '-10'), row('1', '12')).claims;
  assert.deepEqual(first.map((c) => c.paid), [12]);
  assert.deepEqual(mergeClaims(first, read(back('1', '-10'), row('1', '12'))).claims.map((c) => c.paid), [12]);
  assert.deepEqual(mergeClaims(first, read(row('1', '10'), back('1', '-10'))).claims.map((c) => c.paid), [12]); // an older file, imported late
});

test('reading the same file again with the copay column corrects the claims and does not double them', () => {
  const table = readTable(`${HEAD},Copay\n${row('1', '10')},5\n${row('2', '10')},10`)!;
  const columns = guessColumns(table.headers);
  const without = readClaims(table, { ...columns, patient: undefined }).claims;
  const merged = mergeClaims(without, readClaims(table, columns));
  assert.deepEqual(merged.claims.map((c) => c.paid), [15, 20]);
  assert.deepEqual([merged.added, merged.changed], [0, 2]);
});

test('claims in a sent appeal stay as they were sent, and drafts drop what no longer fits', () => {
  const saved = read(row('1', '10'), row('2', '10'), row('3', '10'), row('4', '10'), row('5', '10')).claims;
  const id = (n: number) => saved[n - 1]!.id;
  const appeal = (name: string, claimIds: string[], sent: string | null) => ({ id: name, plan: 'Humana' as const, claimIds, created: '2026-02-04', sent, answered: null, answers: {}, reviewAsked: null, reviewAnswered: null });
  const appeals = [appeal('sent', [id(1), id(2)], '2026-02-05'), appeal('draft', [id(3), id(4), id(5)], null)];
  const next = read(back('1', '-10'), row('1', '20'), back('2', '-10'), row('3', '10', { cost: '8' }), row('4', '10', { plan: 'Caremark' }), row('5', '10', { cost: '25' }));
  const merged = mergeClaims(saved, next, new Set(appeals[0]!.claimIds));
  assert.equal(merged.locked, 2);
  assert.deepEqual(merged.claims.slice(0, 2), saved.slice(0, 2));
  const after = tidyDrafts(appeals, merged.claims);
  assert.deepEqual(after.map((a) => a.claimIds), [[id(1), id(2)], [id(5)]]);
});

test('a reversal is matched with or without the copay, and one fill billed to two plans is left out', () => {
  const table = (...rows: string[]) => { const t = readTable([`${HEAD},Copay`, ...rows].join('\n'))!; return readClaims(t, guessColumns(t.headers)); };
  assert.equal(table(`${row('1', '10')},5`, `${back('1', '-10')},`).claims.length, 0);
  assert.equal(table(`${row('1', '10')},5`, `${back('1', '-15')},`).claims.length, 0);
  const two = read(row('1', '10'), row('1', '3', { plan: 'Caremark' }));
  assert.equal(two.claims.length, 0);
  assert.match(two.skipped[0]!.reason, /two plans/);
});

test('Medicare plans are recognized by name or processor code', () => {
  assert.equal(isMedicare('HUMANA PART D', ''), true);
  assert.equal(isMedicare('SILVERSCRIPT', 'MEDDADV'), true);
  assert.equal(isMedicare('CAREMARK PCS', 'ADV'), false);
});
