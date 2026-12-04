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
npm run eval
npm run build
npm run test:e2e   # depois do build; na primeira vez: npx playwright install chromium
```

Os testes de unidade cobrem a validação de CNPJ, a busca dos trechos, a análise
inteira sobre os orçamentos da demonstração, o pipeline (execução completa,
etapas removidas, retomada, recusa, parada), a conferência dos números, o
estado da página montado a partir do fluxo de eventos e o limite de uso. Os
testes com Playwright rodam a demonstração num navegador, sobre o build de
produção, em 1440 px e num celular: execução completa aprovada com a mensagem
editada, recusa que exige motivo, parar, tirar uma etapa do plano e retomar,
nada de rolagem lateral e nenhuma violação no axe nos temas claro e escuro.

A rota da análise aceita seis execuções por minuto por endereço
(`BUYPILOT_RUNS_PER_MINUTE`). A contagem fica na memória, então num host
serverless ela segura rajadas por instância, não uma cota global; um deploy que
pague chamadas ao vivo deve guardá-la num armazenamento compartilhado.

## Avaliação (evals)

A leitura dos orçamentos é a etapa com mais chance de errar, e tudo o que vem
depois confia nela. Em [`evals/`](evals) há 83 orçamentos fictícios com a
leitura que um comprador cuidadoso faria de cada um: os três da demonstração e
80 gerados a partir de uma semente fixa, então o conjunto só muda quando o
gerador muda. Estão em [`evals/cases.json`](evals/cases.json) para leitura.

Os orçamentos gerados trazem as armadilhas dos reais: preço por caixa quando o
pedido conta unidades, pacote de 500 g quando o pedido conta quilos, mensagem de
WhatsApp sem quantidade, item que o fornecedor não tem, produto que ninguém
pediu, CNPJ inválido ou ausente, frete grátis acima de "2 mil", validade em
dias, orçamento vencido, prazo em dias sem dizer se são úteis.

A correção é feita por código, não por outro modelo:

| Medida | Como | Mínimo |
| --- | --- | --- |
| Acerto por campo | Preço, embalagem e quantidade de cada item pedido, itens corretamente ausentes, fornecedor, CNPJ, frete, pagamento, entrega, validade | ≥ 95% |
| Alucinação | Parcela de orçamentos com algum valor cujo trecho citado não está no orçamento, ou não contém o valor; a mesma conferência que o app mostra na tela | ≤ 2% |
| Cobertura de riscos | A análise real, rodada sobre a leitura, acha os riscos do gabarito: CNPJ inválido, item faltando, quantidade menor, atraso, validade vencida | ≥ 95% |
| Precisão de riscos | e não aponta nada que o gabarito não tem | ≥ 90% |

```sh
npm run eval                    # gabarito contra ele mesmo: confere o conjunto e a correção, sem custo
npm run eval -- --model live    # Claude Haiku 5.5, precisa de ANTHROPIC_API_KEY, é cobrado
```

O CI roda o primeiro a cada push, então um caso ou uma correção quebrada
reprova o build. A execução ao vivo é um workflow manual (tem custo); ela
reprova abaixo dos mínimos e grava a nota de cada caso, os tokens e a latência
em `evals/results/<versão do prompt>.json`. Os testes também conferem que a
correção pega os erros que deve pegar: preço da caixa lido como preço da
unidade, produto não pedido ligado a um item faltando, CNPJ inválido corrigido
em silêncio, trecho citado que não está no orçamento.

| Prompt | Modelo | Campos | Alucinação | Cobertura de riscos | Precisão de riscos | Latência p50 |
| --- | --- | --- | --- | --- | --- | --- |
| extract-v1 | Claude Haiku 5.5 | ainda não rodado | | | | |

## Tecnologias

Next.js 16 (App Router, route handler com streaming em NDJSON), React 19,
TypeScript estrito, Zod, o SDK TypeScript da Anthropic e o
[S-System](https://github.com/KaykeSiquara/s-system) na interface.

## O que falta

- Postgres com Drizzle, contas e envio dos próprios orçamentos (PDF e foto).
- A primeira execução ao vivo da avaliação, para preencher a tabela de
  resultados.

## Licença

MIT
