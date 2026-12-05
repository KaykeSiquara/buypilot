// The QuoteModel backed by a small model that runs on the person's machine.
// It is split the way a 0.8B model needs: the model reads values out of the
// quote, and code does everything a small model gets wrong. Code finds the
// CNPJ, works out dates, and picks the line of the quote each value came
// from. A value with no line that contains it keeps an empty citation, so
// the same check that catches a model inventing a number still fires.

import { numberAppears } from "@/domain/evidence";
import type { ExtractedLine, PurchaseRequest, QuoteExtraction, QuoteSource } from "@/domain/types";
import type { ChatMessage, Generate } from "./llm";
import { toEnglish } from "@/i18n/agent-en";
import type { AnswerLanguage, DraftInput, QuoteModel } from "./model";

/** Bump when the prompts or the parsing change, so eval results stay comparable. */
export const LOCAL_PROMPT_VERSION = "local-v3";

// A 0.8B model loses its place in one long JSON answer: it leaves arrays open
// and runs into the token limit. So the reading is split into small questions.
// Code finds the lines that look like products and matches each to an ordered
// item by the words they share; the model is asked about a line only when code
// cannot tell (no shared word, a tie, more than one price). One more call
// reads the terms of the quote.

const LINE_SYSTEM = `Você liga uma linha de um orçamento de fornecedor a um item do pedido de compra. Responda só com um objeto JSON, sem texto antes ou depois:
{"pedido": o id do item do pedido que a linha cota, ou null se a linha não cota nenhum deles, "preco": o preço de uma unidade do fornecedor em reais, como número (289.9 para R$ 289,90)}`;

const LINE_EXAMPLES: ChatMessage[] = [
  { role: "user", content: "Itens do pedido:\n- a1: Caneta esferográfica azul (100 un)\n- a2: Grampeador de mesa (5 un)\n\nLinha:\nCaneta azul BIC cx c/ 50 un - 2 cx - R$ 42,50 a caixa" },
  { role: "assistant", content: '{"pedido":"a1","preco":42.5}' },
  { role: "user", content: "Itens do pedido:\n- a1: Caneta esferográfica azul (100 un)\n- a2: Grampeador de mesa (5 un)\n\nLinha:\nMouse sem fio Logitech R$ 39,90 cada" },
  { role: "assistant", content: '{"pedido":null,"preco":39.9}' },
];

const TERMS_SYSTEM = `Você lê as condições de um orçamento de fornecedor para o setor de compras de uma pequena empresa brasileira e responde só com um objeto JSON, sem texto antes ou depois.

Campos:
- "fornecedor": nome da empresa que enviou o orçamento.
- "frete": valor do frete em reais; 0 se grátis; null se não diz.
- "frete_gratis_acima": valor do pedido a partir do qual o frete é grátis, ou null.
- "pagamento": condição de pagamento em poucas palavras.
- "dias_pagamento": dias até o pagamento; 0 se à vista; null se não diz.
- "desconto_a_vista": desconto em % para pagamento à vista, ou null.
- "entrega_dias": prazo de entrega em dias, ou null.
- "validade": a data de validade como está escrita (20/12/2026) ou o prazo ("10 dias"), ou null.

Não calcule nem arredonde. Se algo não está escrito no orçamento, use null.`;

const TERMS_EXAMPLE_USER = `Orçamento:
Olá! Caneta azul BIC cx c/ 50 un - 2 cx - R$ 42,50 a caixa. Grampeador não temos.
Frete grátis acima de R$ 300,00, abaixo disso R$ 25,00. Pix à vista com 5% de desconto ou boleto 30 dias. Entrego em 4 dias úteis. Validade 7 dias.
Comercial Lápis & Cia`;

const TERMS_EXAMPLE_ANSWER = `{"fornecedor":"Comercial Lápis & Cia","frete":25,"frete_gratis_acima":300,"pagamento":"boleto 30 dias ou Pix à vista com 5% de desconto","dias_pagamento":30,"desconto_a_vista":5,"entrega_dias":4,"validade":"7 dias"}`;

const RECOMMEND_SYSTEM = `Você ajuda o comprador de uma pequena empresa a decidir entre orçamentos. Você recebe os fatos já calculados.
Regras:
- Use só valores que estão nos fatos. Não faça contas.
- Comece pela recomendação em uma frase. Depois diga o porquê e o que conferir.
- Riscos graves (CNPJ inválido, valor sem comprovação, orçamento vencido) pesam mais que preço.
- Português do Brasil, texto corrido, sem títulos nem listas, no máximo três parágrafos curtos.`;

const RECOMMEND_SYSTEM_EN = `You help the buyer at a small business choose between supplier quotes. You get the facts already worked out, in Portuguese.
Rules:
- Use only values that are in the facts, written exactly as they are (R$ 1.234,56). Do no arithmetic.
- Start with the recommendation in one sentence. Then say why and what to check.
- Serious risks (invalid CNPJ, a value without proof, an expired quote) weigh more than price.
- Write in English, as running text, no headings or lists, at most three short paragraphs.`;

const DRAFT_SYSTEM = `Você escreve, em nome do comprador, a mensagem para um fornecedor esclarecer pendências de um orçamento.
Regras:
- Tom cordial e direto, em português do Brasil. WhatsApp: curto e informal. E-mail: com saudação e despedida.
- Uma pergunta numerada por pendência. Não prometa fechar o pedido. Não invente dados.
- Responda só com o texto da mensagem.`;

const DRAFT_EXAMPLE_USER = `Comprador: Ana, de Clínica Sorriso.
Fornecedor: Comercial Lápis & Cia, canal: WhatsApp.
Pendências:
- Não cota grampeador de mesa. Este item teria de vir de outro fornecedor.
- O orçamento não diz até quando vale.`;

const DRAFT_EXAMPLE_ANSWER = `Oi, tudo bem? Aqui é a Ana, da Clínica Sorriso. Antes de fechar, queria confirmar:

1. Vocês conseguem cotar também o grampeador de mesa?
2. Até quando vale o orçamento?

Obrigada!`;

const DRAFT_SYSTEM_EN = `You write, on the buyer's behalf, the message asking a supplier to clear up open points in a quote.
Rules:
- Friendly and direct, in English. WhatsApp: short and informal. Email: with a greeting and a sign-off.
- One numbered question per point. Don't promise to place the order. Don't make up details.
- Reply with the text of the message only.`;

const DRAFT_EXAMPLE_USER_EN = `Buyer: Ana, from Clínica Sorriso.
Supplier: Comercial Lápis & Cia, channel: WhatsApp.
Open points:
- No price for desk stapler. This item would have to come from another supplier.
- The quote doesn't say how long it is valid.`;

const DRAFT_EXAMPLE_ANSWER_EN = `Hi, hope you're well. This is Ana from Clínica Sorriso. Before we order, could you confirm:

1. Can you also quote the desk stapler?
2. How long is the quote valid?

Thanks!`;

const MONEY = /\d,\d{2}\b|R\$\s*\d/;
const NOT_ITEM = /frete|total|subtotal|desconto|pagamento|parcel|boleto|\bpix\b|cnpj|validade|v[áa]lid|entreg|prazo|gr[áa]tis|acima de/i;

/** Lines of the quote that carry a price and are not about freight, totals, payment or terms. */
export function candidateLines(source: string): string[] {
  return linesOf(source).filter((l) => MONEY.test(l) && !NOT_ITEM.test(l));
}

/** The money values written in a line, as numbers. */
function pricesIn(line: string): number[] {
  return [...line.matchAll(/(?<![\d.,])\d+(?:\.\d{3})*,\d{2}\b|R\$\s*\d+(?:[.,]\d+)*/g)].map((m) => toNumber(m[0])).filter((n): n is number => n !== null && n > 0);
}

/**
 * The unit price of a table row that also has the row total: the price that,
 * times a quantity written in the row, gives another price in it.
 */
export function unitPriceOfRow(line: string, prices: readonly number[]): number | null {
  const counts = new Set([...line.matchAll(/(?<![\d.,])\d+(?![\d.,])/g)].map((m) => Number(m[0])).filter((n) => n > 1));
  for (const unit of prices)
    for (const total of prices) if (total > unit && counts.has(Math.round(total / unit)) && Math.abs(total - unit * Math.round(total / unit)) < 0.01) return unit;
  return null;
}

const UNIT = /\b(caixas?|cx|resmas?|pacotes?|pct|fardos?|kg|unidades?|un)\b/i;
const unitOf = (line: string) => {
  const u = UNIT.exec(line)?.[1]?.toLowerCase() ?? "un";
  return u.startsWith("caixa") ? "cx" : u.startsWith("pacote") ? "pct" : u.startsWith("unidade") ? "un" : u.replace(/s$/, "");
};

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const GENERIC = new Set(["com", "para", "sem", "caixa", "pacote", "unidade", "unidades", "resma", "resmas", "branco"]);

/** The words of an item's description worth looking for: "a4" and "58a" count, "de" and "500" do not. */
function keyWords(description: string): string[] {
  return plain(description)
    .split(/[^a-z0-9]+/)
    .filter((w) => !GENERIC.has(w) && !/^\d+$/.test(w) && (w.length >= 3 || (/\d/.test(w) && /[a-z]/.test(w))));
}

/**
 * The ordered item a line quotes, by the words they share: undefined when no
 * item shares a word or two share as many, so the model is asked instead.
 */
export function matchItem(line: string, request: PurchaseRequest): string | undefined {
  // A chat line starts with "[03/12/2026 10:10] Sender:"; the sender's name is not the product.
  const body = ` ${plain(line.replace(/^\[[^\]]*\]\s*[^:]{1,40}:\s*/, "")).replace(/[^a-z0-9]+/g, " ")} `;
  // Short words must stand alone; longer ones may differ at the end ("ergonômica", "grãos").
  const has = (w: string) => (w.length < 4 ? body.includes(` ${w} `) : body.includes(w.slice(0, Math.max(4, w.length - 2))));
  const scored = request.items.map((i) => ({ id: i.id, hits: keyWords(i.description).filter(has).length })).sort((a, b) => b.hits - a.hits);
  const [best, next] = scored;
  return best && best.hits > 0 && best.hits > (next?.hits ?? 0) ? best.id : undefined;
}

const itemList = (request: PurchaseRequest) => request.items.map((i) => `- ${i.id}: ${i.description} (${i.quantity} ${i.unit})`).join("\n");

export function lineMessages(request: PurchaseRequest, line: string): ChatMessage[] {
  return [{ role: "system", content: LINE_SYSTEM }, ...LINE_EXAMPLES, { role: "user", content: `Itens do pedido:\n${itemList(request)}\n\nLinha:\n${line}` }];
}

export function termsMessages(source: QuoteSource): ChatMessage[] {
  return [
    { role: "system", content: TERMS_SYSTEM },
    { role: "user", content: TERMS_EXAMPLE_USER },
    { role: "assistant", content: TERMS_EXAMPLE_ANSWER },
    { role: "user", content: `Orçamento:\n${source.text}` },
  ];
}

/** What the buyer should confirm, from what the quote leaves out. */
function doubtsOf(x: QuoteExtraction): string[] {
  const out: string[] = [];
  if (x.delivery.days !== null && x.delivery.businessDays === null) out.push("O prazo de entrega não diz se é em dias úteis ou corridos.");
  if (!x.validUntil.date) out.push("O orçamento não diz até quando vale.");
  return out;
}

export function localModel(generate: Generate, language: AnswerLanguage = "pt"): QuoteModel {
  const en = language === "en";
  /** One answer as JSON, asking once more if the first is not. */
  async function ask(messages: ChatMessage[], maxTokens: number, signal: AbortSignal) {
    const raw = await generate(messages, { maxTokens, signal });
    const parsed = parseJsonObject(raw);
    if (parsed || signal.aborted) return parsed;
    const again = await generate([...messages, { role: "assistant", content: raw }, { role: "user", content: "Isso não é um JSON válido. Responda só com o objeto JSON." }], {
      maxTokens,
      signal,
    });
    return parseJsonObject(again);
  }

  return {
    mode: "local",

    async extract(request, source, signal) {
      const itens: Record<string, unknown>[] = [];
      for (const line of candidateLines(source.text)) {
        const matched = matchItem(line, request);
        const prices = pricesIn(line);
        const known = prices.length === 1 ? prices[0]! : unitPriceOfRow(line, prices);
        // Code settles the line when it shares words with one item and its unit price is clear.
        const answer = matched && known !== null ? null : await ask(lineMessages(request, line), 40, signal);
        const said = toNumber(answer?.preco);
        // The price must be one the line holds; code's reading of the line wins.
        const preco = known ?? (said !== null && prices.includes(said) ? said : null);
        if (preco === null) continue;
        itens.push({ pedido: matched ?? answer?.pedido ?? null, descricao: line, quantidade: null, unidade: unitOf(line), preco });
      }
      const terms = await ask(termsMessages(source), 220, signal);
      if (!terms) throw new Error(`A leitura de ${source.label} não veio no formato esperado.`);
      const extraction = toExtraction({ ...terms, itens }, request, source);
      return { ...extraction, uncertainties: doubtsOf(extraction) };
    },

    async *recommend(_request, brief, signal) {
      yield* stream(generate, [
        { role: "system", content: en ? RECOMMEND_SYSTEM_EN : RECOMMEND_SYSTEM },
        { role: "user", content: en ? `Facts:\n${brief}\n\nWhich purchase do you recommend?` : `Fatos:\n${brief}\n\nQual compra você recomenda?` },
      ], signal, 450);
    },

    async draftReply(original, signal) {
      // The points come from the checks, in Portuguese.
      const input = en ? { ...original, points: original.points.map(toEnglish) } : original;
      const channel = input.channel === "whatsapp" ? "WhatsApp" : en ? "email" : "e-mail";
      const points = input.points.map((p) => `- ${p}`).join("\n");
      const text = await generate(
        [
          { role: "system", content: en ? DRAFT_SYSTEM_EN : DRAFT_SYSTEM },
          { role: "user", content: en ? DRAFT_EXAMPLE_USER_EN : DRAFT_EXAMPLE_USER },
          { role: "assistant", content: en ? DRAFT_EXAMPLE_ANSWER_EN : DRAFT_EXAMPLE_ANSWER },
          {
            role: "user",
            content: en
              ? `Buyer: ${input.request.requester}, from ${input.request.company}.\nSupplier: ${input.supplierName}, channel: ${channel}.\nOpen points:\n${points}`
              : `Comprador: ${input.request.requester}, de ${input.request.company}.\nFornecedor: ${input.supplierName}, canal: ${channel}.\nPendências:\n${points}`,
          },
        ],
        { maxTokens: 350, signal, repetitionPenalty: 1.05 },
      );
      // A 0.8B model sometimes drops the questions or loops on one paragraph; then code writes it.
      return draftIsUsable(text, input.points.length) ? text.trim() : templateDraft(input, language);
    },
  };
}

/** A draft that numbers one question per point and does not repeat a paragraph. */
export function draftIsUsable(text: string, points: number): boolean {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!paragraphs.length || new Set(paragraphs).size < paragraphs.length) return false;
  for (let n = 1; n <= points; n++) if (!new RegExp(`(^|\\n)\\s*${n}[.)]\\s`).test(text)) return false;
  return true;
}

/** The message written by code from the points, for when the model's draft is not usable. */
export function templateDraft(input: DraftInput, language: AnswerLanguage = "pt"): string {
  const { requester, company } = input.request;
  const list = input.points.map((p, i) => `${i + 1}. ${p}`).join("\n");
  if (language === "en") {
    return input.channel === "whatsapp"
      ? `Hi, hope you're well. This is ${requester} from ${company}. Before we place the order, could you confirm these points?\n\n${list}\n\nThanks!`
      : `Hello ${input.supplierName} team,\n\nThis is ${requester} from ${company}. Before we place the order, I need to confirm these points in your quote:\n\n${list}\n\nLooking forward to hearing from you.\n\nKind regards,\n${requester}`;
  }
  return input.channel === "whatsapp"
    ? `Oi, tudo bem? Aqui é ${requester}, da ${company}. Antes de fechar o pedido, pode me confirmar estes pontos?\n\n${list}\n\nObrigado!`
    : `Olá, equipe ${input.supplierName},\n\nAqui é ${requester}, da ${company}. Antes de fechar o pedido, preciso confirmar estes pontos do orçamento:\n\n${list}\n\nFico no aguardo.\n\nAtenciosamente,\n${requester}`;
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
