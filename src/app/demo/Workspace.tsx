"use client";

import {
  AgentPlan,
  Alert,
  ApprovalCard,
  Badge,
  Button,
  Field,
  Select,
  StreamingResponse,
  TextArea,
  TextInput,
  ToolCallCard,
  type AiState,
  type Decision,
  type PlanStep,
} from "@kaykesiquara/s-system";
import { useReducer, useRef, useState } from "react";
import { OPTIONAL_STEPS, STEP_IDS, STEP_TITLES, type Mode, type StepId } from "@/agent/events";
import { demoRequest, demoSources } from "@/demo/data";
import { brl } from "@/domain/analysis";
import { CHANNEL_NAME, ComparisonTable } from "./ComparisonTable";
import { QuoteSources } from "./QuoteSources";
import { initialRun, readEvents, runReducer, type RunState } from "./run-state";
import styles from "./demo.module.css";

interface LogEntry {
  readonly id: number;
  readonly at: string;
  readonly who: "agent" | "person";
  readonly text: string;
}

const PLAN_LABELS = {
  status: {
    pending: "A fazer",
    running: "Em andamento",
    done: "Feito",
    failed: "Falhou",
    skipped: "Fora do plano",
    "needs-approval": "Aguardando você",
  },
  progress: (current: number, total: number) => `Etapa ${current} de ${total}`,
  finished: (done: number, total: number) => `${done} de ${total} etapas feitas`,
};

const TOOL_LABELS = { running: "Em andamento", done: "Concluída", error: "Interrompida", details: "Detalhes", input: "Entrada", output: "Saída" };

const STREAM_LABELS = {
  start: "O agente começou a escrever a recomendação.",
  done: "Recomendação concluída.",
  cancelled: "Recomendação interrompida.",
  error: "A recomendação falhou.",
  pause: "Pausar leitura",
  resume: "Retomar leitura",
};

const APPROVAL_LABELS = {
  approve: "Aprovar envio",
  reject: "Recusar",
  confirmReject: "Confirmar recusa",
  cancel: "Cancelar",
  reason: "Motivo da recusa",
  reasonHint: "Fica no histórico, para quem revisar a compra depois.",
  reasonRequired: "Escreva o motivo para recusar.",
  removed: "Removido:",
  added: "Adicionado:",
  approvedBy: (by: string) => `Aprovado por ${by}.`,
  rejectedBy: (by: string, reason: string) => `Recusado por ${by}: ${reason}`,
};

const time = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function Workspace() {
  const [run, dispatch] = useReducer(runReducer, undefined, () => initialRun());
  const [skip, setSkip] = useState<StepId[]>([]);
  const [mode, setMode] = useState<Mode>("demo");
  const [apiKey, setApiKey] = useState("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [message, setMessage] = useState("");
  const [decision, setDecision] = useState<Decision>();
  const controllerRef = useRef<AbortController | null>(null);

  const note = (who: LogEntry["who"], text: string) => setLog((l) => [...l, { id: l.length + 1, at: time(), who, text }]);
  const running = run.status === "running";

  async function start(resume: boolean) {
    const controller = new AbortController();
    controllerRef.current = controller;
    const known = resume ? run.extractions : undefined;
    dispatch({ type: "start", skip });
    setDecision(undefined);
    setMessage("");
    const without = skip.length ? `, sem: ${skip.map((s) => STEP_TITLES[s].toLowerCase()).join("; ")}` : "";
    note("person", `${resume ? "Retomou a análise, reaproveitando o que já foi lido" : "Iniciou a análise"}${without}.`);
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "content-type": "application/json", ...(mode === "live" && apiKey ? { "x-anthropic-key": apiKey } : {}) },
        body: JSON.stringify({ mode, skip, known }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        dispatch({ type: "failed", message: body?.error ?? `O servidor respondeu com erro ${response.status}.` });
        return;
      }
      for await (const event of readEvents(response.body)) {
        dispatch({ type: "event", event });
        if (event.type === "step" && event.id === "recommend" && event.state === "done") note("agent", "Recomendou uma compra.");
        if (event.type === "draft") {
          setMessage(event.draft.body);
          note("agent", `Propôs uma mensagem para ${event.draft.supplierName}. Nada sai sem sua aprovação.`);
        }
        if (event.type === "refused") note("agent", `Recusou: ${event.message}`);
      }
    } catch {
      if (controller.signal.aborted) return;
      dispatch({ type: "failed", message: "A conexão com o servidor caiu. Retome para continuar de onde parou." });
    }
  }

  function stop() {
    controllerRef.current?.abort();
    dispatch({ type: "stopped" });
    note("person", "Parou a análise.");
  }

  function toggle(id: StepId) {
    const removing = !skip.includes(id);
    setSkip((s) => (removing ? [...s, id] : s.filter((x) => x !== id)));
    dispatch({ type: "toggle-step", id, skipped: removing });
    note("person", `${removing ? "Tirou do plano" : "Voltou ao plano"}: ${STEP_TITLES[id].toLowerCase()}.`);
  }

  const steps: PlanStep[] = STEP_IDS.map((id) => ({
    id,
    title: STEP_TITLES[id],
    status: run.steps[id].state,
    detail: run.steps[id].detail,
  }));

  const canEdit = !running && run.steps.draft.state !== "needs-approval";
  const read = new Set(Object.keys(run.extractions));
  const { comparison, draft } = run;
  const edited = draft !== null && message !== draft.body;

  return (
    <div className={styles.workspace}>
      <aside className={styles.aside} aria-label="Agente">
        <AgentPlan
          title="Plano do agente"
          headingLevel={2}
          steps={steps}
          labels={PLAN_LABELS}
          actions={
            <div className={styles.actions}>
              {running ? (
                <Button variant="secondary" onClick={stop}>
                  Parar
                </Button>
              ) : run.status === "stopped" ? (
                <>
                  <Button onClick={() => void start(true)}>Retomar</Button>
                  <Button variant="ghost" onClick={() => void start(false)}>
                    Recomeçar do zero
                  </Button>
                </>
              ) : (
                <Button onClick={() => void start(false)} disabled={mode === "live" && !apiKey}>
                  {run.status === "idle" ? "Iniciar análise" : "Analisar de novo"}
                </Button>
              )}
            </div>
          }
          renderStepActions={(step) =>
            OPTIONAL_STEPS.includes(step.id as StepId) && canEdit && (step.status === "pending" || step.status === "skipped") ? (
              <Button size="sm" variant="ghost" onClick={() => toggle(step.id as StepId)} aria-label={`${step.status === "skipped" ? "Incluir" : "Tirar do plano"}: ${step.title}`}>
                {step.status === "skipped" ? "Incluir" : "Tirar do plano"}
              </Button>
            ) : null
          }
        />
        <p className={styles.hint}>Para mudar o plano no meio, pare, edite e retome. O que já foi lido é reaproveitado.</p>

        <details className={styles.settings}>
          <summary>Modo: {mode === "demo" ? "demonstração" : "ao vivo"}</summary>
          <Field label="Modo" description="A demonstração repete respostas gravadas do modelo e não gasta nada.">
            <Select value={mode} disabled={running} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="demo">Demonstração (respostas gravadas)</option>
              <option value="live">Ao vivo (Claude, com sua chave)</option>
            </Select>
          </Field>
          {mode === "live" && (
            <Field label="Chave da API da Anthropic" description="Vai só no cabeçalho deste pedido. Não é guardada.">
              <TextInput type="password" autoComplete="off" value={apiKey} disabled={running} onChange={(e) => setApiKey(e.target.value)} />
            </Field>
          )}
        </details>

        {run.tools.length > 0 && (
          <section aria-labelledby="tools-heading" className={styles.tools}>
            <h2 id="tools-heading" className={styles.heading}>
              Chamadas de ferramenta <span className={styles.muted}>({run.tools.length})</span>
            </h2>
            <ol className={styles.toolList}>
              {run.tools.map((t) => (
                <li key={t.callId}>
                  <ToolCallCard title={t.title} tool={t.tool} status={t.status} summary={t.summary} input={t.input} output={t.output} labels={TOOL_LABELS} />
                </li>
              ))}
            </ol>
          </section>
        )}
      </aside>

      <div className={styles.main}>
        {run.problem && (
          <Alert tone={run.problem.kind === "refused" ? "warning" : "danger"} live title={run.problem.kind === "refused" ? "O modelo recusou" : "A análise falhou"}>
            {run.problem.message}
          </Alert>
        )}

        <section aria-labelledby="quotes-heading">
          <h2 id="quotes-heading" className={styles.heading}>
            Orçamentos recebidos
          </h2>
          <QuoteSources sources={demoSources} comparison={comparison} read={read} />
        </section>

        {comparison && (
          <section aria-labelledby="comparison-heading">
            <h2 id="comparison-heading" className={styles.heading}>
              Comparativo
            </h2>
            <ComparisonTable request={demoRequest} sources={demoSources} comparison={comparison} />
          </section>
        )}

        {comparison && run.steps.risks.state === "done" && <Risks comparison={comparison} />}

        {comparison && comparison.split.parts.length > 1 && run.steps.risks.state === "done" && (
          <section aria-labelledby="split-heading" className={styles.card}>
            <h2 id="split-heading" className={styles.heading}>
              Compra dividida: {brl(comparison.split.total)}
            </h2>
            <p className={styles.muted}>O menor preço de cada item, só entre fornecedores sem pendência grave, com o frete de cada um.</p>
            <ul className={styles.plainList}>
              {comparison.split.parts.map((p) => (
                <li key={p.quoteId}>
                  <strong>{p.supplierName}</strong>: {p.itemIds.map((id) => demoRequest.items.find((i) => i.id === id)?.description).join(", ")}.{" "}
                  {brl(p.itemsTotal)} + frete {brl(p.freight)}
                </li>
              ))}
            </ul>
            {comparison.split.excluded.map((e) => (
              <p key={e.quoteId} className={styles.muted}>
                Fora: {comparison.analyses.find((a) => a.quoteId === e.quoteId)?.supplierName} ({e.reason}).
              </p>
            ))}
          </section>
        )}

        {run.steps.recommend.state !== "skipped" && (run.text || run.steps.recommend.state === "running") && (
          <section aria-labelledby="rec-heading">
            <h2 id="rec-heading" className={styles.heading}>
              Recomendação <Badge tone="ai">Escrita pelo modelo</Badge>
            </h2>
            <StreamingResponse
              text={run.text}
              state={recommendationState(run)}
              labels={STREAM_LABELS}
              footer={
                run.trace &&
                (run.trace.untraced.length === 0 ? (
                  <p className={styles.trace}>
                    <Badge tone="success">Conferido</Badge> Os {run.trace.checked} valores citados vêm do cálculo, não do modelo.
                  </p>
                ) : (
                  <Alert tone="warning" title="Valores que não vêm do cálculo">
                    O modelo citou {run.trace.untraced.join(", ")}. Confira antes de usar.
                  </Alert>
                ))
              }
            />
          </section>
        )}

        {draft && (
          <section aria-labelledby="draft-heading" className={styles.approval}>
            <h2 id="draft-heading" className={styles.heading}>
              Mensagem ao fornecedor
            </h2>
            <Field label={`Mensagem para ${draft.supplierName} (${CHANNEL_NAME[draft.channel]})`} description="Você pode editar antes de aprovar.">
              <TextArea rows={10} value={message} disabled={decision !== undefined} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            <ApprovalCard
              title={`Enviar a mensagem para ${draft.supplierName} pelo ${CHANNEL_NAME[draft.channel]}`}
              rationale={
                <>
                  {draft.reason} {edited ? "Abaixo, o texto do agente e a sua versão." : "O texto é o do campo acima."} Nesta demonstração, nada
                  é enviado de verdade.
                </>
              }
              changes={edited ? [{ field: "Mensagem", before: draft.body, after: message }] : undefined}
              decision={decision}
              labels={APPROVAL_LABELS}
              onApprove={() => {
                setDecision({ kind: "approved", by: "você" });
                dispatch({ type: "decided" });
                note("person", `Aprovou o envio para ${draft.supplierName}${edited ? ", com edições" : ""}. Envio simulado.`);
              }}
              onReject={(reason) => {
                setDecision({ kind: "rejected", by: "você", reason });
                dispatch({ type: "decided" });
                note("person", `Recusou o envio para ${draft.supplierName}: ${reason}`);
              }}
            />
          </section>
        )}

        {log.length > 0 && (
          <section aria-labelledby="log-heading">
            <h2 id="log-heading" className={styles.heading}>
              Histórico de decisões
            </h2>
            <ol className={styles.log}>
              {log.map((entry) => (
                <li key={entry.id}>
                  <time className={styles.mono}>{entry.at}</time>{" "}
                  <Badge tone={entry.who === "agent" ? "ai" : "neutral"}>{entry.who === "agent" ? "Agente" : "Você"}</Badge> {entry.text}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}

function recommendationState(run: RunState): AiState {
  if (run.problem?.step === "recommend") return run.problem.kind === "refused" ? "refused" : "error";
  const state = run.steps.recommend.state;
  if (state === "done") return "done";
  if (run.status === "stopped") return "cancelled";
  return state === "running" ? "streaming" : "idle";
}

function Risks({ comparison }: { comparison: NonNullable<RunState["comparison"]> }) {
  const bySupplier = comparison.analyses
    .map((a) => ({ a, risks: comparison.risks.filter((r) => r.quoteId === a.quoteId) }))
    .filter((x) => x.risks.length > 0);
  return (
    <section aria-labelledby="risks-heading">
      <h2 id="risks-heading" className={styles.heading}>
        Riscos
      </h2>
      <div className={styles.risks}>
        {bySupplier.map(({ a, risks }) => (
          <Alert key={a.quoteId} tone={risks.some((r) => r.severity === "danger") ? "danger" : "warning"} title={a.supplierName}>
            <ul className={styles.plainList}>
              {risks.map((r) => (
                <li key={r.id}>
                  <Badge tone={r.severity}>{r.severity === "danger" ? "Grave" : "Atenção"}</Badge> <strong>{r.title}.</strong> {r.detail}
                </li>
              ))}
            </ul>
          </Alert>
        ))}
      </div>
    </section>
  );
}
