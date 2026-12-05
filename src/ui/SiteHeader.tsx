import Link from "next/link";
import type { ReactNode } from "react";
import { pick, type Locale } from "@/i18n/locales";
import { LangSwitch } from "./LangSwitch";
import { ThemeToggle } from "./ThemeToggle";
import styles from "./site.module.css";

/** Brand, the page's own links, and the two preferences. Same on every page. */
export function SiteHeader({ locale, children }: { locale: Locale; children?: ReactNode }) {
  const t = pick(locale);
  return (
    <header className={`${styles.header} nav`}>
      <div className={styles.bar}>
        <Link href={`/${locale}`} className={styles.brand}>
          S-BuyPilot
        </Link>
        {children && (
          <nav aria-label={t("Principal", "Main")} className={styles.nav}>
            {children}
          </nav>
        )}
        <div className={styles.prefs}>
          <ThemeToggle label={t("Tema escuro", "Dark theme")} />
          <LangSwitch current={locale} />
        </div>
      </div>
    </header>
  );
}
