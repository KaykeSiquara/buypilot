"use client";

import { useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// The landing's motion (the kit in kit.module.css), all opt-in through data
// attributes. The same file runs the BuyPilot, Lumos and S-System landings.
// - [data-enter]: the first screen comes in once, in order, on load;
// - [data-split]: the headline's letters drop in one by one;
// - [data-swap]: the words inside the pill take turns;
// - [data-float]: the product's cards pop in, follow the pointer by depth and
//   scatter outward as the page scrolls;
// - [data-ripples]: rings spread from the pointer, like touching water;
// - [data-rise]: the product rises as it comes up; [data-type] types into it;
// - [data-portal]: the rounded frames zoom open and [data-reveal]'s words
//   fill in with the scroll;
// - [data-steps]: on desktop the steps play as one pinned screen;
// - [data-wire]: the wires draw in as the band comes up;
// - [data-rail]: the marker runs down the figures' rail;
// - [data-count]: a figure counts up the first time it is seen;
// - [data-expand]: the closing stage opens out to the screen's edges;
// - [data-wordmark]: the footer's name rises into place.
// THEME_SCRIPT sets html[data-motion="on"] only when the person has not asked
// for reduced motion; without it nothing here moves. When the first screen has
// fully arrived, html[data-intro="done"] is set (tests wait for it).
export function LandingMotion() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.motion !== "on") {
      root.dataset.intro = "done";
      return;
    }
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();
    const calm = "(prefers-reduced-motion: no-preference)";

    mm.add(calm, () => {
      const intro = gsap.timeline({ onComplete: () => void (root.dataset.intro = "done") });

      const enter = gsap.utils.toArray<HTMLElement>("[data-enter]");
      // CSS hides them until this point; from here GSAP holds their opacity.
      enter.forEach((el) => el.setAttribute("data-entered", ""));
      intro.fromTo(enter, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.09 }, 0);

      // Letters dropping into the headline. The heading keeps its words as its
      // accessible name; the letter boxes are hidden from assistive tech.
      const restore: (() => void)[] = [];
      gsap.utils.toArray<HTMLElement>("[data-split]").forEach((title) => {
        const html = title.innerHTML;
        title.setAttribute("aria-label", title.textContent?.replace(/\s+/g, " ").trim() ?? "");
        const chars: HTMLElement[] = [];
        const walk = (node: Node) => {
          if (node.nodeType === Node.TEXT_NODE) {
            const frag = document.createDocumentFragment();
            for (const part of (node.textContent ?? "").split(/(\s+)/)) {
              if (!part) continue;
              if (/^\s+$/.test(part)) {
                frag.append(" ");
                continue;
              }
              const word = document.createElement("span");
              word.setAttribute("aria-hidden", "true");
              word.style.cssText = "display:inline-block;white-space:nowrap";
              for (const ch of part) {
                const c = document.createElement("span");
                c.dataset.char = "";
                c.style.display = "inline-block";
                c.textContent = ch;
                word.append(c);
                chars.push(c);
              }
              frag.append(word);
            }
            node.parentNode?.replaceChild(frag, node);
          } else node.childNodes.forEach((child) => walk(child));
        };
        [...title.childNodes].forEach(walk);
        intro.fromTo(
          chars,
          { autoAlpha: 0, yPercent: -90, rotate: () => gsap.utils.random(-14, 14) },
          { autoAlpha: 1, yPercent: 0, rotate: 0, duration: 0.75, ease: "back.out(2.4)", stagger: 0.022 },
          0.15,
        );
        restore.push(() => {
          title.innerHTML = html;
          title.removeAttribute("aria-label");
        });
      });

      // The pill's words take turns; the pill eases to each word's width.
      const swaps = gsap.utils.toArray<HTMLElement>("[data-swap]").map((pill) => {
        const words = [...pill.children] as HTMLElement[];
        let at = 0;
        const fit = () => {
          pill.style.width = `${words[at]?.getBoundingClientRect().width ?? 0}px`;
        };
        words.forEach((w, i) => gsap.set(w, { visibility: "visible", yPercent: i === 0 ? 0 : 110 }));
        fit();
        // Timed on GSAP's own clock, which stops while the tab is hidden, so
        // turns never pile up and play on top of each other on return.
        let call: gsap.core.Tween | null = null;
        const turn = () => {
          const next = (at + 1) % words.length;
          words.forEach((w, i) => {
            if (i !== at && i !== next) gsap.set(w, { yPercent: 110, overwrite: true });
          });
          gsap.to(words[at] ?? [], { yPercent: -110, duration: 0.5, ease: "power3.in", overwrite: true });
          gsap.fromTo(words[next] ?? [], { yPercent: 110 }, { yPercent: 0, duration: 0.6, ease: "back.out(1.8)", delay: 0.25, overwrite: true });
          at = next;
          fit();
          call = gsap.delayedCall(2.4, turn);
        };
        call = gsap.delayedCall(2.4, turn);
        return () => {
          call?.kill();
          pill.style.width = "";
          words.forEach((w) => gsap.set(w, { clearProps: "all" }));
        };
      });

      // The floating cards: pop in, lean toward the pointer, scatter on scroll.
      const hero = document.querySelector<HTMLElement>("[data-hero]");
      const floats = gsap.utils.toArray<HTMLElement>("[data-float]");
      intro.fromTo(
        floats,
        { autoAlpha: 0, scale: 0.4 },
        { autoAlpha: 1, scale: 1, duration: 0.9, ease: "back.out(1.9)", stagger: { each: 0.08, from: "random" } },
        0.35,
      );
      const leans = floats.map((el) => {
        const depth = Number(el.dataset.depth ?? 1);
        const inner = el.firstElementChild as HTMLElement | null;
        return { depth, x: inner ? gsap.quickTo(inner, "x", { duration: 0.9, ease: "power3" }) : null, y: inner ? gsap.quickTo(inner, "y", { duration: 0.9, ease: "power3" }) : null };
      });
      const onMove = (e: PointerEvent) => {
        const nx = e.clientX / window.innerWidth - 0.5;
        const ny = e.clientY / window.innerHeight - 0.5;
        leans.forEach((l) => {
          l.x?.(nx * 26 * l.depth);
          l.y?.(ny * 20 * l.depth);
        });
      };
      if (hero && floats.length) {
        hero.addEventListener("pointermove", onMove);
        const box = hero.getBoundingClientRect();
        floats.forEach((el) => {
          const r = el.getBoundingClientRect();
          const dx = r.left + r.width / 2 - (box.left + box.width / 2);
          const dy = r.top + r.height / 2 - (box.top + box.height / 3);
          gsap.to(el, {
            x: dx * 0.55,
            y: dy * 0.4 - 60,
            filter: "blur(6px)",
            ease: "none",
            scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 0.8 },
          });
        });
      }

      // Rings on the pointer, two at a time, like a finger touching water.
      const pond = document.querySelector<HTMLElement>("[data-ripples]");
      let last = 0;
      const ring = (x: number, y: number, delay: number) => {
        if (!pond) return;
        const el = document.createElement("span");
        const colour = getComputedStyle(pond).getPropertyValue("--ss-accent").trim() || "#3b82f6";
        el.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:240px;height:240px;margin:-120px 0 0 -120px;border-radius:50%;border:1.5px solid ${colour};opacity:0;pointer-events:none`;
        pond.append(el);
        el.animate(
          [
            { transform: "scale(0.08)", opacity: 0.55 },
            { transform: "scale(1)", opacity: 0 },
          ],
          { duration: 1500, delay, easing: "cubic-bezier(.2,.65,.3,1)" },
        ).onfinish = () => el.remove();
      };
      const onRipple = (e: PointerEvent) => {
        if (!pond || e.pointerType === "touch") return;
        const now = performance.now();
        if (now - last < 90) return;
        last = now;
        const r = pond.getBoundingClientRect();
        ring(e.clientX - r.left, e.clientY - r.top, 0);
        ring(e.clientX - r.left, e.clientY - r.top, 180);
      };
      hero?.addEventListener("pointermove", onRipple);

      gsap.utils.toArray<HTMLElement>("[data-rise]").forEach((el) => {
        gsap.fromTo(el, { y: 90, scale: 0.94 }, { y: 0, scale: 1, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "top 35%", scrub: 0.6 } });
      });

      // A line typed into the product's prompt, once it can be seen.
      const typed = gsap.utils.toArray<HTMLElement>("[data-type]").map((el) => {
        const text = el.textContent ?? "";
        el.textContent = "";
        if (el.dataset.typeClass) el.classList.add(el.dataset.typeClass);
        const state = { n: 0 };
        gsap.to(state, {
          n: text.length,
          duration: Math.min(2.6, text.length * 0.045),
          ease: "none",
          delay: 0.9,
          onUpdate: () => void (el.textContent = text.slice(0, Math.round(state.n))),
          scrollTrigger: { trigger: el, start: "top 95%", once: true },
        });
        return () => {
          el.textContent = text;
          if (el.dataset.typeClass) el.classList.remove(el.dataset.typeClass);
        };
      });

      // The tunnel: frames zoom open, the statement fills in word by word.
      // The words fade through a clipped background, so their colour stays
      // the full text colour throughout.
      gsap.utils.toArray<HTMLElement>("[data-portal]").forEach((portal) => {
        const rings = portal.querySelector<HTMLElement>("[data-rings]");
        const inner = portal.querySelector<HTMLElement>("[data-portal-inner]");
        const statement = portal.querySelector<HTMLElement>("[data-reveal]");
        const words: HTMLElement[] = [];
        if (statement) {
          const html = statement.innerHTML;
          const walk = (node: Node) => {
            if (node.nodeType === Node.TEXT_NODE) {
              const frag = document.createDocumentFragment();
              for (const part of (node.textContent ?? "").split(/(\s+)/)) {
                if (!part) continue;
                if (/^\s+$/.test(part)) {
                  frag.append(part);
                  continue;
                }
                const w = document.createElement("span");
                w.textContent = part;
                w.style.cssText = "--p:0;color:transparent;-webkit-background-clip:text;background-clip:text;background-repeat:no-repeat";
                w.style.backgroundImage = `linear-gradient(var(--ss-text), var(--ss-text)), linear-gradient(color-mix(in oklab, var(--ss-text) 18%, transparent), color-mix(in oklab, var(--ss-text) 18%, transparent))`;
                w.style.backgroundSize = "calc(var(--p) * 100%) 100%, 100% 100%";
                words.push(w);
                frag.append(w);
              }
              node.parentNode?.replaceChild(frag, node);
            } else node.childNodes.forEach((child) => walk(child));
          };
          [...statement.childNodes].forEach(walk);
          restore.push(() => void (statement.innerHTML = html));
        }
        const tl = gsap.timeline({
          scrollTrigger: { trigger: portal, start: "top top", end: "+=160%", pin: true, scrub: 0.7 },
        });
        if (rings) tl.fromTo(rings, { scale: 1 }, { scale: 4.2, ease: "power2.in", duration: 0.5 }, 0).to(rings, { autoAlpha: 0, duration: 0.12 }, 0.45);
        if (inner) tl.fromTo(inner, { autoAlpha: 0, scale: 0.85 }, { autoAlpha: 1, scale: 1, duration: 0.2, ease: "power2.out" }, 0.34);
        if (words.length) tl.to(words, { "--p": 1, duration: 0.05, stagger: 0.45 / words.length, ease: "none" }, 0.5);
      });

      gsap.utils.toArray<SVGPathElement>("[data-wire]").forEach((wire) => {
        gsap.fromTo(
          wire,
          { strokeDasharray: 100, strokeDashoffset: 100 },
          { strokeDashoffset: 0, ease: "none", scrollTrigger: { trigger: wire.closest("svg") ?? wire, start: "top 85%", end: "top 40%", scrub: 0.6 } },
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-rail]").forEach((rail) => {
        const mark = rail.querySelector<HTMLElement>("[data-rail-mark]");
        if (!mark) return;
        gsap.fromTo(mark, { top: "0%" }, { top: "100%", ease: "none", scrollTrigger: { trigger: rail, start: "top 70%", end: "bottom 50%", scrub: 0.5 } });
      });

      gsap.utils.toArray<HTMLElement>("[data-expand]").forEach((el) => {
        gsap.fromTo(
          el,
          { clipPath: "inset(6% 8% round 2.5rem)" },
          { clipPath: "inset(0% 0% round 0rem)", ease: "none", scrollTrigger: { trigger: el, start: "top 90%", end: "top 15%", scrub: 0.6 } },
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-wordmark]").forEach((el) => {
        gsap.fromTo(el, { yPercent: 45, autoAlpha: 0.4 }, { yPercent: 0, autoAlpha: 1, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom bottom", scrub: 0.6 } });
      });

      const counts = gsap.utils.toArray<HTMLElement>("[data-count]");
      const finals = counts.map((el) => el.textContent);
      counts.forEach((el) => {
        const end = Number(el.dataset.count);
        const digits = Number(el.dataset.digits ?? 0);
        const suffix = el.dataset.suffix ?? "";
        const format = new Intl.NumberFormat(root.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
        const value = { n: 0 };
        const show = () => void (el.textContent = format.format(value.n) + suffix);
        show();
        gsap.to(value, { n: end, duration: 1.6, ease: "power2.out", onUpdate: show, scrollTrigger: { trigger: el, start: "top 85%", once: true } });
      });

      return () => {
        hero?.removeEventListener("pointermove", onMove);
        hero?.removeEventListener("pointermove", onRipple);
        swaps.forEach((stop) => stop());
        typed.forEach((undo) => undo());
        restore.forEach((undo) => undo());
        counts.forEach((el, i) => void (el.textContent = finals[i] ?? ""));
        root.dataset.intro = "done";
      };
    });

    mm.add(`${calm} and (min-width: 64rem)`, () => {
      const section = document.querySelector<HTMLElement>("[data-steps]");
      if (!section) return;
      const steps = gsap.utils.toArray<HTMLElement>("[data-step]", section);
      const panels = gsap.utils.toArray<HTMLElement>("[data-step-panel]", section);
      const last = panels.length - 1;
      const mark = (at: number) => steps.forEach((s, i) => s.toggleAttribute("data-active", i === at));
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
          onUpdate: (self) => mark(Math.round(self.progress * last)),
        },
      });
      panels.slice(1).forEach((panel, i) => {
        tl.to(panels[i] ?? [], { autoAlpha: 0, y: -40, scale: 0.97 }, i).fromTo(panel, { autoAlpha: 0, y: 40, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1 }, i);
      });
      return () => steps.forEach((s) => s.removeAttribute("data-active"));
    });

    return () => mm.revert();
  }, []);
  return null;
}
