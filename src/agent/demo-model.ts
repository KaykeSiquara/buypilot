import { demoExtractions } from "@/demo/extractions";
import { demoAnswers } from "@/demo/responses";
import type { AnswerLanguage, QuoteModel } from "./model";

/** Waits, but gives up as soon as the run is stopped. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    if (ms <= 0) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      signal.removeEventListener("abort", abort);
      resolve();
    }
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

export interface DemoTiming {
  /** Per quote read. */
  readonly extractMs: number;
  /** Between text chunks. */
  readonly chunkMs: number;
  readonly draftMs: number;
}

export const REALISTIC: DemoTiming = { extractMs: 900, chunkMs: 28, draftMs: 1100 };
export const INSTANT: DemoTiming = { extractMs: 0, chunkMs: 0, draftMs: 0 };

/** Replays prepared answers with the pauses a real model would take. Spends nothing. */
export function demoModel(timing: DemoTiming = REALISTIC, language: AnswerLanguage = "pt"): QuoteModel {
  const answers = demoAnswers[language];
  return {
    mode: "demo",
    async extract(_request, source, signal) {
      await sleep(timing.extractMs, signal);
      const extraction = demoExtractions[source.id];
      if (!extraction) throw new Error(`Não há resposta pronta para ${source.label}.`);
      return extraction;
    },
    async *recommend(_request, _brief, signal) {
      // Word-sized chunks, like a token stream.
      for (const chunk of answers.recommendation.match(/\S+\s*/g) ?? []) {
        await sleep(timing.chunkMs, signal);
        yield chunk;
      }
    },
    async draftReply(_input, signal) {
      await sleep(timing.draftMs, signal);
      return answers.draft;
    },
  };
}
