// Runs the eval set against the thresholds.
//
//   npm run eval                      oracle: the answer key itself; checks the set and the grader
//   npm run eval -- --model local     the small model the page runs, here on the CPU (downloads it once)
//   npm run eval -- --model local --limit 10 --threads 4
//
// A local run writes evals/results/<prompt version>.json with every case's
// grade and the latency. It reports against the thresholds but only fails
// with --strict: a 0.8B model is not expected to reach them, and the numbers
// are the point.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { TEXT_MODEL_ID } from "@/agent/llm";
import { LOCAL_PROMPT_VERSION, localModel } from "@/agent/local-model";
import { loadEngine } from "@/agent/transformers-engine";
import type { QuoteExtraction } from "@/domain/types";
import { buildCases, type EvalCase } from "./cases";
import { failedCase, gradeCase, summarise, type CaseGrade, type Summary } from "./grade";

const { values: args } = parseArgs({
  options: {
    model: { type: "string", default: "oracle" },
    limit: { type: "string" },
    concurrency: { type: "string" },
    threads: { type: "string", default: "4" },
    strict: { type: "boolean", default: false },
  },
});

type Extract = (c: EvalCase, signal: AbortSignal) => Promise<QuoteExtraction>;

async function extractor(model: string): Promise<Extract> {
  if (model === "oracle") return async (c) => c.expected;
  if (model === "local") {
    const started = performance.now();
    const generate = await loadEngine({ device: "cpu", dtype: "q4", threads: Number(args.threads) });
    console.error(`Model loaded in ${((performance.now() - started) / 1000).toFixed(0)} s`);
    const local = localModel(generate);
    return (c, signal) => local.extract(c.request, c.source, signal);
  }
  throw new Error(`Unknown model "${model}". Use oracle or local.`);
}

async function runAll(cases: readonly EvalCase[], extract: Extract, concurrency: number) {
  const grades: CaseGrade[] = new Array(cases.length);
  const latencies: number[] = [];
  let next = 0;
  async function worker() {
    while (next < cases.length) {
      const index = next++;
      const c = cases[index]!;
      const started = performance.now();
      try {
        const got = await extract(c, AbortSignal.timeout(600_000));
        latencies.push(performance.now() - started);
        grades[index] = gradeCase(c, got);
      } catch (error) {
        grades[index] = failedCase(c, error instanceof Error ? error.message : String(error));
      }
      process.stderr.write(".");
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, cases.length) }, worker));
  process.stderr.write("\n");
  return { grades, latencies };
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const percentile = (values: number[], p: number) => {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
};

function report(summary: Summary, grades: readonly CaseGrade[]): string {
  const lines = [
    `Cases: ${summary.cases}${summary.errors ? ` (${summary.errors} failed to run)` : ""}`,
    `Field accuracy: ${pct(summary.fieldAccuracy)}`,
    ...Object.entries(summary.byGroup).map(([group, g]) => `  ${group.padEnd(10)} ${String(g.ok).padStart(4)}/${g.total}  ${pct(g.ok / g.total)}`),
    `Hallucination: ${pct(summary.hallucinationRate)} of cases`,
    `Risks: recall ${pct(summary.riskRecall)}, precision ${pct(summary.riskPrecision)}`,
    ...Object.entries(summary.byRisk).map(([kind, r]) => `  ${kind.padEnd(15)} found ${r.tp}, missed ${r.fn}, false ${r.fp}`),
  ];
  const wrong = grades.flatMap((g) => [
    ...(g.error ? [`${g.id}: ${g.error}`] : []),
    ...g.fields.filter((f) => !f.ok && !g.error).map((f) => `${g.id} ${f.field}: expected ${JSON.stringify(f.expected)}, got ${JSON.stringify(f.got)}`),
    ...g.hallucinations.map((h) => `${g.id} hallucination: ${h}`),
  ]);
  if (wrong.length) lines.push("", "Misses (first 40):", ...wrong.slice(0, 40).map((w) => `  ${w}`));
  return lines.join("\n");
}

async function main() {
  const model = args.model!;
  const all = buildCases();
  const cases = args.limit ? all.slice(0, Number(args.limit)) : all;
  // One model, one cache: local cases go one at a time.
  const concurrency = Number(args.concurrency ?? (model === "local" ? 1 : 4));
  const { grades, latencies } = await runAll(cases, await extractor(model), concurrency);
  const summary = summarise(grades);

  console.log(`Model: ${model === "local" ? `${TEXT_MODEL_ID} (q4, CPU), prompt ${LOCAL_PROMPT_VERSION}` : model}`);
  const text = report(summary, grades);
  console.log(text);
  if (model === "local") {
    const latency = `Latency per quote on ${args.threads} CPU threads: p50 ${(percentile(latencies, 50) / 1000).toFixed(1)} s, p95 ${(percentile(latencies, 95) / 1000).toFixed(1)} s`;
    console.log(latency);
    mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
    const at = new Date().toISOString();
    const result = { at, model: TEXT_MODEL_ID, dtype: "q4", prompt: LOCAL_PROMPT_VERSION, cases: cases.length, summary, latencies, grades };
    writeFileSync(new URL(`./results/${LOCAL_PROMPT_VERSION}.json`, import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
    console.log(`Wrote evals/results/${LOCAL_PROMPT_VERSION}.json`);
    // On GitHub Actions, the same report on the run's summary page.
    const page = process.env.GITHUB_STEP_SUMMARY;
    if (page) appendFileSync(page, ["## Local model eval, " + LOCAL_PROMPT_VERSION, "", "```", text, latency, "```", ""].join("\n"));
  }

  if (!summary.failures.length) {
    console.log("\nPASS");
  } else if (model === "local" && !args.strict) {
    console.log(`\nBelow the thresholds (reported, not failed):\n${summary.failures.map((f) => `- ${f}`).join("\n")}`);
  } else {
    console.error(`\nFAIL\n${summary.failures.map((f) => `- ${f}`).join("\n")}`);
    process.exitCode = 1;
  }
}

await main();
