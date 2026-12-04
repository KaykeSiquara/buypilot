// The QuoteModel backed by a small model that runs on the person's machine.
// It is split the way a 0.8B model needs: the model reads values out of the
// quote, and code does everything a small model gets wrong. Code finds the
// CNPJ, works out dates, and picks the line of the quote each value came
// from. A value with no line that contains it keeps an empty citation, so
// the same check that catches a model inventing a number still fires.

import { numberAppears } from "@/domain/evidence";
import type { ExtractedLine, PurchaseRequest, QuoteExtraction, QuoteSource } from "@/domain/types";
import type { ChatMessage, Generate } from "./llm";
import type { QuoteModel } from "./model";

/** Bump when the prompts or the parsing change, so eval results stay comparable. */
export const LOCAL_PROMPT_VERSION = "local-v2";

const EXTRACT_SYSTEM = `Você lê orçamentos de fornecedores para o setor de compras de uma pequena empresa brasileira e responde só com um objeto JSON, sem texto antes ou depois.

Campos:
- "fornecedor": nome da empresa que enviou o orçamento.
- "itens": um por produto cotado, com "pedido" (o id do item do pedido que ele atende, ou null), "descricao", "quantidade" (quantas unidades do fornecedor, ou null), "unidade" (como o fornecedor escreveu: cx, resma, un, kg, pct), "por_embalagem" (quantas unidades do pedido cabem em uma unidade do fornecedor: 10 para caixa com 10 resmas; 1 se forem iguais) e "preco" (preço de uma unidade do fornecedor, em reais, como número: 289.9 para R$ 289,90).
- "frete": valor do frete em reais; 0 se grátis; null se não diz.
- "frete_gratis_acima": valor do pedido a partir do qual o frete é grátis, ou null.
- "pagamento": condição de pagamento em poucas palavras.
- "dias_pagamento": dias até o pagamento; 0 se à vista; null se não diz.
- "desconto_a_vista": desconto em % para pagamento à vista, ou null.
- "entrega_dias": prazo de entrega em dias, ou null.
- "dias_uteis": true se o prazo é em dias úteis, false se corridos, null se não diz.
- "validade": a data de validade como está escrita (20/12/2026) ou o prazo ("10 dias"), ou null.
- "conferir": lista do que o comprador deveria confirmar antes de fechar.

Não calcule nem arredonde. Se algo não está escrito no orçamento, use null.`;

const EXAMPLE_USER = `Itens do pedido:
- a1: Caneta esferográfica azul (100 un)
- a2: Grampeador de mesa (5 un)

Orçamento:
Olá! Caneta azul BIC cx c/ 50 un - 2 cx - R$ 42,50 a caixa. Grampeador não temos.
Frete grátis acima de R$ 300,00, abaixo disso R$ 25,00. Pix à vista com 5% de desconto ou boleto 30 dias. Entrego em 4 dias úteis. Validade 7 dias.
Comercial Lápis & Cia`;

const EXAMPLE_ANSWER = `{"fornecedor":"Comercial Lápis & Cia","itens":[{"pedido":"a1","descricao":"Caneta azul BIC, caixa com 50","quantidade":2,"unidade":"cx","por_embalagem":50,"preco":42.5}],"frete":25,"frete_gratis_acima":300,"pagamento":"boleto 30 dias ou Pix à vista com 5% de desconto","dias_pagamento":30,"desconto_a_vista":5,"entrega_dias":4,"dias_uteis":true,"validade":"7 dias","conferir":["O grampeador não foi cotado."]}`;

const RECOMMEND_SYSTEM = `Você ajuda o comprador de uma pequena empresa a decidir entre orçamentos. Você recebe os fatos já calculados.
Regras:
- Use só valores que estão nos fatos. Não faça contas.
- Comece pela recomendação em uma frase. Depois diga o porquê e o que conferir.
- Riscos graves (CNPJ inválido, valor sem comprovação, orçamento vencido) pesam mais que preço.
- Português do Brasil, texto corrido, sem títulos nem listas, no máximo três parágrafos curtos.`;

const DRAFT_SYSTEM = `Você escreve, em nome do comprador, a mensagem para um fornecedor esclarecer pendências de um orçamento.
Regras:
- Tom cordial e direto, em português do Brasil. WhatsApp: curto e informal. E-mail: com saudação e despedida.
- Uma pergunta numerada por pendência. Não prometa fechar o pedido. Não invente dados.
- Responda só com o texto da mensagem.`;

export function extractMessages(request: PurchaseRequest, source: QuoteSource): ChatMessage[] {
  const items = request.items.map((i) => `- ${i.id}: ${i.description} (${i.quantity} ${i.unit})`).join("\n");
  return [
    { role: "system", content: EXTRACT_SYSTEM },
    { role: "user", content: EXAMPLE_USER },
    { role: "assistant", content: EXAMPLE_ANSWER },
    { role: "user", content: `Itens do pedido:\n${items}\n\nOrçamento:\n${source.text}` },
  ];
}

export function localModel(generate: Generate): QuoteModel {
  return {
    mode: "local",

    async extract(request, source, signal) {
      const messages = extractMessages(request, source);
      let raw = await generate(messages, { maxTokens: 700, signal });
      let parsed = parseJsonObject(raw);
      if (!parsed && !signal.aborted) {
        // One more try, told what went wrong.
        raw = await generate([...messages, { role: "assistant", content: raw }, { role: "user", content: "Isso não é um JSON válido. Responda só com o objeto JSON." }], {
          maxTokens: 700,
          signal,
        });
        parsed = parseJsonObject(raw);
      }
      if (!parsed) throw new Error(`A leitura de ${source.label} não veio no formato esperado.`);
      return toExtraction(parsed, request, source);
    },

    async *recommend(_request, brief, signal) {
      yield* stream(generate, [
        { role: "system", content: RECOMMEND_SYSTEM },
        { role: "user", content: `Fatos:\n${brief}\n\nQual compra você recomenda?` },
      ], signal, 450);
    },

    async draftReply(input, signal) {
      const text = await generate(
        [
          { role: "system", content: DRAFT_SYSTEM },
          {
            role: "user",
            content: `Comprador: ${input.request.requester}, de ${input.request.company}.
Fornecedor: ${input.supplierName}, canal: ${input.channel}.
Pendências:
${input.points.map((p) => `- ${p}`).join("\n")}`,
          },
        ],
        { maxTokens: 350, signal, repetitionPenalty: 1.05 },
      );
      if (!text.trim()) throw new Error("O modelo não devolveu a mensagem.");
      return text.trim();
    },
  };
}

/** Turns the callback-style generator into the text stream the pipeline reads. */
async function* stream(generate: Generate, messages: ChatMessage[], signal: AbortSignal, maxTokens: number): AsyncGenerator<string> {
  const queue: string[] = [];
  let wake: (() => void) | null = null;
  let finished = false;
  let failure: unknown = null;
  void generate(messages, { maxTokens, signal, repetitionPenalty: 1.05, onDelta: (d) => (queue.push(d), wake?.()) })
    .catch((error: unknown) => (failure = error ?? new Error("O modelo falhou.")))
    .finally(() => ((finished = true), wake?.()));
  for (;;) {
    while (queue.length) yield queue.shift()!;
    if (finished) break;
    await new Promise<void>((resolve) => (wake = resolve));
    wake = null;
  }
  if (failure) throw failure;
}

// ---------------------------------------------------------------------------
// From what the model wrote to a QuoteExtraction.

/** The first {...} in the text, parsed. Tolerates code fences, text around it and trailing commas. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  const body = text.slice(start, end + 1);
  for (const candidate of [body, body.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const value: unknown = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // try the next repair
    }
  }
  return null;
}

/** A number from a number or a string written the Brazilian way: "R$ 1.190,00", "289,9", "5%". */
export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const s = value.replace(/[^\d.,-]/g, "");
  if (!s || !/\d/.test(s)) return null;
  const n = s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : /^\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replace(/\./g, "")) : Number(s);
  return Number.isFinite(n) ? n : null;
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const CNPJ = /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/;

/** The lines of the quote, as written, to cite from. */
function linesOf(source: string): string[] {
  return source
    .split(/\n|(?<=[.!])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** The line that holds `value`, preferring one that also matches `hint`. Empty if none: the value is then unproven. */
function cite(lines: readonly string[], value: number | null, hint?: RegExp, words: readonly string[] = []): string {
  if (value === null) return "";
  const holding = lines.filter((l) => numberAppears(l, value));
  if (!holding.length) return "";
  // The item's own words count most: a price like 6,00 can also sit inside "26/6" on another line.
  const score = (l: string) => (hint?.test(l) ? 1 : 0) + 3 * words.filter((w) => l.toLowerCase().includes(w)).length;
  return [...holding].sort((a, b) => score(b) - score(a))[0]!;
}

/** The first line that matches, for values that are words rather than numbers. */
const lineMatching = (lines: readonly string[], pattern: RegExp) => lines.find((l) => pattern.test(l)) ?? "";

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "20/12/2026", "2026-12-20" or "10 dias" (from the day the quote arrived) to YYYY-MM-DD. */
export function validityDate(value: unknown, receivedAt: string): string | null {
  const s = text(value);
  if (!s) return null;
  const br = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (br) return `${br[3]}-${br[2]!.padStart(2, "0")}-${br[1]!.padStart(2, "0")}`;
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return iso[0];
  const days = /(\d+)\s*dias?/i.exec(s);
  if (days) return addDays(receivedAt, Number(days[1]));
  return null;
}

export function toExtraction(raw: Record<string, unknown>, request: PurchaseRequest, source: QuoteSource): QuoteExtraction {
  const lines = linesOf(source.text);
  const ids = new Set(request.items.map((i) => i.id));

  const cnpj = CNPJ.exec(source.text)?.[0] ?? null;

  const items = Array.isArray(raw.itens) ? raw.itens : [];
  const extracted: ExtractedLine[] = items.flatMap((entry): ExtractedLine[] => {
    if (!entry || typeof entry !== "object") return [];
    const e = entry as Record<string, unknown>;
    const unitPrice = toNumber(e.preco);
    // A small model fills a product that was not quoted with a price of 0.
    if (unitPrice === null || unitPrice <= 0) return [];
    const description = text(e.descricao);
    const words = description
      .toLowerCase()
      .split(/[^a-zà-ú0-9]+/)
      .filter((w) => w.length > 3);
    const pedido = text(e.pedido);
    const requestItemId = ids.has(pedido) ? pedido : null;
    const evidence = cite(lines, unitPrice, /R\$|reais|cada|unid|cx|caixa/i, words);
    const requestUnit = request.items.find((i) => i.id === requestItemId)?.unit;
    return [
      {
        requestItemId,
        description,
        // Something the buyer did not ask for has no ordered quantity to compare.
        quantity: requestItemId ? quantityIn(evidence, toNumber(e.quantidade)) : null,
        unit: text(e.unidade) || "un",
        unitsPerPack: packSize(evidence, requestUnit) ?? packSize(description, requestUnit) ?? 1,
        unitPrice,
        evidence,
      },
    ];
  });

  // A small model writes 0 where the quote says nothing; these fields have no meaningful 0.
  const positive = (value: unknown) => {
    const n = toNumber(value);
    return n !== null && n > 0 ? n : null;
  };

  const freeAbove = positive(raw.frete_gratis_acima);
  const FREE = /frete\s+gr[áa]tis|gr[áa]tis\s+acima|isento\s+de\s+frete/i;
  const FREE_NOW = /frete\s+(gr[áa]tis|incluso|cortesia)|sem\s+frete|entrega\s+gr[áa]tis|isento\s+de\s+frete/i;
  const freeNowLine = lines.find((l) => FREE_NOW.test(l) && !/acima|a\s+partir/i.test(l)) ?? "";
  let freight = toNumber(raw.frete);
  // Free freight only when the quote says so outright, not "free above".
  if (freight === 0 && !freeNowLine) freight = null;
  const freightLine =
    freeAbove !== null
      ? // "acima de 2 mil" has no digits to match: then the line that offers free freight.
        cite(lines, freeAbove, /frete/i) || lineMatching(lines, FREE)
      : freight === 0
        ? freeNowLine
        : cite(lines, freight, /frete|envio|entrega/i);

  const payDays = toNumber(raw.dias_pagamento);
  const discount = positive(raw.desconto_a_vista);
  const PAY = /pagamento|boleto|pix|vista|parcel|cart[ãa]o|faturad/i;
  const payLine =
    discount !== null
      ? cite(lines, discount, PAY)
      : payDays !== null && payDays > 0
        ? cite(lines, payDays, PAY) || lines.find((l) => PAY.test(l) && new RegExp(`(^|\\D)${payDays}(\\D|$)`).test(l)) || ""
        : payDays === 0
          ? lineMatching(lines, PAY)
          : "";

  const deliveryDays = toNumber(raw.entrega_dias);
  const deliveryLine = cite(lines, deliveryDays, /entreg|prazo|despach/i);
  // Business or calendar days only when the quote says which.
  const businessDays = /[úu]teis/i.test(deliveryLine) ? true : /corridos/i.test(deliveryLine) ? false : null;

  // Validity only when the quote has a line about it, read from that line.
  const validityLine = lineMatching(lines, /v[áa]lid/i);
  // Read after the word, so a chat timestamp at the start of the line is not taken for the date.
  const validityText = validityLine.slice(validityLine.search(/v[áa]lid/i));
  const validUntil = validityLine ? (validityDate(validityText, source.receivedAt) ?? validityDate(raw.validade, source.receivedAt)) : null;

  return {
    supplierName: text(raw.fornecedor),
    cnpj,
    cnpjEvidence: cnpj ?? "",
    lines: extracted,
    freight: { amount: freight, freeAbove, evidence: freightLine },
    payment: { summary: text(raw.pagamento), days: payDays, cashDiscountPct: discount, evidence: payLine },
    delivery: { days: deliveryDays, businessDays, evidence: deliveryLine },
    validUntil: { date: validUntil, evidence: validUntil ? validityLine : "" },
    uncertainties: Array.isArray(raw.conferir) ? raw.conferir.filter((x): x is string => typeof x === "string") : [],
  };
}

const PACK = /(?:caixa|cx|pacote|pct|fardo|embalagem)\.?\s*(?:com|c\/|de)\s*(\d+(?:[.,]\d+)?)\s*(kg|g|resmas?|unidades?|un)?\b/i;

/** How many of the request's units one supplier unit holds, as the quote writes it: "caixa com 10 resmas", "cx c/ 24 un", "pacote de 500 g". */
export function packSize(line: string, requestUnit?: string): number | null {
  const m = PACK.exec(line);
  if (!m) return null;
  const n = toNumber(m[1]);
  if (!n) return null;
  const unit = (m[2] ?? "").toLowerCase();
  if (unit === "g") return requestUnit === "kg" ? n / 1000 : n;
  return n;
}

const QUANTITY = [
  /-\s*(\d+)\s*(?:caixas?|cx|pct|pacotes?|resmas?|unidades?|un|kg)\b/gi, // "- 4 caixas -"
  /\bx\s?(\d+)\b/gi, // "x13"
  /\s(\d+)\s+(?:CX|PCT|UN|RS|RESMA|KG)\s/g, // a table column: "  7  PCT  9,00"
];

/** The ordered quantity written in the item's line. The model's number counts only if the line has it there. */
export function quantityIn(line: string, model: number | null): number | null {
  const found = QUANTITY.flatMap((re) => [...line.matchAll(re)].map((m) => Number(m[1])));
  if (!found.length) return null;
  if (model !== null && found.includes(model)) return model;
  return found.length === 1 ? found[0]! : null;
}
