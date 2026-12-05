"use client";

import { useText } from "@/i18n/LocaleContext";
import { Badge, Citation, SourceList, Table, type Column, type Source } from "@kaykesiquara/s-system";
import type { ReactNode } from "react";
import { brl, dateBr, type Comparison, type QuoteAnalysis } from "@/domain/analysis";
import type { Span } from "@/domain/evidence";
import type { PurchaseRequest, QuoteSource } from "@/domain/types";
import styles from "./demo.module.css";

export const CHANNEL_NAME = { email: "e-mail", whatsapp: "WhatsApp", pdf: "PDF" } as const;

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
  const { t, tr, qty } = useText();
  const citationLabels = { name: (index: number, source: Source) => `${t("Fonte", "Source")} ${index}: ${source.title}` };
  const cited: Source[] = [];
  const cite = (a: QuoteAnalysis, what: string, span: Span | null) => {
    if (!span) return null;
    const source = sources.find((s) => s.id === a.quoteId);
    const entry: Source = {
      id: `${a.quoteId}-${what}`,
      title: `${a.supplierName}: ${what}`,
      location: source ? `${CHANNEL_NAME[source.channel]}, ${tr(source.label)}` : undefined,
      excerpt: span.excerpt,
    };
    cited.push(entry);
    return <Citation index={cited.length} source={entry} labels={citationLabels} />;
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
          <span className={styles.rowLabel}>{tr(item.description)}</span>
          <span className={styles.muted}>{qty(item.quantity, item.unit)}</span>
        </>
      ),
      cells: Object.fromEntries(
        comparison.analyses.map((a) => {
          const offer = a.offers[item.id];
          if (!offer) return [a.quoteId, <Badge key="x" tone="warning">{t("Não cotado", "Not quoted")}</Badge>];
          const diff = median ? offer.basePrice / median - 1 : 0;
          return [
            a.quoteId,
            <span key="v" className={styles.cell}>
              <span>
                <strong>{brl(offer.basePrice)}</strong>/{tr(item.unit)} {cite(a, tr(item.description), offer.span)}
              </span>
              <span className={styles.muted}>
                {offer.short ? `${t("só", "only")} ${offer.offeredQuantity}: ` : ""}
                {brl(offer.subtotal)}
              </span>
              {!offer.verified && <Badge tone="danger">{t("Sem comprovação", "Not in the text")}</Badge>}
              {best !== null && offer.basePrice === best && <Badge tone="success">{t("Menor preço", "Lowest price")}</Badge>}
              {diff > 0.3 && <Badge tone="warning">{Math.round(diff * 100)}% {t("acima da mediana", "above the median")}</Badge>}
            </span>,
          ];
        }),
      ),
    });
  }

  rows.push(
    row("freight", t("Frete", "Freight"), (a) => (
      <>
        <span>
          {a.freight.applied === null ? t("Não informado", "Not given") : a.freight.applied === 0 ? t("Grátis", "Free") : brl(a.freight.applied)} {cite(a, t("frete", "freight"), a.freight.span)}
        </span>
        {a.freight.freeAbove !== null && <span className={styles.muted}>{t("grátis acima de", "free above")} {brl(a.freight.freeAbove)}</span>}
      </>
    )),
    row("total", <strong>Total</strong>, (a) => (
      <>
        <strong className={styles.total}>{brl(a.total)}</strong>
        {a.cashTotal !== null && <span className={styles.muted}>{t("à vista", "cash")}: {brl(a.cashTotal)}</span>}
      </>
    )),
    row("payment", t("Pagamento", "Payment"), (a) => (
      <>
        <span>
          {tr(a.payment.summary)} {cite(a, t("pagamento", "payment"), a.payment.span)}
        </span>
      </>
    )),
    row("delivery", t("Entrega prevista", "Expected delivery"), (a) => (
      <>
        <span>
          {a.deliveryDate ? dateBr(a.deliveryDate) : t("Não informada", "Not given")} {cite(a, t("prazo de entrega", "delivery date"), a.deliverySpan)}
        </span>
      </>
    )),
    row("validity", t("Validade", "Valid until"), (a) => (
      <>
        <span>
          {a.validUntil ? dateBr(a.validUntil) : <Badge tone="warning">{t("Não informada", "Not given")}</Badge>} {cite(a, t("validade", "validity"), a.validitySpan)}
        </span>
      </>
    )),
    row("cnpj", "CNPJ", (a) => (
      <>
        <span>
          <span className={styles.mono}>{a.cnpj.raw ?? t("Não informado", "Not given")}</span> {cite(a, "CNPJ", a.cnpj.span)}
        </span>
        {a.cnpj.check.valid ? <Badge tone="success">{t("Válido", "Valid")}</Badge> : <Badge tone="danger">{t("Inválido", "Invalid")}</Badge>}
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
    { key: "label", header: t("Item", "Item"), primary: true, cell: (r) => <span className={styles.cell}>{r.label}</span> },
    ...comparison.analyses.map(
      (a): Column<Row> => ({ key: a.quoteId, header: a.supplierName, cell: (r) => r.cells[a.quoteId] }),
    ),
  ];

  return (
    <>
      <Table
        caption={t(
          "Comparativo por item, com preços na unidade do pedido. O número ao lado de cada valor leva ao trecho do orçamento de onde ele saiu.",
          "Item by item, with prices in the order's units. The number beside each value leads to the passage of the quote it came from.",
        )}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
      />
      <h3 className={styles.subheading}>{t("De onde vem cada valor", "Where each value comes from")}</h3>
      <SourceList sources={cited} />
    </>
  );
}
