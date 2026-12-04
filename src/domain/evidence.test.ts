import { locate, numberAppears } from "./evidence";

const TEXT = `Segue o orçamento:

- Papel A4 75g, caixa com 10 resmas: R$ 289,90 a caixa
- Cadeira   ergonômica Flex: R$ 1.190,00 cada`;

describe("locate", () => {
  it("finds evidence ignoring case, accents and spacing, and returns the original excerpt", () => {
    const span = locate(TEXT, "cadeira ergonomica flex: r$ 1.190,00");
    expect(span?.excerpt).toBe("Cadeira   ergonômica Flex: R$ 1.190,00");
    expect(TEXT.slice(span!.start, span!.end)).toBe(span!.excerpt);
  });

  it("returns null for words that are not in the text, or empty evidence", () => {
    expect(locate(TEXT, "Cadeira gamer: R$ 900,00")).toBeNull();
    expect(locate(TEXT, "  ")).toBeNull();
  });
});

describe("numberAppears", () => {
  it("reads Brazilian and plain notation", () => {
    expect(numberAppears("R$ 289,90 a caixa", 289.9)).toBe(true);
    expect(numberAppears("R$ 1.190,00 cada", 1190)).toBe(true);
    expect(numberAppears("total 1.190", 1190)).toBe(true);
    expect(numberAppears("cadeira 649,00", 649)).toBe(true);
    expect(numberAppears("frete gratis acima de 2 mil", 2000)).toBe(false);
    expect(numberAppears("R$ 289,90", 28.99)).toBe(false);
  });
});
