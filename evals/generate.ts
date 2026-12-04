// Writes the eval set to evals/cases.json, for people to read and review.
// npm run eval:generate

import { writeFileSync } from "node:fs";
import { buildCases, serialiseCases } from "./cases";

writeFileSync(new URL("./cases.json", import.meta.url), serialiseCases());
console.log(`Wrote ${buildCases().length} cases to evals/cases.json`);
