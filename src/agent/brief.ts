// The facts the model reasons over, written out from the deterministic
// analysis. The model compares and explains; it never computes. Every money
// value it may quote is in this text, which is what `untracedValues` checks.

import { brl, dateBr, round2, type Comparison, type QuoteAnalysis } from "@/domain/analysis";
import { numberAppears } from "@/domain/evidence";
import type { PurchaseRequest } from "@/domain/types";

const SEVERITY = { danger: "grave", warning: "atenção" } as const;

export function briefFor(request: PurchaseRequest, c: Comparison): string {
  const name = (itemId: string) => request.items.find((i) => i.id === itemId)?.description ?? itemId;
  const supplier = (quoteId: string) => c.analyses.find((a) => a.quoteId === quoteId)?.supplierName ?? quoteId;
  const out: string[] = [];

  out.push(`Pedido: ${request.title}, de ${request.company}. Pedido por ${request.requester}. Necessário até ${dateBr(request.neededBy)}.`);
  out.push("Itens pedidos:");
  for (const item of request.items) out.push(`- ${item.description}: ${item.quantity} ${item.unit}`);

  out.push("", "Orçamentos (total = itens + frete):");
  for (const a of c.analyses) {
    out.push("", `## ${a.supplierName}`);
    out.push(`Total: ${brl(a.total)} (itens ${brl(a.itemsTotal)}, frete ${a.freight.note})`);
    if (a.cashTotal !== null) out.push(`Total à vista com desconto: ${brl(a.cashTotal)}`);
    out.push(`CNPJ: ${a.cnpj.raw ?? "não informado"} (${a.cnpj.check.valid ? "válido" : "inválido"})`);
    out.push(`Pagamento: ${a.payment.summary}.`);
    out.push(`Entrega prevista: ${a.deliveryDate ? dateBr(a.deliveryDate) : "não informada"}. Validade: ${a.validUntil ? dateBr(a.validUntil) : "não informada"}.`);
    for (const offer of Object.values(a.offers)) {
      const item = request.items.find((i) => i.id === offer.itemId)!;
      const median = c.medians[item.id];
      const quantity = offer.short ? `, só ${offer.offeredQuantity} de ${item.quantity}` : "";
      out.push(
        `- ${item.description}: ${brl(offer.basePrice)} por ${item.unit}${median ? ` (mediana ${brl(median)})` : ""}, subtotal ${brl(offer.subtotal)}${quantity}`,
      );
    }
    for (const item of a.missing) out.push(`- ${item.description}: não cotado`);
    const risks = c.risks.filter((r) => r.quoteId === a.quoteId);
    if (risks.length) {
      out.push("Riscos:");
      for (const r of risks) out.push(`- [${SEVERITY[r.severity]}] ${r.title}. ${r.detail}`);
    }
  }

  const { split } = c;
  out.push("", `Compra dividida entre fornecedores sem bloqueio, pelo menor preço de cada item: total ${brl(split.total)}`);
  for (const part of split.parts) {
    out.push(`- ${part.supplierName}: ${part.itemIds.map(name).join(", ")}; itens ${brl(part.itemsTotal)} + frete ${brl(part.freight)}`);
  }
  for (const e of split.excluded) out.push(`Fora da divisão: ${supplier(e.quoteId)} (${e.reason})`);
  for (const itemId of split.uncovered) out.push(`Sem fornecedor elegível: ${name(itemId)}`);

  const cheapest = cheapestComplete(c);
  if (cheapest) {
    const diff = round2(split.total - cheapest.total);
    out.push("", `Menor total entre os orçamentos que cotam todos os itens: ${cheapest.supplierName}, ${brl(cheapest.total)}.`);
    if (split.parts.length > 0 && diff !== 0) {
      out.push(`Diferença da compra dividida para esse menor total: ${brl(Math.abs(diff))} ${diff > 0 ? "a mais" : "a menos"}.`);
    }
  }
  return out.join("\n");
}

function cheapestComplete(c: Comparison): QuoteAnalysis | undefined {
  return [...c.analyses].filter((a) => a.missing.length === 0).sort((a, b) => a.total - b.total)[0];
}

/**
 * The supplier worth writing to: the cheapest full quote that still has
 * something to clear up, while it is cheaper than buying from the others.
 */
export function draftTarget(c: Comparison): QuoteAnalysis | undefined {
  const candidate = cheapestComplete(c);
  if (!candidate) return undefined;
  const hasRisks = c.risks.some((r) => r.quoteId === candidate.quoteId);
  const cheaper = c.split.parts.length === 0 || candidate.total < c.split.total;
  return hasRisks && cheaper ? candidate : undefined;
}

/** Money values and percentages in `text` that do not appear in `brief`. */
export function untracedValues(text: string, brief: string): { checked: number; untraced: string[] } {
  const found = [...text.matchAll(/R\$\s?\d[\d.]*(?:,\d{2})?|\d+(?:,\d+)?\s?%/g)].map((m) => m[0]);
  const percents = new Set([...brief.matchAll(/(\d+(?:,\d+)?)\s?%/g)].map((m) => m[1]));
  const untraced = found.filter((raw) => {
    if (raw.endsWith("%")) return !percents.has(raw.replace(/\s?%$/, ""));
    const value = Number(raw.replace(/R\$\s?/, "").replace(/\./g, "").replace(",", "."));
    return !numberAppears(brief, value);
  });
  return { checked: found.length, untraced };
}
