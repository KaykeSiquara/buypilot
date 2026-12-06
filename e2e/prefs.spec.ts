import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe.configure({ timeout: 60_000 });

test("a first visit asks for the language before the site, then remembers it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Choose your language");
  await page.getByRole("link", { name: /Português \(Brasil\)/ }).click();
  await expect(page).toHaveURL(/\/pt$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await page.goto("/");
  await expect(page).toHaveURL(/\/pt$/);
});

test("old links to /demo ask first, then open the demo in that language", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("link", { name: /English/ }).click();
  await expect(page).toHaveURL(/\/en\/demo$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("the language choice has no axe violations", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(500);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("switches language on the same page and remembers it", async ({ page }) => {
  await page.goto("/pt/demo");
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/demo$/);
  await expect(page.getByRole("button", { name: "Start the analysis" })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await page.getByRole("link", { name: "Português" }).click();
  await expect(page).toHaveURL(/\/pt$/);
});

test("keeps the theme the person chose", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/pt");
  const toggle = page.getByRole("button", { name: "Tema escuro" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-ss-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ss-theme", "dark");
  await expect(page.getByRole("button", { name: "Tema escuro" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Tema escuro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-ss-theme", "light");
});

test("runs the demo in English, with the quotes left as the suppliers wrote them", async ({ page }) => {
  await page.goto("/en/demo");
  await page.getByRole("button", { name: "Start the analysis" }).click();
  await expect(page.getByRole("region", { name: "Where to buy" })).toContainText("Split the purchase between 2 suppliers", { timeout: 30_000 });
  await page.getByRole("button", { name: "Next: check →" }).click();
  await expect(page.getByRole("region", { name: "Before you close, check" })).toContainText("Invalid CNPJ");
  await page.getByRole("button", { name: "Next: message →" }).click();
  await expect(page.getByRole("heading", { name: "Message to the supplier" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("textbox", { name: /Message to Bravo Office/ })).toHaveAttribute("lang", "en");
  for (const title of ["Item-by-item comparison", "Original quotes", "How the agent worked"]) await page.locator("summary", { hasText: title }).click();
  await expect(page.getByRole("heading", { name: "The agent's plan" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("lays the demo out for the screen", async ({ page, isMobile }) => {
  await page.goto("/pt/demo");
  await page.getByRole("button", { name: "Iniciar análise" }).click();
  const progress = page.getByRole("region", { name: /Analisando os orçamentos/ });
  await expect(progress).toBeVisible();
  const position = await progress.evaluate((el) => getComputedStyle(el).position);
  if (isMobile) {
    // A bar at the bottom of the screen, with Stop under the thumb.
    expect(position).toBe("fixed");
  } else {
    // The order and the progress in a column beside the work.
    const order = (await page.getByRole("region", { name: "Reposição de escritório, dezembro" }).boundingBox())!;
    const work = (await page.getByRole("heading", { name: "Detalhes" }).boundingBox())!;
    expect(order.x).toBeGreaterThan(work.x + work.width);
  }
});
