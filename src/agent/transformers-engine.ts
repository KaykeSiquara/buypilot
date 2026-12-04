// Loads the text model with Transformers.js and wraps it as a Generate. The
// same code runs in the browser's web worker (WebGPU or WebAssembly) and in
// Node for the evals (onnxruntime on the CPU).

import {
  AutoModelForCausalLM,
  AutoTokenizer,
  InterruptableStoppingCriteria,
  TextStreamer,
  type ProgressInfo,
} from "@huggingface/transformers";
import { TEXT_MODEL_ID, type Generate } from "./llm";

export interface EngineOptions {
  readonly device: "webgpu" | "wasm" | "cpu";
  readonly dtype: "q4" | "q4f16";
  /** Bytes loaded so far and in total, across the model's files. */
  readonly onProgress?: (loaded: number, total: number) => void;
  /** CPU threads, in Node. */
  readonly threads?: number;
}

export async function loadEngine(options: EngineOptions): Promise<Generate> {
  const progress_callback = (info: ProgressInfo) => {
    if (info.status === "progress_total") options.onProgress?.(info.loaded, info.total);
  };
  const [tokenizer, model] = await Promise.all([
    AutoTokenizer.from_pretrained(TEXT_MODEL_ID, { progress_callback }),
    AutoModelForCausalLM.from_pretrained(TEXT_MODEL_ID, {
      dtype: options.dtype,
      device: options.device,
      progress_callback,
      ...(options.threads ? { session_options: { intraOpNumThreads: options.threads, interOpNumThreads: 1 } } : {}),
    }),
  ]);

  // One generation at a time: the model has one cache.
  let queue: Promise<unknown> = Promise.resolve();

  const generate: Generate = (messages, { maxTokens, signal, onDelta, repetitionPenalty = 1 }) => {
    const run = async () => {
      if (signal.aborted) return "";
      const prompt = tokenizer.apply_chat_template(messages as never, {
        tokenize: false,
        add_generation_prompt: true,
        enable_thinking: false,
      } as never) as unknown as string;
      const inputs = tokenizer(prompt);
      const stopping = new InterruptableStoppingCriteria();
      const stop = () => stopping.interrupt();
      signal.addEventListener("abort", stop);
      let text = "";
      const streamer = new TextStreamer(tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (delta: string) => {
          text += delta;
          onDelta?.(delta);
        },
      });
      try {
        await model.generate({
          ...inputs,
          max_new_tokens: maxTokens,
          do_sample: false,
          repetition_penalty: repetitionPenalty,
          streamer,
          stopping_criteria: [stopping],
        } as never);
      } finally {
        signal.removeEventListener("abort", stop);
      }
      return text;
    };
    const result = queue.then(run, run);
    queue = result.catch(() => undefined);
    return result;
  };
  return generate;
}
