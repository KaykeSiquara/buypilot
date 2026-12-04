// What a run sends to the browser, one JSON object per line. The page builds
// its whole state from these events, so a run can be replayed from a log.

import type { Comparison } from "@/domain/analysis";
import type { Channel, QuoteExtraction } from "@/domain/types";

export const STEP_IDS = ["read", "verify", "cnpj", "totals", "risks", "recommend", "draft"] as const;
export type StepId = (typeof STEP_IDS)[number];

/** Steps the person can take out of the plan. The others are what the comparison rests on. */
export const OPTIONAL_STEPS: readonly StepId[] = ["recommend", "draft"];

export const STEP_TITLES: Record<StepId, string> = {
  read: "Ler os orçamentos",
  verify: "Conferir cada valor no texto original",
  cnpj: "Validar os CNPJs",
  totals: "Converter unidades e calcular totais",
  risks: "Apontar riscos",
  recommend: "Recomendar uma compra",
  draft: "Rascunhar a mensagem ao fornecedor",
};

/** "local": a model running on this machine, in the browser. */
export type Mode = "demo" | "local";
export type StepState = "pending" | "running" | "done" | "failed" | "skipped" | "needs-approval";

export interface DraftReply {
  readonly quoteId: string;
  readonly supplierName: string;
  readonly channel: Channel;
  /** Why this supplier and these questions, in one sentence. */
  readonly reason: string;
  readonly body: string;
}

export type RunEvent =
  | { readonly type: "plan"; readonly mode: Mode; readonly steps: readonly { readonly id: StepId; readonly state: StepState }[] }
  | { readonly type: "step"; readonly id: StepId; readonly state: StepState; readonly detail?: string }
  | {
      readonly type: "tool";
      readonly callId: string;
      readonly step: StepId;
      /** What it does, in plain words. */
      readonly title: string;
      /** The function's name, for people checking the agent's work. */
      readonly tool: string;
      readonly input: unknown;
    }
  | {
      readonly type: "tool-result";
      readonly callId: string;
      readonly status: "done" | "error";
      readonly summary: string;
      readonly output?: unknown;
    }
  | { readonly type: "extraction"; readonly quoteId: string; readonly extraction: QuoteExtraction; readonly cached: boolean }
  | { readonly type: "comparison"; readonly comparison: Comparison }
  | { readonly type: "text"; readonly delta: string }
  /** Money values in the recommendation that the calculation did not produce. */
  | { readonly type: "trace"; readonly checked: number; readonly untraced: readonly string[] }
  | { readonly type: "draft"; readonly draft: DraftReply }
  | { readonly type: "refused"; readonly step: StepId; readonly message: string }
  | { readonly type: "error"; readonly step: StepId | null; readonly message: string }
  | { readonly type: "done"; readonly awaitingApproval: boolean };
