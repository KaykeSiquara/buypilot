// CNPJ: the Brazilian company registry number. Twelve base digits and two
// check digits computed with mod 11. A typo in a quote usually breaks them,
// which is why the agent checks this with code and not with the model.

const WEIGHTS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const WEIGHTS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

const digitsOf = (value: string) => value.replace(/\D/g, "");

function checkDigit(digits: readonly number[], weights: readonly number[]): number {
  const sum = digits.reduce((total, d, i) => total + d * (weights[i] ?? 0), 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export type CnpjCheck =
  | { readonly valid: true; readonly formatted: string }
  | { readonly valid: false; readonly reason: string };

export function checkCnpj(value: string | null | undefined): CnpjCheck {
  if (!value) return { valid: false, reason: "O orçamento não informa CNPJ." };
  const raw = digitsOf(value);
  if (raw.length !== 14) return { valid: false, reason: `O CNPJ tem ${raw.length} dígitos; deveria ter 14.` };
  if (/^(\d)\1{13}$/.test(raw)) return { valid: false, reason: "O CNPJ repete o mesmo dígito." };
  const digits = [...raw].map(Number);
  const first = checkDigit(digits.slice(0, 12), WEIGHTS_1);
  const second = checkDigit([...digits.slice(0, 12), first], WEIGHTS_2);
  if (digits[12] !== first || digits[13] !== second) {
    return { valid: false, reason: "Os dígitos verificadores não conferem. Pode ser erro de digitação." };
  }
  return { valid: true, formatted: formatCnpj(raw) };
}

export function formatCnpj(value: string): string {
  const d = digitsOf(value);
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : value;
}

/** Completes twelve base digits with their check digits. Used to build test and demo data. */
export function withCheckDigits(base: string): string {
  const digits = [...digitsOf(base)].map(Number);
  if (digits.length !== 12) throw new Error("Pass the 12 base digits.");
  const first = checkDigit(digits, WEIGHTS_1);
  const second = checkDigit([...digits, first], WEIGHTS_2);
  return formatCnpj(`${digits.join("")}${first}${second}`);
}
