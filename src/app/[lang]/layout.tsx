import type { Metadata } from "next";
import { Epilogue, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import Script from "next/script";
import "@kaykesiquara/s-system/styles.css";
import "../globals.css";
import { hasLocale, HTML_LANG, LOCALES, pick } from "@/i18n/locales";
import { THEME_SCRIPT } from "@/ui/ThemeToggle";

// Self-hosted at build time: no request goes to Google when the page opens.
const sans = Epilogue({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });
// The landing's accent: one word of a heading set in an italic serif.
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", variable: "--font-serif", display: "swap" });

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = pick(lang);
  return {
    title: "BuyPilot",
    description: t(
      "Agente de compras para pequenas empresas: lê orçamentos, compara, aponta riscos e só envia com sua aprovação.",
      "A purchasing agent for small businesses: it reads quotes, compares them, flags risks and sends nothing without your approval.",
    ),
    alternates: { languages: { "pt-BR": "/pt", en: "/en" } },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    // The theme script sets data-ss-theme before React hydrates.
    <html lang={HTML_LANG[lang]} className={`${sans.variable} ${mono.variable} ${serif.variable}`} suppressHydrationWarning>
      <body className="ss-root">
        <Script id="theme" strategy="beforeInteractive">
          {THEME_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  );
}
