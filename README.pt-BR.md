# BuyPilot

[English](README.md)

Um agente de compras para pequenas empresas. Os orçamentos chegam por e-mail,
por WhatsApp e em PDF. O agente lê cada um, monta o comparativo com unidades e
frete normalizados, aponta o que o comprador precisa conferir (CNPJ inválido,
preço muito longe dos outros, fornecedor que não cobre a quantidade) e rascunha
a mensagem ao fornecedor. Nada é enviado sem a aprovação de uma pessoa.

Dá para testar em **[buypilot-app.vercel.app/demo](https://buypilot-app.vercel.app/demo)**,
com orçamentos fictícios, de dois jeitos:

- **Demonstração:** respostas prontas, escritas para estes orçamentos, tocadas
  no ritmo de uma execução de verdade. Instantânea e sempre igual.
- **Neste computador:** um modelo pequeno (Qwen3.5 0.8B, uns 550 MB, baixados
  uma vez) faz a análise inteira dentro do navegador, com WebGPU ou, onde não
  houver, WebAssembly. Sem conta, sem chave, e os orçamentos não saem da
  página.

## Quem faz o quê

O modelo lê e escreve. O código faz tudo o que fica no meio.

| Etapa | Quem faz |
| --- | --- |
| Separar as linhas de cada orçamento que parecem produtos e ligar cada uma a um item do pedido pelas palavras em comum | código |
| Resolver as linhas que o código não resolve (nenhuma palavra em comum, empate, dois preços); ler as condições: fornecedor, frete, pagamento, entrega, validade | Qwen3.5 0.8B, uma resposta curta em JSON por pergunta |
| Transformar em registro tipado: achar o CNPJ, a linha de onde saiu cada valor, o tamanho da embalagem, a quantidade, a data de validade | código |
| Achar cada trecho citado no texto original | código |
| Validar os dígitos do CNPJ | código |
| Converter unidades, somar frete, aplicar frete grátis | código |
| Apontar riscos: preço contra a mediana, quantidade menor, atraso, validade | código |
| Dividir a compra entre fornecedores sem pendência grave | código |
| Recomendar uma compra a partir desses fatos | Qwen3.5 0.8B, em streaming |
| Conferir cada valor em reais da recomendação contra o cálculo | código |
| Rascunhar a mensagem ao fornecedor | Qwen3.5 0.8B; o código escreve a partir das pendências se o rascunho pular uma ou se repetir |
| Enviar | uma pessoa, depois de aprovar |

Um modelo de 0.8B lê bem o bastante para tirar um preço de uma linha, e pouco
mais que isso: sozinho, ele copia o preço no tamanho da embalagem, escreve 0
onde o orçamento não diz nada e inventa quantidades. Quando pedimos o orçamento
inteiro num único JSON, ele deixou listas abertas e estourou o limite de tokens
em 38 de 83 orçamentos. Por isso o código faz o que consegue conferir, e o
modelo responde perguntas pequenas sobre o resto, uma de cada vez. Cada
resposta é conferida contra o texto: um preço só vale se estiver na linha. O tamanho da embalagem só
vale se a linha do item disser "caixa com 10" ou "cx c/ 24"; a quantidade, se a
linha a escrever como quantidade ("4 cx", "x13", a coluna de uma tabela); a
validade, se o orçamento tiver uma linha sobre validade. O que o modelo
escreveu sem apoio no orçamento é descartado ou marcado, nunca mostrado como
fato.

Isso tem duas consequências na interface:

- **Todo número leva à sua origem.** Cada valor leva as palavras exatas de
  onde saiu. O código procura essas palavras no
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

Para rodar o modelo no navegador, escolha "Modelo neste computador" em "Como
rodar"; na
primeira vez ele baixa uns 550 MB do Hugging Face, e o navegador guarda.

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

A rota da demonstração aceita seis execuções por minuto por endereço
(`BUYPILOT_RUNS_PER_MINUTE`). A contagem fica na memória, então num host
serverless ela segura rajadas por instância, não uma cota global. Execuções com
o modelo local nem chegam ao servidor.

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
npm run eval                    # gabarito contra ele mesmo: confere o conjunto e a correção
npm run eval -- --model local   # o modelo da página, aqui na CPU (baixa uma vez)
```

O CI roda o primeiro a cada push, então um caso ou uma correção quebrada
reprova o build. Um segundo workflow roda o modelo local nos 83 orçamentos, na
CPU do runner, quando o agente, o domínio ou as avaliações mudam, e grava a
nota e a latência de cada caso em `evals/results/<versão do prompt>.json`. Ele
compara com os mínimos sem reprovar o build: não se espera que um modelo de
0.8B chegue lá, e o que interessa são os números. Os testes também conferem
que a correção pega os erros que deve pegar: preço da caixa lido como preço da
unidade, produto não pedido ligado a um item faltando, CNPJ inválido corrigido
em silêncio, trecho citado que não está no orçamento. E o gabarito, passado
pelo mesmo código que lê as respostas do modelo, como se um modelo perfeito o
tivesse escrito, tira nota máxima: o que o modelo real perder é dele.

| Prompt | Modelo | Campos | Alucinação | Cobertura de riscos | Precisão de riscos | Latência p50 |
| --- | --- | --- | --- | --- | --- | --- |
| local-v2 | Qwen3.5 0.8B (q4, CPU, 4 threads) | 61,5% | 4,8% | 40,8% | 77,8% | 49,9 s |
| local-v3 | Qwen3.5 0.8B (q4, CPU, 4 threads) | 97,5% | 7,2% | 99,0% | 97,1% | 11,8 s |

A local-v2 pedia o orçamento inteiro num único JSON; 38 dos 83 voltaram
ilegíveis e contam como zero. A local-v3 só pergunta ao modelo o que o código não resolve. Todos os itens,
preços, embalagens e quantidades agora saem certos; o que o modelo ainda erra
está nas condições (nome do fornecedor, frete, prazo de pagamento, entrega). A
alucinação continua acima do limite de 2%: em 6 de 83 orçamentos o modelo deu
uma condição sem apoio no texto. A conferência pega cada uma, e a página a
mostra como não confirmada, não como fato.

## Tecnologias

Next.js 16 (App Router, route handler com streaming em NDJSON), React 19,
TypeScript estrito, Zod, Transformers.js rodando o Qwen3.5 0.8B num web worker e o
[S-System](https://github.com/KaykeSiquara/s-system) na interface.

## O que falta

- Postgres com Drizzle, contas e envio dos próprios orçamentos (PDF e foto).
- Tempo e memória em celulares e notebooks de verdade; até agora o modelo rodou
  numa CPU de desktop e no Chromium headless. Ali, sem WebGPU e com a CPU em
  prioridade baixa, a demonstração inteira (três orçamentos, recomendação e
  mensagem) levou 21 minutos.

## Licença

MIT
