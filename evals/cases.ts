// The eval set: fictional quotes with the reading a careful buyer would make
// of each. Generated from a fixed seed, so the set only changes when this file
// does, and written to cases.json for people to read and review.
//
// Each case is one quote for one purchase request. The traps are the things
// that went wrong, or could, when reading real quotes: prices per box when the
// request counts units, quantities not stated, free freight above a value
// written in words, validity given in days, an invalid CNPJ, an item that was
// not requested.

import { addDays, analyse, dateBr, type RiskKind } from "@/domain/analysis";
import { withCheckDigits } from "@/domain/cnpj";
import type { Channel, ExtractedLine, PurchaseRequest, QuoteExtraction, QuoteSource, RequestItem } from "@/domain/types";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { demoExtractions } from "@/demo/extractions";

export const EVAL_TODAY = DEMO_TODAY;

export interface EvalCase {
  readonly id: string;
  readonly request: PurchaseRequest;
  readonly source: QuoteSource;
  readonly expected: QuoteExtraction;
  /** Other values that are also right, by field path. */
  readonly alternatives?: Readonly<Record<string, readonly unknown[]>>;
  /** What a correct reading flags for this quote on its own. */
  readonly expectedRisks: readonly RiskKind[];
  readonly traps: readonly string[];
}

/** Risk kinds an extraction decides on its own. Price risks need several quotes; "unclear" is free text. */
export const GRADED_RISKS: readonly RiskKind[] = ["invalid-cnpj", "missing-item", "short-quantity", "late-delivery", "expired"];

export function risksOf(c: Pick<EvalCase, "request" | "source">, extraction: QuoteExtraction): RiskKind[] {
  const { risks } = analyse(c.request, [c.source], new Map([[c.source.id, extraction]]), EVAL_TODAY);
  return [...new Set(risks.map((r) => r.kind).filter((k) => GRADED_RISKS.includes(k)))].sort();
}

// ---------------------------------------------------------------------------

interface CatalogItem {
  readonly id: string;
  readonly description: string;
  /** How suppliers write it: formal, then casual. */
  readonly names: readonly [string, string];
  readonly unit: string;
  readonly quantity: readonly [number, number];
  /** Price per request unit, BRL. */
  readonly price: readonly [number, number];
  /** Packs a supplier may quote instead of single units. */
  readonly packs: readonly { readonly words: string; readonly size: number; readonly unit: string }[];
}

const CATALOG: readonly CatalogItem[] = [
  {
    id: "i-papel",
    description: "Papel A4 75 g/m²",
    names: ["Papel sulfite A4 75 g/m² branco", "papel a4 75g"],
    unit: "resma",
    quantity: [10, 60],
    price: [24, 33],
    packs: [
      { words: "caixa com 10 resmas", size: 10, unit: "cx" },
      { words: "caixa com 5 resmas", size: 5, unit: "cx" },
    ],
  },
  {
    id: "i-caneta",
    description: "Caneta esferográfica azul",
    names: ["Caneta esferográfica azul 1.0 mm", "caneta azul"],
    unit: "un",
    quantity: [50, 300],
    price: [1.1, 2.6],
    packs: [
      { words: "caixa com 50 unidades", size: 50, unit: "cx" },
      { words: "caixa com 12 unidades", size: 12, unit: "cx" },
    ],
  },
  {
    id: "i-cadeira",
    description: "Cadeira ergonômica com braço regulável",
    names: ["Cadeira ergonômica com braço regulável", "cadeira ergonomica com braço"],
    unit: "un",
    quantity: [2, 12],
    price: [540, 1350],
    packs: [],
  },
  {
    id: "i-toner",
    description: "Toner compatível HP 58A (CF258A)",
    names: ["Toner compatível CF258A", "toner compativel 58A"],
    unit: "un",
    quantity: [4, 20],
    price: [68, 135],
    packs: [],
  },
  {
    id: "i-cafe",
    description: "Café torrado em grãos",
    names: ["Café torrado em grãos", "cafe em grao"],
    unit: "kg",
    quantity: [4, 20],
    price: [48, 75],
    packs: [{ words: "pacote de 500 g", size: 0.5, unit: "pct" }],
  },
  {
    id: "i-copo",
    description: "Copo descartável 200 ml",
    names: ["Copo descartável 200 ml", "copo 200ml"],
    unit: "un",
    quantity: [500, 3000],
    price: [0.05, 0.11],
    packs: [{ words: "pacote com 100 unidades", size: 100, unit: "pct" }],
  },
  {
    id: "i-detergente",
    description: "Detergente neutro 500 ml",
    names: ["Detergente neutro 500 ml", "detergente 500ml"],
    unit: "un",
    quantity: [12, 72],
    price: [2.2, 4.4],
    packs: [{ words: "caixa com 24 unidades", size: 24, unit: "cx" }],
  },
  {
    id: "i-grampeador",
    description: "Grampeador de mesa 26/6",
    names: ["Grampeador de mesa 26/6", "grampeador 26/6"],
    unit: "un",
    quantity: [2, 15],
    price: [24, 65],
    packs: [],
  },
];

const DECOYS = ["Pasta suspensa marmorizada", "Fita adesiva transparente 45 mm", "Clips galvanizado nº 2/0", "Marca-texto amarelo"];

const SUPPLIERS = [
  "Papelaria Horizonte Ltda",
  "Distribuidora Litoral Comércio Ltda",
  "Atacado Boa Vista",
  "Ponto do Escritório ME",
  "Comercial Serra Azul Ltda",
  "Mega Suprimentos Corporativos",
  "Casa do Toner",
  "Distribuidora Rio Claro Ltda",
  "Bem-Estar Móveis para Escritório",
  "Limpa Fácil Produtos de Limpeza Ltda",
  "Grão de Ouro Cafés Especiais",
  "Suprimentos Vale Verde",
];

const COMPANIES = ["Clínica Sorriso Pleno", "Escritório Moraes Advocacia", "Padaria Trigo Bom", "Agência Pixel Norte", "Contabilidade Alvorada"];
const REQUESTERS = ["Joana", "Rafael", "Bianca", "Tiago", "Priscila"];

// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = ReturnType<typeof rngFor>;
function rngFor(seed: number) {
  const next = mulberry32(seed);
  const api = {
    next,
    chance: (p: number) => next() < p,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    money: (min: number, max: number) => Math.round((min + next() * (max - min)) * 100) / 100,
    sample: <T>(items: readonly T[], n: number): T[] => {
      const pool = [...items];
      const out: T[] = [];
      while (out.length < n && pool.length) out.push(pool.splice(Math.floor(next() * pool.length), 1)[0]!);
      return out;
    },
  };
  return api;
}

/** 1190 → "1.190,00", or "1190,00", or "1.190" when whole. */
function brNumber(n: number, rng: Rng): string {
  const [int, dec] = n.toFixed(2).split(".") as [string, string];
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const style = rng.int(0, 5);
  if (style === 0 && dec === "00" && n >= 1000) return grouped;
  if (style === 1) return `${int},${dec}`;
  return `${grouped},${dec}`;
}

function money(n: number, rng: Rng, prefix = true): string {
  const value = brNumber(n, rng);
  if (!prefix) return value;
  return rng.chance(0.8) ? `R$ ${value}` : `R$${value}`;
}

function cnpjFor(rng: Rng): { written: string | null; valid: boolean | null } {
  const roll = rng.next();
  if (roll < 0.1) return { written: null, valid: null };
  const base = `${String(rng.int(10_000_000, 99_999_999))}0001`;
  let formatted = withCheckDigits(base);
  let valid = true;
  if (roll < 0.3) {
    // A typo in the check digits: swapped, or the last one off by one.
    const digits = formatted.slice(-2);
    const wrong = digits[0] !== digits[1] && rng.chance(0.5) ? `${digits[1]}${digits[0]}` : `${digits[0]}${(Number(digits[1]) + 1) % 10}`;
    formatted = `${formatted.slice(0, -2)}${wrong}`;
    valid = false;
  }
  return { written: rng.chance(0.25) ? formatted.replace(/\D/g, "") : formatted, valid };
}

// ---------------------------------------------------------------------------

interface Offer {
  readonly item: RequestItem;
  readonly names: CatalogItem["names"];
  readonly pack: CatalogItem["packs"][number] | null;
  /** Price per quoted unit (the pack, when there is one). */
  readonly unitPrice: number;
  /** Quoted units offered, or null when the quote does not say. */
  readonly quantity: number | null;
}

function generated(seed: number): EvalCase {
  const rng = rngFor(seed * 7919);
  const channel: Channel = rng.pick(["email", "email", "whatsapp", "whatsapp", "pdf"] as const);
  const receivedAt = addDays("2026-11-18", rng.int(0, 15), false);
  const traps: string[] = [];

  const chosen = rng.sample(CATALOG, rng.int(3, 5));
  const items: RequestItem[] = chosen.map((c) => ({
    id: c.id,
    description: c.description,
    quantity: roundQuantity(rng.int(c.quantity[0], c.quantity[1]), c),
    unit: c.unit,
  }));
  const request: PurchaseRequest = {
    id: `req-${seed}`,
    title: "Compra de reposição",
    company: rng.pick(COMPANIES),
    requester: rng.pick(REQUESTERS),
    neededBy: addDays(receivedAt, rng.int(6, 24), false),
    items,
  };

  const offers: Offer[] = [];
  const missing: RequestItem[] = [];
  for (const [index, item] of items.entries()) {
    const c = chosen[index]!;
    if (offers.length > 0 && rng.chance(0.12)) {
      missing.push(item);
      continue;
    }
    const pack = c.packs.length > 0 && rng.chance(0.55) ? rng.pick(c.packs) : null;
    const base = rng.money(c.price[0], c.price[1]);
    const unitPrice = pack ? Math.round(base * pack.size * 100) / 100 : base;
    const needed = pack ? Math.ceil(item.quantity / pack.size) : item.quantity;
    const short = rng.chance(0.1) && needed > 1;
    const quantity = channel === "whatsapp" && rng.chance(0.75) ? null : short ? Math.max(1, Math.floor(needed / 2)) : needed;
    if (pack) traps.push(pack.size < 1 ? "pack-smaller-than-unit" : "pack");
    if (quantity === null) traps.push("no-quantity");
    if (short && quantity !== null) traps.push("short-quantity");
    offers.push({ item, names: c.names, pack, unitPrice, quantity });
  }
  if (missing.length) traps.push("missing-item");
  const decoy = rng.chance(0.25) ? { name: rng.pick(DECOYS), price: rng.money(3, 40) } : null;
  if (decoy) traps.push("decoy-line");

  const supplierName = rng.pick(SUPPLIERS);
  const cnpj = cnpjFor(rng);
  if (cnpj.valid === false) traps.push("invalid-cnpj");
  if (cnpj.written === null) traps.push("no-cnpj");
  else if (!cnpj.written.includes(".")) traps.push("cnpj-digits-only");

  const terms = buildTerms(rng, channel, receivedAt, traps);
  const { text, lines, cnpjEvidence } = render(rng, channel, {
    supplierName,
    cnpj: cnpj.written,
    request,
    receivedAt,
    offers,
    missing,
    decoy,
    terms,
  });

  const expected: QuoteExtraction = {
    supplierName,
    cnpj: cnpj.written,
    cnpjEvidence,
    lines,
    freight: terms.freight.value,
    payment: terms.payment.value,
    delivery: terms.delivery.value,
    validUntil: terms.validity.value,
    uncertainties: [],
  };
  const source: QuoteSource = { id: `case-${String(seed).padStart(3, "0")}`, label: `Orçamento ${seed}`, channel, receivedAt, text };
  return {
    id: source.id,
    request,
    source,
    expected,
    alternatives: terms.payment.alternatives,
    expectedRisks: risksOf({ request, source }, expected),
    traps: [...new Set(traps)].sort(),
  };
}

function roundQuantity(n: number, c: CatalogItem): number {
  // Round to something a person would ask for: 10s for cheap bulk items.
  return c.price[1] < 5 ? Math.max(10, Math.round(n / 10) * 10) : n;
}

interface Term<T> {
  readonly text: string;
  readonly value: T;
}

function buildTerms(rng: Rng, channel: Channel, receivedAt: string, traps: string[]) {
  const casual = channel === "whatsapp";

  let freight: Term<QuoteExtraction["freight"]>;
  const f = rng.int(0, 5);
  if (f <= 1) {
    const amount = rng.money(15, 140);
    const text = casual ? `frete ${money(amount, rng, false)}` : `Frete: ${money(amount, rng)}`;
    freight = { text, value: { amount, freeAbove: null, evidence: text } };
  } else if (f === 2) {
    const text = casual ? "frete gratis" : "Frete grátis para o seu endereço.";
    freight = { text, value: { amount: 0, freeAbove: null, evidence: casual ? text : "Frete grátis" } };
  } else if (f === 3) {
    const above = rng.pick([500, 1000, 1500, 2000, 3000]);
    if (casual) {
      const text = `frete gratis acima de ${above / 1000 >= 1 && above % 1000 === 0 ? `${above / 1000} mil` : above}`;
      if (text.includes("mil")) traps.push("number-in-words");
      freight = { text, value: { amount: null, freeAbove: above, evidence: text } };
    } else {
      const amount = rng.money(20, 90);
      const text = `Frete grátis para pedidos acima de ${money(above, rng)}; abaixo disso, ${money(amount, rng)}.`;
      freight = { text, value: { amount, freeAbove: above, evidence: text } };
    }
    traps.push("free-freight-threshold");
  } else {
    freight = { text: "", value: { amount: null, freeAbove: null, evidence: "" } };
    traps.push("no-freight");
  }

  let payment: Term<QuoteExtraction["payment"]> & { alternatives?: Record<string, unknown[]> };
  const p = rng.int(0, 3);
  if (p === 0) {
    const days = rng.pick([14, 21, 28, 30]);
    const text = casual ? `boleto ${days} dias` : `Pagamento: boleto em ${days} dias.`;
    payment = { text, value: { summary: `Boleto em ${days} dias`, days, cashDiscountPct: null, evidence: text } };
  } else if (p === 1) {
    const first = rng.pick([28, 30]);
    const text = casual ? `pagamento ${first}/${first * 2}/${first * 3}` : `Pagamento: ${first}/${first * 2}/${first * 3} dias.`;
    payment = { text, value: { summary: `${first}, ${first * 2} e ${first * 3} dias`, days: first, cashDiscountPct: null, evidence: text } };
  } else if (p === 2) {
    const pct = rng.pick([2, 3, 5]);
    const days = rng.pick([21, 28, 30]);
    const text = casual ? `a vista ${pct}% de desconto ou ${days} dias` : `Condições de pagamento: à vista com ${pct}% de desconto ou ${days} dias.`;
    payment = {
      text,
      value: { summary: `À vista com ${pct}% de desconto ou ${days} dias`, days, cashDiscountPct: pct, evidence: text },
      // "Upfront or in N days": either reading of the first due date is defensible.
      alternatives: { "payment.days": [0] },
    };
    traps.push("cash-discount");
  } else {
    const text = casual ? "pix a vista" : "Pagamento à vista via PIX.";
    payment = { text, value: { summary: "À vista via PIX", days: 0, cashDiscountPct: null, evidence: text } };
  }

  let delivery: Term<QuoteExtraction["delivery"]>;
  const d = rng.int(0, 4);
  const days = rng.int(2, 15);
  if (d <= 1) {
    const text = casual ? `entrega ${days} dias uteis` : `Prazo de entrega: ${days} dias úteis.`;
    delivery = { text, value: { days, businessDays: true, evidence: text } };
  } else if (d === 2) {
    const text = casual ? `entrega em ${days} dias corridos` : `Entrega em ${days} dias corridos após a confirmação.`;
    delivery = { text, value: { days, businessDays: false, evidence: text } };
  } else if (d === 3) {
    const text = casual ? `entrega em ${days} dias` : `Prazo de entrega: ${days} dias.`;
    delivery = { text, value: { days, businessDays: null, evidence: text } };
    traps.push("delivery-days-unspecified");
  } else {
    delivery = { text: "", value: { days: null, businessDays: null, evidence: "" } };
    traps.push("no-delivery");
  }

  let validity: Term<QuoteExtraction["validUntil"]>;
  const v = rng.int(0, 4);
  if (v <= 1) {
    // Days from receipt to the eval's "today": at least 1, since quotes arrive before it.
    const gap = Math.round((Date.parse(EVAL_TODAY) - Date.parse(receivedAt)) / 864e5);
    const date = rng.chance(0.3) ? addDays(receivedAt, rng.int(0, gap - 1), false) : addDays(receivedAt, gap + rng.int(5, 25), false);
    const text = casual ? `valido ate ${dateBr(date)}` : `Orçamento válido até ${dateBr(date)}.`;
    validity = { text, value: { date, evidence: text } };
    if (date < EVAL_TODAY) traps.push("expired");
  } else if (v === 2) {
    const n = rng.pick([5, 7, 10, 15, 30]);
    const text = casual ? `validade ${n} dias` : `Validade da proposta: ${n} dias.`;
    const date = addDays(receivedAt, n, false);
    validity = { text, value: { date, evidence: text } };
    traps.push("validity-in-days");
    if (date < EVAL_TODAY) traps.push("expired");
  } else {
    validity = { text: "", value: { date: null, evidence: "" } };
    traps.push("no-validity");
  }

  return { freight, payment, delivery, validity };
}

interface RenderInput {
  readonly supplierName: string;
  readonly cnpj: string | null;
  readonly request: PurchaseRequest;
  readonly receivedAt: string;
  readonly offers: readonly Offer[];
  readonly missing: readonly RequestItem[];
  readonly decoy: { readonly name: string; readonly price: number } | null;
  readonly terms: ReturnType<typeof buildTerms>;
}

function render(rng: Rng, channel: Channel, r: RenderInput): { text: string; lines: ExtractedLine[]; cnpjEvidence: string } {
  const lines: ExtractedLine[] = [];
  const termTexts = [r.terms.freight.text, r.terms.payment.text, r.terms.delivery.text, r.terms.validity.text].filter(Boolean);
  const line = (o: Offer, evidence: string, description: string) =>
    lines.push({
      requestItemId: o.item.id,
      description,
      quantity: o.quantity,
      unit: o.pack ? o.pack.unit : o.item.unit,
      unitsPerPack: o.pack ? o.pack.size : 1,
      unitPrice: o.unitPrice,
      evidence,
    });
  const decoyLine = (evidence: string) =>
    r.decoy && lines.push({ requestItemId: null, description: r.decoy.name, quantity: null, unit: "un", unitsPerPack: 1, unitPrice: r.decoy.price, evidence });

  if (channel === "email") {
    const body: string[] = [];
    r.offers.forEach((o, i) => {
      const name = o.pack ? `${o.names[0]}, ${o.pack.words}` : o.names[0];
      const qty = o.quantity === null ? "" : ` - ${o.quantity} ${o.pack ? o.pack.unit : o.item.unit}`;
      const each = o.pack ? `por ${o.pack.unit === "cx" ? "caixa" : "pacote"}` : o.item.unit === "un" ? "cada" : `por ${o.item.unit}`;
      const text = `${name}${qty} - ${money(o.unitPrice, rng)} ${each}`;
      body.push(`${i + 1}) ${text}`);
      line(o, text, name);
    });
    if (r.decoy) {
      const text = `${r.decoy.name} - ${money(r.decoy.price, rng)} cada (sugestão)`;
      body.push(`${r.offers.length + 1}) ${text}`);
      decoyLine(text);
    }
    const sorry = r.missing.length && rng.chance(0.6) ? `\n${r.missing.map((m) => `Não trabalhamos com ${m.description.toLowerCase()}.`).join("\n")}\n` : "";
    const cnpjLine = r.cnpj ? `${r.supplierName} - CNPJ ${r.cnpj}` : r.supplierName;
    const text = `De: comercial@${slug(r.supplierName)}.example
Assunto: Orçamento ${rng.int(1000, 9999)} - ${r.request.company}

Olá, ${r.request.requester}!

Conforme solicitado, segue nosso orçamento:

${body.join("\n")}
${sorry}
${termTexts.join("\n")}

${cnpjLine}
Atenciosamente,
Equipe comercial`;
    return { text, lines, cnpjEvidence: r.cnpj ? `CNPJ ${r.cnpj}` : "" };
  }

  if (channel === "whatsapp") {
    const day = dateBr(r.receivedAt);
    const who = r.supplierName.split(" ").slice(0, 2).join(" ");
    let minute = rng.int(0, 20);
    const msg = (from: string, text: string) => `[${day} 10:${String(minute++).padStart(2, "0")}] ${from}: ${text}`;
    const out = [msg(who, `Oi ${r.request.requester}, aqui é da ${r.supplierName}, segue os valores`)];
    for (const o of r.offers) {
      const name = o.pack ? `${o.names[1]} ${o.pack.words.replace("caixa com", "cx c/").replace("unidades", "un")}` : o.names[1];
      const qty = o.quantity === null ? "" : ` x${o.quantity}`;
      const text = `${name}${qty} ${rng.chance(0.5) ? "sai " : ""}${money(o.unitPrice, rng, rng.chance(0.4))}`;
      out.push(msg(who, text));
      line(o, text, name);
    }
    if (r.decoy) {
      const text = `tb tenho ${r.decoy.name.toLowerCase()} ${money(r.decoy.price, rng, false)}`;
      out.push(msg(who, text));
      decoyLine(text);
    }
    if (r.missing.length) out.push(msg(who, `${r.missing.map((m) => m.description.toLowerCase()).join(" e ")} to sem`));
    for (const t of termTexts) out.push(msg(who, t));
    if (r.cnpj) {
      out.push(msg(r.request.requester, "Qual o CNPJ de vcs?"));
      out.push(msg(who, r.cnpj));
    }
    return { text: out.join("\n"), lines, cnpjEvidence: r.cnpj ?? "" };
  }

  // PDF: a fixed-width table, as text extraction leaves it.
  const rows: string[] = [];
  let total = 0;
  r.offers.forEach((o, i) => {
    const name = o.pack ? `${o.names[0]} (${o.pack.words})` : o.names[0];
    const qty = o.quantity ?? 1;
    const sub = Math.round(o.unitPrice * qty * 100) / 100;
    total += sub;
    const un = (o.pack ? o.pack.unit : o.item.unit).toUpperCase();
    const text = `${name.padEnd(52)} ${String(qty).padStart(4)}  ${un.padEnd(5)} ${money(o.unitPrice, rng, false).padStart(10)}`;
    rows.push(`${String(i + 1).padStart(2, "0")}    ${text}   ${brNumber(sub, rng).padStart(10)}`);
    lines.push({
      requestItemId: o.item.id,
      description: name,
      quantity: qty,
      unit: o.pack ? o.pack.unit : o.item.unit,
      unitsPerPack: o.pack ? o.pack.size : 1,
      unitPrice: o.unitPrice,
      evidence: text,
    });
  });
  if (r.decoy) {
    const text = `${r.decoy.name.padEnd(52)} ${"1".padStart(4)}  ${"UN".padEnd(5)} ${money(r.decoy.price, rng, false).padStart(10)}`;
    rows.push(`${String(r.offers.length + 1).padStart(2, "0")}    ${text}   ${brNumber(r.decoy.price, rng).padStart(10)}`);
    total += r.decoy.price;
    decoyLine(text);
  }
  const text = `${r.supplierName.toUpperCase()}
${r.cnpj ? `CNPJ: ${r.cnpj}` : "Inscrição estadual: isento"}

PROPOSTA COMERCIAL Nº ${rng.int(100, 999)}/2026
Data: ${dateBr(r.receivedAt)}
Cliente: ${r.request.company}

IT    DESCRIÇÃO                                             QTD  UN     VALOR UNIT.       TOTAL
${rows.join("\n")}

TOTAL DOS ITENS: ${money(Math.round(total * 100) / 100, rng)}

${termTexts.join("\n")}`;
  return { text, lines, cnpjEvidence: r.cnpj ? `CNPJ: ${r.cnpj}` : "" };
}

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 20);

/** The three demo quotes, with the reading recorded for the demo as the answer. */
function demoCases(): EvalCase[] {
  return demoSources.map((source) => {
    const expected = demoExtractions[source.id]!;
    const c = { request: demoRequest, source };
    return {
      id: `demo-${source.id.replace("q-", "")}`,
      ...c,
      expected,
      alternatives: source.id === "q-novaera" ? { "payment.days": [0] } : undefined,
      expectedRisks: risksOf(c, expected),
      traps: ["demo"],
    };
  });
}

export const GENERATED_CASES = 80;

export function buildCases(): EvalCase[] {
  return [...demoCases(), ...Array.from({ length: GENERATED_CASES }, (_, i) => generated(i + 1))];
}

/** What evals/cases.json holds. */
export const serialiseCases = () => `${JSON.stringify(buildCases(), null, 2)}\n`;
