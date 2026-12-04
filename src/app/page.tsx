import Link from "next/link";
import styles from "./demo/demo.module.css";

export default function Home() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>S-BuyPilot</h1>
      <p>
        Um agente de compras para pequenas empresas. Ele lê os orçamentos como chegaram (e-mail, WhatsApp, PDF), monta o comparativo
        com unidades e frete normalizados, aponta riscos como CNPJ inválido e preço fora da curva e rascunha a mensagem ao
        fornecedor. Cada número leva ao trecho de onde veio, e nada é enviado sem a sua aprovação.
      </p>
      <p>
        <Link href="/demo">Abrir a demonstração</Link>
      </p>
    </main>
  );
}
