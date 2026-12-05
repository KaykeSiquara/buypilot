import { demoModel, INSTANT } from "@/agent/demo-model";
import { STEP_TITLES, type RunEvent } from "@/agent/events";
import { runPipeline } from "@/agent/pipeline";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { toEnglish } from "./agent-en";

// Every line the demo run shows the person, as it arrives in Portuguese.
async function demoLines() {
  const lines = new Set<string>([...Object.values(STEP_TITLES), demoRequest.title, ...demoRequest.items.map((i) => i.description)]);
  for (const s of demoSources) if (s.channel !== "pdf") lines.add(s.label);
  const events: RunEvent[] = [];
  for await (const e of runPipeline(demoModel(INSTANT), { request: demoRequest, sources: demoSources, today: DEMO_TODAY }, new AbortController().signal)) events.push(e);
  for (const e of events) {
    if (e.type === "step" && e.detail) lines.add(e.detail);
    if (e.type === "tool") lines.add(e.title);
    if (e.type === "tool-result") lines.add(e.summary);
    if (e.type === "comparison") {
      for (const r of e.comparison.risks) lines.add(r.title).add(r.detail);
      for (const x of e.comparison.split.excluded) lines.add(x.reason);
      for (const a of e.comparison.analyses) lines.add(a.payment.summary);
    }
    if (e.type === "draft") lines.add(e.draft.reason);
  }
  return [...lines];
}

describe("toEnglish", () => {
  it("translates every line of the demo run", async () => {
    const untranslated = (await demoLines()).filter((line) => toEnglish(line) === line);
    expect(untranslated).toEqual([]);
  });

  it("leaves text it does not know as it came", () => {
    expect(toEnglish("Bravo Office")).toBe("Bravo Office");
  });
});
