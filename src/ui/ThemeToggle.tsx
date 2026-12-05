"use client";

import { Button } from "@kaykesiquara/s-system";
import { useSyncExternalStore } from "react";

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

export function ThemeToggle({ label }: { label: string }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.ssTheme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Private mode: the choice lasts until the tab closes.
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return (
    <Button
      variant="ghost"
      aria-pressed={dark}
      onClick={toggle}
      icon={
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      }
    >
      {label}
    </Button>
  );
}

/** Runs in <head> before the body paints, so a saved theme never flashes. */
// It also turns the landing's motion on, unless the person asked for less.
export const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.ssTheme=t}catch(e){}try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.motion="on"}catch(e){}`;
