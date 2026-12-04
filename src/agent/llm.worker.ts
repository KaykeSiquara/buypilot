// Runs the text model in a web worker, so the page stays responsive while
// it reads the quotes. WebGPU where the browser has it, WebAssembly
// otherwise. Nothing the person loads leaves this worker.

import { env } from "@huggingface/transformers";
import type { Generate } from "./llm";
import type { FromWorker, ToWorker } from "./llm-protocol";
import { loadEngine } from "./transformers-engine";

let engine: Promise<Generate> | null = null;
const running = new Map<number, AbortController>();
const post = (message: FromWorker) => self.postMessage(message);

/**
 * Transformers.js loads the WebAssembly build of onnxruntime made to sit
 * beside WebGPU ("asyncify"). That build has no CPU kernel for the 4-bit
 * GatherBlockQuantized the model's embeddings use, so without WebGPU the
 * model would not open. The plain build has it.
 */
function pickFullWasmBuild() {
  const wasm = env.backends.onnx.wasm;
  const version = env.backends.onnx.versions?.web;
  if (!wasm || !version) return;
  const base = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${version}/dist/ort-wasm-simd-threaded`;
  wasm.wasmPaths = { mjs: `${base}.mjs`, wasm: `${base}.wasm` };
}

async function start(): Promise<Generate> {
  const adapter =
    "gpu" in navigator
      ? await (navigator as Navigator & { gpu: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu.requestAdapter().catch(() => null)
      : null;
  const device = adapter ? "webgpu" : "wasm";
  if (!adapter) pickFullWasmBuild();
  let lastPercent = -1;
  const generate = await loadEngine({
    device,
    dtype: adapter?.features.has("shader-f16") ? "q4f16" : "q4",
    onProgress: (loaded, total) => {
      // One message per percent, not one per downloaded chunk.
      const percent = total ? Math.floor((loaded / total) * 100) : 0;
      if (percent === lastPercent) return;
      lastPercent = percent;
      post({ type: "progress", loaded, total });
    },
  });
  post({ type: "ready", device });
  return generate;
}

self.addEventListener("message", async (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  if (message.type === "stop") {
    running.get(message.id)?.abort();
    return;
  }
  try {
    engine ??= start();
    const generate = await engine;
    if (message.type === "load") return;
    const controller = new AbortController();
    running.set(message.id, controller);
    try {
      await generate(message.messages, {
        maxTokens: message.maxTokens,
        repetitionPenalty: message.repetitionPenalty,
        signal: controller.signal,
        onDelta: (delta) => post({ type: "delta", id: message.id, delta }),
      });
      post({ type: "end", id: message.id });
    } finally {
      running.delete(message.id);
    }
  } catch (error) {
    if (message.type === "load") engine = null;
    post({ type: "error", id: message.type === "generate" ? message.id : undefined, message: error instanceof Error ? error.message : String(error) });
  }
});
