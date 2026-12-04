import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { demoExtractions } from "@/demo/extractions";
import { addDays, analyse, brl } from "./analysis";
import { locate } from "./evidence";
import type { QuoteExtraction } from "./types";

const extractions = (overrides: Record<string, Partial<QuoteExtraction>> = {}) =>
  new Map(Object.entries(demoExtractions).map(([id, x]) => [id, { ...x, ...overrides[id] }]));

const run = (overrides?: Record<string, Partial<QuoteExtraction>>, today = DEMO_TODAY) =>
  analyse(demoRequest, demoSources, extractions(overrides), today);

const kinds = (c: ReturnType<typeof run>, quoteId: string) =>
  c.risks.filter((r) => r.quoteId === quoteId).map((r) => r.kind);

describe("demo data", () => {
  it("cites only words that are in the quotes", () => {
    for (const source of demoSources) {
      const x = demoExtractions[source.id]!;
      const cited = [x.cnpjEvidence, x.freight.evidence, x.payment.evidence, x.delivery.evidence, x.validUntil.evidence, ...x.lines.map((l) => l.evidence)];
      for (const evidence of cited.filter(Boolean)) expect(locate(source.text, evidence), `${source.id}: ${evidence}`).not.toBeNull();
    }
  });
});

describe("analyse", () => {
  it("normalises units and adds freight", () => {
    const c = run();
    const [central, bravo, novaera] = c.analyses;
    expect(central?.offers.r1?.basePrice).toBe(28.99);
    expect(central?.offers.r1?.offeredQuantity).toBe(40);
    expect(central?.total).toBe(6237.6);
    // Free freight above R$ 2.000,00.
    expect(bravo?.freight.applied).toBe(0);
    expect(bravo?.total).toBe(6647);
    // Only 4 of 6 chairs, so the total counts 4.
    expect(novaera?.offers.r2?.subtotal).toBe(4760);
    expect(novaera?.total).toBe(7872.8);
    expect(novaera?.cashTotal).toBe(7636.62);
  });

  it("flags what a buyer has to check", () => {
    const c = run();
    expect(kinds(c, "q-central")).toEqual(["missing-item"]);
    expect(kinds(c, "q-bravo")).toEqual(["invalid-cnpj", "unclear", "unclear", "unclear"]);
    expect(kinds(c, "q-novaera")).toEqual(["short-quantity", "unclear", "price-high", "price-high"]);
    const high = c.risks.filter((r) => r.kind === "price-high").map((r) => r.title);
    expect(high).toEqual([
      "Cadeira ergonômica com braço regulável: 73% acima da mediana",
      "Toner compatível HP 58A (CF258A): 32% acima da mediana",
    ]);
    expect(c.risks.some((r) => r.kind === "unverified")).toBe(false);
  });

  it("splits the purchase among suppliers that pass the checks", () => {
    const { split } = run();
    expect(split?.excluded).toEqual([{ quoteId: "q-bravo", reason: "CNPJ inválido: 39.512.784/0001-27" }]);
    expect(split?.parts).toEqual([
      { quoteId: "q-novaera", supplierName: "Distribuidora Nova Era Comércio Ltda", itemIds: ["r1", "r4"], itemsTotal: 1802.8, freight: 120 },
      { quoteId: "q-central", supplierName: "Papelaria Central Ltda", itemIds: ["r2", "r3"], itemsTotal: 5033, freight: 45 },
    ]);
    expect(split?.total).toBe(7000.8);
    expect(split?.uncovered).toEqual([]);
  });

  it("does not trust a price the cited words do not contain", () => {
    const original = demoExtractions["q-central"]!;
    const lines = original.lines.map((l) => (l.requestItemId === "r2" ? { ...l, unitPrice: 589 } : l));
    const c = run({ "q-central": { lines } });
    const risk = c.risks.find((r) => r.kind === "unverified");
    expect(risk?.quoteId).toBe("q-central");
    expect(risk?.span?.excerpt).toContain("689,00");
    expect(c.analyses[0]?.offers.r2?.verified).toBe(false);
  });

  it("flags evidence the model made up", () => {
    const c = run({ "q-central": { freight: { amount: 30, freeAbove: null, evidence: "Frete grátis para o Rio" } } });
    expect(c.risks.find((r) => r.quoteId === "q-central" && r.kind === "unverified")?.title).toBe("Frete não encontrado no orçamento");
  });

  it("flags an expired quote and leaves it out of the split", () => {
    const c = run(undefined, "2026-12-19");
    expect(kinds(c, "q-novaera")).toContain("expired");
    expect(c.split?.excluded.map((e) => e.quoteId)).toEqual(["q-bravo", "q-novaera"]);
    // Coffee was only quoted by the two excluded suppliers.
    expect(c.split.uncovered).toEqual(["r4"]);
  });

  it("re-checks free freight against the part of the order a supplier gets", () => {
    const c = analyse(
      demoRequest,
      demoSources,
      extractions({ "q-central": { freight: { amount: 45, freeAbove: 6000, evidence: "Frete: R$ 45,00" } } }),
      DEMO_TODAY,
    );
    // The whole Central order would ship free, but its part of the split is below R$ 6.000,00.
    expect(c.analyses[0]?.freight.applied).toBe(0);
    const central = c.split?.parts.find((p) => p.quoteId === "q-central");
    expect(central?.itemsTotal).toBe(5033);
    expect(central?.freight).toBe(45);
  });
});

describe("addDays", () => {
  it("skips weekends for business days", () => {
    // Wednesday plus 5 business days is the next Wednesday.
    expect(addDays("2026-12-02", 5, true)).toBe("2026-12-09");
    expect(addDays("2026-12-02", 5, false)).toBe("2026-12-07");
  });
});

describe("brl", () => {
  it("formats with a plain space", () => {
    expect(brl(7000.8)).toBe("R$ 7.000,80");
  });
});
