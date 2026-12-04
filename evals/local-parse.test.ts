// @vitest-environment node
// The local model only reads values; code finds the CNPJ, works out dates and
// picks the line each value came from. Feeding every answer key through that
// code, as if a perfect model had written it, must grade perfectly: anything
// the real model then loses is the model's, not the parser's.
import { parseJsonObject, toExtraction, toNumber, validityDate } from "@/agent/local-model";
import { buildCases, type EvalCase } from "./cases";
import { gradeCase, summarise } from "./grade";

const br = (iso: string) => iso.split("-").reverse().join("/");

/** What a model that read the quote perfectly would answer. */
function perfectAnswer(c: EvalCase): Record<string, unknown> {
  const x = c.expected;
  return {
    fornecedor: x.supplierName,
    itens: x.lines.map((l) => ({
      pedido: l.requestItemId,
      descricao: l.description,
      quantidade: l.quantity,
      unidade: l.unit,
      por_embalagem: l.unitsPerPack,
      preco: l.unitPrice,
    })),
    frete: x.freight.amount,
    frete_gratis_acima: x.freight.freeAbove,
    pagamento: x.payment.summary,
    dias_pagamento: x.payment.days,
    desconto_a_vista: x.payment.cashDiscountPct,
    entrega_dias: x.delivery.days,
    dias_uteis: x.delivery.businessDays,
    validade: x.validUntil.date ? br(x.validUntil.date) : null,
    conferir: x.uncertainties,
  };
}

describe("reading the local model's answer", () => {
  it("grades perfectly when the model reads every value right", () => {
    const grades = buildCases().map((c) => gradeCase(c, toExtraction(perfectAnswer(c), c.request, c.source)));
    const misses = grades.flatMap((g) => [...g.fields.filter((f) => !f.ok).map((f) => `${g.id} ${f.field}`), ...g.hallucinations.map((h) => `${g.id} ${h}`)]);
    expect(misses).toEqual([]);
    expect(summarise(grades).failures).toEqual([]);
  });

  it("still flags a price the quote does not contain", () => {
    const c = buildCases()[0]!;
    const answer = perfectAnswer(c);
    (answer.itens as { preco: number }[])[0]!.preco = 279.9;
    const grade = gradeCase(c, toExtraction(answer, c.request, c.source));
    expect(grade.hallucinations.length).toBeGreaterThan(0);
  });

  it("finds the JSON in what the model wrote", () => {
    expect(parseJsonObject('```json\n{"a": 1, "b": [2, 3,],}\n```')).toEqual({ a: 1, b: [2, 3] });
    expect(parseJsonObject("Não sei.")).toBeNull();
  });

  it("reads numbers written the Brazilian way", () => {
    expect(toNumber("R$ 1.190,00")).toBe(1190);
    expect(toNumber("289,9")).toBe(289.9);
    expect(toNumber("1.190")).toBe(1190);
    expect(toNumber(45)).toBe(45);
    expect(toNumber("grátis")).toBeNull();
  });

  it("works out validity from a date or a number of days", () => {
    expect(validityDate("20/12/2026", "2026-12-02")).toBe("2026-12-20");
    expect(validityDate("10 dias", "2026-12-02")).toBe("2026-12-12");
    expect(validityDate(null, "2026-12-02")).toBeNull();
  });
});
