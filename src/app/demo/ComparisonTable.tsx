"use client";

import { Badge, Citation, SourceList, Table, type Column, type Source } from "@kaykesiquara/s-system";
import type { ReactNode } from "react";
import { brl, dateBr, type Comparison, type QuoteAnalysis } from "@/domain/analysis";
import type { Span } from "@/domain/evidence";
import type { PurchaseRequest, QuoteSource } from "@/domain/types";
import styles from "./demo.module.css";

export const CHANNEL_NAME = { email: "e-mail", whatsapp: "WhatsApp", pdf: "PDF" } as const;

const CITATION_LABELS = { name: (index: number, source: Source) => `Fonte ${index}: ${source.title}` };

interface Row {
  readonly id: string;
  readonly label: ReactNode;
  readonly cells: Readonly<Record<string, ReactNode>>;
}

/**
 * Items down, suppliers across. Every value that came from a quote carries a
 * numbered citation to the exact passage, listed under the table.
 */
export function ComparisonTable({
  request,
  sources,
  comparison,
}: {
  request: PurchaseRequest;
  sources: readonly QuoteSource[];
  comparison: Comparison;
}) {
  const cited: Source[] = [];
  const cite = (a: QuoteAnalysis, what: string, span: Span | null) => {
    if (!span) return null;
    const source = sources.find((s) => s.id === a.quoteId);
    const entry: Source = {
      id: `${a.quoteId}-${what}`,
      title: `${a.supplierName}: ${what}`,
      location: source ? `${CHANNEL_NAME[source.channel]}, ${source.label}` : undefined,
      excerpt: span.excerpt,
    };
    cited.push(entry);
    return <Citation index={cited.length} source={entry} labels={CITATION_LABELS} />;
  };

  const cheapest = (itemId: string) => {
    const prices = comparison.analyses.flatMap((a) => (a.offers[itemId] ? [a.offers[itemId]!.basePrice] : []));
    return prices.length > 1 ? Math.min(...prices) : null;
  };

  const rows: Row[] = [];
  for (const item of request.items) {
    const best = cheapest(item.id);
    const median = comparison.medians[item.id];
    rows.push({
      id: item.id,
      label: (
        <>
          <span className={styles.rowLabel}>{item.description}</span>
          <span className={styles.muted}>
            {item.quantity} {item.unit}
          </span>
        </>
      ),
      cells: Object.fromEntries(
        comparison.analyses.map((a) => {
          const offer = a.offers[item.id];
          if (!offer) return [a.quoteId, <Badge key="x" tone="warning">Não cotado</Badge>];
          const diff = median ? offer.basePrice / median - 1 : 0;
          return [
            a.quoteId,
            <span key="v" className={styles.cell}>
              <span>
                <strong>{brl(offer.basePrice)}</strong>/{item.unit} {cite(a, item.description, offer.span)}
              </span>
              <span className={styles.muted}>
                {offer.short ? `só ${offer.offeredQuantity}: ` : ""}
                {brl(offer.subtotal)}
              </span>
              {!offer.verified && <Badge tone="danger">Sem comprovação</Badge>}
              {best !== null && offer.basePrice === best && <Badge tone="success">Menor preço</Badge>}
              {diff > 0.3 && <Badge tone="warning">{Math.round(diff * 100)}% acima da mediana</Badge>}
            </span>,
          ];
        }),
      ),
    });
  }

  rows.push(
    row("freight", "Frete", (a) => (
      <>
        <span>
          {a.freight.applied === null ? "Não informado" : a.freight.applied === 0 ? "Grátis" : brl(a.freight.applied)} {cite(a, "frete", a.freight.span)}
        </span>
        {a.freight.freeAbove !== null && <span className={styles.muted}>grátis acima de {brl(a.freight.freeAbove)}</span>}
      </>
    )),
    row("total", <strong>Total</strong>, (a) => (
      <>
        <strong className={styles.total}>{brl(a.total)}</strong>
        {a.cashTotal !== null && <span className={styles.muted}>à vista: {brl(a.cashTotal)}</span>}
      </>
    )),
    row("payment", "Pagamento", (a) => (
      <>
        <span>
          {a.payment.summary} {cite(a, "pagamento", a.payment.span)}
        </span>
      </>
    )),
    row("delivery", "Entrega prevista", (a) => (
      <>
        <span>
          {a.deliveryDate ? dateBr(a.deliveryDate) : "Não informada"} {cite(a, "prazo de entrega", a.deliverySpan)}
        </span>
      </>
    )),
    row("validity", "Validade", (a) => (
      <>
        <span>
          {a.validUntil ? dateBr(a.validUntil) : <Badge tone="warning">Não informada</Badge>} {cite(a, "validade", a.validitySpan)}
        </span>
      </>
    )),
    row("cnpj", "CNPJ", (a) => (
      <>
        <span>
          <span className={styles.mono}>{a.cnpj.raw ?? "Não informado"}</span> {cite(a, "CNPJ", a.cnpj.span)}
        </span>
        {a.cnpj.check.valid ? <Badge tone="success">Válido</Badge> : <Badge tone="danger">Inválido</Badge>}
      </>
    )),
  );

  function row(id: string, label: ReactNode, render: (a: QuoteAnalysis) => ReactNode): Row {
    return {
      id,
      label,
      cells: Object.fromEntries(comparison.analyses.map((a) => [a.quoteId, <span key="v" className={styles.cell}>{render(a)}</span>])),
    };
  }

  const columns: Column<Row>[] = [
    { key: "label", header: "Item", primary: true, cell: (r) => <span className={styles.cell}>{r.label}</span> },
    ...comparison.analyses.map(
      (a): Column<Row> => ({ key: a.quoteId, header: a.supplierName, cell: (r) => r.cells[a.quoteId] }),
    ),
  ];

  return (
    <>
      <Table
        caption="Comparativo por item, com preços na unidade do pedido. O número ao lado de cada valor leva ao trecho do orçamento de onde ele saiu."
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
      />
      <h3 className={styles.subheading}>De onde vem cada valor</h3>
      <SourceList sources={cited} />
    </>
  );
}
