// What the page and the model's worker say to each other.

import type { ChatMessage } from "./llm";

export type ToWorker =
  | { readonly type: "load" }
  | {
      readonly type: "generate";
      readonly id: number;
      readonly messages: readonly ChatMessage[];
      readonly maxTokens: number;
      readonly repetitionPenalty?: number;
    }
  | { readonly type: "stop"; readonly id: number };

export type FromWorker =
  | { readonly type: "progress"; readonly loaded: number; readonly total: number }
  | { readonly type: "ready"; readonly device: "webgpu" | "wasm" }
  | { readonly type: "delta"; readonly id: number; readonly delta: string }
  | { readonly type: "end"; readonly id: number }
  | { readonly type: "error"; readonly id?: number; readonly message: string };
