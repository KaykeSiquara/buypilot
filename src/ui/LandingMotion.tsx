"use client";

import { useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// The landing's motion, all of it opt-in through data attributes:
// - [data-enter]: the first screen comes in once, in order, on load;
// - [data-steps]: on desktop the steps play as one pinned screen, the
//   picture changing with the step ([data-step], [data-step-panel]) and a
//   quiet cue to keep scrolling ([data-scroll-hint]);
// - [data-count]: a figure counts up the first time it is seen;
// - [data-hero-bg]: the photograph settles on load and drifts with the scroll;
// - [data-rise]: the product rises out of the photograph as it comes up;
// - [data-expand]: the closing photograph opens out to the screen's edges.
// THEME_SCRIPT sets html[data-motion="on"] only when the person has not
// asked for reduced motion; without it nothing here moves.
export function LandingMotion() {
  useEffect(() => {
    if (document.documentElement.dataset.motion !== "on") return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();
    const calm = "(prefers-reduced-motion: no-preference)";

    mm.add(calm, () => {
      const enter = gsap.utils.toArray<HTMLElement>("[data-enter]");
      // CSS hides them until this point; from here GSAP holds their opacity.
      enter.forEach((el) => el.setAttribute("data-entered", ""));
      gsap.fromTo(enter, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.09 });

      const bg = document.querySelector<HTMLElement>("[data-hero-bg]");
      if (bg) {
        gsap.fromTo(bg, { scale: 1.12 }, { scale: 1, duration: 2.4, ease: "power2.out" });
        gsap.to(bg, { yPercent: 14, ease: "none", scrollTrigger: { trigger: bg.closest("section"), start: "top top", end: "bottom top", scrub: true } });
      }
      gsap.utils.toArray<HTMLElement>("[data-rise]").forEach((el) => {
        gsap.fromTo(el, { y: 80, scale: 0.94 }, { y: 0, scale: 1, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "top 30%", scrub: 0.6 } });
      });
      gsap.utils.toArray<HTMLElement>("[data-expand]").forEach((el) => {
        const scroll = { trigger: el, start: "top 90%", end: "top 10%", scrub: 0.6 };
        gsap.fromTo(el, { clipPath: "inset(7% 9% round 2rem)" }, { clipPath: "inset(0% 0% round 0rem)", ease: "none", scrollTrigger: scroll });
        const img = el.querySelector("img");
        if (img) gsap.fromTo(img, { scale: 1.15 }, { scale: 1, ease: "none", scrollTrigger: { ...scroll } });
      });

      const counts = gsap.utils.toArray<HTMLElement>("[data-count]");
      const finals = counts.map((el) => el.textContent);
      counts.forEach((el) => {
        const end = Number(el.dataset.count);
        const digits = Number(el.dataset.digits ?? 0);
        const suffix = el.dataset.suffix ?? "";
        const format = new Intl.NumberFormat(document.documentElement.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
        const bar = el.parentElement?.querySelector<HTMLElement>("[data-count-bar]");
        const value = { n: 0 };
        const show = () => {
          el.textContent = format.format(value.n) + suffix;
          bar?.style.setProperty("--v", `${value.n}%`);
        };
        show();
        gsap.to(value, { n: end, duration: 1.4, ease: "power2.out", onUpdate: show, scrollTrigger: { trigger: el, start: "top 85%", once: true } });
      });
      return () => {
        counts.forEach((el, i) => {
          el.textContent = finals[i] ?? "";
          el.parentElement?.querySelector<HTMLElement>("[data-count-bar]")?.style.setProperty("--v", `${el.dataset.count}%`);
        });
      };
    });

    mm.add(`${calm} and (min-width: 64rem)`, () => {
      const section = document.querySelector<HTMLElement>("[data-steps]");
      if (!section) return;
      const steps = gsap.utils.toArray<HTMLElement>("[data-step]", section);
      const panels = gsap.utils.toArray<HTMLElement>("[data-step-panel]", section);
      const progress = section.querySelector<HTMLElement>("[data-step-progress]");
      const hint = section.querySelector<HTMLElement>("[data-scroll-hint]");
      const last = panels.length - 1;
      const mark = (at: number) => {
        steps.forEach((s, i) => s.toggleAttribute("data-active", i === at));
      };
      mark(0);
      gsap.set(panels.slice(1), { autoAlpha: 0, y: 40 });
      const tl = gsap.timeline({
        defaults: { ease: "power2.inOut", duration: 1 },
        scrollTrigger: {
          trigger: section,
          pin: true,
          start: "top top",
          end: () => `+=${last * window.innerHeight * 0.9}`,
          scrub: 0.6,
          snap: { snapTo: 1 / last, duration: { min: 0.2, max: 0.5 }, ease: "power1.inOut" },
          onUpdate: (self) => {
            mark(Math.round(self.progress * last));
            // The hint has done its job once the person scrolls through.
            hint?.toggleAttribute("data-done", self.progress > 0.92);
          },
        },
      });
      if (progress) tl.fromTo(progress, { scaleY: 0 }, { scaleY: 1, ease: "none", duration: last }, 0);
      panels.slice(1).forEach((panel, i) => {
        tl.to(panels[i] ?? [], { autoAlpha: 0, y: -40, scale: 0.97 }, i).fromTo(panel, { autoAlpha: 0, y: 40, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1 }, i);
      });
      return () => {
        steps.forEach((s) => s.removeAttribute("data-active"));
        hint?.removeAttribute("data-done");
      };
    });

    return () => mm.revert();
  }, []);
  return null;
}
