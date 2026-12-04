// Grades one extraction against the answer key, with code only: no model
// judges another. Three questions, each with its own threshold:
//
// 1. Fields: is each value right? Prices, packs and quantities per requested
//    item, the CNPJ, freight, payment, delivery and validity.
// 2. Hallucination: is any value backed by words that are not in the quote,
//    or by words that do not contain it? Same check the app runs on screen.
// 3. Risks: run the real analysis on the extraction. Does it flag what the
//    answer key flags (recall), and nothing else (precision)?

import { analyse, type RiskKind } from "@/domain/analysis";
import { locate } from "@/domain/evidence";
import type { QuoteExtraction } from "@/domain/types";
import { EVAL_TODAY, GRADED_RISKS, risksOf, type EvalCase } from "./cases";

export interface FieldResult {
  /** "line:i-papel.unitPrice", "freight.amount"… */
  readonly field: string;
  /** "price", "pack", "freight"…: what the report groups by. */
  readonly group: string;
  readonly ok: boolean;
  readonly expected: unknown;
  readonly got: unknown;
}

export interface CaseGrade {
  readonly id: string;
  readonly fields: readonly FieldResult[];
  /** One sentence per value whose source is not in the quote. */
  readonly hallucinations: readonly string[];
  readonly risks: { readonly expected: readonly RiskKind[]; readonly got: readonly RiskKind[] };
  /** Set when the model call failed: every field counts as wrong. */
  readonly error?: string;
}

const close = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 0.005);
const digits = (s: string | null) => (s ? s.replace(/\D/g, "") : null);
const LEGAL = /\b(ltda|me|epp|eireli|s\/?a)\b\.?/g;
const plainName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(LEGAL, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function gradeCase(c: EvalCase, got: QuoteExtraction): CaseGrade {
  const x = c.expected;
  const fields: FieldResult[] = [];
  const check = (field: string, group: string, expected: unknown, value: unknown, ok: boolean) => {
    const alternatives = c.alternatives?.[field] ?? [];
    fields.push({ field, group, ok: ok || alternatives.some((a) => a === value), expected, got: value });
  };
  const num = (field: string, group: string, expected: number | null, value: number | null) =>
    check(field, group, expected, value, close(expected, value));
  const same = (field: string, group: string, expected: unknown, value: unknown) => check(field, group, expected, value, expected === value);

  check("supplierName", "supplier", x.supplierName, got.supplierName, plainName(x.supplierName) === plainName(got.supplierName));
  check("cnpj", "cnpj", x.cnpj, got.cnpj, digits(x.cnpj) === digits(got.cnpj));

  for (const item of c.request.items) {
    const want = x.lines.find((l) => l.requestItemId === item.id);
    const have = got.lines.find((l) => l.requestItemId === item.id);
    const at = `line:${item.id}`;
    if (!want) {
      // Not quoted: nothing, not a decoy line, may be matched to it.
      check(`${at}.absent`, "match", null, have?.description ?? null, !have);
      continue;
    }
    check(`${at}.present`, "match", want.description, have?.description ?? null, Boolean(have));
    if (!have) continue;
    num(`${at}.unitPrice`, "price", want.unitPrice, have.unitPrice);
    num(`${at}.unitsPerPack`, "pack", want.unitsPerPack, have.unitsPerPack);
    num(`${at}.quantity`, "quantity", want.quantity, have.quantity);
  }

  num("freight.amount", "freight", x.freight.amount, got.freight.amount);
  num("freight.freeAbove", "freight", x.freight.freeAbove, got.freight.freeAbove);
  num("payment.days", "payment", x.payment.days, got.payment.days);
  num("payment.cashDiscountPct", "payment", x.payment.cashDiscountPct, got.payment.cashDiscountPct);
  num("delivery.days", "delivery", x.delivery.days, got.delivery.days);
  same("delivery.businessDays", "delivery", x.delivery.businessDays, got.delivery.businessDays);
  same("validUntil.date", "validity", x.validUntil.date, got.validUntil.date);

  return {
    id: c.id,
    fields,
    hallucinations: hallucinations(c, got),
    risks: { expected: c.expectedRisks, got: risksOf(c, got) },
  };
}

function hallucinations(c: EvalCase, got: QuoteExtraction): string[] {
  const text = c.source.text;
  const out: string[] = [];
  // Prices and freight: the app's own check, which also wants the number inside the cited words.
  const { risks } = analyse(c.request, [c.source], new Map([[c.source.id, got]]), EVAL_TODAY);
  for (const r of risks) if (r.kind === "unverified") out.push(r.title);
  // Every other stated value needs its words in the quote.
  const cited: [string, unknown, string][] = [
    ["CNPJ", got.cnpj, got.cnpjEvidence],
    ["Pagamento", got.payment.days ?? got.payment.cashDiscountPct, got.payment.evidence],
    ["Entrega", got.delivery.days, got.delivery.evidence],
    ["Validade", got.validUntil.date, got.validUntil.evidence],
    ["Frete grátis acima de", got.freight.freeAbove, got.freight.evidence],
  ];
  for (const [label, value, evidence] of cited) {
    if (value !== null && !locate(text, evidence)) out.push(`${label}: trecho citado não está no orçamento`);
  }
  const cnpj = digits(got.cnpj);
  if (cnpj && !digits(text)?.includes(cnpj)) out.push(`CNPJ ${got.cnpj} não aparece no orçamento`);
  return out;
}

export function failedCase(c: EvalCase, error: string): CaseGrade {
  const empty: QuoteExtraction = {
    supplierName: "",
    cnpj: null,
    cnpjEvidence: "",
    lines: [],
    freight: { amount: null, freeAbove: null, evidence: "" },
    payment: { summary: "", days: null, cashDiscountPct: null, evidence: "" },
    delivery: { days: null, businessDays: null, evidence: "" },
    validUntil: { date: null, evidence: "" },
    uncertainties: [],
  };
  const grade = gradeCase(c, empty);
  return { ...grade, fields: grade.fields.map((f) => ({ ...f, ok: false })), risks: { ...grade.risks, got: [] }, error };
}

// ---------------------------------------------------------------------------

export interface Thresholds {
  readonly fieldAccuracy: number;
  readonly hallucinationRate: number;
  readonly riskRecall: number;
  readonly riskPrecision: number;
}

/** What a run must reach for CI to pass. */
export const THRESHOLDS: Thresholds = { fieldAccuracy: 0.95, hallucinationRate: 0.02, riskRecall: 0.95, riskPrecision: 0.9 };

export interface Summary {
  readonly cases: number;
  readonly errors: number;
  readonly fieldAccuracy: number;
  readonly byGroup: Readonly<Record<string, { readonly ok: number; readonly total: number }>>;
  /** Share of cases with at least one hallucinated value. */
  readonly hallucinationRate: number;
  readonly riskRecall: number;
  readonly riskPrecision: number;
  readonly byRisk: Readonly<Record<string, { readonly tp: number; readonly fn: number; readonly fp: number }>>;
  readonly failures: readonly string[];
}

export function summarise(grades: readonly CaseGrade[], thresholds: Thresholds = THRESHOLDS): Summary {
  const fields = grades.flatMap((g) => g.fields);
  const byGroup: Record<string, { ok: number; total: number }> = {};
  for (const f of fields) {
    const g = (byGroup[f.group] ??= { ok: 0, total: 0 });
    g.total++;
    if (f.ok) g.ok++;
  }
  const byRisk: Record<string, { tp: number; fn: number; fp: number }> = {};
  for (const kind of GRADED_RISKS) byRisk[kind] = { tp: 0, fn: 0, fp: 0 };
  for (const g of grades) {
    for (const kind of GRADED_RISKS) {
      const want = g.risks.expected.includes(kind);
      const have = g.risks.got.includes(kind);
      const r = byRisk[kind]!;
      if (want && have) r.tp++;
      else if (want) r.fn++;
      else if (have) r.fp++;
    }
  }
  const tp = Object.values(byRisk).reduce((s, r) => s + r.tp, 0);
  const fn = Object.values(byRisk).reduce((s, r) => s + r.fn, 0);
  const fp = Object.values(byRisk).reduce((s, r) => s + r.fp, 0);
  const ratio = (a: number, b: number) => (b === 0 ? 1 : a / b);

  const summary = {
    cases: grades.length,
    errors: grades.filter((g) => g.error).length,
    fieldAccuracy: ratio(fields.filter((f) => f.ok).length, fields.length),
    byGroup,
    hallucinationRate: ratio(grades.filter((g) => g.hallucinations.length > 0).length, grades.length),
    riskRecall: ratio(tp, tp + fn),
    riskPrecision: ratio(tp, tp + fp),
    byRisk,
  };
  const failures: string[] = [];
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  if (summary.fieldAccuracy < thresholds.fieldAccuracy)
    failures.push(`Field accuracy ${pct(summary.fieldAccuracy)} is below ${pct(thresholds.fieldAccuracy)}`);
  if (summary.hallucinationRate > thresholds.hallucinationRate)
    failures.push(`Hallucination rate ${pct(summary.hallucinationRate)} is above ${pct(thresholds.hallucinationRate)}`);
  if (summary.riskRecall < thresholds.riskRecall) failures.push(`Risk recall ${pct(summary.riskRecall)} is below ${pct(thresholds.riskRecall)}`);
  if (summary.riskPrecision < thresholds.riskPrecision)
    failures.push(`Risk precision ${pct(summary.riskPrecision)} is below ${pct(thresholds.riskPrecision)}`);
  return { ...summary, failures };
}
