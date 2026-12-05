# Product

<!-- impeccable:product-schema 1 -->

> Written from the repository (README, code, tests) without an interview.
> Lines marked *(inferred)* are reasonable readings of the code, not facts the
> owner confirmed.

## Platform

web

## Users

Owners and buyers at small Brazilian businesses who collect quotes from
several suppliers by email, WhatsApp and PDF, and compare them by hand in a
spreadsheet. Secondary audience: hiring managers and engineers reading the
project as a portfolio piece *(inferred from the plan and the demo-only data)*.

## Product Purpose

An agent reads the quotes, builds a comparison with units and freight
normalised, flags what the buyer should check (invalid CNPJ, a price far from
the others, a supplier who can't cover the quantity, late delivery, expiry) and
drafts the message to the supplier. Nothing is sent until a person approves it.
Success: the buyer decides faster and catches the agent's mistakes instead of
trusting it blindly.

## Positioning

The model only reads and writes; code does every calculation and check, and
every number in the result traces back to the line of the quote it came from.
It runs either on recorded answers or on a 0.8B model inside the browser, so it
needs no account, key or server-side AI.

## Operating Context

- Quotes arrive as an email, a WhatsApp chat and a PDF, in Portuguese.
- The person watches the plan run step by step, can stop it, drop a step and
  resume without re-reading, and must approve or reject (with a reason) before
  any message goes out.
- Two modes: the demo (recorded answers, instant) and "on this computer"
  (Qwen3.5 0.8B, about 550 MB, WebGPU or WebAssembly).

## Capabilities and Constraints

- Next.js 16 with cache components, routes under `/pt` and `/en`; Vercel.
- UI built with S-System (`@kaykesiquara/s-system`).
- Interface in Brazilian Portuguese and English; supplier quotes and the
  supplier message stay in Portuguese, because the suppliers are Brazilian.
- Light and dark themes; separate phone and desktop layouts for the demo.
- Free tiers only: no paid API calls in the public demo.

## Evidence on Hand

- Eval: 83 fictional quotes with an answer key; 97.5% field accuracy and 99%
  risk detection (see the README and `evals/`).
- Demo data in `src/demo/` is fictional. No customers, testimonials or user
  research exist yet; do not invent them.

## Product Principles

1. A person approves every action that leaves the page.
2. Every number can be traced to its source line.
3. Code computes; the model reads and writes.
4. Show the agent's work: plan, tool calls, who decided what.

## Accessibility & Inclusion

WCAG 2.2 AA in both themes and both languages, checked by axe in the E2E
suite; keyboard and screen-reader use of the whole run, including stop,
resume and approve.
