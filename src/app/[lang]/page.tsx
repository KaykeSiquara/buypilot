import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { notFound } from "next/navigation";
import { DEMO_TODAY, demoRequest, demoSources } from "@/demo/data";
import { demoExtractions } from "@/demo/extractions";
import { analyse, brl } from "@/domain/analysis";
import { agentText } from "@/i18n/agent-en";
import { hasLocale, pick } from "@/i18n/locales";
import { LandingMotion } from "@/ui/LandingMotion";
import { SiteHeader } from "@/ui/SiteHeader";
import kit from "@/ui/kit.module.css";
import styles from "./home.module.css";

// The pictures show the demo's real result, worked out by the same code the
// demo runs, so the page can never drift from the product.
const result = analyse(demoRequest, demoSources, new Map(Object.entries(demoExtractions)), DEMO_TODAY);

const SHORT: Record<string, string> = { "q-central": "Central", "q-bravo": "Bravo", "q-novaera": "Nova Era" };
const CHANNEL = { email: ["E-mail", "Email"], whatsapp: ["WhatsApp", "WhatsApp"], pdf: ["PDF", "PDF"] } as const;
const ITEM: Record<string, [string, string]> = { r1: ["Papel A4", "A4 paper"], r2: ["Cadeira", "Chair"], r3: ["Toner", "Toner"], r4: ["Café", "Coffee"] };

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const ICON = {
  mail: svg(
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </>,
  ),
  chat: svg(<path d="M4 18.5 5.3 15A7.5 7.5 0 1 1 9 18.4L4 18.5Z" />),
  doc: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>,
  ),
  table: svg(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M9 10v10" />
    </>,
  ),
  alert: svg(
    <>
      <path d="M12 3 2.5 20h19Z" />
      <path d="M12 10v4M12 17h.01" />
    </>,
  ),
  send: svg(<path d="M4 12 20 4l-6 16-3-7Z" />),
  pilot: svg(
    <>
      <path d="M4 7h2l2 9h10l2-7H7.2" />
      <circle cx="9.5" cy="19.5" r="1" />
      <circle cx="17" cy="19.5" r="1" />
    </>,
  ),
};

/** A wire from each of `n` rows into the middle, or out from the middle. */
const wires = (n: number, out: boolean) =>
  Array.from({ length: n }, (_, i) => {
    const y = ((i + 0.5) / n) * 100;
    return out ? `M0 50 C 55 50, 45 ${y}, 100 ${y}` : `M0 ${y} C 55 ${y}, 45 50, 100 50`;
  });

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
  const priceLines = (id: string) =>
    (demoSources.find((s) => s.id === id)?.text ?? "")
      .split("\n")
      .filter((l) => /\d+,\d{2}/.test(l))
      .map((l) => l.replace(/^\[[^\]]+\]\s*[^:]+:\s*/, "").replace(/^\d\)\s*/, ""));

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

  // The cards around the headline: pieces of the demo, where they sit.
  const floaters: { x: string; y: string; w?: string; depth: number; far?: boolean; wide?: boolean; bob: string; card: ReactNode }[] = [
    {
      x: "2%",
      y: "30%",
      w: "12.5rem",
      depth: 1.4,
      bob: "5.5s",
      card: (
        <>
          <span className={kit.fhead}>
            WhatsApp <span>Bravo Office</span>
          </span>
          {priceLines("q-bravo")[1]}
        </>
      ),
    },
    {
      x: "6%",
      y: "58%",
      w: "13rem",
      depth: 2.2,
      bob: "7s",
      card: (
        <>
          <span className={kit.fhead}>{t("Compra dividida", "Split order")}</span>
          <span className={kit.fbig}>{brl(result.split.total)}</span>
          {t(`entre ${parts.length} fornecedores`, `between ${parts.length} suppliers`)}
        </>
      ),
    },
    {
      x: "-2%",
      y: "84%",
      w: "12rem",
      depth: 0.7,
      far: true,
      wide: true,
      bob: "6.5s",
      card: (
        <>
          <span className={kit.fhead}>PDF</span>
          {supplierOf("q-novaera")}
        </>
      ),
    },
    {
      x: "83%",
      y: "26%",
      w: "14rem",
      depth: 1.8,
      bob: "6s",
      card: serious && (
        <>
          <span className={kit.fhead}>
            {t("Risco", "Risk")} <span className={kit.ftag}>{t("Grave", "Serious")}</span>
          </span>
          <strong>{supplierOf(serious.quoteId)}</strong> {tr(serious.title)}
        </>
      ),
    },
    {
      x: "84%",
      y: "56%",
      w: "13rem",
      depth: 1,
      bob: "8s",
      card: (
        <>
          <span className={kit.fhead}>
            E-mail <span>Central</span>
          </span>
          {priceLines("q-central").at(-1)}
        </>
      ),
    },
    {
      x: "81%",
      y: "82%",
      w: "14rem",
      depth: 0.6,
      far: true,
      wide: true,
      bob: "7.5s",
      card: (
        <>
          <span className={kit.fhead}>{t("Mensagem", "Message")}</span>
          <span className={kit.ftag}>{t("Espera sua aprovação", "Waiting for your approval")}</span>
        </>
      ),
    },
  ];

  // From the eval table in the README (local-v3, 83 quotes).
  const figures = [
    { pt: "Campos lidos certo", en: "Fields read correctly", value: 97.5, digits: 1, suffix: "%", notePt: "Itens, preços, frete e prazos lidos dos 83 orçamentos.", noteEn: "Items, prices, freight and terms read from the 83 quotes." },
    { pt: "Riscos encontrados", en: "Risks found", value: 99, digits: 0, suffix: "%", notePt: "Dos riscos plantados no gabarito, quantos ele achou.", noteEn: "Of the risks planted in the answer key, how many it found." },
    { pt: "Riscos apontados que eram riscos", en: "Flagged risks that were real", value: 97.1, digits: 1, suffix: "%", notePt: "Poucos alarmes falsos para você conferir.", noteEn: "Few false alarms for you to check." },
    { pt: "Orçamentos de teste", en: "Test quotes", value: 83, digits: 0, suffix: "", notePt: "Fictícios, escritos como chegam de verdade, cada um com a resposta certa.", noteEn: "Made up, written the way real ones arrive, each with the right answer." },
  ];

  const inputs = [
    { icon: ICON.mail, label: t("E-mail", "Email") },
    { icon: ICON.chat, label: "WhatsApp" },
    { icon: ICON.doc, label: "PDF" },
  ];
  const outputs = [
    { icon: ICON.table, label: t("Comparativo", "Comparison") },
    { icon: ICON.alert, label: t("Riscos", "Risks") },
    { icon: ICON.send, label: t("Mensagem ao fornecedor", "Message to the supplier") },
  ];
  const chips = t(
    "Preço por unidade · Frete · Prazo de entrega · Prazo de pagamento · CNPJ · Item faltando · Preço fora da média · Compra dividida · Aprovação antes de enviar · Roda no computador",
    "Price per unit · Freight · Delivery time · Payment terms · CNPJ · Missing item · Unusual price · Split order · Approval before sending · Runs on the computer",
  ).split(" · ");

  return (
    <>
      <SiteHeader locale={lang} overlay>
        <a href="#como-funciona">{t("Como funciona", "How it works")}</a>
        <a href="#teste">{t("Teste", "Testing")}</a>
        <Link href={demo}>{t("Demonstração", "Demo")}</Link>
      </SiteHeader>
      <LandingMotion />

      <main className={`${kit.page} ${styles.page}`}>
        <section className={kit.hero} aria-labelledby="hero-heading" data-hero>
          <div className={kit.mesh} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className={kit.dots} aria-hidden="true" />
          <div className={kit.ripples} aria-hidden="true" data-ripples />

          <ul className={kit.floaters} aria-hidden="true">
            {floaters.map((f, i) => (
              <li
                key={i}
                className={`${kit.floater} ${f.far ? kit.far : ""}`}
                style={{ "--x": f.x, "--y": f.y, "--w": f.w, "--bob": f.bob } as CSSProperties}
                data-float
                data-depth={f.depth}
                data-wide={f.wide ? "" : undefined}
              >
                <div>
                  <div className={kit.fcard}>{f.card}</div>
                </div>
              </li>
            ))}
          </ul>

          <div className={`${kit.wrap} ${kit.heroCopy}`}>
            <p className={kit.chip} data-enter>
              {t("Testado em 83 orçamentos com gabarito", "Tested on 83 quotes with an answer key")}
            </p>
            <h1 id="hero-heading" className={kit.title} data-split>
              {lang === "pt" ? (
                <>
                  Agente de compras para <em className={kit.accent}>pequenas empresas</em>
                </>
              ) : (
                <>
                  A purchasing agent for <em className={kit.accent}>small businesses</em>
                </>
              )}
            </h1>
            <p className={kit.swapLine} data-enter>
              <span aria-hidden="true">{t("Lê orçamentos de", "Reads quotes from")}</span>
              <span className={kit.swap} aria-hidden="true" data-swap>
                <span>WhatsApp</span>
                <span>{t("e-mail", "email")}</span>
                <span>PDF</span>
              </span>
              <span className={kit.srOnly}>{t("Lê orçamentos de WhatsApp, e-mail e PDF.", "Reads quotes from WhatsApp, email and PDF.")}</span>
            </p>
            <p className={kit.lead} data-enter>
              {t(
                "Mande os orçamentos como chegaram. Ele compara preço, frete e prazo, aponta o que conferir e rascunha a resposta ao fornecedor. Nada sai sem a sua aprovação.",
                "Hand it the quotes as they arrived. It compares price, freight and delivery, flags what to check and drafts the reply to the supplier. Nothing goes out without your approval.",
              )}
            </p>
            <div className={kit.ctaRow} data-enter>
              <Link href={demo} className={kit.cta}>
                {t("Testar a demo", "Try the demo")}
              </Link>
              <a href="#como-funciona" className={kit.ghost}>
                {t("Ver como funciona", "See how it works")}
              </a>
            </div>
          </div>

          <div className={kit.device} data-rise>
            <div className={kit.prompt} aria-hidden="true">
              <span className={kit.promptText} data-type data-type-class={kit.typed}>
                {t(
                  `Compare os 3 orçamentos: ${demoRequest.items.length} itens, entrega até 18/12`,
                  `Compare the 3 quotes: ${demoRequest.items.length} items, delivery by 18 Dec`,
                )}
              </span>
              <span className={kit.promptGo}>↑</span>
            </div>
            <div
              className={kit.screen}
              role="img"
              aria-label={t(
                `Resultado da demonstração: dividir a compra entre ${parts.length} fornecedores, ${brl(result.split.total)} com frete.`,
                `The demo's result: split the purchase between ${parts.length} suppliers, ${brl(result.split.total)} with freight.`,
              )}
            >
              <div className={styles.frameBar}>
                <span className={styles.frameDots} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <span>{tr(demoRequest.title)}</span>
                <span className={styles.frameMeta}>{t("3 orçamentos", "3 quotes")}</span>
              </div>
              <div className={styles.frameBody}>
                <div className={styles.frameSum}>
                  <p className={styles.frameLabel}>{t(`Dividir a compra entre ${parts.length} fornecedores`, `Split the purchase between ${parts.length} suppliers`)}</p>
                  <p className={styles.frameTotal}>{brl(result.split.total)}</p>
                </div>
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

        <section className={kit.portal} aria-labelledby="problem-heading" data-portal>
          <div className={kit.rings} aria-hidden="true" data-rings>
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} />
            ))}
          </div>
          <div className={`${kit.wrap} ${kit.portalInner}`} data-portal-inner>
            <p className={kit.label}>
              <b>[01]</b> {t("O problema", "The problem")}
            </p>
            <h2 id="problem-heading" className={kit.statement} data-reveal>
              {t(
                "Três orçamentos, três formatos e três jeitos de escrever o mesmo item. Comparar à mão toma a tarde.",
                "Three quotes, three formats and three ways to write the same item. Comparing them by hand takes the afternoon.",
              )}
            </h2>
          </div>
        </section>

        <section id="como-funciona" className={kit.how} aria-labelledby="how-heading" data-steps>
          <div className={kit.wrap}>
            <div className={kit.head}>
              <p className={kit.label}>
                <b>[02]</b> {t("Como funciona", "How it works")}
              </p>
              <h2 id="how-heading" className={kit.sectionTitle}>
                {lang === "pt" ? (
                  <>
                    Do orçamento à resposta, <em className={kit.accent}>em três passos</em>
                  </>
                ) : (
                  <>
                    From quote to reply, <em className={kit.accent}>in three steps</em>
                  </>
                )}
              </h2>
            </div>
            <div className={kit.howGrid}>
              {steps.map((s, i) => (
                <div key={s.title} className={kit.step} data-step>
                  <div className={kit.stepText}>
                    <span className={kit.stepNo} aria-hidden="true">
                      [{String(i + 1).padStart(2, "0")}]
                    </span>
                    <h3 className={kit.stepTitle}>{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                  <div className={kit.stage} data-step-panel aria-hidden="true">
                    <span className={kit.corners}>
                      <span />
                    </span>
                    {s.panel}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={kit.flow} aria-labelledby="flow-heading">
          <div className={kit.wrap}>
            <div className={kit.head}>
              <p className={kit.label}>
                <b>[03]</b> {t("Por dentro", "Inside")}
              </p>
              <h2 id="flow-heading" className={kit.sectionTitle}>
                {t("Lê", "Reads")} <span className={kit.ichip}>{ICON.doc}</span> PDF, <span className={kit.ichip}>{ICON.chat}</span> WhatsApp{" "}
                {t("e", "and")} <span className={kit.ichip}>{ICON.mail}</span> {t("e-mail", "email")}
              </h2>
              <p className={kit.sectionLead}>
                {t(
                  "Tira de cada orçamento os itens, preços, frete e prazos, confere o CNPJ e soma tudo na mesma unidade. Você só confere e aprova.",
                  "It takes the items, prices, freight and terms out of each quote, checks the CNPJ and adds it all up in the same units. You just check and approve.",
                )}
              </p>
            </div>
            <div className={kit.diagram} aria-hidden="true">
              <ul className={kit.nodes}>
                {inputs.map((n) => (
                  <li key={n.label} className={kit.node}>
                    {n.icon}
                    {n.label}
                  </li>
                ))}
              </ul>
              <span className={kit.vwire} />
              <svg className={kit.wires} viewBox="0 0 100 100" preserveAspectRatio="none">
                {wires(inputs.length, false).map((d) => (
                  <g key={d}>
                    <path className={kit.wireBase} d={d} pathLength={100} vectorEffect="non-scaling-stroke" data-wire />
                    <path className={kit.wirePulse} d={d} pathLength={100} vectorEffect="non-scaling-stroke" />
                  </g>
                ))}
              </svg>
              <div className={kit.hub}>
                <span className={kit.hubMark}>{ICON.pilot}</span>
                BuyPilot
              </div>
              <svg className={kit.wires} viewBox="0 0 100 100" preserveAspectRatio="none">
                {wires(outputs.length, true).map((d) => (
                  <g key={d}>
                    <path className={kit.wireBase} d={d} pathLength={100} vectorEffect="non-scaling-stroke" data-wire />
                    <path className={kit.wirePulse} d={d} pathLength={100} vectorEffect="non-scaling-stroke" />
                  </g>
                ))}
              </svg>
              <span className={kit.vwire} />
              <ul className={kit.nodes}>
                {outputs.map((n) => (
                  <li key={n.label} className={kit.node}>
                    {n.icon}
                    {n.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className={kit.marquee} aria-hidden="true">
            <div className={kit.marqueeTrack}>
              {[...chips, ...chips].map((c, i) => (
                <span key={i} className={kit.node}>
                  {c}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section id="teste" className={kit.numbers} aria-labelledby="proof-heading">
          <div className={kit.wrap}>
            <div className={kit.head}>
              <p className={kit.label}>
                <b>[04]</b> {t("Teste", "Testing")}
              </p>
              <h2 id="proof-heading" className={kit.sectionTitle}>
                {lang === "pt" ? (
                  <>
                    Testado <em className={kit.accent}>com gabarito</em>
                  </>
                ) : (
                  <>
                    Tested against <em className={kit.accent}>an answer key</em>
                  </>
                )}
              </h2>
              <p className={kit.sectionLead}>
                {t(
                  "O modelo é pequeno (Qwen3.5 0.8B) e roda no próprio computador. Mesmo assim, conferimos cada campo contra a resposta certa.",
                  "The model is small (Qwen3.5 0.8B) and runs on the computer itself. Even so, every field is checked against the right answer.",
                )}
              </p>
            </div>
            <ol className={kit.rail} data-rail>
              <li className={kit.railLine} aria-hidden="true">
                <span className={kit.railMark} data-rail-mark />
              </li>
              {figures.map((f) => (
                <li key={f.en} className={kit.figure}>
                  <span className={kit.srOnly}>
                    {pct(f.value)}
                    {f.suffix}
                  </span>
                  <span className={kit.figureValue} aria-hidden="true" data-count={f.value} data-digits={f.digits} data-suffix={f.suffix}>
                    {pct(f.value)}
                    {f.suffix}
                  </span>
                  <span className={kit.figureLabel}>{t(f.pt, f.en)}</span>
                  <span className={kit.figureNote}>{t(f.notePt, f.noteEn)}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={kit.close} aria-labelledby="try-heading">
          <div className={kit.closeStage} data-expand>
            <div className={kit.mesh} aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <div className={kit.dots} aria-hidden="true" />
            <div className={kit.closeCard}>
              <span className={kit.closeMark} aria-hidden="true">
                <span className={kit.corners}>
                  <span />
                </span>
                {ICON.pilot}
              </span>
              <h2 id="try-heading" className={kit.closeTitle}>
                {t("Teste com três orçamentos de exemplo", "Try it with three sample quotes")}
              </h2>
              <p className={kit.closeText}>
                {t("Dados fictícios, leva uns 10 segundos. Nada é enviado de verdade.", "Made-up data, about 10 seconds. Nothing is really sent.")}
              </p>
              <div className={kit.ctaRow}>
                <Link href={demo} className={kit.cta}>
                  {t("Testar a demo", "Try the demo")}
                </Link>
                <a href={github} className={kit.textLink}>
                  {t("Ver o código no GitHub", "See the code on GitHub")}
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className={`${kit.footer} closing`}>
        <div className={`${kit.wrap} ${kit.footRow}`}>
          <span className={kit.footBrand}>BuyPilot</span>
          <span>{t("Dados fictícios. Nada é enviado de verdade.", "Made-up data. Nothing is really sent.")}</span>
          <a href={github}>{t("Código no GitHub", "Code on GitHub")}</a>
        </div>
        <p className={kit.wordmark} data-word="BuyPilot" aria-hidden="true" data-wordmark />
      </footer>
    </>
  );
}
