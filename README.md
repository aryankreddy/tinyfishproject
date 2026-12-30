# RxRecoup

RxRecoup helps independent pharmacies win back money that drug plans underpaid them.

When a patient fills a prescription, their drug plan pays the pharmacy back. Sometimes it pays less than the drug cost. The pharmacy can object, but only for a short time. In Tennessee it has 7 business days. In Kentucky it has 60 days.

RxRecoup finds the underpaid prescriptions, shows the last day to object to each one, and writes the appeal for each plan.

![Moving a sample pharmacy from Kentucky to Tennessee, then dragging the date to see what runs out](docs/demo.gif)

It is a working prototype on made-up claims. No pharmacy has used it, and it does not send anything.

## Why it matters

Since January 2023, [Tennessee law](https://publications.tnsosfiles.com/acts/112/pub/pc1070.pdf) has said a plan cannot pay a pharmacy less than its actual cost for a drug. It still happens, and the pharmacy has to appeal to get the difference.

Appeals can work, but a refusal is often where they stop. Tennessee audits the companies that run drug plans, and its reports count what happened to price appeals:

| Plan | Year | Appeals the plan refused | Refusals the state overturned, of those it reviewed |
| --- | --- | --- | --- |
| [Express Scripts](https://www.tn.gov/content/dam/tn/commerce/documents/insurance/companyexam/ExpressScriptsAdminLLC%20-EXAM04102025.pdf) | 2023 | 7,266 of 8,714 (83%) | 209 of 245 (85%) |
| [OptumRx](https://www.tn.gov/content/dam/tn/commerce/documents/insurance/pbm/pbm-audit-actions/OptumAuditReport_20260220.pdf) | 2024 | 8,793 of 17,405 (51%) | 56 of 154 (36%) |
| [CVS Caremark](https://www.tn.gov/content/dam/tn/commerce/documents/insurance/pbm/pbm-audit-actions/CaremarkReportAuditPackage_20260212.pdf) | 2024 | 1,710 of 11,402 (15%) | 54 of 259 (21%) |

Few refusals got that far. The state reviewed 3% of Express Scripts' refusals, 2% of OptumRx's and 15% of CVS Caremark's. Each win is small, with a median between $12.64 and $21.36 in the same reports, so an appeal has to be quick to be worth writing.

The deadline matters as much as the price. On the first day of the sample, the same pharmacy could still win back $2,079 under Kentucky law and $570 under Tennessee law.

## Run it

You need Node 22.13 or newer.

```bash
npm ci && npm run dev
```

Open http://localhost:3000. It starts on the sample pharmacy, with no account or key.

## What it does

**Claims.** The chart puts each underpaid claim on its last day to appeal. Blue can still be won back, red closes today, and grey is too late. Pick another state, or drag today along the chart, and the money moves with the law. Tick claims and it writes one appeal for each plan.

**Appeals.** Shows the real letter beside the steps for sending it: where it goes, which invoices to attach, and the day an answer is due. When the plan answers, you record what it paid. If it refuses, RxRecoup writes the request for the state to review it. In Tennessee a late answer counts as a win, and it writes that letter too.

**Deadlines.** Lists every deadline it uses with a link to the source, and says what could not be confirmed.

**Add claims.** Reads a CSV or Excel export. It guesses the columns, asks about what it cannot place, and gives a reason for every row it skips. There is a messy practice file to try.

![An appeal, with the letter the plan would get](docs/screenshots/appeal-laptop.jpg)

## How it works

It is a Next.js app that runs in the browser. Claims are not uploaded, and are saved in that browser only.

```
src/app/          one folder per screen
src/components/   the chart, the appeal, and the shared controls
src/lib/
  import.ts       turns an export into claims
  desk.ts         works out where each claim and appeal stands on a given day
  state-laws.ts   18 states: deadlines, reviews and sources
  plans.ts        five plans: where appeals go, their own deadlines and sources
  documents.ts    writes the letters and the OptumRx spreadsheet
  prices.ts       compares a payment with the national average cost
scripts/          makes the sample claims, downloads new average costs
tests/            deadlines, imports, letters
```

State law sets the deadline. If it has none, or the state was not checked, the plan's own deadline is used. If neither gives one, the app says so and shows no date.

To check the code:

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

## What is real and what is made up

**Real:** the state laws, the plans' rules, the Tennessee audit results, and the average drug costs. The laws and rules were read on December 29, 2026. The costs come from [NADAC](https://www.medicaid.gov/medicaid/nadac), a weekly federal survey of what pharmacies pay. `npm run prices` downloads the latest week of 2026.

**Made up:** Main Street Pharmacy, its 500 claims, and its past appeals with their answers. How often each plan underpays in the sample was chosen for the demo and says nothing about the real plans. The sample opens on February 26, 2026, so it looks the same whenever you run it.

## Limits

**The law**

- 18 states were checked. California and Georgia were read on unofficial copies. This is not legal advice.
- State law may not apply to federal or self-funded plans. Tennessee's leaves out Medicare drug plans, and in 2026 [a federal appeals court](https://law.justia.com/cases/federal/appellate-courts/ca6/25-5416/25-5416-2026-04-07.html) blocked other parts of its pharmacy law for self-funded employer plans. The app spots Medicare plans by name or processor code, and counts Humana as Medicare because it left employer insurance in 2025. It uses the plan's own deadline for them. It cannot spot self-funded plans.
- Deadlines count from the fill date and do not skip holidays, so they can show a little early. A contract may give longer. Some states count from the day the claim was billed, so a claim billed before it was filled closes earlier than shown.
- Mississippi shows no date, because some plans publish a longer deadline than its law allows.

**The claims**

- A prescription billed to two plans is left out, because the app cannot work out the loss.
- The amount paid has to include the patient's copay, or have it in a column of its own. Otherwise a claim can look underpaid when it was not.
- There is no sign-in. Anyone using the same browser can see the claims saved in it.

**The appeals**

- No plan, lawyer or pharmacist has reviewed the letters. I checked the Tennessee ones line by line against the state's law and rules.
- The Express Scripts contacts come from Mississippi documents and may differ elsewhere.
- OptumRx only accepts its own spreadsheet, so the rows have to be pasted into it. CVS Caremark takes appeals through a form in its portal.
- Tennessee also wants an appeal form for each claim. The app links to it but does not fill it in, because the form asks for patient details that the app does not collect.

Other tools do this for working pharmacies, such as Pharmacy Marketplace and Cardinal Health's MAC Advantage. Many pharmacies also have a group that files appeals for them.
