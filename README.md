# BuyPilot

[Português](README.pt-BR.md)

A purchasing agent for small businesses. Quotes arrive as an email, a WhatsApp
chat and a PDF. The agent reads them, builds a comparison with units and
freight normalised, flags what a buyer should check (an invalid CNPJ, a price
far from the others, a supplier who can't cover the quantity) and drafts the
message to the supplier. Nothing is sent until a person approves it.

Try it at **[buypilot-app.vercel.app/demo](https://buypilot-app.vercel.app/demo)**,
on fictional quotes, in one of two ways:

- **Demo:** prepared answers written for these quotes, replayed at the pace of
  a real run. Instant, and the same every time.
- **On this computer:** a small model (Qwen3.5 0.8B, about 550 MB, downloaded
  once) runs the whole analysis inside the browser, on WebGPU or, where there
  is none, WebAssembly. No account, no key, and the quotes never leave the
  page.

## How the work is split

The model reads and writes. Code does everything in between.

| Step | Who does it |
| --- | --- |
| Pick the lines of each quote that look like products, and match each to an ordered item by the words they share | code |
| Settle the lines code cannot (no shared word, a tie, two prices); read the terms: supplier, freight, payment, delivery, validity | Qwen3.5 0.8B, one small JSON answer per question |
| Turn them into a typed record: find the CNPJ, the line each value came from, pack sizes, quantities, validity dates | code |
| Find every cited passage in the original text | code |
| Validate CNPJ check digits | code |
| Convert units, add freight, apply free-freight thresholds | code |
| Flag risks: price vs. median, short quantity, late delivery, expiry | code |
| Split the purchase across suppliers without serious issues | code |
| Recommend a purchase from those facts | Qwen3.5 0.8B, streamed |
| Check every money value in the recommendation against the calculation | code |
| Draft the message to the supplier | Qwen3.5 0.8B; code writes it from the open points if the draft misses one or repeats itself |
| Send it | a person, after approving |

A 0.8B model reads well enough to pull a price out of a line, and not much
more: left alone it copies the price into the pack size, writes 0 where a quote
says nothing and invents quantities. Asked for the whole quote as one JSON
object, it left arrays open and ran out of tokens on 38 of 83 quotes. So code
does what it can check, and the model answers small questions about the rest,
one at a time. Each answer is checked against the text: a price counts only
if the line holds it. A pack size counts only if the item's
line says "caixa com 10" or "cx c/ 24", a quantity only if the line writes it
as one ("4 cx", "x13", the quantity column of a table), a validity date only
if the quote has a line about validity. What the model wrote that the quote does not support is dropped or
flagged, never shown as fact.

Two consequences shape the interface:

- **Every number can be traced to its source.** Each value carries the exact
  words it came from. Code looks for those words in the quote; a value whose words aren't there, or don't contain the number, is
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

Open http://localhost:3000/demo. Under "Como rodar", choose "Modelo neste computador"
to run the model in the browser; the first time it downloads about 550 MB from
Hugging Face, and the browser keeps it.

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

The demo endpoint allows six runs a minute per address
(`BUYPILOT_RUNS_PER_MINUTE`). The count is kept in memory, so on a serverless
host it caps bursts per instance rather than a global quota. Runs on the local
model never reach the server.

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
npm run eval                    # answer key against itself: checks the set and the grader
npm run eval -- --model local   # the model the page runs, here on the CPU (downloads it once)
```

CI runs the first on every push, so a broken case or grader fails the build.
A second workflow runs the local model over all 83 quotes on the runner's CPU
when the agent, the domain code or the evals change, and saves every case's
grade and latency to `evals/results/<prompt version>.json`. It reports against
the thresholds without failing the build: a 0.8B model is not expected to
reach them, and the numbers are the point. The tests also check that the
grader catches the mistakes it is meant to: a box price read as a unit price,
a product not requested matched to a missing item, an invalid CNPJ quietly
corrected, a cited passage that is not in the quote. And feeding the answer
key through the same parsing code as the model's answers, as if a perfect
model had written it, grades perfectly, so whatever the real model loses is
the model's.

| Prompt | Model | Fields | Hallucination | Risk recall | Risk precision | p50 latency |
| --- | --- | --- | --- | --- | --- | --- |
| local-v2 | Qwen3.5 0.8B (q4, CPU, 4 threads) | 61.5% | 4.8% | 40.8% | 77.8% | 49.9 s |
| local-v3 | Qwen3.5 0.8B (q4, CPU, 4 threads) | 97.5% | 7.2% | 99.0% | 97.1% | 11.8 s |

local-v2 asked for the whole quote in one JSON answer; 38 of the 83 came back
unreadable and count as zero. local-v3 asks the model only what code cannot settle. Every item, price, pack
size and quantity now grades right; what the model still gets wrong is in the
terms (supplier name, freight, payment days, delivery). Hallucination stays
above the 2% bar: in 6 of 83 quotes the model gave a term the quote does not
support. The check catches each one, and the page shows it as unverified
instead of as a fact.

## Stack

Next.js 16 (App Router, a route handler streaming NDJSON), React 19,
TypeScript strict, Zod, Transformers.js running Qwen3.5 0.8B in a web worker, and
[S-System](https://github.com/KaykeSiquara/s-system) for the interface.

## Not done yet

- Postgres with Drizzle, accounts, and uploading your own quotes (PDF and
  photo).
- Timing and memory on real phones and laptops; so far the model has run on
  a desktop CPU and in headless Chromium. There, without WebGPU and at low
  CPU priority, the whole demo (three quotes, recommendation, message) took
  21 minutes.

## Licence

MIT
