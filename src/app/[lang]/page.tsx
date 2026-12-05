import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { demoExtractions } from "@/demo/extractions";
import { analyse, brl } from "@/domain/analysis";
import { agentText } from "@/i18n/agent-en";
import { hasLocale, pick } from "@/i18n/locales";
import { SiteHeader } from "@/ui/SiteHeader";
import styles from "./home.module.css";

// The hero shows the demo's real result, worked out by the same code the
// demo runs, so the picture can never drift from the product.
const result = analyse(demoRequest, demoSources, new Map(Object.entries(demoExtractions)), DEMO_TODAY);

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = pick(lang);
  const tr = agentText(lang);
  const demo = `/${lang}/demo`;

  const steps = [
    {
      tool: "extract_quote",
      title: t("Lê cada orçamento como chegou", "Reads each quote as it arrived"),
      text: t(
        "E-mail, conversa de WhatsApp ou PDF. Ninguém digita nada de novo em planilha.",
        "Email, a WhatsApp chat or a PDF. Nobody types anything into a spreadsheet again.",
      ),
    },
    {
      tool: "check_evidence",
      title: t("Confere cada valor no texto original", "Checks every value against the original"),
      text: t(
        "Todo preço, frete e prazo leva ao trecho de onde saiu. O que não aparece no texto fica marcado como não confirmado.",
        "Every price, freight charge and date links to the passage it came from. Anything the text doesn't show is marked unconfirmed.",
      ),
    },
    {
      tool: "compute_totals",
      title: t("Compara na mesma unidade", "Compares in the same units"),
      text: t(
        "Caixa contra resma, frete grátis acima de um valor, dias úteis contra corridos: tudo convertido antes da conta.",
        "Boxes against reams, free freight above a threshold, working against calendar days: all converted before the sums.",
      ),
    },
    {
      tool: "flag_risks",
      title: t("Aponta o que conferir", "Flags what to check"),
      text: t(
        "CNPJ que não passa nos dígitos, item faltando, preço fora da mediana, orçamento vencido.",
        "A CNPJ that fails its check digits, a missing item, a price far from the median, an expired quote.",
      ),
    },
    {
      tool: "trace_numbers",
      title: t("Confere a recomendação", "Checks the recommendation"),
      text: t(
        "Cada valor que o modelo cita é comparado com o cálculo. O que não bate aparece em destaque, antes de você usar.",
        "Every figure the model quotes is matched against the calculation. Anything that doesn't match is highlighted before you use it.",
      ),
    },
  ];

  const parts = result.split.parts;
  const serious = result.risks.find((r) => r.severity === "danger");
  const supplierOf = (quoteId: string) => result.analyses.find((a) => a.quoteId === quoteId)?.supplierName ?? "";
  const itemName = (id: string) => tr(demoRequest.items.find((i) => i.id === id)?.description ?? id);
  const pct = (v: number) => `${v.toLocaleString(lang === "pt" ? "pt-BR" : "en")}%`;

  // From the eval table in the README (local-v3, 83 quotes).
  const proofRows = [
    { pt: "Campos lidos certo", en: "Fields read correctly", value: 97.5 },
    { pt: "Riscos encontrados", en: "Risks found", value: 99 },
    { pt: "Riscos apontados que eram riscos", en: "Flagged risks that were real", value: 97.1 },
  ];

  // What the demo's decision history shows after a run where the person steps in.
  const history: { who: "agent" | "person"; pt: string; en: string }[] = [
    { who: "agent", pt: "Leu 3 orçamentos: e-mail, WhatsApp e PDF", en: "Read 3 quotes: email, WhatsApp and PDF" },
    { who: "agent", pt: "Marcou o CNPJ da Bravo Office como inválido", en: "Flagged Bravo Office's CNPJ as invalid" },
    { who: "person", pt: "Parou a análise e tirou uma etapa do plano", en: "Stopped the run and dropped a step from the plan" },
    { who: "agent", pt: `Dividiu a compra entre ${parts.length} fornecedores`, en: `Split the purchase between ${parts.length} suppliers` },
    { who: "person", pt: "Aprovou o envio da mensagem", en: "Approved sending the message" },
  ];

  return (
    <>
      <SiteHeader locale={lang}>
        <a href="#como-funciona">{t("Como funciona", "How it works")}</a>
        <a href="#teste">{t("Teste", "Testing")}</a>
        <Link href={demo}>{t("Demonstração", "Demo")}</Link>
      </SiteHeader>

      <main>
        <section className={styles.hero} aria-labelledby="hero-heading">
          <div className={`${styles.wrap} wrap`}>
            <div className={styles.heroCopy}>
              <h1 id="hero-heading" className={styles.headline}>
                {t("Agente de compras para pequenas empresas", "A purchasing agent for small businesses")}
              </h1>
              <p className={styles.lead}>
                {t(
                  "Mande os orçamentos como chegaram, por e-mail, WhatsApp ou PDF. Ele compara preço, frete e prazo na mesma unidade, aponta o que conferir e rascunha a resposta ao fornecedor. Nada sai sem a sua aprovação.",
                  "Hand it the quotes as they arrived, by email, WhatsApp or PDF. It compares price, freight and delivery in the same units, flags what to check and drafts the reply to the supplier. Nothing goes out without your approval.",
                )}
              </p>
              <div className={styles.ctaRow}>
                <Link href={demo} className={styles.cta}>
                  {t("Ver a demonstração", "See the demo")}
                </Link>
                <span className={styles.ctaNote}>{t("Dados fictícios, uns 10 segundos.", "Made-up data, about 10 seconds.")}</span>
              </div>
              <p className={styles.fact}>
                {t(
                  "Testado em 83 orçamentos com gabarito: 97,5% dos campos lidos certo.",
                  "Tested on 83 quotes with an answer key: 97.5% of fields read correctly.",
                )}
              </p>
            </div>

            <div
              className={styles.frame}
              role="img"
              aria-label={t(
                `Resultado da demonstração: dividir a compra entre ${parts.length} fornecedores, ${brl(result.split.total)} com frete, e um CNPJ inválido para conferir.`,
                `The demo's result: split the purchase between ${parts.length} suppliers, ${brl(result.split.total)} with freight, and one invalid CNPJ to check.`,
              )}
            >
              <div className={styles.frameBar}>
                <span>{tr(demoRequest.title)}</span>
                <span className={styles.frameMeta}>{t("3 orçamentos", "3 quotes")}</span>
              </div>
              <div className={styles.frameBody}>
                <p className={styles.frameLabel}>{t(`Dividir a compra entre ${parts.length} fornecedores`, `Split the purchase between ${parts.length} suppliers`)}</p>
                <p className={styles.frameTotal}>{brl(result.split.total)}</p>
                <ul className={styles.frameParts}>
                  {parts.map((p) => (
                    <li key={p.quoteId}>
                      <span className={styles.framePart}>{p.supplierName}</span>
                      <span className={styles.frameItems}>{p.itemIds.map(itemName).join(", ")}</span>
                      <span className={styles.frameMoney}>{brl(p.itemsTotal + p.freight)}</span>
                    </li>
                  ))}
                </ul>
                {serious && (
                  <div className={styles.frameRisk}>
                    <span className={styles.frameBadge}>{t("Grave", "Serious")}</span>
                    <span>
                      <strong>{supplierOf(serious.quoteId)}</strong> {tr(serious.title)}
                    </span>
                  </div>
                )}
                <div className={styles.frameApprove}>
                  <span>{t("Mensagem para Bravo Office", "Message to Bravo Office")}</span>
                  <span className={styles.frameButton}>{t("Aprovar envio", "Approve sending")}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="como-funciona" className={styles.section} aria-labelledby="how-heading">
          <div className={`${styles.wrap} wrap`}>
            <div className={styles.sectionHead}>
              <h2 id="how-heading" className={styles.sectionTitle}>
                {t("Como o agente monta a comparação", "How the agent builds the comparison")}
              </h2>
              <p className={styles.sectionLead}>
                {t(
                  "Cada passo é uma ferramenta que o agente chama, e cada chamada aparece na tela com o que entrou e o que saiu.",
                  "Each step is a tool the agent calls, and every call shows on screen with what went in and what came out.",
                )}
              </p>
            </div>
            <ol className={styles.steps}>
              {steps.map((s) => (
                <li key={s.tool}>
                  <code className={styles.tool}>{s.tool}</code>
                  <h3 className={styles.stepTitle}>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="teste" className={styles.section} aria-labelledby="proof-heading">
          <div className={`${styles.wrap} ${styles.proofWrap} wrap`}>
            <div className={styles.sectionHead}>
              <h2 id="proof-heading" className={styles.sectionTitle}>
                {t("Testado com gabarito", "Tested against an answer key")}
              </h2>
              <p className={styles.sectionLead}>
                {t(
                  "83 orçamentos fictícios, escritos do jeito que chegam de verdade, cada um com a resposta certa ao lado. O modelo é pequeno (Qwen3.5 0.8B) e roda no próprio computador.",
                  "83 made-up quotes, written the way real ones arrive, each with the right answer beside it. The model is small (Qwen3.5 0.8B) and runs on the computer itself.",
                )}
              </p>
            </div>
            <table className={styles.proof}>
              <caption className={styles.srOnly}>{t("Resultado do teste", "Test results")}</caption>
              <tbody>
                {proofRows.map((row) => (
                  <tr key={row.en}>
                    <th scope="row">{t(row.pt, row.en)}</th>
                    <td>
                      <span className={styles.proofValue}>{pct(row.value)}</span>
                      <span className={styles.proofBar} style={{ "--v": `${row.value}%` } as CSSProperties} aria-hidden="true" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={styles.band} aria-labelledby="trust-heading">
          <div className={`${styles.wrap} ${styles.bandWrap} wrap`}>
            <div className={styles.bandCopy}>
              <h2 id="trust-heading" className={styles.bandTitle}>
                {t("Você decide. O agente prepara.", "You decide. The agent prepares.")}
              </h2>
              <p className={styles.bandText}>
                {t(
                  "O plano fica à vista, dá para parar no meio, tirar uma etapa e retomar. Os números do resultado vêm do cálculo, não do texto do modelo.",
                  "The plan stays in view; you can stop halfway, drop a step and carry on. The result's figures come from the calculation, not from the model's text.",
                )}
              </p>
              <Link href={demo} className={styles.bandCta}>
                {t("Abrir a demonstração", "Open the demo")}
              </Link>
            </div>
            <ol className={styles.history} aria-label={t("Exemplo do histórico de decisões", "Example of the decision history")}>
              {history.map((h) => (
                <li key={h.en}>
                  <span className={h.who === "agent" ? styles.whoAgent : styles.whoPerson}>{h.who === "agent" ? t("Agente", "Agent") : t("Você", "You")}</span>
                  <span>{t(h.pt, h.en)}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className={`${styles.footer} closing`}>
        <div className={`${styles.wrap} wrap`}>
          <span>S-BuyPilot</span>
          <span>{t("Dados fictícios. Nada é enviado de verdade.", "Made-up data. Nothing is really sent.")}</span>
          <a href="https://github.com/KaykeSiquara/s-buypilot">{t("Código no GitHub", "Code on GitHub")}</a>
        </div>
      </footer>
    </>
  );
}
