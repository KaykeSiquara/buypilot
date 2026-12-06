import styles from "./language.module.css";

const OPTIONS = [
  { id: "en", lang: "en", name: "English", go: "Continue in English" },
  { id: "pt", lang: "pt-BR", name: "Português (Brasil)", go: "Continuar em português" },
] as const;

/** The first screen on a first visit: the language, before anything else. */
export default function Language() {
  return (
    <main className={styles.page}>
      <div className={styles.box}>
        <p className={styles.brand}>BuyPilot</p>
        <h1 className={styles.title}>
          <span lang="pt-BR">Escolha o idioma</span>
          <span lang="en" className={styles.second}>
            Choose your language
          </span>
        </h1>
        <ul className={styles.options}>
          {OPTIONS.map((o) => (
            <li key={o.id}>
              <a className={styles.option} href={`/api/lang?to=${o.id}`} lang={o.lang} hrefLang={o.lang}>
                <span className={styles.name}>{o.name}</span>
                <span className={styles.go}>{o.go}</span>
                <span className={styles.arrow} aria-hidden="true">
                  →
                </span>
              </a>
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          <span lang="pt-BR">Dá para trocar depois, no topo da página.</span>{" "}
          <span lang="en">You can change it later at the top of the page.</span>
        </p>
      </div>
    </main>
  );
}
