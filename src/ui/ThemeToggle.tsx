"use client";

import { useSyncExternalStore } from "react";
import styles from "./ThemeToggle.module.css";

// The theme follows the system until the person picks one; the pick is kept
// in localStorage and applied before paint by THEME_SCRIPT in the layout.

const EVENT = "ss-themechange";
const query = () => window.matchMedia("(prefers-color-scheme: dark)");

function subscribe(onChange: () => void) {
  const media = query();
  media.addEventListener("change", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function isDark() {
  const chosen = document.documentElement.dataset.ssTheme;
  return chosen ? chosen === "dark" : query().matches;
}

const SUN = (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </svg>
);
const MOON = (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
  </svg>
);

/** A sun and a moon: the sun turns the light theme on, the moon the dark one. */
export function ThemeToggle({ label, light, dark: darkLabel }: { label: string; light: string; dark: string }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  function choose(next: "light" | "dark") {
    document.documentElement.dataset.ssTheme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Private mode: the choice lasts until the tab closes.
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return (
    <div className={styles.switch} role="group" aria-label={label}>
      <button type="button" aria-label={light} title={light} aria-pressed={!dark} onClick={() => choose("light")}>
        {SUN}
      </button>
      <button type="button" aria-label={darkLabel} title={darkLabel} aria-pressed={dark} onClick={() => choose("dark")}>
        {MOON}
      </button>
    </div>
  );
}

/** Runs in <head> before the body paints, so a saved theme never flashes. */
// It also turns the landing's motion on, unless the person asked for less.
export const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.ssTheme=t}catch(e){}try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.motion="on"}catch(e){}`;
