// The QuoteModel backed by the Claude API. Haiku reads the quotes (many,
// short, structured); Sonnet writes the recommendation and the message,
// where the reasoning is. Neither does arithmetic: that happened in code.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { QuoteExtractionSchema } from "@/domain/types";
import { RefusedError, type QuoteModel } from "./model";

export const EXTRACT_MODEL = "claude-haiku-5-5";
export const REASON_MODEL = "claude-sonnet-5-5";
/** Retries a declined Sonnet request on the fallback model inside the same call. */
const FALLBACK = (): { betas: Anthropic.Beta.AnthropicBeta[]; fallbacks: "default" } => ({
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
});

const EXTRACT_SYSTEM = `Você extrai dados de orçamentos de fornecedores para o setor de compras de uma pequena empresa brasileira.

Regras:
- Copie cada trecho de evidência exatamente como está no orçamento, caractere por caractere. Ele será procurado no texto original; um trecho que não estiver lá invalida o valor.
- Não arredonde nem calcule totais. Registre o preço unitário que o fornecedor escreveu.
- Ligue cada linha a um item do pedido pelo id. Se a linha não corresponder a nenhum, use null.
- Se o fornecedor vende em embalagem (caixa com 10 resmas), informe quantas unidades do pedido cabem em uma embalagem.
- Se algo não estiver escrito no orçamento, use null e evidência vazia. Não suponha.
- Liste em "uncertainties" o que um comprador deveria confirmar antes de fechar.`;

const RECOMMEND_SYSTEM = `Você ajuda o comprador de uma pequena empresa a decidir entre orçamentos.

Você recebe os fatos já calculados: totais, preços por unidade, riscos e uma opção de compra dividida. Regras:
- Use apenas os valores que estão nos fatos. Não faça contas: se precisar de uma diferença ou de um total, ele está nos fatos; se não estiver, não cite número.
- Comece pela recomendação, em uma ou duas frases. Depois explique o porquê e o que conferir.
- Riscos graves (CNPJ inválido, valor sem comprovação, orçamento vencido) pesam mais que preço.
- Escreva em português do Brasil, em texto corrido, sem títulos nem listas, em no máximo quatro parágrafos curtos.`;

const DRAFT_SYSTEM = `Você escreve, em nome do comprador, a mensagem para um fornecedor esclarecer pendências de um orçamento antes do pedido.

Regras:
- Tom cordial e direto, em português do Brasil, no formato do canal (WhatsApp: curto e informal; e-mail: com saudação e despedida).
- Uma pergunta numerada por pendência. Não prometa fechar o pedido.
- Não invente dados que não estão nos fatos.
- Responda só com o texto da mensagem.`;

/** Bump when EXTRACT_SYSTEM or the extraction schema changes, so eval results stay comparable. */
export const EXTRACT_PROMPT_VERSION = "extract-v1";

export interface ClaudeModelOptions {
  /** Retries on 429, 529 and network errors, with backoff. */
  readonly maxRetries?: number;
  /** Called with the usage of every extraction, for the evals. */
  readonly onUsage?: (usage: Anthropic.Usage) => void;
}

export function claudeModel(apiKey: string, options: ClaudeModelOptions = {}): QuoteModel {
  const client = new Anthropic({ apiKey, maxRetries: options.maxRetries ?? 2 });

  return {
    mode: "live",

    async extract(request, source, signal) {
      const items = request.items.map((i) => `- ${i.id}: ${i.description} (${i.quantity} ${i.unit})`).join("\n");
      const response = await call(() =>
        client.messages.parse(
          {
            model: EXTRACT_MODEL,
            max_tokens: 8000,
            system: [{ type: "text", text: EXTRACT_SYSTEM, cache_control: { type: "ephemeral" } }],
            messages: [
              {
                role: "user",
                content: `Itens do pedido:\n${items}\n\nOrçamento recebido em ${source.receivedAt} por ${source.channel}:\n<orcamento>\n${source.text}\n</orcamento>`,
              },
            ],
            output_config: { format: zodOutputFormat(QuoteExtractionSchema), effort: "medium" },
          },
          { signal },
        ),
      );
      options.onUsage?.(response.usage);
      if (response.stop_reason === "refusal") throw new RefusedError(`O modelo se recusou a ler ${source.label}.`);
      if (!response.parsed_output) throw new Error(`A leitura de ${source.label} não veio no formato esperado.`);
      return response.parsed_output;
    },

    async *recommend(_request, brief, signal) {
      const stream = client.beta.messages.stream(
        {
          model: REASON_MODEL,
          max_tokens: 8000,
          ...FALLBACK(),
          system: [{ type: "text", text: RECOMMEND_SYSTEM, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: `Fatos:\n<fatos>\n${brief}\n</fatos>\n\nQual compra você recomenda?` }],
          output_config: { effort: "medium" },
        },
        { signal },
      );
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
        }
        const message = await stream.finalMessage();
        if (message.stop_reason === "refusal") throw new RefusedError("O modelo se recusou a recomendar uma compra.");
      } catch (error) {
        throw friendly(error);
      }
    },

    async draftReply(input, signal) {
      const message = await call(() =>
        client.beta.messages.create(
          {
            model: REASON_MODEL,
            max_tokens: 4000,
            ...FALLBACK(),
            system: [{ type: "text", text: DRAFT_SYSTEM, cache_control: { type: "ephemeral" } }],
            messages: [
              {
                role: "user",
                content: `Comprador: ${input.request.requester}, de ${input.request.company}.
Fornecedor: ${input.supplierName}, canal: ${input.channel}.
Pendências:
${input.points.map((p) => `- ${p}`).join("\n")}

Fatos:
<fatos>
${input.brief}
</fatos>`,
              },
            ],
            output_config: { effort: "low" },
          },
          { signal },
        ),
      );
      if (message.stop_reason === "refusal") throw new RefusedError("O modelo se recusou a escrever a mensagem.");
      const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
      if (!text) throw new Error("O modelo não devolveu a mensagem.");
      return text;
    },
  };
}

async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw friendly(error);
  }
}

/** API errors in words the person can act on, without echoing request details. */
function friendly(error: unknown): unknown {
  if (error instanceof RefusedError || !(error instanceof Anthropic.APIError)) return error;
  if (error instanceof Anthropic.APIUserAbortError) return error;
  switch (error.status) {
    case 401:
      return new Error("A chave da API não foi aceita.");
    case 429:
      return new Error("Limite de uso da API atingido. Tente de novo em alguns instantes.");
    case 529:
      return new Error("A API está sobrecarregada. Tente de novo em alguns instantes.");
    default:
      return new Error(`A chamada ao modelo falhou${error.status ? ` (status ${error.status})` : ""}.`);
  }
}
