import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("leads to the demo", async ({ page }) => {
  await page.goto("/pt");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Agente de compras para pequenas empresas");
  await page.getByRole("link", { name: "Ver a demonstração" }).click();
  await expect(page).toHaveURL(/\/pt\/demo$/);
  await expect(page.getByRole("button", { name: "Iniciar análise" })).toBeVisible();
});

for (const lang of ["pt", "en"] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`home has no axe violations, /${lang}, ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(`/${lang}`);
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
