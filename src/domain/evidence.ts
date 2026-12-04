// Every value the model extracts carries the words it came from. This finds
// those words in the original text, so the interface can link each number to
// its source, and flags a value whose words are not there or do not contain it.

export interface Span {
  readonly start: number;
  readonly end: number;
  readonly excerpt: string;
}

/** Lower case, no accents, whitespace collapsed; with the original index of every kept character. */
function normalise(text: string): { value: string; map: number[] } {
  let value = "";
  const map: number[] = [];
  let lastWasSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (/\s/.test(ch)) {
      if (!lastWasSpace && value.length > 0) {
        value += " ";
        map.push(i);
      }
      lastWasSpace = true;
      continue;
    }
    lastWasSpace = false;
    const plain = ch.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (const p of plain) {
      value += p;
      map.push(i);
    }
  }
  return { value, map };
}

export function locate(text: string, evidence: string): Span | null {
  const needle = normalise(evidence).value.trim();
  if (!needle) return null;
  const hay = normalise(text);
  const at = hay.value.indexOf(needle);
  if (at < 0) return null;
  const start = hay.map[at] ?? 0;
  const end = (hay.map[at + needle.length - 1] ?? start) + 1;
  return { start, end, excerpt: text.slice(start, end) };
}

/** Whether a number is written in the text, in Brazilian or plain notation: 1190, 1.190,00, 1190.00, 289,9. */
export function numberAppears(text: string, value: number): boolean {
  const found = [...text.matchAll(/\d[\d.,]*/g)].map((m) => parseNumber(m[0]));
  return found.some((n) => n !== null && Math.abs(n - value) < 0.005);
}

function parseNumber(raw: string): number | null {
  const s = raw.replace(/[.,]$/, "");
  // "1.190,00" or "289,90": comma is the decimal separator.
  if (s.includes(",")) return Number(s.replace(/\./g, "").replace(",", "."));
  // "1.190" with a three-digit group is a thousands separator in Portuguese.
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
