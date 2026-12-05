// The agent, the checks and the demo data speak Portuguese: the quotes are
// Brazilian. On the English page, what they produce is translated here, at
// the edge, so the pipeline and its tests stay one language. Anything not
// listed (a model's own wording) is shown as it came.

import type { Locale } from "./locales";

const EXACT: Record<string, string> = {
  // Plan steps
  "Ler os orçamentos": "Read the quotes",
  "Conferir cada valor no texto original": "Check every value against the original text",
  "Validar os CNPJs": "Validate the CNPJs",
  "Converter unidades e calcular totais": "Convert units and work out totals",
  "Apontar riscos": "Flag risks",
  "Recomendar uma compra": "Recommend a purchase",
  "Rascunhar a mensagem ao fornecedor": "Draft the message to the supplier",
  // Step details and tool lines
  "Todos os valores conferem com o texto": "Every value matches the text",
  "Todos válidos": "All valid",
  "Nada a esclarecer com o fornecedor mais barato": "Nothing to clear up with the cheapest supplier",
  "Aguardando sua aprovação": "Waiting for your approval",
  "Parado por você": "Stopped by you",
  Interrompida: "Interrupted",
  "Procurando cada trecho citado no texto original": "Looking for each quoted passage in the original text",
  "Convertendo para a unidade do pedido e somando frete": "Converting to the order's units and adding freight",
  "Comparando preços com a mediana e checando prazos": "Comparing prices with the median and checking dates",
  "Conferindo os valores citados na recomendação": "Checking the values quoted in the recommendation",
  "todos os valores conferem": "every value matches",
  "Sem CNPJ": "No CNPJ",
  "não informado": "not given",
  // CNPJ check
  "O orçamento não informa CNPJ.": "The quote gives no CNPJ.",
  "O CNPJ repete o mesmo dígito.": "The CNPJ repeats one digit.",
  "Os dígitos verificadores não conferem. Pode ser erro de digitação.": "The check digits don't match. It may be a typo.",
  // Risks
  "O fornecedor não cobre a quantidade pedida.": "The supplier can't cover the quantity ordered.",
  "Este item teria de vir de outro fornecedor.": "This item would have to come from another supplier.",
  "Peça um orçamento atualizado.": "Ask for an updated quote.",
  "Confirmar com o fornecedor": "Confirm with the supplier",
  "Frete não encontrado no orçamento": "Freight not found in the quote",
  "O trecho citado pelo agente não está no texto do orçamento. Confira antes de usar este valor.":
    "The passage the agent quoted isn't in the quote's text. Check before using this value.",
  "As quantidades não foram confirmadas; os preços parecem ser por unidade.": "The quantities weren't confirmed; the prices look like unit prices.",
  "Entrega em 10 dias: não diz se são dias úteis ou corridos.": "Delivery in 10 days: it doesn't say whether working or calendar days.",
  "O orçamento não informa validade.": "The quote gives no expiry date.",
  "Só 4 cadeiras em estoque; o prazo das outras 2 é sob consulta.": "Only 4 chairs in stock; the date for the other 2 is to be confirmed.",
  // Payment terms as the quotes give them
  "Boleto em 28 dias": "Bank slip in 28 days",
  "30 e 60 dias": "30 and 60 days",
  "À vista com 3% de desconto ou 21 dias": "Cash with 3% off, or 21 days",
  // Freight and fields
  "Não informado": "Not given",
  "Não informada": "Not given",
  Grátis: "Free",
  // Demo order
  "Reposição de escritório, dezembro": "Office restock, December",
  "Papel A4 75 g/m²": "A4 paper 75 g/m²",
  "Cadeira ergonômica com braço regulável": "Ergonomic chair with adjustable arms",
  "Toner compatível HP 58A (CF258A)": "Compatible toner HP 58A (CF258A)",
  "Café torrado em grãos": "Roasted coffee beans",
  resma: "ream",
  un: "unit",
  "E-mail de vendas@papelariacentral": "Email from vendas@papelariacentral",
  "Conversa no WhatsApp com Bravo Office": "WhatsApp chat with Bravo Office",
};

const LOWER = new Map(Object.entries(EXACT).map(([pt, en]) => [pt.toLowerCase(), en]));

type Rule = readonly [RegExp, (m: RegExpMatchArray, tr: (s: string) => string) => string];

const RULES: readonly Rule[] = [
  [/^(\d+) orçamentos lidos$/, (m) => `${m[1]} quotes read`],
  [/^(\d+) valores sem comprovação$/, (m) => `${m[1]} values without proof`],
  [/^(\d+) sem comprovação$/, (m) => `${m[1]} without proof`],
  [/^(\d+) inválidos?$/, (m) => `${m[1]} invalid`],
  [/^Lendo (.+)$/, (m, tr) => `Reading ${tr(m[1]!)}`],
  [/^Validando o CNPJ de (.+)$/, (m) => `Validating the CNPJ of ${m[1]}`],
  [/^(.+): (\d+) (?:item|itens)(, reaproveitado da execução anterior)?$/, (m) => `${m[1]}: ${m[2]} item${m[2] === "1" ? "" : "s"}${m[3] ? ", reused from the previous run" : ""}`],
  [/^(\d+) de (\d+) trechos encontrados; (.+)$/, (m, tr) => `${m[1]} of ${m[2]} passages found; ${tr(m[3]!)}`],
  [/^(.+): dígitos conferem$/, (m) => `${m[1]}: check digits match`],
  [/^Compra dividida: (.+)$/, (m) => `Split purchase: ${m[1]}`],
  [/^(\d+) graves?, (\d+) de atenção$/, (m) => `${m[1]} serious, ${m[2]} to check`],
  [/^(\d+) valores, todos vindos do cálculo$/, (m) => `${m[1]} values, all from the calculation`],
  [/^Não vêm do cálculo: (.+)$/, (m) => `Not from the calculation: ${m[1]}`],
  [/^(.+): (\d+%) acima da mediana$/, (m, tr) => `${tr(m[1]!)}: ${m[2]} above the median`],
  [/^(.+): (\d+%) abaixo da mediana$/, (m, tr) => `${tr(m[1]!)}: ${m[2]} below the median`],
  [/^(R\$\s[\d.,]+) por (\S+), contra a mediana de (R\$\s[\d.,]+) entre os orçamentos\.$/, (m, tr) => `${m[1]} per ${tr(m[2]!)}, against a median of ${m[3]} across the quotes.`],
  [/^(R\$\s[\d.,]+) por (\S+)\. Confira se é o mesmo produto e a mesma embalagem\.$/, (m, tr) => `${m[1]} per ${tr(m[2]!)}. Check it is the same product in the same pack.`],
  [/^CNPJ inválido: (.+)$/, (m, tr) => `Invalid CNPJ: ${tr(m[1]!)}`],
  [/^(.+): preço não encontrado no orçamento$/, (m, tr) => `${tr(m[1]!)}: price not found in the quote`],
  [/^O trecho citado não contém (.+)\. Confira antes de usar este valor\.$/, (m) => `The quoted passage doesn't contain ${m[1]}. Check before using this value.`],
  [/^(.+): só (\d+) de (\d+) (\S+)$/, (m, tr) => `${tr(m[1]!)}: only ${m[2]} of ${m[3]} ${tr(m[4]!)}`],
  [/^Não cota (.+)$/, (m, tr) => `No price for ${tr(m[1]!).toLowerCase()}`],
  [/^O valor de (.+) não aparece no trecho citado\.$/, (m) => `${m[1]} isn't in the quoted passage.`],
  [/^Entrega prevista para (.+)$/, (m) => `Delivery expected on ${m[1]}`],
  [/^Depois de (.+), quando o material é necessário\.$/, (m) => `After ${m[1]}, when the goods are needed.`],
  [/^Orçamento vencido em (.+)$/, (m) => `Quote expired on ${m[1]}`],
  [/^Grátis acima de (.+)$/, (m) => `Free above ${m[1]}`],
  [/^É o menor total \((.+)\), mas tem (\d+) pendências\.$/, (m) => `It has the lowest total (${m[1]}), but ${m[2]} open points.`],
];

export function toEnglish(text: string): string {
  const exact = EXACT[text] ?? LOWER.get(text.toLowerCase());
  if (exact) return exact;
  for (const [pattern, render] of RULES) {
    const m = text.match(pattern);
    if (m) return render(m, toEnglish);
  }
  // "Name: reason" from a check: translate each side.
  const colon = text.indexOf(": ");
  if (colon > 0) {
    const head = toEnglish(text.slice(0, colon));
    const tail = toEnglish(text.slice(colon + 2));
    if (head !== text.slice(0, colon) || tail !== text.slice(colon + 2)) return `${head}: ${tail}`;
  }
  return text;
}

/** Identity on the Portuguese page. */
export const agentText = (locale: Locale) => (locale === "en" ? toEnglish : (text: string) => text);

/** "40 resma" on the Portuguese page, "40 reams" on the English one. */
export const quantityText = (locale: Locale) => (n: number, unit: string) => {
  if (locale !== "en") return `${n} ${unit}`;
  const word = toEnglish(unit);
  return `${n} ${n !== 1 && (word === "ream" || word === "unit") ? `${word}s` : word}`;
};
