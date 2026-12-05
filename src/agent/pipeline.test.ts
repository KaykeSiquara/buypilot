import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { demoExtractions } from "@/demo/extractions";
import { demoDraftEn, demoRecommendation, demoRecommendationEn } from "@/demo/responses";
import { analyse } from "@/domain/analysis";
import { briefFor, untracedValues } from "./brief";
import { demoModel, INSTANT } from "./demo-model";
import type { RunEvent } from "./events";
import { RefusedError, type QuoteModel } from "./model";
import { runPipeline, type RunInput } from "./pipeline";

const input: RunInput = { request: demoRequest, sources: demoSources, today: DEMO_TODAY };

async function collect(model: QuoteModel, runInput: RunInput = input, signal = new AbortController().signal) {
  const events: RunEvent[] = [];
  for await (const event of runPipeline(model, runInput, signal)) events.push(event);
  return events;
}

const steps = (events: RunEvent[]) =>
  events.flatMap((e) => (e.type === "step" ? [`${e.id}:${e.state}`] : []));

describe("runPipeline", () => {
  it("runs the whole plan and stops at the approval", async () => {
    const events = await collect(demoModel(INSTANT));
    expect(steps(events)).toEqual([
      "read:running",
      "read:done",
      "verify:running",
      "verify:done",
      "cnpj:running",
      "cnpj:done",
      "totals:running",
      "totals:done",
      "risks:running",
      "risks:done",
      "recommend:running",
      "recommend:done",
      "draft:running",
      "draft:needs-approval",
    ]);
    const text = events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("");
    expect(text).toBe(demoRecommendation);
    expect(events.find((e) => e.type === "trace")).toMatchObject({ untraced: [] });
    expect(events.find((e) => e.type === "draft")).toMatchObject({ draft: { quoteId: "q-bravo", channel: "whatsapp" } });
    expect(events.at(-1)).toEqual({ type: "done", awaitingApproval: true });
    // Every tool call gets a result.
    const started = events.flatMap((e) => (e.type === "tool" ? [e.callId] : []));
    const finished = events.flatMap((e) => (e.type === "tool-result" ? [e.callId] : []));
    expect(finished).toEqual(started);
  });

  it("leaves out the steps the person removed", async () => {
    const events = await collect(demoModel(INSTANT), { ...input, skip: ["recommend", "draft", "cnpj"] });
    const plan = events[0];
    expect(plan?.type === "plan" && plan.steps.filter((s) => s.state === "skipped").map((s) => s.id)).toEqual(["recommend", "draft"]);
    expect(events.some((e) => e.type === "text" || e.type === "draft")).toBe(false);
    expect(events.at(-1)).toEqual({ type: "done", awaitingApproval: false });
  });

  it("does not read again the quotes an earlier run already read", async () => {
    const model = demoModel(INSTANT);
    const extract = vi.spyOn(model, "extract");
    const events = await collect(model, { ...input, known: { "q-central": demoExtractions["q-central"], "q-bravo": { broken: true } } });
    expect(extract.mock.calls.map(([, source]) => source.id)).toEqual(["q-bravo", "q-novaera"]);
    expect(events.filter((e) => e.type === "extraction").map((e) => e.type === "extraction" && e.cached)).toEqual([true, false, false]);
  });

  it("stops at a refusal and says which step", async () => {
    const model: QuoteModel = {
      ...demoModel(INSTANT),
      async *recommend() {
        throw new RefusedError("O modelo recusou este pedido.");
      },
    };
    const events = await collect(model);
    expect(events.at(-2)).toEqual({ type: "refused", step: "recommend", message: "O modelo recusou este pedido." });
    expect(events.at(-1)).toEqual({ type: "step", id: "recommend", state: "failed" });
  });

  it("ends quietly when the person stops it", async () => {
    const controller = new AbortController();
    const events: RunEvent[] = [];
    for await (const event of runPipeline(demoModel({ extractMs: 5, chunkMs: 0, draftMs: 0 }), input, controller.signal)) {
      events.push(event);
      if (event.type === "extraction") controller.abort();
    }
    expect(events.filter((e) => e.type === "extraction")).toHaveLength(1);
    expect(events.some((e) => e.type === "error")).toBe(false);
  });
});

describe("runPipeline in English", () => {
  it("streams the English recommendation and message", async () => {
    const events = await collect(demoModel(INSTANT, "en"));
    const text = events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("");
    expect(text).toBe(demoRecommendationEn);
    expect(events.find((e) => e.type === "trace")).toMatchObject({ untraced: [] });
    expect(events.find((e) => e.type === "draft")).toMatchObject({ draft: { body: demoDraftEn } });
  });
});

describe("untracedValues", () => {
  const brief = briefFor(demoRequest, analyse(demoRequest, demoSources, new Map(Object.entries(demoExtractions)), DEMO_TODAY));

  it("finds every money value of the prepared recommendation in the calculation", () => {
    expect(untracedValues(demoRecommendation, brief)).toEqual({ checked: 9, untraced: [] });
  });

  it("does the same for the English one", () => {
    expect(untracedValues(demoRecommendationEn, brief)).toEqual({ checked: 9, untraced: [] });
  });

  it("catches a value the model worked out itself", () => {
    expect(untracedValues("Economia de R$ 1.590,80 e 12% a menos.", brief).untraced).toEqual(["R$ 1.590,80", "12%"]);
  });
});
