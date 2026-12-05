import { demoModel, INSTANT } from "@/agent/demo-model";
import type { RunEvent } from "@/agent/events";
import { runPipeline } from "@/agent/pipeline";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { demoRecommendation } from "@/demo/responses";
import { initialRun, readEvents, runReducer } from "./run-state";

async function demoEvents() {
  const events: RunEvent[] = [];
  const input = { request: demoRequest, sources: demoSources, today: DEMO_TODAY };
  for await (const e of runPipeline(demoModel(INSTANT), input, new AbortController().signal)) events.push(e);
  return events;
}

describe("runReducer", () => {
  it("builds the page state from a whole run", async () => {
    const state = (await demoEvents()).reduce((s, event) => runReducer(s, { type: "event", event }), runReducer(initialRun(), { type: "start", skip: [] }));
    expect(state.status).toBe("done");
    expect(state.text).toBe(demoRecommendation);
    expect(state.steps.draft.state).toBe("needs-approval");
    expect(state.tools.every((t) => t.status === "done")).toBe(true);
    expect(Object.keys(state.extractions)).toEqual(["q-central", "q-bravo", "q-novaera"]);
    expect(runReducer(state, { type: "decided" }).steps.draft.state).toBe("done");
  });

  it("puts a running step back to pending when stopped", () => {
    let state = runReducer(initialRun(), { type: "start", skip: [] });
    state = runReducer(state, { type: "event", event: { type: "step", id: "read", state: "running" } });
    state = runReducer(state, { type: "event", event: { type: "tool", callId: "c1", step: "read", title: "Lendo", tool: "extract_quote", input: {} } });
    state = runReducer(state, { type: "stopped" });
    expect(state.status).toBe("stopped");
    expect(state.steps.read).toEqual({ state: "pending", detail: "Parado por você" });
    expect(state.tools[0]?.status).toBe("error");
  });
});

describe("readEvents", () => {
  it("splits lines that arrive in arbitrary chunks", async () => {
    const lines = '{"type":"text","delta":"Olá, "}\n{"type":"text","delta":"tudo bem?"}\n{"type":"done","awaitingApproval":false}';
    const bytes = new TextEncoder().encode(lines);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    });
    const events: RunEvent[] = [];
    for await (const e of readEvents(body)) events.push(e);
    expect(events).toEqual([
      { type: "text", delta: "Olá, " },
      { type: "text", delta: "tudo bem?" },
      { type: "done", awaitingApproval: false },
    ]);
  });
});
