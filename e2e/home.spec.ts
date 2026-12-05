import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The first screen comes in with GSAP; wait until it has fully arrived.
const entered = (page: Page) =>
  page.waitForFunction(() => [...document.querySelectorAll("[data-enter]")].every((el) => getComputedStyle(el).opacity === "1"));

test("leads to the demo", async ({ page }) => {
  await page.goto("/pt");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Agente de compras para pequenas empresas");
  await page.getByRole("link", { name: "Testar a demo" }).first().click();
  await expect(page).toHaveURL(/\/pt\/demo$/);
  await expect(page.getByRole("button", { name: "Iniciar análise" })).toBeVisible();
});

for (const lang of ["pt", "en"] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`home has no axe violations, /${lang}, ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(`/${lang}`);
      await entered(page);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
}

test("puts the product beside the words on a desktop and under them on a phone", async ({ page, isMobile }) => {
  await page.goto("/pt");
  const words = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  const frame = (await page.getByRole("img", { name: /Resultado da demonstração/ }).boundingBox())!;
  if (isMobile) expect(frame.y).toBeGreaterThan(words.y + words.height);
  else expect(frame.x).toBeGreaterThan(words.x + words.width);
});

test("ends with a button to the demo after the explanation", async ({ page }) => {
  await page.goto("/en");
  const close = page.getByRole("region", { name: "Try it with three sample quotes" });
  await close.getByRole("link", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/en\/demo$/);
});

test("shows every step and its picture when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/pt");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const how = page.getByRole("region", { name: "Como funciona, em três passos" });
  await expect(how.getByRole("heading", { level: 3 })).toHaveCount(3);
  for (const panel of await how.locator("[data-step-panel]").all()) await expect(panel).toBeVisible();
});
