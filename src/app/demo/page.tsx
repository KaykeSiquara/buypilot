import type { Metadata } from "next";
import { Badge } from "@kaykesiquara/s-system";
import { Workspace } from "./Workspace";
import styles from "./demo.module.css";

export const metadata: Metadata = {
  title: "Demonstração · S-BuyPilot",
  description: "Um agente lê três orçamentos, compara, aponta riscos e rascunha a mensagem ao fornecedor. Você aprova antes de qualquer envio.",
};

export default function DemoPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>S-BuyPilot</h1>
        <Badge tone="info">Demonstração com dados fictícios. Nada é enviado.</Badge>
      </header>
      <Workspace />
    </main>
  );
}
