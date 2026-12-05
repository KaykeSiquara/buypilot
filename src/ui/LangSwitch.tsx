"use client";

import { usePathname } from "next/navigation";
import { HTML_LANG, LOCALE_NAME, swapLocale, type Locale } from "@/i18n/locales";
import styles from "./site.module.css";

/**
 * A link to this page in the other language. It also remembers the choice for "/".
 * A plain <a>: the root layout changes with the language, so the page loads whole.
 */
export function LangSwitch({ current }: { current: Locale }) {
  const pathname = usePathname();
  const other: Locale = current === "pt" ? "en" : "pt";
  return (
    <a
      href={swapLocale(pathname, other)}
      hrefLang={HTML_LANG[other]}
      lang={HTML_LANG[other]}
      className={styles.lang}
      onClick={() => {
        document.cookie = `lang=${other}; path=/; max-age=31536000; samesite=lax`;
      }}
    >
      {LOCALE_NAME[other]}
    </a>
  );
}
