# S-BuyPilot

[Português](README.pt-BR.md)

A purchasing agent for small businesses. Quotes arrive as an email, a WhatsApp
chat and a PDF. The agent reads them, builds a comparison with units and
freight normalised, flags what a buyer should check (an invalid CNPJ, a price
far from the others, a supplier who can't cover the quantity) and drafts the
message to the supplier. Nothing is sent until a person approves it.

The demo runs on fictional data and recorded model answers, so it works without
an API key and costs nothing: **[s-buypilot.vercel.app/demo](https://s-buypilot.vercel.app/demo)**

## How the work is split

The model reads and writes. Code does everything in between.

| Step | Who does it |
| --- | --- |
| Read each quote into a typed record | Claude Haiku 5.5, structured output checked with Zod |
| Find every cited passage in the original text | code |
| Validate CNPJ check digits | code |
| Convert units, add freight, apply free-freight thresholds | code |
| Flag risks: price vs. median, short quantity, late delivery, expiry | code |
| Split the purchase across suppliers without serious issues | code |
| Recommend a purchase from those facts | Claude Sonnet 5.5, streamed |
| Check every money value in the recommendation against the calculation | code |
| Draft the message to the supplier | Claude Sonnet 5.5 |
| Send it | a person, after approving |

Two consequences shape the interface:

- **Every number can be traced to its source.** The extraction returns, for
  each value, the exact words it came from. Code looks for those words in the
  quote; a value whose words aren't there, or don't contain the number, is
  flagged and kept out of the split purchase. In the comparison table each
  value has a numbered citation to its passage, and the passages are
  highlighted in the original quote.
- **The model never does arithmetic.** It gets the computed facts as text and
  is told to quote only those. After it writes, code checks every `R$` value
  and percentage it used. In the demo all nine are traced; a value it worked
  out on its own would be shown as unverified.

## Supervising the agent

- The plan is visible, with each step's state and result.
- Every tool call is listed with its input and output.
- Stop at any point. Take optional steps out of the plan, then resume: quotes
  already read are reused, not read again.
- The message to the supplier needs approval. The person can edit it first;
  the approval card then shows the agent's text next to theirs. Rejecting
  requires a reason.
- A decision history records who did what: the agent or the person.

## Run it

```sh
npm install
npm run dev
```

Open http://localhost:3000/demo.

Live mode calls Claude with the key typed in the page. It goes in a request
header and is not stored. To let a deploy use its own key instead, set
`ANTHROPIC_API_KEY` and `BUYPILOT_SERVER_KEY=on` (see `.env.example`).

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run eval
npm run build
npm run test:e2e   # after the build; first time: npx playwright install chromium
```

The unit tests cover CNPJ validation, evidence matching, the whole analysis on
the demo quotes, the pipeline (full run, removed steps, resume, refusal, stop),
the number tracing, the page state built from the event stream and the rate
limit. The Playwright tests run the demo in a browser on a production build,
at 1440 px and on a phone: a full run approved with an edited message, a
rejection that needs a reason, stopping, taking a step out of the plan and
resuming, no sideways scroll, and no axe violations in light and dark themes.

The analysis endpoint allows six runs a minute per address
(`BUYPILOT_RUNS_PER_MINUTE`). The count is kept in memory, so on a serverless
host it caps bursts per instance rather than a global quota; a deploy that pays
for live calls should back it with a shared store.

## Evals

The extraction is the step most likely to go wrong, and everything after it
trusts it. [`evals/`](evals) holds 83 fictional quotes with the reading a
careful buyer would make of each: the three demo quotes and 80 generated from a
fixed seed, so the set only changes when the generator does. They are in
[`evals/cases.json`](evals/cases.json) to read.

The generated quotes carry the traps found in real ones: prices per box when
the request counts units, a 500 g pack when the request counts kilos, no
quantity in a WhatsApp message, items the supplier does not have, a product
nobody asked for, an invalid or missing CNPJ, free freight above "2 mil",
validity given in days, an expired quote, delivery in days without saying
which kind.

Grading is code, not a model:

| Measure | How | Pass |
| --- | --- | --- |
| Field accuracy | Price, pack size and quantity per requested item, items correctly absent, supplier, CNPJ, freight, payment, delivery, validity | ≥ 95% |
| Hallucination | Share of quotes with a value whose cited words are not in the quote, or do not contain it; the same check the app shows on screen | ≤ 2% |
| Risk recall | The real analysis run on the extraction finds the risks the answer key has: invalid CNPJ, missing item, short quantity, late delivery, expiry | ≥ 95% |
| Risk precision | and flags nothing the answer key does not | ≥ 90% |

```sh
npm run eval                    # answer key against itself: checks the set and the grader, free
npm run eval -- --model live    # Claude Haiku 5.5, needs ANTHROPIC_API_KEY, billed
```

CI runs the first on every push, so a broken case or grader fails the build.
The live run is a manual workflow (it costs money); it fails below the
thresholds and saves every case's grade, the tokens and the latency to
`evals/results/<prompt version>.json`. The tests also check that the grader
catches the mistakes it is meant to: a box price read as a unit price, a
product not requested matched to a missing item, an invalid CNPJ quietly
corrected, a cited passage that is not in the quote.

| Prompt | Model | Fields | Hallucination | Risk recall | Risk precision | p50 latency |
| --- | --- | --- | --- | --- | --- | --- |
| extract-v1 | Claude Haiku 5.5 | not run yet | | | | |

## Stack

Next.js 16 (App Router, a route handler streaming NDJSON), React 19,
TypeScript strict, Zod, the Anthropic TypeScript SDK and
[S-System](https://github.com/KaykeSiquara/s-system) for the interface.

## Not done yet

- Postgres with Drizzle, accounts, and uploading your own quotes (PDF and
  photo).
- A first live eval run, to fill in the results table above.

## Licence

MIT
