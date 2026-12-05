"use client";

import {
  AgentPlan,
  Alert,
  ApprovalCard,
  Badge,
  Button,
  Field,
  StreamingResponse,
  TextArea,
  ToolCallCard,
  type AiState,
  type Decision,
  type PlanStep,
} from "@kaykesiquara/s-system";
import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { browserGenerate, loadBrowserModel, markDownloaded, wasDownloaded, type Device } from "@/agent/browser-engine";
import { OPTIONAL_STEPS, STEP_IDS, STEP_TITLES, type Mode, type RunEvent, type StepId } from "@/agent/events";
import { TEXT_MODEL_SIZE_MB } from "@/agent/llm";
import { localModel } from "@/agent/local-model";
import { runPipeline } from "@/agent/pipeline";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { brl, dateBr, type Comparison } from "@/domain/analysis";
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

type ModelState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly percent: number }
  | { readonly status: "ready"; readonly device: Device }
  | { readonly status: "failed"; readonly message: string };

const time = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const itemName = (id: string) => demoRequest.items.find((i) => i.id === id)?.description ?? id;

export function Workspace() {
  const [run, dispatch] = useReducer(runReducer, undefined, () => initialRun());
  const [skip, setSkip] = useState<StepId[]>([]);
  const [mode, setMode] = useState<Mode>("demo");
  const [model, setModel] = useState<ModelState>({ status: "idle" });
  const [log, setLog] = useState<LogEntry[]>([]);
  const [message, setMessage] = useState("");
  const [decision, setDecision] = useState<Decision>();
  const controllerRef = useRef<AbortController | null>(null);

  const note = (who: LogEntry["who"], text: string) => setLog((l) => [...l, { id: l.length + 1, at: time(), who, text }]);
  const running = run.status === "running";

  async function startModel() {
    setModel({ status: "loading", percent: 0 });
    let shown = 0;
    try {
      const device = await loadBrowserModel((loaded, total) => {
        // Steps of 10%: a screen reader hears progress, not every chunk.
        const percent = total ? Math.floor((loaded / total) * 10) * 10 : 0;
        if (percent === shown) return;
        shown = percent;
        setModel({ status: "loading", percent });
      });
      markDownloaded();
      setModel({ status: "ready", device });
    } catch (error) {
      setModel({ status: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  }

  function chooseMode(next: Mode) {
    setMode(next);
    // Downloaded before: open it without asking again.
    if (next === "local" && model.status === "idle" && wasDownloaded()) void startModel();
  }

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
      let events: AsyncIterable<RunEvent>;
      if (mode === "local") {
        // The whole run happens in this tab: the model in a worker, the rest right here.
        events = runPipeline(localModel(browserGenerate), { request: demoRequest, sources: demoSources, today: DEMO_TODAY, skip, known }, controller.signal);
      } else {
        const response = await fetch("/api/runs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ skip, known }),
          signal: controller.signal,
        });
        if (!response.ok || !response.body) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          dispatch({ type: "failed", message: body?.error ?? `O servidor respondeu com erro ${response.status}.` });
          return;
        }
        events = readEvents(response.body);
      }
      for await (const event of events) {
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
      dispatch({
        type: "failed",
        message: mode === "local" ? "O modelo parou no meio. Retome para continuar de onde parou." : "A conexão com o servidor caiu. Retome para continuar de onde parou.",
      });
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
  const started = run.status !== "idle";
  const risksReady = comparison !== null && run.steps.risks.state === "done";
  const showRecommendation = run.steps.recommend.state !== "skipped" && (run.text !== "" || run.steps.recommend.state === "running");
  const canStart = !(mode === "local" && model.status !== "ready");

  return (
    <div className={styles.flow}>
      <Order compact={started} />

      {!started && (
        <section className={styles.startCard} aria-labelledby="start-heading">
          <h2 id="start-heading" className={styles.startTitle}>
            Compare os orçamentos em um clique
          </h2>
          <ol className={styles.howList}>
            <li>O agente lê os três orçamentos, do jeito que chegaram.</li>
            <li>Compara os preços na mesma unidade e confere CNPJ, prazo e validade.</li>
            <li>Sugere onde comprar e escreve a mensagem ao fornecedor. Nada é enviado sem a sua aprovação.</li>
          </ol>
          <RunOptions mode={mode} onChange={chooseMode} disabled={running} model={model} onStartModel={() => void startModel()} />
          <div className={styles.primaryRow}>
            <Button size="lg" onClick={() => void start(false)} disabled={!canStart}>
              Iniciar análise
            </Button>
            <span className={styles.hint}>{mode === "demo" ? "Leva uns 10 segundos." : "No seu computador pode levar alguns minutos."}</span>
          </div>
        </section>
      )}

      {started && (running || run.status === "stopped" || run.status === "error" || run.status === "refused") && (
        <Progress run={run} running={running} onStop={stop} onResume={() => void start(true)} onRestart={() => void start(false)} />
      )}

      {run.problem && (
        <Alert tone={run.problem.kind === "refused" ? "warning" : "danger"} live title={run.problem.kind === "refused" ? "O modelo recusou" : "A análise falhou"}>
          {run.problem.message}
        </Alert>
      )}

      {(risksReady || showRecommendation) && (
        <section className={styles.step} aria-labelledby="result-heading">
          <StepHeading n={1} id="result-heading">
            Resultado
          </StepHeading>
          {risksReady && comparison && <Purchase comparison={comparison} />}
          {showRecommendation && (
            <div className={styles.recommendation}>
              <h3 className={styles.subheading}>
                Recomendação <Badge tone="ai">Escrita pelo modelo</Badge>
              </h3>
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
            </div>
          )}
        </section>
      )}

      {risksReady && comparison && <Attention comparison={comparison} />}

      {draft && (
        <section className={styles.step} aria-labelledby="draft-heading">
          <StepHeading n={3} id="draft-heading">
            Mensagem ao fornecedor
          </StepHeading>
          <p className={styles.lead}>
            O agente escreveu para <strong>{draft.supplierName}</strong> pedindo o que falta esclarecer. Leia, ajuste se quiser e decida.
          </p>
          <Field label={`Mensagem para ${draft.supplierName} (${CHANNEL_NAME[draft.channel]})`} description="Você pode editar antes de aprovar.">
            <TextArea rows={9} value={message} disabled={decision !== undefined} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <ApprovalCard
            title={`Enviar a mensagem para ${draft.supplierName} pelo ${CHANNEL_NAME[draft.channel]}`}
            rationale={
              <>
                {draft.reason} {edited ? "Abaixo, o texto do agente e a sua versão." : "O texto é o do campo acima."} Nesta demonstração, nada é
                enviado de verdade.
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

      {started && !running && run.status !== "stopped" && (
        <div className={styles.againRow}>
          <Button variant="secondary" onClick={() => void start(false)} disabled={!canStart}>
            Analisar de novo
          </Button>
        </div>
      )}

      <div className={styles.more}>
        <h2 className={styles.moreTitle}>Detalhes</h2>
        {comparison && (
          <Disclosure title="Comparativo item a item" summary={`${demoRequest.items.length} itens, ${comparison.analyses.length} fornecedores, com a fonte de cada valor`}>
            <ComparisonTable request={demoRequest} sources={demoSources} comparison={comparison} />
          </Disclosure>
        )}
        <Disclosure title="Orçamentos originais" summary="Como chegaram, com os trechos que o agente usou marcados">
          <QuoteSources sources={demoSources} comparison={comparison} read={read} />
        </Disclosure>
        <Disclosure title="Como o agente trabalhou" summary="O plano em etapas, cada ferramenta que ele usou e o histórico de decisões" openWhen={run.status === "stopped"}>
          <div className={styles.agentDetails}>
            <AgentPlan
              title="Plano do agente"
              headingLevel={3}
              steps={steps}
              labels={PLAN_LABELS}
              renderStepActions={(step) =>
                OPTIONAL_STEPS.includes(step.id as StepId) && canEdit && (step.status === "pending" || step.status === "skipped") ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => toggle(step.id as StepId)}
                    aria-label={`${step.status === "skipped" ? "Incluir" : "Tirar do plano"}: ${step.title}`}
                  >
                    {step.status === "skipped" ? "Incluir" : "Tirar do plano"}
                  </Button>
                ) : null
              }
            />
            <p className={styles.hint}>Para mudar o plano no meio, pare, edite e retome. O que já foi lido é reaproveitado.</p>

            {run.tools.length > 0 && (
              <section aria-labelledby="tools-heading">
                <h3 id="tools-heading" className={styles.subheading}>
                  Ferramentas usadas <span className={styles.muted}>({run.tools.length})</span>
                </h3>
                <ol className={styles.plainList}>
                  {run.tools.map((t) => (
                    <li key={t.callId}>
                      <ToolCallCard title={t.title} tool={t.tool} status={t.status} summary={t.summary} input={t.input} output={t.output} labels={TOOL_LABELS} />
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {log.length > 0 && (
              <section aria-labelledby="log-heading">
                <h3 id="log-heading" className={styles.subheading}>
                  Histórico de decisões
                </h3>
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
        </Disclosure>
      </div>
    </div>
  );
}

/** The order and the quotes that came in, at the top. Shorter once the run starts. */
function Order({ compact }: { compact: boolean }) {
  return (
    <section className={compact ? `${styles.order} ${styles.orderCompact}` : styles.order} aria-labelledby="order-heading">
      <div className={styles.orderHead}>
        <h2 id="order-heading" className={styles.orderTitle}>
          {demoRequest.title}
        </h2>
        <p className={styles.muted}>
          {demoRequest.company}. Pedido por {demoRequest.requester}, necessário até {dateBr(demoRequest.neededBy)}.
        </p>
      </div>
      <div className={styles.orderBody}>
        <div>
          <h3 className={styles.label}>O que comprar</h3>
          <ul className={styles.items} aria-label="Itens pedidos">
            {demoRequest.items.map((item) => (
              <li key={item.id}>
                <span>{item.description}</span>
                <strong>
                  {item.quantity} {item.unit}
                </strong>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className={styles.label}>Orçamentos recebidos</h3>
          <ul className={styles.quotes} aria-label="Orçamentos recebidos">
            {demoSources.map((s) => (
              <li key={s.id}>
                <Badge tone="neutral">{CHANNEL_NAME[s.channel]}</Badge> <span>{s.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function RunOptions({
  mode,
  onChange,
  disabled,
  model,
  onStartModel,
}: {
  mode: Mode;
  onChange: (mode: Mode) => void;
  disabled: boolean;
  model: ModelState;
  onStartModel: () => void;
}) {
  return (
    <fieldset className={styles.options} disabled={disabled}>
      <legend className={styles.label}>Como rodar</legend>
      <label className={styles.option}>
        <input type="radio" name="mode" value="demo" checked={mode === "demo"} onChange={() => onChange("demo")} />
        <span>
          <strong>Respostas prontas</strong>
          <span className={styles.muted}>Rápido. O agente usa respostas escritas para estes orçamentos.</span>
        </span>
      </label>
      <label className={styles.option}>
        <input type="radio" name="mode" value="local" checked={mode === "local"} onChange={() => onChange("local")} />
        <span>
          <strong>Modelo neste computador</strong>
          <span className={styles.muted}>Um modelo pequeno lê os orçamentos aqui mesmo, no navegador, sem enviar nada a servidor.</span>
        </span>
      </label>
      {mode === "local" && <ModelSetup model={model} onStart={onStartModel} />}
    </fieldset>
  );
}

function ModelSetup({ model, onStart }: { model: ModelState; onStart: () => void }) {
  if (model.status === "ready") {
    return (
      <p className={styles.hint}>
        <Badge tone="success">Pronto</Badge> Modelo aberto
        {model.device === "wasm" ? ". Este navegador não tem WebGPU: a análise pode levar vários minutos" : ", rodando com WebGPU"}.
      </p>
    );
  }
  if (model.status === "loading") {
    return (
      <div className={styles.model}>
        <progress className={styles.progressBar} max={100} value={model.percent} aria-label="Download do modelo" />
        <p role="status" className={styles.hint}>
          {model.percent < 100 ? `Baixando o modelo: ${model.percent}%.` : "Abrindo o modelo…"}
        </p>
      </div>
    );
  }
  return (
    <div className={styles.model}>
      <p className={styles.hint}>
        Antes de começar, baixe o modelo uma vez ({TEXT_MODEL_SIZE_MB} MB). Ele é pequeno e erra mais que um modelo grande; cada valor que ele lê é
        conferido no texto original.
      </p>
      {model.status === "failed" && (
        <Alert tone="danger" title="O modelo não abriu" live>
          {model.message}. Pode faltar memória. Tente de novo ou use as respostas prontas.
        </Alert>
      )}
      <div>
        <Button variant="secondary" onClick={onStart}>
          {model.status === "failed" ? "Tentar de novo" : `Baixar o modelo (${TEXT_MODEL_SIZE_MB} MB)`}
        </Button>
      </div>
    </div>
  );
}

/** One line on what the agent is doing now, a bar, and the controls. */
function Progress({
  run,
  running,
  onStop,
  onResume,
  onRestart,
}: {
  run: RunState;
  running: boolean;
  onStop: () => void;
  onResume: () => void;
  onRestart: () => void;
}) {
  const active = STEP_IDS.filter((id) => run.steps[id].state !== "skipped");
  const done = active.filter((id) => run.steps[id].state === "done" || run.steps[id].state === "needs-approval").length;
  const current = active.find((id) => run.steps[id].state === "running");
  const tool = [...run.tools].reverse().find((t) => t.status === "running");
  const stopped = run.status === "stopped";
  return (
    <section className={styles.progressCard} aria-labelledby="progress-heading">
      <div className={styles.progressHead}>
        <h2 id="progress-heading" className={styles.progressTitle}>
          {running ? "Analisando os orçamentos…" : stopped ? "Análise parada" : "A análise não terminou"}
        </h2>
        <span className={styles.muted}>
          {done} de {active.length} etapas
        </span>
      </div>
      <progress className={styles.progressBar} max={active.length} value={done} aria-label="Andamento da análise" />
      <p className={styles.now} aria-live="polite">
        {running ? (tool?.title ?? (current ? STEP_TITLES[current] : "Preparando…")) : stopped ? "O que já foi lido fica guardado. Retome quando quiser." : ""}
      </p>
      <div className={styles.actions}>
        {running ? (
          <Button variant="secondary" onClick={onStop}>
            Parar
          </Button>
        ) : (
          <>
            <Button onClick={onResume}>Retomar</Button>
            <Button variant="ghost" onClick={onRestart}>
              Recomeçar do zero
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function StepHeading({ n, id, children }: { n: number; id: string; children: ReactNode }) {
  return (
    <h2 id={id} className={styles.stepHeading}>
      <span className={styles.stepNumber} aria-hidden="true">
        {n}
      </span>
      {children}
    </h2>
  );
}

/** Where to buy and how much, from the calculation. */
function Purchase({ comparison }: { comparison: Comparison }) {
  const { split } = comparison;
  if (split.parts.length === 0) return <p className={styles.lead}>Nenhum fornecedor ficou sem pendência grave. Veja o que conferir abaixo.</p>;
  const single = split.parts.length === 1;
  return (
    <div className={styles.purchase}>
      <p className={styles.purchaseLabel}>{single ? `Comprar tudo de ${split.parts[0]!.supplierName}` : `Dividir a compra entre ${split.parts.length} fornecedores`}</p>
      <p className={styles.purchaseTotal}>{brl(split.total)}</p>
      <p className={styles.muted}>Total com frete. O menor preço de cada item, só entre fornecedores sem pendência grave.</p>
      <ul className={styles.parts}>
        {split.parts.map((p) => (
          <li key={p.quoteId}>
            <span className={styles.partName}>{p.supplierName}</span>
            <span className={styles.partItems}>{p.itemIds.map(itemName).join(", ")}</span>
            <span className={styles.partTotal}>
              {brl(p.itemsTotal + p.freight)}
              <span className={styles.muted}> {p.freight > 0 ? `com frete de ${brl(p.freight)}` : "frete grátis"}</span>
            </span>
          </li>
        ))}
      </ul>
      {split.excluded.map((e) => (
        <p key={e.quoteId} className={styles.muted}>
          Ficou de fora: {comparison.analyses.find((a) => a.quoteId === e.quoteId)?.supplierName} ({e.reason}).
        </p>
      ))}
    </div>
  );
}

/** The risks as one short list, serious ones first. */
function Attention({ comparison }: { comparison: Comparison }) {
  const risks = comparison.risks;
  const serious = risks.filter((r) => r.severity === "danger").length;
  const rank = (severity: string) => (severity === "danger" ? 0 : 1);
  // One card per supplier, the one with a serious problem first.
  const groups = comparison.analyses
    .map((a) => ({
      a,
      risks: risks.filter((r) => r.quoteId === a.quoteId).sort((x, y) => rank(x.severity) - rank(y.severity)),
      out: comparison.split.excluded.some((e) => e.quoteId === a.quoteId),
    }))
    .filter((g) => g.risks.length > 0)
    .sort((x, y) => rank(x.risks[0]!.severity) - rank(y.risks[0]!.severity));
  return (
    <section className={styles.step} aria-labelledby="attention-heading">
      <StepHeading n={2} id="attention-heading">
        Antes de fechar, confira
      </StepHeading>
      {risks.length === 0 ? (
        <p className={styles.lead}>Nada a conferir: os valores batem e os fornecedores estão em ordem.</p>
      ) : (
        <>
          <p className={styles.lead}>
            {serious > 0 ? `${serious} ${serious === 1 ? "ponto grave" : "pontos graves"} e ` : ""}
            {risks.length - serious} de atenção.
          </p>
          <div className={styles.riskGroups}>
            {groups.map(({ a, risks, out }) => (
              <section
                key={a.quoteId}
                className={`${styles.riskGroup} ${risks[0]!.severity === "danger" ? styles.riskDanger : styles.riskWarning}`}
                aria-labelledby={`risk-${a.quoteId}`}
              >
                <h3 id={`risk-${a.quoteId}`} className={styles.subheading}>
                  {a.supplierName}
                  {out && <span className={styles.muted}>(fora da compra sugerida)</span>}
                </h3>
                <ul className={styles.riskList}>
                  {risks.map((r) => (
                    <li key={r.id}>
                      <Badge tone={r.severity}>{r.severity === "danger" ? "Grave" : "Atenção"}</Badge>
                      <span>
                        <strong>{r.title}.</strong> <span className={styles.muted}>{r.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** Closed until asked for. `openWhen` opens it (a stopped run shows the plan to edit) but never closes it. */
function Disclosure({ title, summary, openWhen, children }: { title: string; summary: string; openWhen?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (openWhen && ref.current) ref.current.open = true;
  }, [openWhen]);
  return (
    <details ref={ref} className={styles.disclosure}>
      <summary>
        <span className={styles.disclosureTitle}>{title}</span>
        <span className={styles.muted}>{summary}</span>
      </summary>
      <div className={styles.disclosureBody}>{children}</div>
    </details>
  );
}

function recommendationState(run: RunState): AiState {
  if (run.problem?.step === "recommend") return run.problem.kind === "refused" ? "refused" : "error";
  const state = run.steps.recommend.state;
  if (state === "done") return "done";
  if (run.status === "stopped") return "cancelled";
  return state === "running" ? "streaming" : "idle";
}
