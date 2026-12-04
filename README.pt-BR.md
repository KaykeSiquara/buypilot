# S-BuyPilot

[English](README.md)

Um agente de compras para pequenas empresas. Os orçamentos chegam por e-mail,
por WhatsApp e em PDF. O agente lê cada um, monta o comparativo com unidades e
frete normalizados, aponta o que o comprador precisa conferir (CNPJ inválido,
preço muito longe dos outros, fornecedor que não cobre a quantidade) e rascunha
a mensagem ao fornecedor. Nada é enviado sem a aprovação de uma pessoa.

A demonstração usa dados fictícios e respostas gravadas do modelo: funciona sem
chave de API e não gasta nada: **[s-buypilot.vercel.app/demo](https://s-buypilot.vercel.app/demo)**

## Quem faz o quê

O modelo lê e escreve. O código faz tudo o que fica no meio.

| Etapa | Quem faz |
| --- | --- |
| Ler cada orçamento e devolver um registro tipado | Claude Haiku 5.5, saída estruturada validada com Zod |
| Achar cada trecho citado no texto original | código |
| Validar os dígitos do CNPJ | código |
| Converter unidades, somar frete, aplicar frete grátis | código |
| Apontar riscos: preço contra a mediana, quantidade menor, atraso, validade | código |
| Dividir a compra entre fornecedores sem pendência grave | código |
| Recomendar uma compra a partir desses fatos | Claude Sonnet 5.5, em streaming |
| Conferir cada valor em reais da recomendação contra o cálculo | código |
| Rascunhar a mensagem ao fornecedor | Claude Sonnet 5.5 |
| Enviar | uma pessoa, depois de aprovar |

Isso tem duas consequências na interface:

- **Todo número leva à sua origem.** Para cada valor, a leitura devolve as
  palavras exatas de onde ele saiu. O código procura essas palavras no
  orçamento; um valor cujas palavras não estão lá, ou não contêm o número, é
  marcado e fica fora da compra dividida. Na tabela, cada valor tem uma citação
  numerada para o trecho, e os trechos aparecem marcados no orçamento original.
- **O modelo nunca faz conta.** Ele recebe os fatos já calculados, em texto, e
  só pode citar esses. Depois que ele escreve, o código confere cada valor em
  `R$` e cada porcentagem. Na demonstração os nove conferem; um valor que o
  modelo calculasse por conta própria apareceria como não comprovado.

## Supervisão do agente

- O plano fica visível, com o estado e o resultado de cada etapa.
- Cada chamada de ferramenta aparece com entrada e saída.
- Dá para parar a qualquer momento, tirar etapas opcionais do plano e retomar:
  os orçamentos já lidos são reaproveitados.
- A mensagem ao fornecedor precisa de aprovação. A pessoa pode editar antes; o
  cartão de aprovação mostra então o texto do agente ao lado do dela. Recusar
  exige um motivo.
- Um histórico registra quem decidiu o quê: o agente ou a pessoa.

## Rodar

```sh
npm install
npm run dev
```

Abra http://localhost:3000/demo.

O modo ao vivo chama o Claude com a chave digitada na página. Ela vai num
cabeçalho do pedido e não é guardada. Para um deploy usar a própria chave,
defina `ANTHROPIC_API_KEY` e `BUYPILOT_SERVER_KEY=on` (veja `.env.example`).

## Verificações

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Os testes cobrem a validação de CNPJ, a busca dos trechos, a análise inteira
sobre os orçamentos da demonstração, o pipeline (execução completa, etapas
removidas, retomada, recusa, parada), a conferência dos números e o estado da
página montado a partir do fluxo de eventos. A página da demonstração não tem
violações no axe, nos temas claro e escuro, em 375 e 1440 px.

## Tecnologias

Next.js 16 (App Router, route handler com streaming em NDJSON), React 19,
TypeScript estrito, Zod, o SDK TypeScript da Anthropic e o
[S-System](https://github.com/KaykeSiquara/s-system) na interface.

## O que falta

- Postgres com Drizzle, contas e envio dos próprios orçamentos (PDF e foto).
- Um conjunto de avaliação com 60 a 100 orçamentos fictícios e gabarito,
  rodando no CI.
- Testes de ponta a ponta com Playwright e limite de uso na demonstração
  pública.

## Licença

MIT
