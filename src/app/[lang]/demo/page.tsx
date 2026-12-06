import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, pick } from "@/i18n/locales";
import { LandingMotion } from "@/ui/LandingMotion";
import { SiteHeader } from "@/ui/SiteHeader";
import kit from "@/ui/kit.module.css";
import { Workspace } from "./Workspace";
import styles from "./demo.module.css";

export async function generateMetadata({ params }: PageProps<"/[lang]/demo">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = pick(lang);
  return {
    title: t("Demonstração · BuyPilot", "Demo · BuyPilot"),
    description: t(
      "Um agente lê três orçamentos, compara, aponta riscos e rascunha a mensagem ao fornecedor. Você aprova antes de qualquer envio.",
      "An agent reads three quotes, compares them, flags risks and drafts the message to the supplier. You approve before anything is sent.",
    ),
    alternates: { languages: { "pt-BR": "/pt/demo", en: "/en/demo" } },
  };
}

export default async function DemoPage({ params }: PageProps<"/[lang]/demo">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = pick(lang);
  return (
    <div className={`${kit.shell} ${styles.shell}`}>
      <SiteHeader locale={lang} overlay>
        <Link href={`/${lang}`}>{t("Início", "Home")}</Link>
      </SiteHeader>
      <LandingMotion />
      <div className={kit.backdrop} aria-hidden="true">
        <div className={kit.mesh}>
          <span />
          <span />
          <span />
        </div>
        <div className={kit.dots} />
      </div>
      <main className={styles.page}>
        <header className={kit.demoHead}>
          <p className={kit.chip} data-enter>
            {t("Dados fictícios. Nada é enviado.", "Made-up data. Nothing is sent.")}
          </p>
          <h1 className={kit.demoTitle} data-split>
            {lang === "pt" ? (
              <>
                Demonstração <em className={kit.accent}>com três orçamentos</em>
              </>
            ) : (
              <>
                Demo <em className={kit.accent}>with three quotes</em>
              </>
            )}
          </h1>
        </header>
        <Workspace locale={lang} />
      </main>
      <footer className={kit.footer}>
        <div className={`${kit.wrap} ${kit.footRow}`}>
          <span className={kit.footBrand}>BuyPilot</span>
          <span>{t("Dados fictícios. Nada é enviado de verdade.", "Made-up data. Nothing is really sent.")}</span>
          <a href="https://github.com/KaykeSiquara/buypilot">{t("Código no GitHub", "Code on GitHub")}</a>
        </div>
        <p className={kit.wordmark} data-word="BuyPilot" aria-hidden="true" data-wordmark />
      </footer>
    </div>
  );
}
