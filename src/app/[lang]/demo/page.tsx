import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@kaykesiquara/s-system";
import { hasLocale, pick } from "@/i18n/locales";
import { SiteHeader } from "@/ui/SiteHeader";
import { Workspace } from "./Workspace";
import styles from "./demo.module.css";

export async function generateMetadata({ params }: PageProps<"/[lang]/demo">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = pick(lang);
  return {
    title: t("Demonstração · S-BuyPilot", "Demo · S-BuyPilot"),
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
    <>
      <SiteHeader locale={lang} />
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.title}>{t("Demonstração", "Demo")}</h1>
          <Badge tone="info">{t("Dados fictícios. Nada é enviado.", "Made-up data. Nothing is sent.")}</Badge>
        </header>
        <Workspace locale={lang} />
      </main>
    </>
  );
}
