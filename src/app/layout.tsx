import type { Metadata } from "next";
import "@kaykesiquara/s-system/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "S-BuyPilot",
  description: "Agente de compras para pequenas empresas: lê orçamentos, compara, aponta riscos e só envia com sua aprovação.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body className="ss-root">{children}</body>
    </html>
  );
}
