import type { PurchaseRequest, QuoteExtraction, QuoteSource } from "@/domain/types";

/** The language the model writes the recommendation and the message in. */
export type AnswerLanguage = "pt" | "en";

/** The model declined. Its message is shown as is; the run stops there. */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
}

export interface DraftInput {
  readonly request: PurchaseRequest;
  readonly brief: string;
  readonly supplierName: string;
  readonly channel: QuoteSource["channel"];
  /** The points to clear up, from the risk list. */
  readonly points: readonly string[];
}

/**
 * Everything the agent asks a model for. The demo implementation replays
 * prepared answers; the local one runs a small model on this machine. The pipeline cannot tell
 * them apart, so the demo exercises the same code a real run does.
 */
export interface QuoteModel {
  readonly mode: "demo" | "local";
  extract(request: PurchaseRequest, source: QuoteSource, signal: AbortSignal): Promise<QuoteExtraction>;
  /** Streams the recommendation as text deltas. */
  recommend(request: PurchaseRequest, brief: string, signal: AbortSignal): AsyncIterable<string>;
  /** The message body only; the pipeline adds who it goes to and why. */
  draftReply(input: DraftInput, signal: AbortSignal): Promise<string>;
}
