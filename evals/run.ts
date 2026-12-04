// Runs the eval set and fails below the thresholds.
//
//   npm run eval                      oracle: the answer key itself; checks the set and the grader, free
//   npm run eval -- --model live      Claude, with ANTHROPIC_API_KEY; billed
//   npm run eval -- --model live --limit 10 --concurrency 2
//
// A live run writes evals/results/<prompt version>.json with every case's
// grade, the token counts and the latency.

import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { claudeModel, EXTRACT_MODEL, EXTRACT_PROMPT_VERSION } from "@/agent/claude-model";
import type { QuoteExtraction } from "@/domain/types";
import { buildCases, type EvalCase } from "./cases";
import { failedCase, gradeCase, summarise, type CaseGrade, type Summary } from "./grade";

const { values: args } = parseArgs({
  options: {
    model: { type: "string", default: "oracle" },
    limit: { type: "string" },
    concurrency: { type: "string", default: "4" },
  },
});

type Extract = (c: EvalCase, signal: AbortSignal) => Promise<QuoteExtraction>;

const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

function extractor(model: string): Extract {
  if (model === "oracle") return async (c) => c.expected;
  if (model === "live") {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error("Set ANTHROPIC_API_KEY to run the live eval.");
    const claude = claudeModel(key, {
      maxRetries: 6,
      onUsage: (u) => {
        usage.input += u.input_tokens;
        usage.output += u.output_tokens;
        usage.cacheRead += u.cache_read_input_tokens ?? 0;
        usage.cacheWrite += u.cache_creation_input_tokens ?? 0;
      },
    });
    return (c, signal) => claude.extract(c.request, c.source, signal);
  }
  throw new Error(`Unknown model "${model}". Use oracle or live.`);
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
        const got = await extract(c, AbortSignal.timeout(120_000));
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
  const { grades, latencies } = await runAll(cases, extractor(model), Number(args.concurrency));
  const summary = summarise(grades);

  console.log(`Model: ${model === "live" ? `${EXTRACT_MODEL}, prompt ${EXTRACT_PROMPT_VERSION}` : model}`);
  console.log(report(summary, grades));
  if (model === "live") {
    console.log(
      `Latency: p50 ${(percentile(latencies, 50) / 1000).toFixed(1)} s, p95 ${(percentile(latencies, 95) / 1000).toFixed(1)} s`,
      `\nTokens: ${usage.input} input, ${usage.output} output, ${usage.cacheRead} cache read, ${usage.cacheWrite} cache write`,
    );
    mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
    const file = new URL(`./results/${EXTRACT_PROMPT_VERSION}.json`, import.meta.url);
    const at = new Date().toISOString();
    const result = { at, model: EXTRACT_MODEL, prompt: EXTRACT_PROMPT_VERSION, cases: cases.length, summary, usage, latencies, grades };
    writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`Wrote evals/results/${EXTRACT_PROMPT_VERSION}.json`);
  }

  if (summary.failures.length) {
    console.error(`\nFAIL\n${summary.failures.map((f) => `- ${f}`).join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log("\nPASS");
  }
}

await main();
