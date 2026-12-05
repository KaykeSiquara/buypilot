import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { demoExtractions } from "@/demo/extractions";
import { analyse, brl } from "@/domain/analysis";
import { agentText } from "@/i18n/agent-en";
import { hasLocale, pick } from "@/i18n/locales";
import { LandingMotion } from "@/ui/LandingMotion";
import { SiteHeader } from "@/ui/SiteHeader";
import styles from "./home.module.css";

// The pictures show the demo's real result, worked out by the same code the
// demo runs, so the page can never drift from the product.
const result = analyse(demoRequest, demoSources, new Map(Object.entries(demoExtractions)), DEMO_TODAY);

const SHORT: Record<string, string> = { "q-central": "Central", "q-bravo": "Bravo", "q-novaera": "Nova Era" };
const CHANNEL = { email: ["E-mail", "Email"], whatsapp: ["WhatsApp", "WhatsApp"], pdf: ["PDF", "PDF"] } as const;
const ITEM: Record<string, [string, string]> = { r1: ["Papel A4", "A4 paper"], r2: ["Cadeira", "Chair"], r3: ["Toner", "Toner"], r4: ["Café", "Coffee"] };

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = pick(lang);
  const tr = agentText(lang);
  const demo = `/${lang}/demo`;
  const github = "https://github.com/KaykeSiquara/buypilot";

  const parts = result.split.parts;
  const serious = result.risks.find((r) => r.severity === "danger");
  const warnings = result.risks.filter((r) => r.severity === "warning").length;
  const supplierOf = (quoteId: string) => result.analyses.find((a) => a.quoteId === quoteId)?.supplierName ?? "";
  const itemName = (id: string) => tr(demoRequest.items.find((i) => i.id === id)?.description ?? id);
  const pct = (v: number) => v.toLocaleString(lang === "pt" ? "pt-BR" : "en");

  // Step 2's table: the price per unit each supplier asks, cheapest marked.
  const table = demoRequest.items.map((item) => {
    const prices = result.analyses.map((a) => a.offers[item.id]?.basePrice ?? null);
    const known = prices.filter((p): p is number => p !== null);
    return { item, prices, best: known.length ? Math.min(...known) : null };
  });

  const steps = [
    {
      title: t("Cole os orçamentos como chegaram", "Paste the quotes as they arrived"),
      text: t(
        "E-mail, conversa de WhatsApp ou PDF. Ninguém digita nada em planilha.",
        "Email, a WhatsApp chat or a PDF. Nobody types anything into a spreadsheet.",
      ),
      panel: (
        <ul className={styles.sources}>
          {demoSources.map((s) => (
            <li key={s.id} className={styles.source}>
              <span className={styles.sourceHead}>
                <span className={styles.channel}>{t(CHANNEL[s.channel][0], CHANNEL[s.channel][1])}</span>
                <span className={styles.sourceName}>{supplierOf(s.id)}</span>
              </span>
              {s.text
                .split("\n")
                .filter((l) => /\d+,\d{2}/.test(l))
                .slice(0, 2)
                .map((l) => (
                  <code key={l} className={styles.sourceLine}>
                    {l.replace(/^\[[^\]]+\]\s*/, "")}
                  </code>
                ))}
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: t("Veja onde cada item sai mais barato", "See where each item costs least"),
      text: t(
        "Ele põe tudo na mesma unidade, soma o frete e monta a compra mais barata, mesmo dividida entre fornecedores.",
        "It puts everything in the same units, adds the freight and builds the cheapest order, even split between suppliers.",
      ),
      panel: (
        <div className={styles.panelCard}>
          <table className={styles.compare}>
            <thead>
              <tr>
                <th>{t("Preço por unidade", "Price per unit")}</th>
                {result.analyses.map((a) => (
                  <th key={a.quoteId}>{SHORT[a.quoteId] ?? a.supplierName}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.map(({ item, prices, best }) => (
                <tr key={item.id}>
                  <th>{t(ITEM[item.id]?.[0] ?? item.description, ITEM[item.id]?.[1] ?? item.description)}</th>
                  {prices.map((p, i) => (
                    <td key={result.analyses[i]?.quoteId ?? i} className={p !== null && p === best ? styles.best : undefined}>
                      {p === null ? "—" : brl(p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.compareTotal}>
            <span>{t(`Dividir entre ${parts.length} fornecedores, com frete`, `Split between ${parts.length} suppliers, with freight`)}</span>
            <strong>{brl(result.split.total)}</strong>
          </p>
        </div>
      ),
    },
    {
      title: t("Confira os riscos e aprove", "Check the risks and approve"),
      text: t(
        "CNPJ inválido, item faltando ou preço fora da média aparecem em destaque. A mensagem ao fornecedor só sai com a sua aprovação.",
        "An invalid CNPJ, a missing item or an unusual price is highlighted. The message to the supplier only goes out once you approve it.",
      ),
      panel: (
        <div className={`${styles.panelCard} ${styles.check}`}>
          {serious && (
            <div className={styles.frameRisk}>
              <span className={styles.frameBadge}>{t("Grave", "Serious")}</span>
              <span>
                <strong>{supplierOf(serious.quoteId)}</strong> {tr(serious.title)}
              </span>
            </div>
          )}
          <p className={styles.checkNote}>{t(`Mais ${warnings} pontos de atenção para olhar`, `${warnings} more points to look at`)}</p>
          <div className={styles.message}>
            <span className={styles.messageHead}>{t("Mensagem para Bravo Office", "Message to Bravo Office")}</span>
            <span className={styles.messageLine} />
            <span className={styles.messageLine} />
            <span className={`${styles.messageLine} ${styles.messageShort}`} />
            <span className={styles.messageActions}>
              <span className={styles.ghostButton}>{t("Editar", "Edit")}</span>
              <span className={styles.frameButton}>{t("Aprovar envio", "Approve sending")}</span>
            </span>
          </div>
        </div>
      ),
    },
  ];

  // From the eval table in the README (local-v3, 83 quotes).
  const proofRows = [
    { pt: "Campos lidos certo", en: "Fields read correctly", value: 97.5, digits: 1 },
    { pt: "Riscos encontrados", en: "Risks found", value: 99, digits: 0 },
    { pt: "Riscos apontados que eram riscos", en: "Flagged risks that were real", value: 97.1, digits: 1 },
  ];

  return (
    <>
      <SiteHeader locale={lang}>
        <a href="#como-funciona">{t("Como funciona", "How it works")}</a>
        <a href="#teste">{t("Teste", "Testing")}</a>
        <Link href={demo}>{t("Demonstração", "Demo")}</Link>
      </SiteHeader>
      <LandingMotion />

      <main>
        <section className={styles.hero} aria-labelledby="hero-heading">
          <div className={`${styles.wrap} wrap`}>
            <div className={styles.heroCopy}>
              <h1 id="hero-heading" className={styles.headline} data-enter>
                {t("Agente de compras para pequenas empresas", "A purchasing agent for small businesses")}
              </h1>
              <p className={styles.lead} data-enter>
                {t(
                  "Mande os orçamentos como chegaram. Ele compara preço, frete e prazo, aponta o que conferir e rascunha a resposta ao fornecedor. Nada sai sem a sua aprovação.",
                  "Hand it the quotes as they arrived. It compares price, freight and delivery, flags what to check and drafts the reply to the supplier. Nothing goes out without your approval.",
                )}
              </p>
              <div className={styles.ctaRow} data-enter>
                <Link href={demo} className={styles.cta}>
                  {t("Testar a demo", "Try the demo")}
                </Link>
                <a href="#como-funciona" className={styles.ctaLink}>
                  {t("Ver como funciona", "See how it works")}
                </a>
              </div>
              <p className={styles.fact} data-enter>
                {t(
                  "Testado em 83 orçamentos com gabarito: 97,5% dos campos lidos certo.",
                  "Tested on 83 quotes with an answer key: 97.5% of fields read correctly.",
                )}
              </p>
            </div>

            <div
              className={styles.frame}
              data-enter
              role="img"
              aria-label={t(
                `Resultado da demonstração: dividir a compra entre ${parts.length} fornecedores, ${brl(result.split.total)} com frete.`,
                `The demo's result: split the purchase between ${parts.length} suppliers, ${brl(result.split.total)} with freight.`,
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
              </div>
            </div>
          </div>
        </section>

        <section id="como-funciona" className={styles.how} aria-labelledby="how-heading" data-steps>
          <div className={`${styles.wrap} wrap`}>
            <div className={styles.howHead}>
              <h2 id="how-heading" className={styles.sectionTitle}>
                {t("Como funciona, em três passos", "How it works, in three steps")}
              </h2>
              {/* Desktop with motion only: says the steps move with the scroll, and which one is on show. */}
              <p className={styles.scrollHint} data-scroll-hint aria-hidden="true">
                <span className={styles.hintCue}>
                  <span className={styles.mouse}>
                    <span />
                  </span>
                  {t("Role a página para avançar", "Scroll to move through them")}
                </span>
                <span className={styles.stepCount}>
                  {t("Passo", "Step")} <strong data-step-count>1</strong> {t("de", "of")} {steps.length}
                </span>
              </p>
            </div>
            <div className={styles.steps}>
              <span className={styles.progress} aria-hidden="true">
                <span data-step-progress />
              </span>
              {steps.map((s, i) => (
                <div key={s.title} className={styles.step} data-step>
                  <div className={styles.stepText}>
                    <span className={styles.stepNumber} aria-hidden="true">
                      {i + 1}
                    </span>
                    <h3 className={styles.stepTitle}>{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                  <div className={styles.panel} data-step-panel aria-hidden="true">
                    {s.panel}
                  </div>
                </div>
              ))}
            </div>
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
                      <span className={styles.srOnly}>{pct(row.value)}%</span>
                      <span className={styles.proofValue} aria-hidden="true" data-count={row.value} data-digits={row.digits} data-suffix="%">
                        {pct(row.value)}%
                      </span>
                      <span className={styles.proofBar} style={{ "--v": `${row.value}%` } as CSSProperties} aria-hidden="true" data-count-bar />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={styles.band} aria-labelledby="try-heading">
          <div className={`${styles.wrap} ${styles.closeWrap} wrap`}>
            <h2 id="try-heading" className={styles.bandTitle}>
              {t("Teste com três orçamentos de exemplo", "Try it with three sample quotes")}
            </h2>
            <p className={styles.bandText}>
              {t("Dados fictícios, leva uns 10 segundos. Nada é enviado de verdade.", "Made-up data, about 10 seconds. Nothing is really sent.")}
            </p>
            <div className={styles.ctaRow}>
              <Link href={demo} className={`${styles.cta} ${styles.bandCta}`}>
                {t("Testar a demo", "Try the demo")}
              </Link>
              <a href={github} className={styles.bandLink}>
                {t("Ver o código no GitHub", "See the code on GitHub")}
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className={`${styles.footer} closing`}>
        <div className={`${styles.wrap} wrap`}>
          <span>BuyPilot</span>
          <span>{t("Dados fictícios. Nada é enviado de verdade.", "Made-up data. Nothing is really sent.")}</span>
          <a href={github}>{t("Código no GitHub", "Code on GitHub")}</a>
        </div>
      </footer>
    </>
  );
}
