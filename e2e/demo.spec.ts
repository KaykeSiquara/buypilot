import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The demo replays prepared answers at a realistic pace: a full run takes about ten seconds.
test.describe.configure({ timeout: 60_000 });

const start = (page: Page) => page.getByRole("button", { name: "Iniciar análise" }).click();
const draftHeading = (page: Page) => page.getByRole("heading", { name: "Mensagem ao fornecedor" });
const log = (page: Page) => page.getByRole("region", { name: "Histórico de decisões" });

test.beforeEach(async ({ page }) => {
  await page.goto("/demo");
});

test("reads the quotes, compares them and asks before sending", async ({ page }) => {
  await start(page);
  await expect(draftHeading(page)).toBeVisible({ timeout: 30_000 });

  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("region", { name: "Riscos" })).toContainText("CNPJ inválido");
  await expect(page.getByRole("region", { name: /Compra dividida/ })).toContainText("R$ 7.000,80");
  // Every money value in the recommendation was traced back to the calculation.
  await expect(page.getByText(/Os 9 valores citados vêm do cálculo/)).toBeVisible();

  const message = page.getByRole("textbox", { name: /Mensagem para/ });
  await message.fill(`${await message.inputValue()}\n\nObrigada!`);
  await expect(page.getByText("Abaixo, o texto do agente e a sua versão.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Aprovar envio" }).click();

  await expect(page.getByText("Aprovado por você.")).toBeVisible();
  await expect(message).toBeDisabled();
  await expect(log(page)).toContainText("Aprovou o envio para Bravo Office, com edições. Envio simulado.");
});

test("does not let a rejection through without a reason", async ({ page }) => {
  await start(page);
  await expect(draftHeading(page)).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Recusar" }).click();
  await page.getByRole("button", { name: "Confirmar recusa" }).click();
  await expect(page.getByText("Escreva o motivo para recusar.")).toBeVisible();

  await page.getByRole("textbox", { name: "Motivo da recusa" }).fill("Vou ligar para o fornecedor.");
  await page.getByRole("button", { name: "Confirmar recusa" }).click();
  await expect(log(page)).toContainText("Recusou o envio para Bravo Office: Vou ligar para o fornecedor.");
});

test("stops, takes a step out of the plan and resumes without reading again", async ({ page }) => {
  await start(page);
  // Wait until at least one quote has been read, then stop.
  await expect(page.getByText(/^Lendo /).first()).toBeVisible();
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByRole("button", { name: "Retomar" })).toBeVisible();

  await page.getByRole("button", { name: "Tirar do plano: Rascunhar a mensagem ao fornecedor" }).click();
  await page.getByRole("button", { name: "Retomar" }).click();

  await expect(page.getByRole("heading", { name: /Recomendação/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Analisar de novo" })).toBeVisible({ timeout: 30_000 });
  await expect(draftHeading(page)).toHaveCount(0);
  await expect(log(page)).toContainText("Tirou do plano: rascunhar a mensagem ao fornecedor.");
  await expect(log(page)).toContainText("Retomou a análise, reaproveitando o que já foi lido, sem: rascunhar a mensagem ao fornecedor.");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no axe violations after a full run, ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await start(page);
    await expect(draftHeading(page)).toBeVisible({ timeout: 30_000 });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}

test("in local mode, says the model's size and waits for it before starting", async ({ page }) => {
  // The model is 550 MB: these tests never fetch it.
  await page.route("https://huggingface.co/**", (route) => route.abort());
  await page.locator("summary", { hasText: "Modo:" }).click();
  await page.getByRole("combobox", { name: "Modo" }).selectOption("local");
  await expect(page.getByRole("button", { name: "Iniciar análise" })).toBeDisabled();
  await expect(page.getByText("sem enviar nada a servidor", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Baixar o modelo (550 MB)" })).toBeVisible();
});

test("does not scroll sideways", async ({ page }) => {
  await start(page);
  await expect(draftHeading(page)).toBeVisible({ timeout: 30_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
