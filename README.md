# RxRecoup

When a patient fills a prescription, their drug plan pays the pharmacy back. Sometimes it pays less than the drug cost. The pharmacy can object, but each state and each plan has its own deadline, and some are as short as 7 business days.

RxRecoup reads a pharmacy's claims, shows what can still be won back and what is lost after today, writes the appeal for each plan, and keeps track of the answers.

It is a portfolio project. No pharmacy has used it, and it does not send anything.

![The desk: money that can still be won back, drawn by deadline](docs/screenshots/desk-laptop.jpg)

## Run it

You need Node 22.13 or newer.

```bash
npm ci && npm run dev
```

Open http://localhost:3000. It starts on sample claims, with no account or key needed. **How it works** explains the idea in four steps.

To check the code:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## What it does

- **Desk.** Every underpaid claim is a block standing on its last day to appeal. Change the state or move the day, and the blocks move with the law. Tick claims and it writes one appeal for each plan.
- **Appeals.** Shows the real letter or spreadsheet before you download it, where to send it, and what to attach. It then tracks the day an answer is due and what was paid, refused or paid only in part. Where a state reviews refusals, it writes the summary for the state. In Tennessee, where a late answer counts as a win for the pharmacy, it writes that letter too.
- **Patterns.** Shows drugs that one plan keeps underpaying, and drugs that were underpaid again after a won appeal.
- **Rules.** Lists every deadline with a link to its source, and says what could not be confirmed.
- **Add claims.** Reads a CSV or Excel export. It guesses the columns, asks about what it cannot place, and gives a reason for every row it skips. A later file adds to the first one, updates claims that changed, and takes out cancelled ones. Claims in an appeal that was already sent stay as they were. There is a messy practice file to try.

![An appeal, with the letter the plan would get](docs/screenshots/appeal-laptop.jpg)

## How it works

Everything runs in the browser. Claims are not uploaded, and are saved in that browser only.

| File | Job |
| --- | --- |
| `src/lib/import.ts` | Turns an export into claims |
| `src/lib/desk.ts` | Works out where each claim and appeal stands on a given day |
| `src/lib/state-laws.ts`, `src/lib/plans.ts` | The rules and their sources |
| `src/lib/documents.ts` | Writes the letters and the OptumRx spreadsheet |
| `src/lib/prices.ts` | Compares a payment with the national average cost |

State law sets the deadline. If it has none, or the state was not checked, the plan's own deadline is used. If neither gives one, the app says so and shows no date. Mississippi shows none either, because some plans publish a longer deadline than its law allows.

## What is real and what is made up

**Real:** the state laws, the plans' rules, the Tennessee audit results, and the average drug costs. The laws and rules were read on December 29, 2026. The costs come from [NADAC](https://data.medicaid.gov/nadac), a weekly federal survey of what pharmacies pay. `npm run prices` downloads the latest week.

**Made up:** Main Street Pharmacy, its 500 claims, and its past appeals with their answers. How often each plan underpays in the sample was chosen for the demo and says nothing about the real plans. `scripts/make-sample.ts` makes the claims, starting from real average costs. The sample opens on February 26, 2026, so it looks the same whenever you run it.

"Strong evidence" means the plan paid less than the average pharmacy's cost. That is this app's reading. It does not predict who wins.

## Limits

- 18 states were checked. California and Georgia were read on unofficial copies. This is not legal advice.
- State law may not apply to federal or self-funded plans, and the app cannot tell which claims those are.
- A prescription billed to two plans is left out, because the app cannot work out the loss.
- The amount paid has to include the patient's copay, or have it in a column of its own. Otherwise a claim can look underpaid when it was not.
- Tennessee also wants an appeal form for each claim. The app links to the form but does not fill it in, because the form asks for patient details that the app does not collect.
- Deadlines are counted from the fill date and do not skip holidays, so they can show a little early. A contract may give longer.
- The letters use the app's own layout, and no plan has reviewed them. OptumRx only accepts its own spreadsheet, so the rows have to be pasted into it. CVS Caremark takes appeals through a form in its portal.
- There is no sign-in. Anyone using the same browser can see the claims saved in it.
- Many pharmacies have a group that files appeals for them, and other tools exist, such as Pharmacy Marketplace and Cardinal Health's MAC Advantage.
