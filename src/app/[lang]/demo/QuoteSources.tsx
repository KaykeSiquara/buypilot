"use client";

import { useText } from "@/i18n/LocaleContext";
import { Badge, Tabs } from "@kaykesiquara/s-system";
import type { ReactNode } from "react";
import type { Comparison } from "@/domain/analysis";
import type { Span } from "@/domain/evidence";
import type { QuoteSource } from "@/domain/types";
import { CHANNEL_NAME } from "./ComparisonTable";
import styles from "./demo.module.css";

/** The quotes as they arrived, with every passage the agent used highlighted. */
export function QuoteSources({ sources, comparison, read }: { sources: readonly QuoteSource[]; comparison: Comparison | null; read: ReadonlySet<string> }) {
  const { t, tr } = useText();
  return (
    <Tabs
      label={t("Orçamentos recebidos", "Quotes received")}
      items={sources.map((source) => {
        const analysis = comparison?.analyses.find((a) => a.quoteId === source.id);
        const spans = analysis
          ? [
              analysis.cnpj.span,
              analysis.freight.span,
              analysis.payment.span,
              analysis.deliverySpan,
              analysis.validitySpan,
              ...Object.values(analysis.offers).map((o) => o.span),
            ].filter((s): s is Span => s !== null)
          : [];
        return {
          id: source.id,
          label: (
            <>
              {tr(source.label)} <span className={styles.muted}>({CHANNEL_NAME[source.channel]})</span>
            </>
          ),
          content: (
            <div className={styles.source}>
              <p className={styles.sourceMeta}>
                {t("Recebido em", "Received on")} {source.receivedAt.split("-").reverse().join("/")}.{" "}
                {read.has(source.id) ? <Badge tone="success">{t("Lido", "Read")}</Badge> : <Badge>{t("Ainda não lido", "Not read yet")}</Badge>}
                {spans.length > 0 && <span className={styles.muted}> {t("Trechos usados pelo agente estão marcados.", "Passages the agent used are highlighted.")}</span>}
              </p>
              <pre className={styles.sourceText}>{highlight(source.text, spans)}</pre>
            </div>
          ),
        };
      })}
    />
  );
}

function highlight(text: string, spans: readonly Span[]): ReactNode[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let at = 0;
  for (const span of sorted) {
    if (span.start < at) continue;
    out.push(text.slice(at, span.start));
    out.push(<mark key={span.start}>{text.slice(span.start, span.end)}</mark>);
    at = span.end;
  }
  out.push(text.slice(at));
  return out;
}
