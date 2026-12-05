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
import { LocaleProvider, useText } from "@/i18n/LocaleContext";
import { HTML_LANG, pick, type Locale } from "@/i18n/locales";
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

type T = ReturnType<typeof pick>;

const planLabels = (t: T) => ({
  status: {
    pending: t("A fazer", "To do"),
    running: t("Em andamento", "Running"),
    done: t("Feito", "Done"),
    failed: t("Falhou", "Failed"),
    skipped: t("Fora do plano", "Left out"),
    "needs-approval": t("Aguardando você", "Waiting for you"),
  },
  progress: (current: number, total: number) => t(`Etapa ${current} de ${total}`, `Step ${current} of ${total}`),
  finished: (done: number, total: number) => t(`${done} de ${total} etapas feitas`, `${done} of ${total} steps done`),
});

const toolLabels = (t: T) => ({
  running: t("Em andamento", "Running"),
  done: t("Concluída", "Done"),
  error: t("Interrompida", "Interrupted"),
  details: t("Detalhes", "Details"),
  input: t("Entrada", "Input"),
  output: t("Saída", "Output"),
});

const streamLabels = (t: T) => ({
  start: t("O agente começou a escrever a recomendação.", "The agent has started writing the recommendation."),
  done: t("Recomendação concluída.", "Recommendation finished."),
  cancelled: t("Recomendação interrompida.", "Recommendation stopped."),
  error: t("A recomendação falhou.", "The recommendation failed."),
  pause: t("Pausar leitura", "Pause reading"),
  resume: t("Retomar leitura", "Resume reading"),
});

const approvalLabels = (t: T) => ({
  approve: t("Aprovar envio", "Approve sending"),
  reject: t("Recusar", "Reject"),
  confirmReject: t("Confirmar recusa", "Confirm rejection"),
  cancel: t("Cancelar", "Cancel"),
  reason: t("Motivo da recusa", "Reason for rejecting"),
  reasonHint: t("Fica no histórico, para quem revisar a compra depois.", "It stays in the history, for whoever reviews the purchase later."),
  reasonRequired: t("Escreva o motivo para recusar.", "Write the reason for rejecting."),
  removed: t("Removido:", "Removed:"),
  added: t("Adicionado:", "Added:"),
  approvedBy: (by: string) => t(`Aprovado por ${by}.`, `Approved by ${by}.`),
  rejectedBy: (by: string, reason: string) => t(`Recusado por ${by}: ${reason}`, `Rejected by ${by}: ${reason}`),
});

type ModelState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly percent: number }
  | { readonly status: "ready"; readonly device: Device }
  | { readonly status: "failed"; readonly message: string };

/** The demo, one screen at a time. */
type View = "order" | "result" | "check" | "message";
const VIEW_HEADING: Record<View, string> = { order: "start-heading", result: "result-heading", check: "attention-heading", message: "draft-heading" };
const viewLabel = (t: T): Record<View, string> => ({
  order: t("Pedido", "Order"),
  result: t("Resultado", "Result"),
  check: t("Conferir", "Check"),
  message: t("Mensagem", "Message"),
});

const itemName = (id: string) => demoRequest.items.find((i) => i.id === id)?.description ?? id;

export function Workspace({ locale }: { locale: Locale }) {
  return (
    <LocaleProvider value={locale}>
      <Run />
    </LocaleProvider>
  );
}

function Run() {
  const { locale, t, tr } = useText();
  const time = () => new Date().toLocaleTimeString(HTML_LANG[locale], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const [run, dispatch] = useReducer(runReducer, undefined, () => initialRun());
  const [skip, setSkip] = useState<StepId[]>([]);
  const [mode, setMode] = useState<Mode>("demo");
  const [model, setModel] = useState<ModelState>({ status: "idle" });
  const [log, setLog] = useState<LogEntry[]>([]);
  const [message, setMessage] = useState("");
  const [decision, setDecision] = useState<Decision>();
  const [view, setView] = useState<View>("order");
  const controllerRef = useRef<AbortController | null>(null);
  const idle = run.status === "idle";

  // Each new screen starts at its heading, for the eyes and for a screen reader.
  // Not on arrival: the page opens at the top, as any page does.
  useEffect(() => {
    if (view === "order" && idle) return;
    document.getElementById(VIEW_HEADING[view])?.focus({ preventScroll: true });
    document.getElementById("demo-steps")?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [view, idle]);

  const go = (next: View) => setView(next);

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
    go("result");
    setDecision(undefined);
    setMessage("");
    const left = skip.map((s) => tr(STEP_TITLES[s]).toLowerCase()).join("; ");
    const without = skip.length ? t(`, sem: ${left}`, `, without: ${left}`) : "";
    note(
      "person",
      `${resume ? t("Retomou a análise, reaproveitando o que já foi lido", "Resumed the analysis, reusing what was already read") : t("Iniciou a análise", "Started the analysis")}${without}.`,
    );
    try {
      let events: AsyncIterable<RunEvent>;
      if (mode === "local") {
        // The whole run happens in this tab: the model in a worker, the rest right here.
        events = runPipeline(localModel(browserGenerate, locale), { request: demoRequest, sources: demoSources, today: DEMO_TODAY, skip, known }, controller.signal);
      } else {
        const response = await fetch("/api/runs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ skip, known, language: locale }),
          signal: controller.signal,
        });
        if (!response.ok || !response.body) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          dispatch({ type: "failed", message: body?.error ?? t(`O servidor respondeu com erro ${response.status}.`, `The server answered with error ${response.status}.`) });
          return;
        }
        events = readEvents(response.body);
      }
      for await (const event of events) {
        dispatch({ type: "event", event });
        if (event.type === "step" && event.id === "recommend" && event.state === "done") note("agent", t("Recomendou uma compra.", "Recommended a purchase."));
        if (event.type === "draft") {
          setMessage(event.draft.body);
          note("agent", t(`Propôs uma mensagem para ${event.draft.supplierName}. Nada sai sem sua aprovação.`, `Proposed a message to ${event.draft.supplierName}. Nothing goes out without your approval.`));
        }
        if (event.type === "refused") note("agent", `${t("Recusou", "Refused")}: ${event.message}`);
      }
    } catch {
      if (controller.signal.aborted) return;
      dispatch({
        type: "failed",
        message:
          mode === "local"
            ? t("O modelo parou no meio. Retome para continuar de onde parou.", "The model stopped halfway. Resume to carry on from where it stopped.")
            : t("A conexão com o servidor caiu. Retome para continuar de onde parou.", "The connection to the server dropped. Resume to carry on from where it stopped."),
      });
    }
  }

  function stop() {
    controllerRef.current?.abort();
    dispatch({ type: "stopped" });
    note("person", t("Parou a análise.", "Stopped the analysis."));
  }

  function toggle(id: StepId) {
    const removing = !skip.includes(id);
    setSkip((s) => (removing ? [...s, id] : s.filter((x) => x !== id)));
    dispatch({ type: "toggle-step", id, skipped: removing });
    note("person", `${removing ? t("Tirou do plano", "Left out of the plan") : t("Voltou ao plano", "Put back in the plan")}: ${tr(STEP_TITLES[id]).toLowerCase()}.`);
  }

  const steps: PlanStep[] = STEP_IDS.map((id) => ({
    id,
    title: tr(STEP_TITLES[id]),
    status: run.steps[id].state,
    detail: run.steps[id].detail && tr(run.steps[id].detail),
  }));

  const canEdit = !running && run.steps.draft.state !== "needs-approval";
  const read = new Set(Object.keys(run.extractions));
  const { comparison, draft } = run;
  const edited = draft !== null && message !== draft.body;
  const started = run.status !== "idle";
  const risksReady = comparison !== null && run.steps.risks.state === "done";
  const showRecommendation = run.steps.recommend.state !== "skipped" && (run.text !== "" || run.steps.recommend.state === "running");
  const canStart = !(mode === "local" && model.status !== "ready");

  const showBar = started && (running || run.status === "stopped" || run.status === "error" || run.status === "refused");

  const flow: View[] = ["order", "result"];
  if (run.steps.risks.state !== "skipped") flow.push("check");
  if (run.steps.draft.state !== "skipped") flow.push("message");
  const ready: Record<View, boolean> = { order: true, result: started, check: risksReady, message: draft !== null };
  const labels = viewLabel(t);
  const last = flow.at(-1);

  /** Back and Next under each screen. Next waits for the agent when it isn't done yet. */
  function stepNav(at: View) {
    const i = flow.indexOf(at);
    const back = flow[i - 1];
    const next = flow[i + 1];
    return (
      <div className={styles.stepNav}>
        {back && (
          <Button variant="ghost" onClick={() => go(back)}>
            ← {t("Voltar", "Back")}
          </Button>
        )}
        {next && (
          <Button size="lg" variant="primary" className={styles.stepNext} onClick={() => go(next)} disabled={!ready[next] && !running} loading={running && !ready[next]}>
            {ready[next] || !running ? `${t("Próximo", "Next")}: ${labels[next].toLowerCase()} →` : t("O agente ainda está trabalhando…", "The agent is still working…")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className={showBar ? `${styles.workspace} ${styles.withBar}` : styles.workspace}>
      <nav id="demo-steps" className={styles.steps} aria-label={t("Passos da demonstração", "Steps of the demo")}>
        <ol className={styles.stepper}>
          {flow.map((v, i) => {
            const reachable = flow.slice(0, i + 1).every((x) => ready[x]);
            const label = (
              <>
                <span className={styles.stepperNumber} aria-hidden="true">
                  {i + 1}
                </span>
                <span>{labels[v]}</span>
              </>
            );
            return (
              <li key={v} aria-current={v === view ? "step" : undefined} className={v === view ? styles.stepperCurrent : undefined}>
                {reachable && v !== view ? (
                  <button type="button" className={styles.stepperButton} onClick={() => go(v)}>
                    {label}
                  </button>
                ) : (
                  <span className={styles.stepperButton} aria-disabled={!reachable || undefined}>
                    {label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <aside className={styles.aside} aria-label={t("Pedido e andamento", "Order and progress")}>
        <Order compact={started} hideOnPhone={view !== "order"} />
        {showBar && <Progress run={run} running={running} onStop={stop} onResume={() => void start(true)} onRestart={() => void start(false)} />}
      </aside>

      <div className={styles.main}>

        {view === "order" && (
          <section className={styles.startCard} aria-labelledby="start-heading">
            <h2 id="start-heading" tabIndex={-1} className={styles.startTitle}>
              {t("Compare os três orçamentos", "Compare the three quotes")}
            </h2>
            <p className={styles.lead}>
              {t(
                "O agente lê os orçamentos ao lado, diz onde comprar mais barato sem risco e escreve a mensagem ao fornecedor. Nada é enviado sem a sua aprovação.",
                "The agent reads the quotes on the side, says where to buy for less without risk and writes the message to the supplier. Nothing is sent without your approval.",
              )}
            </p>
            {locale === "en" && (
              <p className={styles.hint}>
                The suppliers are Brazilian, so their quotes are in Portuguese. The agent answers in English.
              </p>
            )}
            <div className={styles.primaryRow}>
              <Button size="lg" variant="primary" onClick={() => void start(false)} disabled={!canStart}>
                {started ? t("Analisar de novo", "Analyse again") : t("Iniciar análise", "Start the analysis")}
              </Button>
              <span className={styles.hint}>
                {mode === "demo" ? t("Leva uns 10 segundos.", "Takes about 10 seconds.") : t("No seu computador pode levar alguns minutos.", "On your computer it can take a few minutes.")}
              </span>
            </div>
            {started && stepNav("order")}
            <Disclosure
              title={t("Opcional: rodar com um modelo neste computador", "Optional: run it with a model on this computer")}
              summary={t("Sem isso, o agente usa respostas prontas para estes orçamentos.", "Without it, the agent uses answers written for these quotes.")}
              openWhen={mode === "local"}
            >
              <RunOptions mode={mode} onChange={chooseMode} disabled={running} model={model} onStartModel={() => void startModel()} />
            </Disclosure>
          </section>
        )}

        {run.problem && (
          <Alert
            tone={run.problem.kind === "refused" ? "warning" : "danger"}
            live
            title={run.problem.kind === "refused" ? t("O modelo recusou", "The model refused") : t("A análise falhou", "The analysis failed")}
          >
            {run.problem.message}
          </Alert>
        )}

        {view === "result" && (
          <section className={styles.step} aria-labelledby="result-heading">
            <StepHeading n={flow.indexOf("result") + 1} id="result-heading">
              {t("Onde comprar", "Where to buy")}
            </StepHeading>
            {!risksReady && !showRecommendation && (
              <p className={styles.lead}>
                {running
                  ? t("O agente está lendo os orçamentos. O resultado aparece aqui.", "The agent is reading the quotes. The result shows up here.")
                  : t("A análise não chegou ao resultado.", "The analysis didn't reach a result.")}
              </p>
            )}
            {risksReady && comparison && <Purchase comparison={comparison} />}
            {showRecommendation && (
              <Disclosure
                title={t("Por que o agente sugere isso", "Why the agent suggests this")}
                summary={
                  run.steps.recommend.state === "running"
                    ? t("O agente está escrevendo a explicação…", "The agent is writing the explanation…")
                    : t("A explicação do modelo, com os valores conferidos no cálculo.", "The model's explanation, with its figures checked against the calculation.")
                }
              >
              <div className={styles.recommendation}>
                <h3 className={styles.subheading}>
                  {t("Recomendação", "Recommendation")} <Badge tone="ai">{t("Escrita pelo modelo", "Written by the model")}</Badge>
                </h3>
                <div lang={HTML_LANG[locale]}>
                  <StreamingResponse
                    text={run.text}
                    state={recommendationState(run)}
                    labels={streamLabels(t)}
                    footer={
                      run.trace && (
                        <div lang={HTML_LANG[locale]}>
                          {run.trace.untraced.length === 0 ? (
                            <p className={styles.trace}>
                              <Badge tone="success">{t("Conferido", "Checked")}</Badge>{" "}
                              {t(
                                `Os ${run.trace.checked} valores citados vêm do cálculo, não do modelo.`,
                                `All ${run.trace.checked} figures quoted come from the calculation, not the model.`,
                              )}
                            </p>
                          ) : (
                            <Alert tone="warning" title={t("Valores que não vêm do cálculo", "Figures that don't come from the calculation")}>
                              {t(
                                `O modelo citou ${run.trace.untraced.join(", ")}. Confira antes de usar.`,
                                `The model quoted ${run.trace.untraced.join(", ")}. Check before using them.`,
                              )}
                            </Alert>
                          )}
                        </div>
                      )
                    }
                  />
                </div>
              </div>
              </Disclosure>
            )}
            {stepNav("result")}
          </section>
        )}

        {view === "check" && risksReady && comparison && <Attention comparison={comparison} n={flow.indexOf("check") + 1} nav={stepNav("check")} />}

        {view === "message" && draft && (
          <section className={styles.step} aria-labelledby="draft-heading">
            <StepHeading n={flow.indexOf("message") + 1} id="draft-heading">
              {t("Mensagem ao fornecedor", "Message to the supplier")}
            </StepHeading>
            <p className={styles.lead}>
              {t("O agente escreveu para ", "The agent wrote to ")}
              <strong>{draft.supplierName}</strong>
              {t(
                " pedindo o que falta esclarecer. Leia, ajuste se quiser e decida.",
                " asking about what is still unclear. Read it, adjust it if you like, and decide.",
              )}
            </p>
            <Field
              label={t(`Mensagem para ${draft.supplierName} (${CHANNEL_NAME[draft.channel]})`, `Message to ${draft.supplierName} (${CHANNEL_NAME[draft.channel]})`)}
              description={t("Você pode editar antes de aprovar.", "You can edit it before approving.")}
            >
              <TextArea rows={9} lang={HTML_LANG[locale]} value={message} disabled={decision !== undefined} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            <ApprovalCard
              title={t(`Enviar a mensagem para ${draft.supplierName} pelo ${CHANNEL_NAME[draft.channel]}`, `Send the message to ${draft.supplierName} by ${CHANNEL_NAME[draft.channel]}`)}
              rationale={
                <>
                  {tr(draft.reason)}{" "}
                  {edited
                    ? t("Abaixo, o texto do agente e a sua versão.", "Below, the agent's text and your version.")
                    : t("O texto é o do campo acima.", "The text is the one in the field above.")}{" "}
                  {t("Nesta demonstração, nada é enviado de verdade.", "In this demo nothing is really sent.")}
                </>
              }
              changes={edited ? [{ field: t("Mensagem", "Message"), before: draft.body, after: message }] : undefined}
              decision={decision}
              labels={approvalLabels(t)}
              onApprove={() => {
                setDecision({ kind: "approved", by: t("você", "you") });
                dispatch({ type: "decided" });
                note(
                  "person",
                  t(
                    `Aprovou o envio para ${draft.supplierName}${edited ? ", com edições" : ""}. Envio simulado.`,
                    `Approved sending to ${draft.supplierName}${edited ? ", with edits" : ""}. Sending simulated.`,
                  ),
                );
              }}
              onReject={(reason) => {
                setDecision({ kind: "rejected", by: t("você", "you"), reason });
                dispatch({ type: "decided" });
                note("person", t(`Recusou o envio para ${draft.supplierName}: ${reason}`, `Rejected sending to ${draft.supplierName}: ${reason}`));
              }}
            />
            {decision && (
              <p className={styles.lead} role="status">
                {t("Pronto. A demonstração termina aqui.", "Done. This is the end of the demo.")}
              </p>
            )}
            {stepNav("message")}
          </section>
        )}

        {started && !running && run.status !== "stopped" && view === last && (
          <div className={styles.againRow}>
            <Button variant="secondary" onClick={() => void start(false)} disabled={!canStart}>
              {t("Analisar de novo", "Analyse again")}
            </Button>
          </div>
        )}

        {started && (
        <div className={styles.more}>
          <h2 className={styles.moreTitle}>{t("Detalhes", "Details")}</h2>
          {comparison && (
            <Disclosure
              title={t("Comparativo item a item", "Item-by-item comparison")}
              summary={t(
                `${demoRequest.items.length} itens, ${comparison.analyses.length} fornecedores, com a fonte de cada valor`,
                `${demoRequest.items.length} items, ${comparison.analyses.length} suppliers, with the source of every value`,
              )}
            >
              <ComparisonTable request={demoRequest} sources={demoSources} comparison={comparison} />
            </Disclosure>
          )}
          <Disclosure
            title={t("Orçamentos originais", "Original quotes")}
            summary={t("Como chegaram, com os trechos que o agente usou marcados", "As they arrived, with the passages the agent used highlighted")}
          >
            <QuoteSources sources={demoSources} comparison={comparison} read={read} />
          </Disclosure>
          <Disclosure
            title={t("Como o agente trabalhou", "How the agent worked")}
            summary={t(
              "O plano em etapas, cada ferramenta que ele usou e o histórico de decisões",
              "The plan step by step, each tool it used and the history of decisions",
            )}
            openWhen={run.status === "stopped"}
          >
            <div className={styles.agentDetails}>
              <AgentPlan
                title={t("Plano do agente", "The agent's plan")}
                headingLevel={3}
                steps={steps}
                labels={planLabels(t)}
                renderStepActions={(step) =>
                  OPTIONAL_STEPS.includes(step.id as StepId) && canEdit && (step.status === "pending" || step.status === "skipped") ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => toggle(step.id as StepId)}
                      aria-label={`${step.status === "skipped" ? t("Incluir", "Include") : t("Tirar do plano", "Leave out")}: ${step.title}`}
                    >
                      {step.status === "skipped" ? t("Incluir", "Include") : t("Tirar do plano", "Leave out")}
                    </Button>
                  ) : null
                }
              />
              <p className={styles.hint}>
                {t(
                  "Para mudar o plano no meio, pare, edite e retome. O que já foi lido é reaproveitado.",
                  "To change the plan halfway, stop, edit and resume. What was already read is reused.",
                )}
              </p>

              {run.tools.length > 0 && (
                <section aria-labelledby="tools-heading">
                  <h3 id="tools-heading" className={styles.subheading}>
                    {t("Ferramentas usadas", "Tools used")} <span className={styles.muted}>({run.tools.length})</span>
                  </h3>
                  <ol className={styles.plainList}>
                    {run.tools.map((tool) => (
                      <li key={tool.callId}>
                        <ToolCallCard
                          title={tr(tool.title)}
                          tool={tool.tool}
                          status={tool.status}
                          summary={tool.summary && tr(tool.summary)}
                          input={tool.input}
                          output={tool.output}
                          labels={toolLabels(t)}
                        />
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {log.length > 0 && (
                <section aria-labelledby="log-heading">
                  <h3 id="log-heading" className={styles.subheading}>
                    {t("Histórico de decisões", "History of decisions")}
                  </h3>
                  <ol className={styles.log}>
                    {log.map((entry) => (
                      <li key={entry.id}>
                        <time className={styles.mono}>{entry.at}</time>{" "}
                        <Badge tone={entry.who === "agent" ? "ai" : "neutral"}>{entry.who === "agent" ? t("Agente", "Agent") : t("Você", "You")}</Badge>{" "}
                        {entry.text}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          </Disclosure>
        </div>
        )}
      </div>
    </div>
  );
}

/** The order and the quotes that came in, at the top. Shorter once the run starts. */
function Order({ compact, hideOnPhone }: { compact: boolean; hideOnPhone: boolean }) {
  const { t, tr, qty } = useText();
  const classes = [styles.order, compact && styles.orderCompact, hideOnPhone && styles.orderHiddenPhone].filter(Boolean).join(" ");
  return (
    <section className={classes} aria-labelledby="order-heading">
      <div className={styles.orderHead}>
        <h2 id="order-heading" className={styles.orderTitle}>
          {tr(demoRequest.title)}
        </h2>
        <p className={styles.muted}>
          {demoRequest.company}.{" "}
          {t(
            `Pedido por ${demoRequest.requester}, necessário até ${dateBr(demoRequest.neededBy)}.`,
            `Requested by ${demoRequest.requester}, needed by ${dateBr(demoRequest.neededBy)}.`,
          )}
        </p>
      </div>
      <div className={styles.orderBody}>
        <div>
          <h3 className={styles.label}>{t("O que comprar", "What to buy")}</h3>
          <ul className={styles.items} aria-label={t("Itens pedidos", "Items ordered")}>
            {demoRequest.items.map((item) => (
              <li key={item.id}>
                <span>{tr(item.description)}</span>
                <strong>{qty(item.quantity, item.unit)}</strong>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className={styles.label}>{t("Orçamentos recebidos", "Quotes received")}</h3>
          <ul className={styles.quotes} aria-label={t("Orçamentos recebidos", "Quotes received")}>
            {demoSources.map((s) => (
              <li key={s.id}>
                <Badge tone="neutral">{CHANNEL_NAME[s.channel]}</Badge> <span>{tr(s.label)}</span>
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
  const { t } = useText();
  return (
    <fieldset className={styles.options} disabled={disabled}>
      <legend className={styles.label}>{t("Como rodar", "How to run it")}</legend>
      <label className={styles.option}>
        <input type="radio" name="mode" value="demo" checked={mode === "demo"} onChange={() => onChange("demo")} />
        <span>
          <strong>{t("Respostas prontas", "Recorded answers")}</strong>
          <span className={styles.muted}>{t("Rápido. O agente usa respostas escritas para estes orçamentos.", "Fast. The agent uses answers written for these quotes.")}</span>
        </span>
      </label>
      <label className={styles.option}>
        <input type="radio" name="mode" value="local" checked={mode === "local"} onChange={() => onChange("local")} />
        <span>
          <strong>{t("Modelo neste computador", "Model on this computer")}</strong>
          <span className={styles.muted}>
            {t(
              "Um modelo pequeno lê os orçamentos aqui mesmo, no navegador, sem enviar nada a servidor.",
              "A small model reads the quotes right here in the browser, sending nothing to a server.",
            )}
          </span>
        </span>
      </label>
      {mode === "local" && <ModelSetup model={model} onStart={onStartModel} />}
    </fieldset>
  );
}

function ModelSetup({ model, onStart }: { model: ModelState; onStart: () => void }) {
  const { t } = useText();
  if (model.status === "ready") {
    return (
      <p className={styles.hint}>
        <Badge tone="success">{t("Pronto", "Ready")}</Badge> {t("Modelo aberto", "Model open")}
        {model.device === "wasm"
          ? t(". Este navegador não tem WebGPU: a análise pode levar vários minutos", ". This browser has no WebGPU: the analysis may take several minutes")
          : t(", rodando com WebGPU", ", running on WebGPU")}
        .
      </p>
    );
  }
  if (model.status === "loading") {
    return (
      <div className={styles.model}>
        <progress className={styles.progressBar} max={100} value={model.percent} aria-label={t("Download do modelo", "Model download")} />
        <p role="status" className={styles.hint}>
          {model.percent < 100 ? t(`Baixando o modelo: ${model.percent}%.`, `Downloading the model: ${model.percent}%.`) : t("Abrindo o modelo…", "Opening the model…")}
        </p>
      </div>
    );
  }
  return (
    <div className={styles.model}>
      <p className={styles.hint}>
        {t(
          `Antes de começar, baixe o modelo uma vez (${TEXT_MODEL_SIZE_MB} MB). Ele é pequeno e erra mais que um modelo grande; cada valor que ele lê é conferido no texto original.`,
          `Before starting, download the model once (${TEXT_MODEL_SIZE_MB} MB). It is small and makes more mistakes than a large model; every value it reads is checked against the original text.`,
        )}
      </p>
      {model.status === "failed" && (
        <Alert tone="danger" title={t("O modelo não abriu", "The model didn't open")} live>
          {model.message}.{" "}
          {t("Pode faltar memória. Tente de novo ou use as respostas prontas.", "It may be short of memory. Try again or use the recorded answers.")}
        </Alert>
      )}
      <div>
        <Button variant="secondary" onClick={onStart}>
          {model.status === "failed" ? t("Tentar de novo", "Try again") : t(`Baixar o modelo (${TEXT_MODEL_SIZE_MB} MB)`, `Download the model (${TEXT_MODEL_SIZE_MB} MB)`)}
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
  const { t, tr } = useText();
  return (
    <section className={styles.progressCard} aria-labelledby="progress-heading">
      <div className={styles.progressHead}>
        <h2 id="progress-heading" className={styles.progressTitle}>
          {running ? t("Analisando os orçamentos…", "Analysing the quotes…") : stopped ? t("Análise parada", "Analysis stopped") : t("A análise não terminou", "The analysis didn't finish")}
        </h2>
        <span className={styles.muted}>
          {t(`${done} de ${active.length} etapas`, `${done} of ${active.length} steps`)}
        </span>
      </div>
      <progress className={styles.progressBar} max={active.length} value={done} aria-label={t("Andamento da análise", "Progress of the analysis")} />
      <p className={styles.now} aria-live="polite">
        {running
          ? tool
            ? tr(tool.title)
            : current
              ? tr(STEP_TITLES[current])
              : t("Preparando…", "Getting ready…")
          : stopped
            ? t("O que já foi lido fica guardado. Retome quando quiser.", "What was read is kept. Resume when you like.")
            : ""}
      </p>
      <div className={styles.actions}>
        {running ? (
          <Button variant="secondary" onClick={onStop}>
            {t("Parar", "Stop")}
          </Button>
        ) : (
          <>
            <Button onClick={onResume}>{t("Retomar", "Resume")}</Button>
            <Button variant="ghost" onClick={onRestart}>
              {t("Recomeçar do zero", "Start over")}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function StepHeading({ n, id, children }: { n: number; id: string; children: ReactNode }) {
  return (
    <h2 id={id} tabIndex={-1} className={styles.stepHeading}>
      <span className={styles.stepNumber} aria-hidden="true">
        {n}
      </span>
      {children}
    </h2>
  );
}

/** Where to buy and how much, from the calculation. */
function Purchase({ comparison }: { comparison: Comparison }) {
  const { t, tr } = useText();
  const { split } = comparison;
  if (split.parts.length === 0)
    return (
      <p className={styles.lead}>
        {t("Nenhum fornecedor ficou sem pendência grave. Veja o que conferir abaixo.", "Every supplier has a serious problem. See what to check below.")}
      </p>
    );
  const single = split.parts.length === 1;
  return (
    <div className={styles.purchase}>
      <p className={styles.purchaseLabel}>{single
          ? t(`Comprar tudo de ${split.parts[0]!.supplierName}`, `Buy everything from ${split.parts[0]!.supplierName}`)
          : t(`Dividir a compra entre ${split.parts.length} fornecedores`, `Split the purchase between ${split.parts.length} suppliers`)}</p>
      <p className={styles.purchaseTotal}>{brl(split.total)}</p>
      <p className={styles.muted}>
        {t(
          "Total com frete. O menor preço de cada item, só entre fornecedores sem pendência grave.",
          "Total with freight. The lowest price for each item, only among suppliers with no serious problem.",
        )}
      </p>
      <ul className={styles.parts}>
        {split.parts.map((p) => (
          <li key={p.quoteId}>
            <span className={styles.partName}>{p.supplierName}</span>
            <span className={styles.partItems}>{p.itemIds.map((id) => tr(itemName(id))).join(", ")}</span>
            <span className={styles.partTotal}>
              {brl(p.itemsTotal + p.freight)}
              <span className={styles.muted}> {p.freight > 0 ? t(`com frete de ${brl(p.freight)}`, `with ${brl(p.freight)} freight`) : t("frete grátis", "free freight")}</span>
            </span>
          </li>
        ))}
      </ul>
      {split.excluded.map((e) => (
        <p key={e.quoteId} className={styles.muted}>
          {t("Ficou de fora", "Left out")}: {comparison.analyses.find((a) => a.quoteId === e.quoteId)?.supplierName} ({tr(e.reason)}).
        </p>
      ))}
    </div>
  );
}

/** The risks as one short list, serious ones first. */
function Attention({ comparison, n, nav }: { comparison: Comparison; n: number; nav: ReactNode }) {
  const { t } = useText();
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
      <StepHeading n={n} id="attention-heading">
        {t("Antes de fechar, confira", "Before you close, check")}
      </StepHeading>
      {risks.length === 0 ? (
        <p className={styles.lead}>{t("Nada a conferir: os valores batem e os fornecedores estão em ordem.", "Nothing to check: the values match and the suppliers are in order.")}</p>
      ) : (
        <>
          <p className={styles.lead}>
            {serious > 0 ? t(`${serious} ${serious === 1 ? "ponto grave" : "pontos graves"} e `, `${serious} serious and `) : ""}
            {t(`${risks.length - serious} de atenção.`, `${risks.length - serious} to watch.`)}
          </p>
          {serious > 0 && <RiskGroups groups={groups.map((g) => ({ ...g, risks: g.risks.filter((r) => r.severity === "danger") }))} />}
          {risks.length > serious && (
            <Disclosure
              title={t(`Ver os ${risks.length - serious} pontos de atenção`, `See the ${risks.length - serious} points to watch`)}
              summary={t("Coisas para confirmar com os fornecedores.", "Things to confirm with the suppliers.")}
            >
              <RiskGroups groups={groups.map((g) => ({ ...g, risks: g.risks.filter((r) => r.severity !== "danger") }))} />
            </Disclosure>
          )}
        </>
      )}
      {nav}
    </section>
  );
}

function RiskGroups({ groups }: { groups: { a: Comparison["analyses"][number]; risks: Comparison["risks"]; out: boolean }[] }) {
  const { t, tr } = useText();
  return (
          <div className={styles.riskGroups}>
            {groups.filter((g) => g.risks.length > 0).map(({ a, risks, out }) => (
              <section
                key={a.quoteId}
                className={`${styles.riskGroup} ${risks[0]!.severity === "danger" ? styles.riskDanger : styles.riskWarning}`}
                aria-labelledby={`risk-${a.quoteId}`}
              >
                <h3 id={`risk-${a.quoteId}`} className={styles.subheading}>
                  {a.supplierName}
                  {out && <span className={styles.muted}>{t("(fora da compra sugerida)", "(not in the suggested purchase)")}</span>}
                </h3>
                <ul className={styles.riskList}>
                  {risks.map((r) => (
                    <li key={r.id}>
                      <Badge tone={r.severity}>{r.severity === "danger" ? t("Grave", "Serious") : t("Atenção", "Watch")}</Badge>
                      <span>
                        <strong>{tr(r.title)}.</strong> <span className={styles.muted}>{tr(r.detail)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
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
