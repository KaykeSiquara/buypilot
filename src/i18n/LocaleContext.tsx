"use client";

import { createContext, useContext } from "react";
import { agentText, quantityText } from "./agent-en";
import { pick, type Locale } from "./locales";

const LocaleContext = createContext<Locale>("pt");

export const LocaleProvider = LocaleContext.Provider;

/** `t(pt, en)` for the page's own words, `tr(text)` for what the agent and the checks produced. */
export function useText() {
  const locale = useContext(LocaleContext);
  return { locale, t: pick(locale), tr: agentText(locale), qty: quantityText(locale) };
}
