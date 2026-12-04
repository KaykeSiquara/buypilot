import type { Metadata } from "next";
import { Badge } from "@kaykesiquara/s-system";
import { demoRequest } from "@/demo/data";
import { dateBr } from "@/domain/analysis";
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

      <section className={styles.request} aria-labelledby="request-heading">
        <h2 id="request-heading">{demoRequest.title}</h2>
        <p className={styles.muted}>
          {demoRequest.company}. Pedido por {demoRequest.requester}, necessário até {dateBr(demoRequest.neededBy)}.
        </p>
        <ul aria-label="Itens pedidos">
          {demoRequest.items.map((item) => (
            <li key={item.id}>
              {item.description}: <strong>{item.quantity} {item.unit}</strong>
            </li>
          ))}
        </ul>
      </section>

      <Workspace />
    </main>
  );
}
