import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("leads to the demo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Ver a demonstração" }).click();
  await expect(page.getByRole("button", { name: "Iniciar análise" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`home has no axe violations, ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
