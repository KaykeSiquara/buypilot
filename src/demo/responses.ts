// The recommendation and message for the demo purchase, written out. A test
// checks that every money value here comes from the calculation.

export const demoRecommendation = `A Bravo Office tem o menor total, R$ 6.647,00 com frete grátis, mas o CNPJ que ela mandou não passa na verificação dos dígitos. A conversa também não diz a validade do orçamento, se a entrega em 10 dias é em dias úteis nem se os preços valem para as quantidades pedidas. Eu não fecharia com ela antes de esclarecer esses pontos.

Entre os fornecedores sem pendência grave, o melhor é dividir a compra: papel e café com a Distribuidora Nova Era (R$ 1.802,80 mais R$ 120,00 de frete) e cadeiras e toner com a Papelaria Central (R$ 5.033,00 mais R$ 45,00 de frete). O total fica em R$ 7.000,80, ou R$ 353,80 a mais que a Bravo.

Comprar tudo da Nova Era não resolve: ela só tem 4 das 6 cadeiras, a R$ 1.190,00 cada, 73% acima da mediana. A Papelaria Central não trabalha com café.

Sugiro escrever para a Bravo pedindo o CNPJ correto e os pontos em aberto. Se ela confirmar tudo até 18/12/2026, vale a pena fechar com ela; se não, siga com a compra dividida.`;

export const demoDraft = `Oi, tudo bem? Aqui é a Marina, do Escritório Aurora Contabilidade. Antes de fechar o pedido, preciso confirmar alguns pontos:

1. O CNPJ que vocês mandaram, 39.512.784/0001-27, não passou na nossa verificação. Podem conferir e enviar de novo?
2. Os preços valem para 40 resmas de papel, 6 cadeiras, 10 toners e 12 kg de café?
3. A entrega em 10 dias é em dias úteis ou corridos? Precisamos de tudo até 18/12.
4. Até quando vale o orçamento?

Fico no aguardo.`;

export const demoRecommendationEn = `Bravo Office has the lowest total, R$ 6.647,00 with free freight, but the CNPJ it sent fails the check-digit test. The chat also doesn't say how long the quote is valid, whether the 10-day delivery means working days, or whether the prices hold for the quantities ordered. I wouldn't close with them before clearing up those points.

Among the suppliers with no serious issue, the best option is to split the purchase: paper and coffee from Distribuidora Nova Era (R$ 1.802,80 plus R$ 120,00 freight) and chairs and toner from Papelaria Central (R$ 5.033,00 plus R$ 45,00 freight). The total comes to R$ 7.000,80, which is R$ 353,80 more than Bravo.

Buying everything from Nova Era doesn't work: it has only 4 of the 6 chairs, at R$ 1.190,00 each, 73% above the median. Papelaria Central doesn't sell coffee.

I suggest writing to Bravo to ask for the correct CNPJ and the open points. If they confirm everything by 18 December 2026, it's worth closing with them; if not, go with the split purchase.`;

export const demoDraftEn = `Hi, hope you're well. This is Marina from Escritório Aurora Contabilidade. Before we place the order, I need to confirm a few points:

1. The CNPJ you sent, 39.512.784/0001-27, didn't pass our check. Could you check it and send it again?
2. Do the prices hold for 40 reams of paper, 6 chairs, 10 toners and 12 kg of coffee?
3. Is the 10-day delivery in working days or calendar days? We need everything by 18 December.
4. How long is the quote valid?

Looking forward to hearing from you.`;

/** The prepared answers in the language of the page. */
export const demoAnswers = {
  pt: { recommendation: demoRecommendation, draft: demoDraft },
  en: { recommendation: demoRecommendationEn, draft: demoDraftEn },
} as const;
