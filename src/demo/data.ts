// A fictional purchase and three fictional quotes, as they would arrive by
// email, WhatsApp and PDF. Names, CNPJs and addresses are made up.

import type { PurchaseRequest, QuoteSource } from "@/domain/types";

/** The demo is pinned to this date so validity and delivery checks never drift. */
export const DEMO_TODAY = "2026-12-04";

export const demoRequest: PurchaseRequest = {
  id: "req-aurora-12",
  title: "Reposição de escritório, dezembro",
  company: "Escritório Aurora Contabilidade",
  requester: "Marina",
  neededBy: "2026-12-18",
  items: [
    { id: "r1", description: "Papel A4 75 g/m²", quantity: 40, unit: "resma" },
    { id: "r2", description: "Cadeira ergonômica com braço regulável", quantity: 6, unit: "un" },
    { id: "r3", description: "Toner compatível HP 58A (CF258A)", quantity: 10, unit: "un" },
    { id: "r4", description: "Café torrado em grãos", quantity: 12, unit: "kg" },
  ],
};

const emailCentral = `De: vendas@papelariacentral.example
Assunto: Orçamento 4471 - Aurora Contabilidade

Bom dia, Marina!

Segue nosso orçamento conforme solicitado:

1) Papel sulfite A4 75g - caixa com 10 resmas - 4 caixas - R$ 289,90 a caixa
2) Cadeira ergonômica Flex com braço regulável - 6 unidades - R$ 689,00 cada
3) Toner compatível HP 58A CF258A - 10 unidades - R$ 89,90 cada

Café não trabalhamos, infelizmente.

Frete: R$ 45,00 para o seu endereço.
Pagamento: boleto em 28 dias.
Prazo de entrega: 5 dias úteis após o pedido.
Orçamento válido até 20/12/2026.

Papelaria Central Ltda - CNPJ 28.340.156/0001-30
Atenciosamente,
Rafael Souza`;

const whatsappBravo = `[03/12/2026 09:14] Bravo Office: Oi Marina, tudo bem? Segue os valores
[03/12/2026 09:15] Bravo Office: resma A4 75g sai 31,50 cada
[03/12/2026 09:15] Bravo Office: cadeira ergonomica com braço regulavel 649,00
[03/12/2026 09:16] Bravo Office: toner compativel 58A 74,90
[03/12/2026 09:16] Bravo Office: cafe em grao 1kg 62,00
[03/12/2026 09:17] Bravo Office: frete gratis acima de 2 mil
[03/12/2026 09:17] Bravo Office: pagamento 30/60
[03/12/2026 09:18] Bravo Office: entrega em 10 dias
[03/12/2026 09:20] Marina: Qual o CNPJ de vcs pra eu cadastrar?
[03/12/2026 09:24] Bravo Office: 39.512.784/0001-27`;

const pdfNovaEra = `DISTRIBUIDORA NOVA ERA COMÉRCIO LTDA
CNPJ: 41.773.029/0001-93
Rua das Acácias, 120 - Centro - Niterói/RJ

PROPOSTA COMERCIAL Nº 2026-1187
Data: 03/12/2026
Cliente: Escritório Aurora Contabilidade
A/C: Marina

ITEM  DESCRIÇÃO                                  QTD   UN   VALOR UNIT.   TOTAL
01    Papel A4 75 g/m² branco (resma 500 fls)     40    RS   27,40         1.096,00
02    Cadeira ergonômica Presidente c/ braço       4    UN   1.190,00      4.760,00
      regulável (*)
03    Toner compatível CF258A                     10    UN   119,00        1.190,00
04    Café em grãos torrado 1 kg                  12    KG   58,90         706,80

(*) Disponível em estoque: 4 unidades. Prazo para as demais sob consulta.

SUBTOTAL: R$ 7.752,80
FRETE: R$ 120,00
TOTAL: R$ 7.872,80

Condições de pagamento: à vista com 3% de desconto ou 21 dias.
Prazo de entrega: 3 dias úteis.
Validade da proposta: 15 dias.`;

export const demoSources: readonly QuoteSource[] = [
  { id: "q-central", label: "E-mail de vendas@papelariacentral", channel: "email", receivedAt: "2026-12-02", text: emailCentral },
  { id: "q-bravo", label: "Conversa no WhatsApp com Bravo Office", channel: "whatsapp", receivedAt: "2026-12-03", text: whatsappBravo },
  { id: "q-novaera", label: "proposta-2026-1187.pdf", channel: "pdf", receivedAt: "2026-12-03", text: pdfNovaEra },
];
