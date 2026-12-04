// The agent's run, as a sequence of events. The model reads the quotes,
// recommends and drafts; everything in between is deterministic code, and
// every step and call is reported so a person can follow and check it.

import { analyse, brl } from "@/domain/analysis";
import { locate } from "@/domain/evidence";
import { QuoteExtractionSchema, type PurchaseRequest, type QuoteExtraction, type QuoteSource } from "@/domain/types";
import { briefFor, draftTarget, untracedValues } from "./brief";
import { OPTIONAL_STEPS, STEP_IDS, type RunEvent, type StepId } from "./events";
import { RefusedError, type QuoteModel } from "./model";

export interface RunInput {
  readonly request: PurchaseRequest;
  readonly sources: readonly QuoteSource[];
  /** YYYY-MM-DD, for validity and delivery checks. */
  readonly today: string;
  /** Optional steps the person took out of the plan. */
  readonly skip?: readonly StepId[];
  /** Extractions from an earlier, stopped run, so resuming does not read those quotes again. */
  readonly known?: Readonly<Record<string, unknown>>;
}

export async function* runPipeline(model: QuoteModel, input: RunInput, signal: AbortSignal): AsyncGenerator<RunEvent> {
  const { request, sources, today } = input;
  const skip = new Set((input.skip ?? []).filter((s) => OPTIONAL_STEPS.includes(s)));
  let calls = 0;
  const callId = () => `call-${++calls}`;
  let current: StepId | null = null;

  yield { type: "plan", mode: model.mode, steps: STEP_IDS.map((id) => ({ id, state: skip.has(id) ? "skipped" : "pending" })) };

  try {
    current = "read";
    yield { type: "step", id: "read", state: "running" };
    const extractions = new Map<string, QuoteExtraction>();
    for (const source of sources) {
      const id = callId();
      yield {
        type: "tool",
        callId: id,
        step: "read",
        title: `Lendo ${source.label}`,
        tool: "extract_quote",
        input: { source: source.label, channel: source.channel, characters: source.text.length },
      };
      const known = QuoteExtractionSchema.safeParse(input.known?.[source.id]);
      const extraction = known.success ? known.data : await model.extract(request, source, signal);
      extractions.set(source.id, extraction);
      const lines = extraction.lines.length;
      yield {
        type: "tool-result",
        callId: id,
        status: "done",
        summary: `${extraction.supplierName}: ${lines} ${lines === 1 ? "item" : "itens"}${known.success ? ", reaproveitado da execução anterior" : ""}`,
        output: extraction,
      };
      yield { type: "extraction", quoteId: source.id, extraction, cached: known.success };
    }
    yield { type: "step", id: "read", state: "done", detail: `${sources.length} orçamentos lidos` };

    // From here on nothing calls a model until the recommendation.
    const comparison = analyse(request, sources, extractions, today);
    const risksOf = (quoteId: string) => comparison.risks.filter((r) => r.quoteId === quoteId);

    current = "verify";
    yield { type: "step", id: "verify", state: "running" };
    let cited = 0;
    let found = 0;
    for (const source of sources) {
      const x = extractions.get(source.id)!;
      for (const evidence of [x.cnpjEvidence, x.freight.evidence, x.payment.evidence, x.delivery.evidence, x.validUntil.evidence, ...x.lines.map((l) => l.evidence)]) {
        if (!evidence.trim()) continue;
        cited++;
        if (locate(source.text, evidence)) found++;
      }
    }
    const unverified = comparison.risks.filter((r) => r.kind === "unverified").length;
    yield* tool("verify", "Procurando cada trecho citado no texto original", "check_evidence", { quotes: sources.length }, `${found} de ${cited} trechos encontrados; ${unverified === 0 ? "todos os valores conferem" : `${unverified} sem comprovação`}`);
    yield { type: "step", id: "verify", state: "done", detail: unverified === 0 ? "Todos os valores conferem com o texto" : `${unverified} valores sem comprovação` };

    current = "cnpj";
    yield { type: "step", id: "cnpj", state: "running" };
    for (const a of comparison.analyses) {
      yield* tool(
        "cnpj",
        `Validando o CNPJ de ${a.supplierName}`,
        "validate_cnpj",
        { cnpj: a.cnpj.raw },
        a.cnpj.check.valid ? `${a.cnpj.check.formatted}: dígitos conferem` : `${a.cnpj.raw ?? "Sem CNPJ"}: ${a.cnpj.check.reason}`,
        a.cnpj.check,
      );
    }
    const invalid = comparison.analyses.filter((a) => !a.cnpj.check.valid).length;
    yield { type: "step", id: "cnpj", state: "done", detail: invalid === 0 ? "Todos válidos" : `${invalid} inválido${invalid > 1 ? "s" : ""}` };

    current = "totals";
    yield { type: "step", id: "totals", state: "running" };
    const totals = comparison.analyses.map((a) => ({ supplier: a.supplierName, items: a.itemsTotal, freight: a.freight.applied, total: a.total }));
    yield* tool("totals", "Convertendo para a unidade do pedido e somando frete", "compute_totals", { quotes: sources.length, items: request.items.length }, `Compra dividida: ${brl(comparison.split.total)}`, { totals, split: comparison.split });
    yield { type: "comparison", comparison };
    yield { type: "step", id: "totals", state: "done" };

    current = "risks";
    yield { type: "step", id: "risks", state: "running" };
    const danger = comparison.risks.filter((r) => r.severity === "danger").length;
    const warning = comparison.risks.length - danger;
    const riskSummary = `${danger} ${danger === 1 ? "grave" : "graves"}, ${warning} de atenção`;
    yield* tool("risks", "Comparando preços com a mediana e checando prazos", "flag_risks", { neededBy: request.neededBy, today }, riskSummary);
    yield { type: "step", id: "risks", state: "done", detail: riskSummary };

    const brief = briefFor(request, comparison);

    if (!skip.has("recommend")) {
      current = "recommend";
      yield { type: "step", id: "recommend", state: "running" };
      let text = "";
      for await (const delta of model.recommend(request, brief, signal)) {
        text += delta;
        yield { type: "text", delta };
      }
      const trace = untracedValues(text, brief);
      yield { type: "trace", checked: trace.checked, untraced: trace.untraced };
      yield* tool(
        "recommend",
        "Conferindo os valores citados na recomendação",
        "trace_numbers",
        { values: trace.checked },
        trace.untraced.length === 0 ? `${trace.checked} valores, todos vindos do cálculo` : `Não vêm do cálculo: ${trace.untraced.join(", ")}`,
      );
      yield { type: "step", id: "recommend", state: "done" };
    }

    let awaitingApproval = false;
    if (!skip.has("draft")) {
      current = "draft";
      const target = draftTarget(comparison);
      if (!target) {
        yield { type: "step", id: "draft", state: "skipped", detail: "Nada a esclarecer com o fornecedor mais barato" };
      } else {
        yield { type: "step", id: "draft", state: "running" };
        const points = risksOf(target.quoteId).map((r) => (r.kind === "unclear" ? r.detail : `${r.title}. ${r.detail}`));
        const body = await model.draftReply({ request, brief, supplierName: target.supplierName, channel: target.channel, points }, signal);
        yield {
          type: "draft",
          draft: {
            quoteId: target.quoteId,
            supplierName: target.supplierName,
            channel: target.channel,
            reason: `É o menor total (${brl(target.total)}), mas tem ${points.length} pendências.`,
            body,
          },
        };
        yield { type: "step", id: "draft", state: "needs-approval", detail: "Aguardando sua aprovação" };
        awaitingApproval = true;
      }
    }

    yield { type: "done", awaitingApproval };
  } catch (error) {
    // Stopped by the person: the page already knows.
    if (signal.aborted) return;
    if (error instanceof RefusedError) {
      yield { type: "refused", step: current ?? "read", message: error.message };
    } else {
      yield { type: "error", step: current, message: error instanceof Error ? error.message : "Erro desconhecido." };
    }
    if (current) yield { type: "step", id: current, state: "failed" };
  }

  function* tool(step: StepId, title: string, name: string, toolInput: unknown, summary: string, output?: unknown): Generator<RunEvent> {
    const id = callId();
    yield { type: "tool", callId: id, step, title, tool: name, input: toolInput };
    yield { type: "tool-result", callId: id, status: "done", summary, output };
  }
}
