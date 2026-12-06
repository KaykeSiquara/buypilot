import type { Metadata } from "next";
import { Epilogue } from "next/font/google";
import Script from "next/script";
import "@kaykesiquara/s-system/styles.css";
import "../globals.css";
import { THEME_SCRIPT } from "@/ui/ThemeToggle";

const sans = Epilogue({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "BuyPilot",
  description: "Escolha o idioma · Choose your language",
  robots: { index: false },
};

/** Its own root layout: the choice comes before either language's site. */
export default function LanguageLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={sans.variable} suppressHydrationWarning>
      <body className="ss-root">
        <Script id="theme" strategy="beforeInteractive">
          {THEME_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  );
}
