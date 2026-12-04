// @vitest-environment node
import { readFileSync } from "node:fs";
import { locate } from "@/domain/evidence";
import type { QuoteExtraction } from "@/domain/types";
import { buildCases, serialiseCases, type EvalCase } from "./cases";
import { gradeCase, summarise } from "./grade";

const cases = buildCases();
const byTrap = (trap: string) => cases.find((c) => c.traps.includes(trap))!;
const edit = (c: EvalCase, change: (x: QuoteExtraction) => void): QuoteExtraction => {
  const x = structuredClone(c.expected) as QuoteExtraction;
  change(x);
  return x;
};
const failed = (c: EvalCase, got: QuoteExtraction) =>
  gradeCase(c, got)
    .fields.filter((f) => !f.ok)
    .map((f) => f.field);

describe("eval set", () => {
  it("matches the committed cases.json", () => {
    expect(readFileSync(new URL("./cases.json", import.meta.url), "utf8").replace(/\r\n/g, "\n")).toBe(serialiseCases());
  });

  it("has between 60 and 100 cases and covers every trap", () => {
    expect(cases.length).toBeGreaterThanOrEqual(60);
    expect(cases.length).toBeLessThanOrEqual(100);
    for (const trap of ["pack", "no-quantity", "missing-item", "decoy-line", "invalid-cnpj", "expired", "validity-in-days", "free-freight-threshold", "number-in-words"]) {
      expect(cases.some((c) => c.traps.includes(trap)), trap).toBe(true);
    }
  });

  it("cites only words that are in each quote", () => {
    for (const c of cases) {
      const x = c.expected;
      const cited = [x.cnpjEvidence, x.freight.evidence, x.payment.evidence, x.delivery.evidence, x.validUntil.evidence, ...x.lines.map((l) => l.evidence)];
      for (const evidence of cited.filter(Boolean)) expect(locate(c.source.text, evidence), `${c.id}: ${evidence}`).not.toBeNull();
    }
  });

  it("grades the answer key as perfect", () => {
    const s = summarise(cases.map((c) => gradeCase(c, c.expected)));
    expect(s).toMatchObject({ fieldAccuracy: 1, hallucinationRate: 0, riskRecall: 1, riskPrecision: 1, failures: [] });
  });
});

describe("grader", () => {
  it("catches a wrong price", () => {
    const c = cases[3]!;
    const line = c.expected.lines.find((l) => l.requestItemId)!;
    const got = edit(c, (x) => (x.lines.find((l) => l.requestItemId === line.requestItemId)!.unitPrice += 1));
    expect(failed(c, got)).toEqual([`line:${line.requestItemId}.unitPrice`]);
    // The new price is not in the cited words either.
    expect(gradeCase(c, got).hallucinations).toHaveLength(1);
  });

  it("catches a box price read as a unit price", () => {
    const c = cases.find((k) => k.traps.includes("pack") && k.expected.lines.some((l) => l.unitsPerPack > 1 && l.quantity !== null))!;
    const line = c.expected.lines.find((l) => l.unitsPerPack > 1 && l.quantity !== null)!;
    const got = edit(c, (x) => (x.lines.find((l) => l.requestItemId === line.requestItemId)!.unitsPerPack = 1));
    const grade = gradeCase(c, got);
    expect(failed(c, got)).toEqual([`line:${line.requestItemId}.unitsPerPack`]);
    // 5 boxes read as 5 reams: the analysis now flags a short quantity the quote does not have.
    expect(grade.risks.got).toContain("short-quantity");
    expect(summarise([grade]).riskPrecision).toBeLessThan(1);
  });

  it("catches a line not requested matched to a missing item", () => {
    const c = cases.find((k) => k.traps.includes("decoy-line") && k.traps.includes("missing-item") && !k.traps.includes("demo"))!;
    const missing = c.request.items.find((i) => !c.expected.lines.some((l) => l.requestItemId === i.id))!;
    const got = edit(c, (x) => (x.lines.find((l) => l.requestItemId === null)!.requestItemId = missing.id));
    expect(failed(c, got)).toEqual([`line:${missing.id}.absent`]);
    expect(gradeCase(c, got).risks.got).not.toContain("missing-item");
  });

  it("counts cited words that are not in the quote as hallucination", () => {
    const c = byTrap("validity-in-days");
    const got = edit(c, (x) => (x.validUntil.evidence = "válido por 30 dias"));
    expect(gradeCase(c, got).hallucinations).toEqual(["Validade: trecho citado não está no orçamento"]);
  });

  it("catches an invalid CNPJ silently corrected", () => {
    const c = cases.find((k) => k.traps.includes("invalid-cnpj") && !k.traps.includes("no-cnpj") && !k.traps.includes("demo"))!;
    const got = edit(c, (x) => (x.cnpj = "11.222.333/0001-81"));
    const grade = gradeCase(c, got);
    expect(failed(c, got)).toEqual(["cnpj"]);
    expect(grade.hallucinations).toContain("CNPJ 11.222.333/0001-81 não aparece no orçamento");
    expect(summarise([grade]).byRisk["invalid-cnpj"]).toEqual({ tp: 0, fn: 1, fp: 0 });
  });

  it("accepts the other defensible reading of 'upfront or in N days'", () => {
    const c = byTrap("cash-discount");
    expect(failed(c, edit(c, (x) => (x.payment.days = 0)))).toEqual([]);
  });

  it("ignores legal suffixes and case in the supplier name", () => {
    const c = cases.find((k) => k.expected.supplierName.endsWith("Ltda"))!;
    expect(failed(c, edit(c, (x) => (x.supplierName = x.supplierName.replace(/ Ltda$/, "").toUpperCase())))).toEqual([]);
  });

  it("fails a run below the thresholds", () => {
    const grades = cases.map((c, i) => gradeCase(c, i % 10 === 0 ? edit(c, (x) => (x.lines[0]!.evidence = "inventado")) : c.expected));
    const s = summarise(grades);
    expect(s.hallucinationRate).toBeGreaterThan(0.02);
    expect(s.failures).toEqual([expect.stringMatching(/^Hallucination rate/)]);
  });
});
