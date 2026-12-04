// Starts a run and streams its events as NDJSON, one event per line.
// Demo mode replays recorded answers and spends nothing. Live mode calls
// Claude and needs a key: the person's own, sent in a header, or the
// server's, only where the deploy turns that on.

import { z } from "zod";
import { claudeModel } from "@/agent/claude-model";
import { demoModel } from "@/agent/demo-model";
import { STEP_IDS } from "@/agent/events";
import { runPipeline } from "@/agent/pipeline";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { clientKey, rateLimiter } from "@/server/rate-limit";

const Body = z.object({
  mode: z.enum(["demo", "live"]).default("demo"),
  skip: z.array(z.enum(STEP_IDS)).default([]),
  known: z.record(z.string(), z.unknown()).optional(),
});

// A demo run takes about ten seconds; a person exploring the page stays well under this.
const perMinute = Number(process.env.BUYPILOT_RUNS_PER_MINUTE) || 6;
const limit = rateLimiter({ limit: perMinute, windowMs: 60_000 });

export async function POST(request: Request) {
  const allowed = limit(clientKey(request));
  if (!allowed.ok) {
    return Response.json(
      { error: `Muitas análises seguidas. Tente de novo em ${allowed.retryAfter} s.` },
      { status: 429, headers: { "retry-after": String(allowed.retryAfter) } },
    );
  }

  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  const { mode, skip, known } = parsed.data;

  let model = demoModel();
  if (mode === "live") {
    const key = request.headers.get("x-anthropic-key") || (process.env.BUYPILOT_SERVER_KEY === "on" ? process.env.ANTHROPIC_API_KEY : undefined);
    if (!key) return Response.json({ error: "O modo ao vivo precisa de uma chave da API da Anthropic." }, { status: 401 });
    model = claudeModel(key);
  }

  // Stops the run when the person presses Stop or closes the page.
  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);
  // The demo only knows its own quotes; live mode reads the same fictional ones.
  const events = runPipeline(model, { request: demoRequest, sources: demoSources, today: DEMO_TODAY, skip, known }, signal);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
    },
    async cancel() {
      stop.abort();
      await events.return(undefined);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
