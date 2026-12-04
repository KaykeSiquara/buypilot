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
npm run build
```

The tests cover CNPJ validation, evidence matching, the whole analysis on the
demo quotes, the pipeline (full run, removed steps, resume, refusal, stop), the
number tracing and the page state built from the event stream. The demo page
has no axe violations in light and dark themes, at 375 and 1440 px.

## Stack

Next.js 16 (App Router, a route handler streaming NDJSON), React 19,
TypeScript strict, Zod, the Anthropic TypeScript SDK and
[S-System](https://github.com/KaykeSiquara/s-system) for the interface.

## Not done yet

- Postgres with Drizzle, accounts, and uploading your own quotes (PDF and
  photo).
- An eval set of 60 to 100 fictional quotes with answers, run in CI.
- Playwright end-to-end tests and rate limiting for the public demo.

## Licence

MIT
