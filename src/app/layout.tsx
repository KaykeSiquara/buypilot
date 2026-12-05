import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "@kaykesiquara/s-system/styles.css";
import "./globals.css";

// Self-hosted at build time: no request goes to Google when the page opens.
const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "S-BuyPilot",
  description: "Agente de compras para pequenas empresas: lê orçamentos, compara, aponta riscos e só envia com sua aprovação.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${mono.variable}`}>
      <body className="ss-root">{children}</body>
    </html>
  );
}
