# RxRecoup

When a drug plan pays a pharmacy less than a generic drug cost to buy, the pharmacy can file a price appeal, called a MAC (maximum allowable cost) appeal. Each insurer has its own deadline, address and format. RxRecoup reads a pharmacy's claims, finds the ones paid below cost, works out which can still be appealed, and writes the appeal file for each insurer.

It is a portfolio project. It has never been used by a pharmacy, and it does not send anything.

![The claims dashboard with the sample data loaded](docs/dashboard.jpg)

## Run it

You need Node 20.9 or newer.

```bash
npm ci
npm run dev
```

Open http://localhost:3000 and choose **Load Sample Data**. Then, on the dashboard, tick some claims and choose **Generate Appeals**.

To check the code:

```bash
npm run build
npm run lint
npm run typecheck
npm test
```

## How it works

1. **Read the claims.** `src/lib/csv-parser.ts` reads a claims CSV and works out what each claim lost: cost minus what the plan paid.
2. **Apply the rules.** `src/lib/pbm-rules.ts` gives each claim a deadline. State law comes first, then the insurer's own rule. The pharmacy's state decides, not the patient's.
3. **Block what is too late.** A claim past its deadline is shown as expired. It cannot be selected, and the server refuses to write an appeal for it.
4. **Write the file.** `src/lib/appeal-generator.ts` writes a PDF letter for Humana (with a fax cover), Prime Therapeutics, CVS Caremark and Express Scripts, and a spreadsheet for OptumRx.

Claims are held in memory, so restarting the app clears them.

## The insurer rules

All sources were read on December 29, 2026. The links are in `src/lib/pbm-rules.ts` and in each claim's detail panel.

| Insurer | How to send | Insurer's own deadline | Where it was read | Not verified |
| --- | --- | --- | --- | --- |
| OptumRx | Its portal, on its own spreadsheet | 30 days from the fill | [OptumRx appeal guide](https://business.optum.com/en/support/professionalrx-resources/appeals-submission-guide.html) | Whether "30 days" means calendar days. The app assumes so, which is the shorter reading. |
| Humana | Fax 855-381-1332, email or portal | 60 calendar days | [Indiana Medicaid training](https://assets.humana.com/is/content/humana/Medicaid%20Pharmacy%20Orientation%20and%20Annual%20Provider%20Training_Indianapdf), [Michigan dual-eligible manual](https://assets.humana.com/is/content/humana/MIHKJ6YENpdf) | Whether other Humana plans use the same deadline. |
| Prime Therapeutics | MACAppeals@primetherapeutics.com or fax 877-823-6373 | 30 business days | [Provider manual, July 2026](https://www.primetherapeutics.com/documents/d/primetherapeutics/document-primeprovidermanual-july2026) | |
| CVS Caremark | Its portal | None given. The manual points to state law. | [Provider manual 2026](https://www.caremark.com/content/dam/enterprise/caremark/pdfs/pharmacists-and-medical-professionals/2026_caremark_provider_manual.pdf) | The deadline in every state except Tennessee. |
| Express Scripts | MACDepartment@express-scripts.com or its portal | None found | [Mississippi Board of Pharmacy contact list](https://www.mbp.ms.gov/sites/default/files/inline-images/PBM%20CONTACT%20INFORMATION%20FOR%20REIMBURSEMENT%20APPEALS_1.pdf) | The deadline in every state except Tennessee, and whether email is enough outside Mississippi. |

Tennessee is the only state whose law has been checked. [Its rule](https://www.law.cornell.edu/regulations/tennessee/Tenn-Comp-R-Regs-0780-01-95-.05) gives a pharmacy 7 business days, and it replaces the insurer deadlines above. The sample pharmacy is in Nashville, so every sample claim uses it.

When no deadline is known, the app says "Not found" and does not offer the claim for appeal.

## What is real and what is sample data

**Real:** the CSV reading, the underpayment math, the deadline checks and the generated files. The rules come from the sources above.

**Sample data:** the 500 claims, Main Street Pharmacy, and all 25 past appeals, including the money shown as recovered. `scripts/generate-synthetic-data.ts` makes the claims. Drug prices are rough figures. How often and how much claims are underpaid was chosen for the sample and says nothing about real insurers.

The sample uses a fixed demo date, February 26, 2026, shown at the top of every page, so the numbers are the same whenever you open it. Uploaded claims use today's date.

## Limits

- The letters use the app's own layout, not each insurer's form. Humana has its own form, and Caremark takes appeals through a form in its portal.
- OptumRx accepts only its own spreadsheet. The app's file has the same columns, so the rows need to be pasted into the OptumRx file. No insurer has reviewed any of these files.
- Business days skip weekends but not public holidays, so a deadline may show a little early.
- The app does not know which claims fall under a federal plan, where state law may not apply.
- Every appeal is written for the sample pharmacy in Tennessee, including appeals for uploaded claims.
- There is no sign-in and no protection for patient data. Do not upload real claims.

## The portal experiment

`/portal-demo` is an unlinked page from an early test. It sent a [TinyFish](https://docs.tinyfish.ai) web agent to read public OptumRx pages. It last ran in March 2026, no recording was kept, and it is switched off unless `TINYFISH_API_KEY` is set in `.env.local`. A run costs credits, and the page has no sign-in, so do not put this app online with a key set.
