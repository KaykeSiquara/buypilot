import { preferredLocale, swapLocale } from "./locales";

describe("preferredLocale", () => {
  it("takes the first language the site has, by weight", () => {
    expect(preferredLocale("en-US,en;q=0.9,pt-BR;q=0.8")).toBe("en");
    expect(preferredLocale("fr-FR,pt-BR;q=0.9,en;q=0.8")).toBe("pt");
    expect(preferredLocale("pt;q=0.5,en;q=0.9")).toBe("en");
  });

  it("falls back to Portuguese", () => {
    expect(preferredLocale(null)).toBe("pt");
    expect(preferredLocale("de-DE,fr;q=0.8")).toBe("pt");
    expect(preferredLocale("en;q=0")).toBe("pt");
  });
});

describe("swapLocale", () => {
  it("keeps the rest of the path", () => {
    expect(swapLocale("/pt/demo", "en")).toBe("/en/demo");
    expect(swapLocale("/en", "pt")).toBe("/pt");
    expect(swapLocale("/pt", "en")).toBe("/en");
  });
});
