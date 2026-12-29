'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import StateSelect from '@/components/StateSelect';
import { useStore } from '@/components/store';
import { formatDay, toDay } from '@/lib/dates';
import { FIELDS, guessColumns, lineList, missingColumns, readClaims, readTable, skippedSummary, tableFrom, unknownPlans, type Columns, type Field, type Table } from '@/lib/import';
import { count, money, total } from '@/lib/money';
import { practiceFile } from '@/lib/practice';
import { SAMPLE_PHARMACY, sampleClaims } from '@/lib/sample';
import { PLANS, type Pharmacy, type Plan } from '@/lib/types';

const EMPTY: Pharmacy = { name: '', npi: '', ncpdp: '', state: '', phone: '', fax: '', email: '', address: '' };

const DETAILS: { key: Exclude<keyof Pharmacy, 'state' | 'name'>; label: string; type?: string }[] = [
  { key: 'npi', label: 'NPI' },
  { key: 'ncpdp', label: 'NCPDP number' },
  { key: 'phone', label: 'Phone', type: 'tel' },
  { key: 'fax', label: 'Fax', type: 'tel' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'address', label: 'Address' },
];

const INPUT = 'mt-1 h-11 w-full rounded-md border border-line bg-white px-3';

async function readFile(file: File): Promise<Table | null> {
  if (!/\.xlsx$/i.test(file.name)) return readTable(await file.text());
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  // Excel dates arrive at midnight UTC, so they are read in UTC to keep the day
  return tableFrom(rows.map((row) => row.map((cell) => (cell instanceof Date ? cell.toISOString().slice(0, 10) : cell === null ? '' : String(cell)))));
}

export default function ImportPage() {
  const { own, workspace, importOwn, deleteOwn } = useStore();
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; table: Table; madeUp: boolean } | null>(null);
  const [columns, setColumns] = useState<Columns>({});
  const [planChoices, setPlanChoices] = useState<Record<string, Plan>>({});
  const [pharmacy, setPharmacy] = useState<Pharmacy>(EMPTY);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);

  const missing = missingColumns(columns);
  const result = useMemo(() => (file && missingColumns(columns).length === 0 ? readClaims(file.table, columns, planChoices) : null), [file, columns, planChoices]);
  const unknown = file ? unknownPlans(file.table, columns) : [];
  const underpaid = result?.claims.filter((claim) => claim.cost > claim.paid) ?? [];

  function open(name: string, table: Table | null, madeUp: boolean) {
    if (!table) {
      setError(`${name} has no rows under a header. Export the claims report as CSV or Excel and try again.`);
      return;
    }
    setError('');
    setFile({ name, table, madeUp });
    setColumns(guessColumns(table.headers));
    setPlanChoices({});
    setPharmacy(own && own.madeUp === madeUp ? own.pharmacy : madeUp ? SAMPLE_PHARMACY : EMPTY);
  }

  async function choose(picked: File | undefined) {
    if (!picked) return;
    if (!/\.(csv|txt|xlsx)$/i.test(picked.name)) {
      setError(`${picked.name} is not a CSV or Excel (.xlsx) file.`);
      return;
    }
    try {
      open(picked.name, await readFile(picked), false);
    } catch {
      setError(`${picked.name} could not be read. It may be damaged or locked with a password.`);
    }
  }

  async function practice() {
    const response = await fetch('/sample-data/claims.csv');
    if (!response.ok) { setError('The practice file did not load. Reload the page and try again.'); return; }
    open('practice-export.csv', readTable(practiceFile(sampleClaims(await response.text()), toDay(new Date()))), true);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!result || !file) return;
    importOwn(pharmacy, result.claims, file.madeUp);
    router.push('/');
  }

  const example = (field: Field) => {
    const column = columns[field];
    return column === undefined ? '' : (file?.table.rows.find(({ cells }) => cells[column])?.cells[column] ?? '');
  };

  return (
    <>
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-6 pb-20 sm:px-8 sm:py-8">
        <h1 className="wide text-3xl font-extrabold sm:text-4xl">Add claims</h1>
        <p className="mt-2 text-lg text-soft">Export paid claims from your pharmacy software. The file is read in this browser and is not uploaded.</p>

        <label
          onDragOver={(event) => { event.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); void choose(event.dataTransfer.files[0]); }}
          className={`mt-6 block cursor-pointer border-2 border-dashed p-8 text-center has-focus-visible:outline-3 has-focus-visible:outline-go ${over ? 'border-go bg-white' : 'border-soft/50 bg-label'}`}
        >
          <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ''; }} />
          <span className="text-xl font-bold">{file ? file.name : 'Drop a CSV or Excel file here'}</span>
          <span className="mt-1 block font-semibold text-go underline">{file ? 'Choose another file' : 'Choose a file'}</span>
        </label>
        {error && <p role="alert" className="mt-3 font-semibold text-stop">{error}</p>}
        {!file && (
          <p className="mt-4">
            No file at hand?{' '}
            <button type="button" onClick={() => void practice()} className="font-semibold text-go underline">Try a messy practice file</button>
          </p>
        )}

        {file && (
          <form onSubmit={save}>
            <Section title={missing.length > 0 ? `Which column is ${FIELDS[missing[0]!].label.toLowerCase()}?` : 'Columns'}>
              <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {(Object.keys(FIELDS) as Field[]).map((field) => {
                  const lacks = missing.includes(field);
                  return (
                    <li key={field}>
                      <label className="font-semibold" htmlFor={`column-${field}`}>{FIELDS[field].label}{!FIELDS[field].required && <span className="font-normal text-soft"> (optional)</span>}</label>
                      <select
                        id={`column-${field}`}
                        value={columns[field] ?? ''}
                        onChange={(event) => setColumns({ ...columns, [field]: event.target.value === '' ? undefined : Number(event.target.value) })}
                        className={`${INPUT} ${lacks ? 'border-2 border-soon' : ''}`}
                      >
                        <option value="">{lacks ? 'Choose a column' : 'Not in this file'}</option>
                        {file.table.headers.map((header, i) => <option key={i} value={i}>{header || `Column ${i + 1}`}</option>)}
                      </select>
                      {example(field) && <span className="mt-1 block truncate text-sm text-soft">First value: {example(field)}</span>}
                    </li>
                  );
                })}
              </ul>
            </Section>

            {unknown.length > 0 && (
              <Section title="Who runs these plans?">
                <p className="mb-3 text-soft">The company is often printed on the back of the member&apos;s card. Rows left unmatched are skipped.</p>
                <ul className="space-y-3">
                  {unknown.map(({ name, rows }) => (
                    <li key={name} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <label htmlFor={`plan-${name}`} className="min-w-52 flex-1 font-semibold">{name} <span className="font-normal text-soft">{count(rows, 'row')}</span></label>
                      <select
                        id={`plan-${name}`}
                        value={planChoices[name] ?? ''}
                        onChange={(event) => {
                          const next = { ...planChoices };
                          const plan = PLANS.find((p) => p === event.target.value);
                          if (plan) next[name] = plan; else delete next[name];
                          setPlanChoices(next);
                        }}
                        className="h-11 w-full rounded-md border border-line bg-white px-3 sm:w-64"
                      >
                        <option value="">Skip these rows</option>
                        {PLANS.map((plan) => <option key={plan} value={plan}>{plan}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {result && (
              <Section title={`${count(result.claims.length, 'claim')} read, ${result.skipped.length} skipped`}>
                {result.claims.length > 0 && (
                  <p>
                    {underpaid.length} paid below cost, {money(total(underpaid.map((claim) => claim.cost - claim.paid)))} in all.{' '}
                    Filled {formatDay(result.claims.reduce((a, c) => (c.filled < a ? c.filled : a), '9999'), 'MMM d, yyyy')} to {formatDay(result.claims.reduce((a, c) => (c.filled > a ? c.filled : a), ''), 'MMM d, yyyy')}.
                  </p>
                )}
                {result.skipped.length > 0 && (
                  <ul className="mt-3 divide-y divide-line border-y border-line">
                    {skippedSummary(result.skipped).map(({ reason, lines }) => (
                      <li key={reason} className="flex flex-wrap justify-between gap-x-6 py-2"><span className="font-medium">{reason}</span><span className="text-soft">{lineList(lines)}</span></li>
                    ))}
                  </ul>
                )}
              </Section>
            )}

            {result && result.claims.length > 0 && (
              <Section title="The pharmacy on the letters">
                <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                  <label className="font-semibold">Name
                    <input required value={pharmacy.name} onChange={(event) => setPharmacy({ ...pharmacy, name: event.target.value })} className={`${INPUT} font-normal`} />
                  </label>
                  <div>
                    <label htmlFor="pharmacy-state" className="font-semibold">State</label>
                    <StateSelect id="pharmacy-state" value={pharmacy.state} onChange={(state) => setPharmacy({ ...pharmacy, state })} className={INPUT} />
                  </div>
                  {DETAILS.map(({ key, label, type }) => (
                    <label key={key} className="font-semibold">{label} <span className="font-normal text-soft">(optional)</span>
                      <input type={type ?? 'text'} value={pharmacy[key]} onChange={(event) => setPharmacy({ ...pharmacy, [key]: event.target.value })} className={`${INPUT} font-normal`} />
                    </label>
                  ))}
                </div>
                {own && own.madeUp !== file.madeUp && <p className="mt-4 text-soft">This replaces the {own.madeUp ? 'practice claims' : 'claims you added before, with their appeals'}.</p>}
                <button disabled={!pharmacy.name.trim() || !pharmacy.state} className="press mt-6 h-12 rounded-md bg-go px-6 text-lg font-bold text-white hover:bg-bottle disabled:opacity-40">
                  Put {count(result.claims.length, 'claim')} on the desk
                </button>
              </Section>
            )}
          </form>
        )}

        {own && !file && (
          <Section title={own.madeUp ? 'Practice claims in this browser' : 'Your claims in this browser'}>
            <p>{count(own.claims.length, 'claim')} and {count(own.appeals.length, 'appeal')} for {own.pharmacy.name}.</p>
            <button
              type="button"
              onClick={() => { if (window.confirm(`Delete ${count(own.claims.length, 'claim')} and ${count(own.appeals.length, 'appeal')} from this browser? This cannot be undone.`)) deleteOwn(); }}
              className="press mt-3 h-11 rounded-md border-2 border-stop px-4 font-bold text-stop"
            >
              Delete them
            </button>
            {workspace !== own && <p className="mt-3 text-sm text-soft">You are looking at the sample now. Use the button at the top to go back.</p>}
          </Section>
        )}
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-10"><h2 className="mb-3 text-2xl font-extrabold">{title}</h2>{children}</section>;
}
