// Everything after extraction is deterministic: units, totals, risks and the
// split purchase are computed here, so the model never does arithmetic and
// every number on screen can be recomputed from the quotes.

import { checkCnpj, type CnpjCheck } from "./cnpj";
import { locate, numberAppears, type Span } from "./evidence";
import type { ExtractedLine, PurchaseRequest, QuoteExtraction, QuoteSource, RequestItem } from "./types";

export type Severity = "danger" | "warning";
export type RiskKind =
  | "invalid-cnpj"
  | "missing-item"
  | "short-quantity"
  | "price-high"
  | "price-low"
  | "unverified"
  | "late-delivery"
  | "expired"
  | "unclear";

export interface Risk {
  readonly id: string;
  readonly quoteId: string;
  readonly kind: RiskKind;
  readonly severity: Severity;
  readonly title: string;
  readonly detail: string;
  readonly span: Span | null;
}

export interface Offer {
  readonly itemId: string;
  readonly line: ExtractedLine;
  /** Price per unit of the request ("resma", "un", "kg"). */
  readonly basePrice: number;
  /** In the request's unit; null when the quote does not say. */
  readonly offeredQuantity: number | null;
  readonly short: boolean;
  /** For the requested quantity, or for what is offered when it is short. */
  readonly subtotal: number;
  readonly span: Span | null;
  readonly verified: boolean;
}

export interface QuoteAnalysis {
  readonly quoteId: string;
  readonly supplierName: string;
  readonly channel: QuoteSource["channel"];
  readonly cnpj: { readonly raw: string | null; readonly check: CnpjCheck; readonly span: Span | null };
  readonly offers: Readonly<Record<string, Offer>>;
  readonly missing: readonly RequestItem[];
  readonly itemsTotal: number;
  readonly freight: {
    readonly amount: number | null;
    readonly freeAbove: number | null;
    /** What this order pays: 0 when it reaches the free-freight threshold. */
    readonly applied: number | null;
    readonly note: string;
    readonly span: Span | null;
  };
  readonly total: number;
  /** With the upfront-payment discount, when there is one. */
  readonly cashTotal: number | null;
  readonly payment: { readonly summary: string; readonly span: Span | null };
  readonly deliveryDate: string | null;
  readonly deliverySpan: Span | null;
  readonly validUntil: string | null;
  readonly validitySpan: Span | null;
}

export interface SplitPart {
  readonly quoteId: string;
  readonly supplierName: string;
  readonly itemIds: readonly string[];
  readonly itemsTotal: number;
  readonly freight: number;
}

export interface SplitPlan {
  readonly parts: readonly SplitPart[];
  readonly total: number;
  /** Quotes left out of the split, and why. */
  readonly excluded: readonly { readonly quoteId: string; readonly reason: string }[];
  /** Items no eligible supplier offers with a verified price. */
  readonly uncovered: readonly string[];
}

export interface Comparison {
  readonly analyses: readonly QuoteAnalysis[];
  readonly risks: readonly Risk[];
  /** Median price per request unit, by item. */
  readonly medians: Readonly<Record<string, number>>;
  readonly split: SplitPlan;
}

/** Above this share over the median, a price is flagged as high. */
export const PRICE_HIGH = 0.3;
/** Below this share under the median, a price is flagged: it may not be the same product. */
export const PRICE_LOW = 0.35;

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function analyse(
  request: PurchaseRequest,
  sources: readonly QuoteSource[],
  extractions: ReadonlyMap<string, QuoteExtraction>,
  today: string,
): Comparison {
  const risks: Risk[] = [];
  const add = (quoteId: string, kind: RiskKind, severity: Severity, title: string, detail: string, span: Span | null = null) =>
    risks.push({ id: `${quoteId}:${kind}:${risks.length}`, quoteId, kind, severity, title, detail, span });

  const analyses: QuoteAnalysis[] = [];
  for (const source of sources) {
    const extraction = extractions.get(source.id);
    if (!extraction) continue;
    analyses.push(analyseQuote(request, source, extraction, today, add));
  }

  const medians: Record<string, number> = {};
  for (const item of request.items) {
    const prices = analyses.flatMap((a) => (a.offers[item.id] ? [a.offers[item.id]!.basePrice] : []));
    if (prices.length < 2) continue;
    const median = medianOf(prices);
    medians[item.id] = median;
    for (const a of analyses) {
      const offer = a.offers[item.id];
      if (!offer) continue;
      const diff = offer.basePrice / median - 1;
      if (diff > PRICE_HIGH) {
        add(
          a.quoteId,
          "price-high",
          "warning",
          `${item.description}: ${percent(diff)} acima da mediana`,
          `${brl(offer.basePrice)} por ${item.unit}, contra a mediana de ${brl(median)} entre os orçamentos.`,
          offer.span,
        );
      } else if (diff < -PRICE_LOW) {
        add(
          a.quoteId,
          "price-low",
          "warning",
          `${item.description}: ${percent(-diff)} abaixo da mediana`,
          `${brl(offer.basePrice)} por ${item.unit}. Confira se é o mesmo produto e a mesma embalagem.`,
          offer.span,
        );
      }
    }
  }

  return { analyses, risks, medians, split: splitPlan(request, analyses, risks) };
}

function analyseQuote(
  request: PurchaseRequest,
  source: QuoteSource,
  x: QuoteExtraction,
  today: string,
  add: (quoteId: string, kind: RiskKind, severity: Severity, title: string, detail: string, span?: Span | null) => void,
): QuoteAnalysis {
  const id = source.id;
  const span = (evidence: string) => locate(source.text, evidence);

  const cnpjSpan = span(x.cnpjEvidence);
  const check = checkCnpj(x.cnpj);
  if (!check.valid) add(id, "invalid-cnpj", "danger", `CNPJ inválido: ${x.cnpj ?? "não informado"}`, check.reason, cnpjSpan);

  const offers: Record<string, Offer> = {};
  for (const line of x.lines) {
    const item = request.items.find((i) => i.id === line.requestItemId);
    if (!item || offers[item.id]) continue;
    const lineSpan = span(line.evidence);
    const verified = lineSpan !== null && numberAppears(lineSpan.excerpt, line.unitPrice);
    if (!verified) {
      add(
        id,
        "unverified",
        "danger",
        `${item.description}: preço não encontrado no orçamento`,
        lineSpan
          ? `O trecho citado não contém ${brl(line.unitPrice)}. Confira antes de usar este valor.`
          : "O trecho citado pelo agente não está no texto do orçamento. Confira antes de usar este valor.",
        lineSpan,
      );
    }
    const perPack = line.unitsPerPack > 0 ? line.unitsPerPack : 1;
    const basePrice = round2(line.unitPrice / perPack);
    const offeredQuantity = line.quantity === null ? null : line.quantity * perPack;
    const short = offeredQuantity !== null && offeredQuantity < item.quantity;
    if (short) {
      add(
        id,
        "short-quantity",
        "warning",
        `${item.description}: só ${offeredQuantity} de ${item.quantity} ${item.unit}`,
        "O fornecedor não cobre a quantidade pedida.",
        lineSpan,
      );
    }
    const quantity = short ? (offeredQuantity ?? item.quantity) : item.quantity;
    offers[item.id] = {
      itemId: item.id,
      line,
      basePrice,
      offeredQuantity,
      short,
      subtotal: round2((line.unitPrice / perPack) * quantity),
      span: lineSpan,
      verified,
    };
  }

  const missing = request.items.filter((i) => !offers[i.id]);
  for (const item of missing) {
    add(id, "missing-item", "warning", `Não cota ${item.description.toLowerCase()}`, "Este item teria de vir de outro fornecedor.");
  }

  const itemsTotal = round2(Object.values(offers).reduce((sum, o) => sum + o.subtotal, 0));
  const freightSpan = span(x.freight.evidence);
  const freight = applyFreight(x.freight.amount, x.freight.freeAbove, itemsTotal);
  if (x.freight.amount !== null && x.freight.amount > 0 && (!freightSpan || !numberAppears(freightSpan.excerpt, x.freight.amount))) {
    add(id, "unverified", "danger", "Frete não encontrado no orçamento", `O valor de ${brl(x.freight.amount)} não aparece no trecho citado.`, freightSpan);
  }
  const total = round2(itemsTotal + (freight.applied ?? 0));
  const cashTotal = x.payment.cashDiscountPct ? round2(total * (1 - x.payment.cashDiscountPct / 100)) : null;

  const deliveryDate =
    x.delivery.days === null ? null : addDays(source.receivedAt, x.delivery.days, x.delivery.businessDays === true);
  const deliverySpan = span(x.delivery.evidence);
  if (deliveryDate && deliveryDate > request.neededBy) {
    add(
      id,
      "late-delivery",
      "warning",
      `Entrega prevista para ${dateBr(deliveryDate)}`,
      `Depois de ${dateBr(request.neededBy)}, quando o material é necessário.`,
      deliverySpan,
    );
  }

  const validitySpan = span(x.validUntil.evidence);
  if (x.validUntil.date && x.validUntil.date < today) {
    add(id, "expired", "danger", `Orçamento vencido em ${dateBr(x.validUntil.date)}`, "Peça um orçamento atualizado.", validitySpan);
  }

  for (const doubt of x.uncertainties) add(id, "unclear", "warning", "Confirmar com o fornecedor", doubt);

  return {
    quoteId: id,
    supplierName: x.supplierName,
    channel: source.channel,
    cnpj: { raw: x.cnpj, check, span: cnpjSpan },
    offers,
    missing,
    itemsTotal,
    freight: { amount: x.freight.amount, freeAbove: x.freight.freeAbove, ...freight, span: freightSpan },
    total,
    cashTotal,
    payment: { summary: x.payment.summary, span: span(x.payment.evidence) },
    deliveryDate,
    deliverySpan,
    validUntil: x.validUntil.date,
    validitySpan,
  };
}

function applyFreight(amount: number | null, freeAbove: number | null, itemsTotal: number) {
  if (freeAbove !== null && itemsTotal >= freeAbove) return { applied: 0, note: `Grátis acima de ${brl(freeAbove)}` };
  if (amount === null) return { applied: null, note: "Não informado" };
  return { applied: amount, note: amount === 0 ? "Grátis" : brl(amount) };
}

/** Kinds that keep a quote out of the split purchase until a person clears them. */
const BLOCKING: readonly RiskKind[] = ["invalid-cnpj", "expired"];

function splitPlan(request: PurchaseRequest, analyses: readonly QuoteAnalysis[], risks: readonly Risk[]): SplitPlan {
  const excluded = analyses.flatMap((a) => {
    const block = risks.find((r) => r.quoteId === a.quoteId && BLOCKING.includes(r.kind));
    return block ? [{ quoteId: a.quoteId, reason: block.title }] : [];
  });
  const eligible = analyses.filter((a) => !excluded.some((e) => e.quoteId === a.quoteId));

  const chosen = new Map<string, string[]>();
  const uncovered: string[] = [];
  for (const item of request.items) {
    const offers = eligible
      .map((a) => ({ a, o: a.offers[item.id] }))
      .filter((x): x is { a: QuoteAnalysis; o: Offer } => Boolean(x.o?.verified));
    // A supplier who covers the whole quantity wins over a cheaper one who does not.
    const full = offers.filter((x) => !x.o.short);
    const pool = full.length > 0 ? full : offers;
    const best = pool.sort((p, q) => p.o.basePrice - q.o.basePrice)[0];
    if (!best) {
      uncovered.push(item.id);
      continue;
    }
    chosen.set(best.a.quoteId, [...(chosen.get(best.a.quoteId) ?? []), item.id]);
  }

  const parts = [...chosen.entries()].map(([quoteId, itemIds]): SplitPart => {
    const a = analyses.find((x) => x.quoteId === quoteId)!;
    const itemsTotal = round2(itemIds.reduce((sum, itemId) => sum + (a.offers[itemId]?.subtotal ?? 0), 0));
    // Free-freight thresholds are checked again against the part's own total.
    const freight = applyFreight(a.freight.amount, a.freight.freeAbove, itemsTotal).applied ?? 0;
    return { quoteId, supplierName: a.supplierName, itemIds, itemsTotal, freight };
  });
  return { parts, total: round2(parts.reduce((sum, p) => sum + p.itemsTotal + p.freight, 0)), excluded, uncovered };
}

function medianOf(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return round2(s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
}

export function addDays(fromIso: string, days: number, business: boolean): string {
  const date = new Date(`${fromIso}T12:00:00Z`);
  let left = days;
  while (left > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (!business || (weekday !== 0 && weekday !== 6)) left--;
  }
  return date.toISOString().slice(0, 10);
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** R$ 1.234,56 with a plain space, so text written by hand and by code compares equal. */
export const brl = (n: number) => BRL.format(n).replace(/ /g, " ");
export const dateBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const percent = (share: number) => `${Math.round(share * 100)}%`;
