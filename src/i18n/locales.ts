// The site is served under /pt and /en. Anything the person reads comes in
// their language; the quotes themselves stay as the suppliers wrote them.

export const LOCALES = ["pt", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "pt";

/** The value for <html lang> and for number and date formatting. */
export const HTML_LANG: Record<Locale, string> = { pt: "pt-BR", en: "en" };

export const LOCALE_NAME: Record<Locale, string> = { pt: "Português", en: "English" };

export const hasLocale = (value: string): value is Locale => (LOCALES as readonly string[]).includes(value);

/** `const t = pick(locale); t("Olá", "Hello")`: the two languages side by side where the text is used. */
export const pick =
  (locale: Locale) =>
  <T,>(pt: T, en: T): T =>
    locale === "en" ? en : pt;

/** The best match for an Accept-Language header; Portuguese when nothing matches. */
export function preferredLocale(header: string | null): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().toLowerCase().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag, q: q ? Number(q.slice(2)) : 1, index };
    })
    .filter((x) => x.tag && !Number.isNaN(x.q) && x.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  for (const { tag } of ranked) {
    if (tag === "pt" || tag.startsWith("pt-")) return "pt";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }
  return DEFAULT_LOCALE;
}

/** The same page in the other language. */
export const swapLocale = (pathname: string, to: Locale) =>
  `/${to}${pathname.replace(/^\/(pt|en)(?=\/|$)/, "")}`;
