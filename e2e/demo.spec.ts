import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The demo replays prepared answers at a realistic pace: a full run takes about ten seconds.
test.describe.configure({ timeout: 60_000 });

const start = (page: Page) => page.getByRole("button", { name: "Iniciar análise" }).click();
const draftHeading = (page: Page) => page.getByRole("heading", { name: "Mensagem ao fornecedor" });
const log = (page: Page) => page.getByRole("region", { name: "Histórico de decisões" });

const next = (page: Page, step: string) => page.getByRole("button", { name: `Próximo: ${step} →` }).click();

/** One screen at a time: start, then Next until the message to the supplier. */
async function toMessage(page: Page) {
  await start(page);
  await next(page, "conferir");
  await next(page, "mensagem");
  await expect(draftHeading(page)).toBeVisible({ timeout: 30_000 });
}

/** The details at the bottom are closed until asked for. */
async function openDetails(page: Page, title: string) {
  const summary = page.locator("summary", { hasText: title });
  if (!(await summary.evaluate((s) => (s.parentElement as HTMLDetailsElement).open))) await summary.click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/pt/demo");
});

test("opens on the order and a single thing to do", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Compare os três orçamentos" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Passos da demonstração" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("list", { name: "Orçamentos recebidos" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Iniciar análise" })).toBeEnabled();
  // The agent's inner workings wait below, closed.
  await expect(page.getByRole("heading", { name: "Plano do agente" })).toBeHidden();
});

test("reads the quotes, compares them and asks before sending", async ({ page }) => {
  await start(page);
  await expect(page.getByRole("heading", { name: "Onde comprar" })).toBeFocused();
  await expect(page.getByRole("region", { name: "Onde comprar" })).toContainText("R$ 7.000,80", { timeout: 30_000 });
  await openDetails(page, "Por que o agente sugere isso");
  // Every money value in the recommendation was traced back to the calculation.
  await expect(page.getByText(/Os 9 valores citados vêm do cálculo/)).toBeVisible({ timeout: 30_000 });
  await openDetails(page, "Comparativo item a item");
  await expect(page.getByRole("table")).toBeVisible();

  await next(page, "conferir");
  await expect(page.getByRole("region", { name: "Antes de fechar, confira" })).toContainText("CNPJ inválido");
  await next(page, "mensagem");
  await expect(draftHeading(page)).toBeVisible({ timeout: 30_000 });

  const message = page.getByRole("textbox", { name: /Mensagem para/ });
  await message.fill(`${await message.inputValue()}\n\nObrigada!`);
  await expect(page.getByText("Abaixo, o texto do agente e a sua versão.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Aprovar envio" }).click();

  await expect(page.getByText("Aprovado por você.")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "A demonstração termina aqui." })).toBeVisible();
  await expect(message).toBeDisabled();
  await openDetails(page, "Como o agente trabalhou");
  await expect(log(page)).toContainText("Aprovou o envio para Bravo Office, com edições. Envio simulado.");
});

test("does not let a rejection through without a reason", async ({ page }) => {
  await toMessage(page);

  await page.getByRole("button", { name: "Recusar" }).click();
  await page.getByRole("button", { name: "Confirmar recusa" }).click();
  await expect(page.getByText("Escreva o motivo para recusar.")).toBeVisible();

  await page.getByRole("textbox", { name: "Motivo da recusa" }).fill("Vou ligar para o fornecedor.");
  await page.getByRole("button", { name: "Confirmar recusa" }).click();
  await openDetails(page, "Como o agente trabalhou");
  await expect(log(page)).toContainText("Recusou o envio para Bravo Office: Vou ligar para o fornecedor.");
});

test("stops, takes a step out of the plan and resumes without reading again", async ({ page }) => {
  await start(page);
  // Wait until at least one quote has been read, then stop.
  await expect(page.getByText(/^Lendo /).first()).toBeVisible();
  await page.getByRole("button", { name: "Parar" }).click();
  await expect(page.getByRole("button", { name: "Retomar" })).toBeVisible();

  // Stopping opens the plan, so it can be edited.
  await page.getByRole("button", { name: "Tirar do plano: Rascunhar a mensagem ao fornecedor" }).click();
  await page.getByRole("button", { name: "Retomar" }).click();

  // Without the message, the steps end at Check.
  await next(page, "conferir");
  await expect(page.getByRole("button", { name: "Analisar de novo" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("navigation", { name: "Passos da demonstração" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Próximo: mensagem/ })).toHaveCount(0);
  await expect(log(page)).toContainText("Tirou do plano: rascunhar a mensagem ao fornecedor.");
  await expect(log(page)).toContainText("Retomou a análise, reaproveitando o que já foi lido, sem: rascunhar a mensagem ao fornecedor.");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no axe violations after a full run, ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await toMessage(page);
    for (const title of ["Comparativo item a item", "Orçamentos originais", "Como o agente trabalhou"]) await openDetails(page, title);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}

test("in local mode, says the model's size and waits for it before starting", async ({ page }) => {
  // The model is 550 MB: these tests never fetch it.
  await page.route("https://huggingface.co/**", (route) => route.abort());
  await openDetails(page, "Opcional: rodar com um modelo neste computador");
  await page.getByRole("radio", { name: /Modelo neste computador/ }).check();
  await expect(page.getByRole("button", { name: "Iniciar análise" })).toBeDisabled();
  await expect(page.getByText("sem enviar nada a servidor", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Baixar o modelo (550 MB)" })).toBeVisible();
});

test("does not scroll sideways", async ({ page }) => {
  await toMessage(page);
  for (const title of ["Comparativo item a item", "Orçamentos originais", "Como o agente trabalhou"]) await openDetails(page, title);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // On a phone, wide content widens the layout viewport instead of overflowing it.
  expect(await page.evaluate(() => innerWidth)).toBe(page.viewportSize()!.width);
});
