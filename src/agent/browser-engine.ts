// The page's side of the model: one worker, made when the person first asks
// for a local run, loaded once, then used through the same Generate the
// evals use in Node.

import type { Generate } from "./llm";
import type { FromWorker, ToWorker } from "./llm-protocol";

export type Device = "webgpu" | "wasm";

let worker: Worker | null = null;
let ready: Promise<Device> | null = null;
let nextId = 1;
const progressListeners = new Set<(loaded: number, total: number) => void>();

function getWorker(): Worker {
  worker ??= new Worker(new URL("./llm.worker.ts", import.meta.url), { type: "module" });
  return worker;
}
const send = (message: ToWorker) => getWorker().postMessage(message);

/** Downloads (the first time) and starts the model. Loads once however often it is called. */
export function loadBrowserModel(onProgress?: (loaded: number, total: number) => void): Promise<Device> {
  if (onProgress) progressListeners.add(onProgress);
  ready ??= new Promise<Device>((resolve, reject) => {
    const w = getWorker();
    const onMessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data;
      if (m.type === "progress") progressListeners.forEach((listener) => listener(m.loaded, m.total));
      else if (m.type === "ready") {
        w.removeEventListener("message", onMessage);
        w.removeEventListener("error", onError);
        resolve(m.device);
      } else if (m.type === "error" && m.id === undefined) {
        w.removeEventListener("message", onMessage);
        reject(new Error(m.message));
      }
    };
    // The worker's own script failed to load: say so instead of waiting forever.
    const onError = () => {
      w.removeEventListener("message", onMessage);
      // A worker that never started cannot be reused; the next try makes a new one.
      worker = null;
      reject(new Error("O navegador não conseguiu iniciar o modelo. Recarregue a página e tente de novo."));
    };
    w.addEventListener("error", onError, { once: true });
    w.addEventListener("message", onMessage);
    send({ type: "load" });
  });
  ready.catch(() => {
    ready = null;
  });
  return ready.finally(() => {
    if (onProgress) progressListeners.delete(onProgress);
  });
}

export const browserGenerate: Generate = async (messages, { maxTokens, signal, onDelta, repetitionPenalty }) => {
  await loadBrowserModel();
  const w = getWorker();
  const id = nextId++;
  return new Promise<string>((resolve, reject) => {
    let text = "";
    const stop = () => send({ type: "stop", id });
    const onMessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data;
      if (!("id" in m) || m.id !== id) return;
      if (m.type === "delta") {
        text += m.delta;
        onDelta?.(m.delta);
        return;
      }
      w.removeEventListener("message", onMessage);
      signal.removeEventListener("abort", stop);
      if (m.type === "end") resolve(text);
      else if (m.type === "error") reject(new Error(m.message));
    };
    w.addEventListener("message", onMessage);
    signal.addEventListener("abort", stop);
    send({ type: "generate", id, messages, maxTokens, repetitionPenalty });
  });
};

const DOWNLOADED_KEY = "buypilot-model-downloaded";
/** Whether this browser downloaded the model before, so a run can start without asking again. */
export const wasDownloaded = () => typeof localStorage !== "undefined" && localStorage.getItem(DOWNLOADED_KEY) === "1";
export const markDownloaded = () => localStorage.setItem(DOWNLOADED_KEY, "1");
