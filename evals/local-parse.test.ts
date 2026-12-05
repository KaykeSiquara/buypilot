// @vitest-environment node
// The local model only reads values; code finds the CNPJ, works out dates and
// picks the line each value came from. Feeding every answer key through that
// code, as if a perfect model had written it, must grade perfectly: anything
// the real model then loses is the model's, not the parser's.
import type { Generate } from "@/agent/llm";
import { candidateLines, draftIsUsable, localModel, matchItem, parseJsonObject, templateDraft, unitPriceOfRow, toExtraction, toNumber, validityDate } from "@/agent/local-model";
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

  it("grades perfectly when the model answers every small question right", async () => {
    const flat = (s: string) => s.replace(/\s+/g, " ");
    const grades = [];
    for (const c of buildCases()) {
      const answer = perfectAnswer(c);
      // Answers a line question from the answer key, and the terms question with the key's terms.
      const generate: Generate = async (messages) => {
        if (messages[0]!.content.startsWith("Você liga")) {
          const line = flat(messages.at(-1)!.content.split("Linha:\n")[1]!);
          const want = c.expected.lines.find((l) => line.includes(flat(l.evidence)));
          return JSON.stringify(want ? { pedido: want.requestItemId, preco: want.unitPrice } : { pedido: null, preco: null });
        }
        return JSON.stringify({ ...answer, itens: undefined, conferir: undefined });
      };
      grades.push(gradeCase(c, await localModel(generate).extract(c.request, c.source, new AbortController().signal)));
    }
    const misses = grades.flatMap((g) => [...g.fields.filter((f) => !f.ok).map((f) => `${g.id} ${f.field}`), ...g.hallucinations.map((h) => `${g.id} ${h}`)]);
    expect(misses).toEqual([]);
  });

  it("matches a line to an item by shared words, not by the sender's name", () => {
    const c = buildCases().find((x) => x.request.items.some((i) => i.id === "i-cafe") && x.request.items.some((i) => i.id === "i-detergente"))!;
    expect(matchItem("[01/12/2026 10:02] Grão de: detergente 500ml sai 3,55", c.request)).toBe("i-detergente");
    expect(matchItem("[01/12/2026 10:05] Grão de: tb tenho clips galvanizado 6,07", c.request)).toBeUndefined();
  });

  it("tells a row's unit price from its total", () => {
    expect(unitPriceOfRow("03    Toner compatível CF258A     10    UN   119,00   1.190,00", [119, 1190])).toBe(119);
    expect(unitPriceOfRow("Toner 119,00 ou 2 por 230,00", [119, 230])).toBeNull();
  });

  it("writes the message itself when the model's draft drops the questions", () => {
    const looped = `Olá! Tudo bem?

Como você não especificou o número do WhatsApp, usei o padrão.

Obrigado!

Como você não especificou o número do WhatsApp, usei o padrão.`;
    expect(draftIsUsable(looped, 2)).toBe(false);
    const good = `Oi! Antes de fechar:

1. O CNPJ está certo?
2. Até quando vale?

Obrigado!`;
    expect(draftIsUsable(good, 2)).toBe(true);
    const request = buildCases()[0]!.request;
    const draft = templateDraft({ request, brief: "", supplierName: "Bravo Office", channel: "whatsapp", points: ["CNPJ inválido.", "Sem validade."] });
    expect(draft).toContain(request.requester);
    expect(draftIsUsable(draft, 2)).toBe(true);
  });

  it("only sends the model lines that look like products", () => {
    expect(candidateLines("Papel A4 cx c/ 10 resmas R$ 289,90\nFrete R$ 45,00\nTotal R$ 334,90\nValidade 10 dias")).toEqual(["Papel A4 cx c/ 10 resmas R$ 289,90"]);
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
