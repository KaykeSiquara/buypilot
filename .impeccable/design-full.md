---
name: S-BuyPilot
description: A purchasing agent for small businesses, where every figure carries its source.
colors:
  teal-ink: "#06525c"
  teal-ink-deep: "#043d44"
  teal-wash: "#dcebe9"
  paper: "#f7f9f8"
  card: "#ffffff"
  paper-sunken: "#ebf0ee"
  ink-muted: "#2f6d76"
  rule: "#cfdcda"
  rule-strong: "#7fa3a6"
  night-paper: "#04181b"
  night-card: "#08262a"
  night-ink: "#e3efee"
  night-ink-muted: "#a3c4c6"
  night-teal: "#7cd4cc"
  night-band: "#0b3a40"
typography:
  display:
    fontFamily: "Epilogue, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 6.4vw, 5rem)"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.045em"
  headline:
    fontFamily: "Epilogue, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 3.6vw, 2.75rem)"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Epilogue, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 500
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Epilogue, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    fontFeature: "\"tnum\" 1"
rounded:
  sm: "0.25rem"
  md: "0.5rem"
  lg: "0.875rem"
  full: "999px"
spacing:
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
  "7": "3rem"
components:
  button-primary:
    backgroundColor: "{colors.teal-ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "0 1.75rem"
    height: "3.25rem"
  button-primary-hover:
    backgroundColor: "{colors.teal-ink-deep}"
  tool-chip:
    backgroundColor: "{colors.teal-wash}"
    textColor: "{colors.teal-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.125rem 0.5rem"
  product-frame:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.lg}"
  band:
    backgroundColor: "{colors.teal-ink}"
    textColor: "{colors.paper}"
---

# Design System: S-BuyPilot

S-BuyPilot is built on S-System: components come from `@kaykesiquara/s-system`
and this world sets their variables on `.ss-root` in `src/app/globals.css`.

## Overview

**Creative North Star: "The Receipt" (O Comprovante)**

Every figure on screen can be traced to the line of the quote it came from, so
the interface looks like a stamped receipt: one ink on clean paper, numbers in
columns, nothing decorative standing between the buyer and the evidence. The
agent's work is shown, not dramatised; its tool names appear as small mono
labels, the way a receipt prints its codes.

Density is moderate on the home and high in the demo, where the comparison is a
real table. Persuasion comes from showing the product's actual result, worked
out by the same code the demo runs, never from illustration.

**Key Characteristics:**
- One teal ink on near-white paper by day; teal light on deep green-black by night.
- Light display weight (400) with tight tracking; figures in tabular numerals.
- Mono only for what is code or data: tool names, the decision log's actors.
- Real product UI as the picture; no stock imagery, no gradients as decoration.

## Colors

A single-ink palette: teal does the text, the accent and the dark band.

### Primary
- **Teal Ink** (#06525c): body text, primary buttons, the dark band and focus rings in the light theme.
- **Deep Teal** (#043d44): primary button hover.
- **Teal Wash** (#dcebe9): tool-name chips, subtle selected states.

### Neutral
- **Paper** (#f7f9f8): page background; text on the band and on primary buttons.
- **Card** (#ffffff): the product frame and S-System surfaces.
- **Sunken Paper** (#ebf0ee): bars of frames, track of the proof bars.
- **Muted Ink** (#2f6d76): secondary text, leads, notes.
- **Rule** (#cfdcda) and **Strong Rule** (#7fa3a6): dividers and control borders.

### Dark theme
- **Night Paper** (#04181b), **Night Card** (#08262a), **Night Ink** (#e3efee), **Night Muted** (#a3c4c6), **Night Teal** (#7cd4cc) as the accent, **Night Band** (#0b3a40).

### Named Rules
**The One Ink Rule.** Teal is the only hue besides S-System's status colours (danger, warning, success). Red appears only on risk badges, so it is never used for decoration.

## Typography

**Display Font:** Epilogue (with ui-sans-serif, system-ui)
**Body Font:** Epilogue
**Label/Mono Font:** JetBrains Mono

**Character:** Epilogue at weight 400 reads calm and editorial at large sizes; JetBrains Mono carries the machine's voice in small doses.

### Hierarchy
- **Display** (400, clamp(2.5rem, 6.4vw, 5rem), 1.02): the home's h1 only.
- **Headline** (400, clamp(1.75rem, 3.6vw, 2.75rem), 1.1): every section h2, including the band.
- **Title** (500, 1.1875rem): step titles.
- **Body** (400, 1.0625rem, 1.55): leads and step text, measure capped near 36–40rem.
- **Label** (mono, 0.75rem): tool names and actors in the decision log.

### Named Rules
**The Tabular Rule.** Every number is set with tabular figures (`font-feature-settings: "tnum"`), so columns of money line up.

## Layout

Content sits in one container: `min(76rem, 100% - 2 × clamp(1.25rem, 4vw, 3rem))`, with the gutter outside the text box so text, header and footer share one left edge (112px at 1440px wide). From 64rem up, the hero fills the first screen under the 4.5rem header and each home section fills one screen; splits use a 12-column grid with a 1.5rem gutter, the right column starting at column 8. On a phone everything is one column and the main call to action spans the width.

The demo: from 64rem a two-column grid, work on the left and a sticky 22rem column with the order and progress on the right. Below 64rem the progress becomes a bar fixed to the bottom of the screen while the agent runs.

## Elevation & Depth

Flat by default, with tonal layering (paper, card, sunken paper). One lifted object: the product frame on the home.

### Shadow Vocabulary
- **Frame lift** (`0 1px 2px rgb(4 40 45 / 0.08), 0 28px 56px -28px rgb(4 40 45 / 0.35)`): the home's product frame only.
- **Bottom bar** (`0 -12px 32px -16px rgb(4 40 45 / 0.35)`): the demo's fixed progress bar on a phone.

## Shapes

Gently rounded: 0.5rem on controls, 0.875rem on frames and cards, full pills on status badges. Dividers are 1px rules; no one-sided accent stripes.

## Components

### Buttons
- **Shape:** gently rounded (0.5rem).
- **Primary:** Teal Ink background, Paper text, 3.25rem tall, 1.75rem side padding.
- **Hover / Focus:** lifts 1px on hover and presses 1px on click (120ms); a 2px focus ring in the accent, 2px offset.
- **Secondary / Ghost:** S-System's variants, recoloured by the tokens.

### Tool chip
Mono label on Teal Wash, 0.25rem radius: the name of the tool the agent called.

### Product frame
A Card surface with a sunken title bar, the demo's real totals, the serious risk badge and an inert "Approve sending" button, lifted with the frame shadow. It enters once on load (rise 700ms, ease-out).

### Navigation
Brand on the left, links and preferences on the right in one 4.5rem row on desktop; on a phone brand and preferences share a row and the links scroll on their own row. Links underline on hover. The theme toggle shows only its icon below 30rem.

### Proof bars
Each eval figure is a row of a real table with a 0.5rem pill bar whose filled length equals the percentage.

## Do's and Don'ts

### Do:
- **Do** show the product's real output (computed by the demo's own code) wherever a picture is needed.
- **Do** keep every money value in tabular figures and every quoted value traceable to its source.
- **Do** keep the hero h1 naming the product and its buyer.

### Don't:
- **Don't** add a second accent hue; status colours carry meaning only.
- **Don't** use eyebrow labels above headings or gradient text.
- **Don't** use mono type for prose; it is for code and data.
