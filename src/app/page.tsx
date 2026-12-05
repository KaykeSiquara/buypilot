import Link from "next/link";
import styles from "./home.module.css";

const steps = [
  {
    title: "Lê os orçamentos como chegaram",
    text: "E-mail, conversa de WhatsApp ou PDF. Nada de digitar de novo em planilha.",
  },
  {
    title: "Compara na mesma unidade",
    text: "Caixa contra unidade, frete grátis acima de um valor, prazo em dias úteis ou corridos: tudo convertido antes de comparar.",
  },
  {
    title: "Aponta o que conferir",
    text: "CNPJ inválido, item faltando, preço fora da curva, validade vencida. Cada valor leva ao trecho do orçamento de onde saiu.",
  },
  {
    title: "Escreve para o fornecedor, você aprova",
    text: "O agente rascunha a mensagem com o que falta esclarecer. Nada é enviado sem o seu clique.",
  },
];

// From the eval in the README: 83 fictional quotes with an answer key, model running on a laptop CPU.
const proof = [
  { value: "97,5%", label: "dos campos lidos certo" },
  { value: "99%", label: "dos riscos encontrados" },
  { value: "83", label: "orçamentos no teste, com gabarito" },
];

export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.brandBar}>
        <span className={styles.brand}>S-BuyPilot</span>
        <Link href="/demo" className={styles.navLink}>
          Demonstração
        </Link>
      </header>

      <section className={styles.hero} aria-labelledby="hero-heading">
        <p className={styles.eyebrow}>Agente de compras para pequenas empresas</p>
        <h1 id="hero-heading" className={styles.headline}>
          Três orçamentos, cada um de um jeito. Uma decisão clara.
        </h1>
        <p className={styles.lead}>
          O S-BuyPilot lê os orçamentos que você recebeu, compara preço, frete e prazo na mesma base e diz onde comprar. Você confere e
          aprova antes de qualquer envio.
        </p>
        <div className={styles.ctaRow}>
          <Link href="/demo" className={styles.cta}>
            Ver a demonstração
          </Link>
          <span className={styles.muted}>Dados fictícios. Leva uns 10 segundos.</span>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="how-heading">
        <h2 id="how-heading" className={styles.sectionTitle}>
          Como funciona
        </h2>
        <ol className={styles.steps}>
          {steps.map((s) => (
            <li key={s.title}>
              <h3 className={styles.stepTitle}>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.section} aria-labelledby="proof-heading">
        <h2 id="proof-heading" className={styles.sectionTitle}>
          Testado com gabarito
        </h2>
        <dl className={styles.proof}>
          {proof.map((p) => (
            <div key={p.label}>
              <dt className={styles.proofLabel}>{p.label}</dt>
              <dd className={styles.proofValue}>{p.value}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.muted}>
          Com um modelo pequeno (Qwen3.5 0.8B) rodando no próprio computador. O que ele lê é conferido no texto original, e o que não
          bate aparece como não confirmado.
        </p>
      </section>

      <section className={styles.trust} aria-labelledby="trust-heading">
        <h2 id="trust-heading" className={styles.sectionTitle}>
          Você decide, o agente prepara
        </h2>
        <p>
          O agente mostra o plano, cada ferramenta que usou e o histórico de quem decidiu o quê. Pode ser parado, editado e retomado no
          meio. Os números do resultado vêm do cálculo, não do texto do modelo.
        </p>
        <Link href="/demo" className={styles.cta}>
          Abrir a demonstração
        </Link>
      </section>
    </main>
  );
}
