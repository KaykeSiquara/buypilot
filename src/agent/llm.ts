// The one thing the agent needs from a language model: chat messages in,
// text out, streamed. The browser runs it in a web worker, the evals in
// Node; both use the same model through Transformers.js.

export interface ChatMessage {
  readonly role: "system" | "user" | "assistant";
  readonly content: string;
}

export interface GenerateOptions {
  readonly maxTokens: number;
  readonly signal: AbortSignal;
  /** Called with each piece of text as it is generated. */
  readonly onDelta?: (delta: string) => void;
  /** Above 1 discourages repeating words. Leave at 1 for JSON. */
  readonly repetitionPenalty?: number;
}

/** Resolves with the whole text once generation ends. */
export type Generate = (messages: readonly ChatMessage[], options: GenerateOptions) => Promise<string>;

/** The model every engine loads: small enough to download once and run on a laptop. */
export const TEXT_MODEL_ID = "onnx-community/Qwen3.5-0.8B-Text-ONNX";
/** What the person is told before the download (4-bit weights: 470 MB with WebGPU, 550 MB without). */
export const TEXT_MODEL_SIZE_MB = 550;
