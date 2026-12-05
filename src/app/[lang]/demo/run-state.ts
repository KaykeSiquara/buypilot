// The page's view of a run, built only from the events the server sends.

import type { DraftReply, Mode, RunEvent, StepId, StepState } from "@/agent/events";
import { STEP_IDS } from "@/agent/events";
import type { Comparison } from "@/domain/analysis";
import type { QuoteExtraction } from "@/domain/types";

export interface ToolCall {
  readonly callId: string;
  readonly step: StepId;
  readonly title: string;
  readonly tool: string;
  readonly input: unknown;
  readonly status: "running" | "done" | "error";
  readonly summary?: string;
  readonly output?: unknown;
}

export type RunStatus = "idle" | "running" | "done" | "stopped" | "refused" | "error";

export interface RunState {
  readonly status: RunStatus;
  readonly mode: Mode | null;
  readonly steps: Readonly<Record<StepId, { readonly state: StepState; readonly detail?: string }>>;
  readonly tools: readonly ToolCall[];
  readonly extractions: Readonly<Record<string, QuoteExtraction>>;
  readonly comparison: Comparison | null;
  readonly text: string;
  readonly trace: { readonly checked: number; readonly untraced: readonly string[] } | null;
  readonly draft: DraftReply | null;
  readonly problem: { readonly kind: "refused" | "error"; readonly step: StepId | null; readonly message: string } | null;
}

export const initialSteps = (skip: readonly StepId[] = []): RunState["steps"] =>
  Object.fromEntries(STEP_IDS.map((id) => [id, { state: skip.includes(id) ? "skipped" : "pending" }])) as RunState["steps"];

export const initialRun = (skip: readonly StepId[] = []): RunState => ({
  status: "idle",
  mode: null,
  steps: initialSteps(skip),
  tools: [],
  extractions: {},
  comparison: null,
  text: "",
  trace: null,
  draft: null,
  problem: null,
});

export type RunAction =
  | { readonly type: "start"; readonly skip: readonly StepId[] }
  | { readonly type: "event"; readonly event: RunEvent }
  | { readonly type: "stopped" }
  | { readonly type: "failed"; readonly message: string }
  | { readonly type: "toggle-step"; readonly id: StepId; readonly skipped: boolean }
  | { readonly type: "decided" };

export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case "start":
      return { ...initialRun(action.skip), status: "running" };
    case "stopped":
      return {
        ...state,
        status: "stopped",
        steps: mapSteps(state.steps, (s) => (s.state === "running" ? { state: "pending", detail: "Parado por você" } : s)),
        tools: state.tools.map((t) => (t.status === "running" ? { ...t, status: "error", summary: "Interrompida" } : t)),
      };
    case "failed":
      return { ...state, status: "error", problem: { kind: "error", step: null, message: action.message } };
    case "toggle-step":
      return { ...state, steps: { ...state.steps, [action.id]: { state: action.skipped ? "skipped" : "pending" } } };
    case "decided":
      return { ...state, steps: { ...state.steps, draft: { state: "done" } } };
    case "event":
      return applyEvent(state, action.event);
  }
}

function applyEvent(state: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case "plan":
      return { ...state, mode: event.mode, steps: Object.fromEntries(event.steps.map((s) => [s.id, { state: s.state }])) as RunState["steps"] };
    case "step":
      return { ...state, steps: { ...state.steps, [event.id]: { state: event.state, detail: event.detail } } };
    case "tool":
      return { ...state, tools: [...state.tools, { ...event, status: "running" }] };
    case "tool-result":
      return {
        ...state,
        tools: state.tools.map((t) => (t.callId === event.callId ? { ...t, status: event.status, summary: event.summary, output: event.output } : t)),
      };
    case "extraction":
      return { ...state, extractions: { ...state.extractions, [event.quoteId]: event.extraction } };
    case "comparison":
      return { ...state, comparison: event.comparison };
    case "text":
      return { ...state, text: state.text + event.delta };
    case "trace":
      return { ...state, trace: { checked: event.checked, untraced: event.untraced } };
    case "draft":
      return { ...state, draft: event.draft };
    case "refused":
      return { ...state, status: "refused", problem: { kind: "refused", step: event.step, message: event.message } };
    case "error":
      return { ...state, status: "error", problem: { kind: "error", step: event.step, message: event.message } };
    case "done":
      return { ...state, status: "done" };
  }
}

function mapSteps(steps: RunState["steps"], fn: (s: RunState["steps"][StepId]) => RunState["steps"][StepId]): RunState["steps"] {
  return Object.fromEntries(STEP_IDS.map((id) => [id, fn(steps[id])])) as RunState["steps"];
}

/** Splits a streamed body into events as lines complete. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<RunEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) yield JSON.parse(line) as RunEvent;
        newline = buffer.indexOf("\n");
      }
    }
    if (buffer.trim()) yield JSON.parse(buffer) as RunEvent;
  } finally {
    reader.releaseLock();
  }
}
