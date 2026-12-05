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

<!-- impeccable:design-map -->
Name: S-BuyPilot
Colors: primary: teal-ink #06525c; neutral: paper #f7f9f8; primary: teal-wash #dcebe9; primary: night-teal #7cd4cc; neutral: ink-muted #2f6d76
Fonts: Epilogue (display, headline, title, body); JetBrains Mono (label)
Spacing: 2 0.5rem, 3 0.75rem, 4 1rem, 5 1.5rem, 6 2rem, 7 3rem
Radius: sm 0.25rem, md 0.5rem, lg 0.875rem, full 999px
North Star: "The Receipt" (O Comprovante)
Rules:
- The One Ink Rule. Teal is the only hue besides S-System's status colours (danger, warning, success).
- The Tabular Rule. Every number is set with tabular figures (`font-feature-settings: "tnum"`), so columns of money line up.
Elevation:
- Frame lift: 0 1px 2px rgb(4 40 45 / 0.08), 0 28px 56px -28px rgb(4 40 45 / 0.35)
- Bottom bar: 0 -12px 32px -16px rgb(4 40 45 / 0.35)
Don't:
- Don't add a second accent hue; status colours carry meaning only.
- Don't use eyebrow labels above headings or gradient text.
- Don't use mono type for prose; it is for code and data.
Do:
- Do show the product's real output (computed by the demo's own code) wherever a picture is needed.
- Do keep every money value in tabular figures and every quoted value traceable to its source.
- Do keep the hero h1 naming the product and its buyer.
Map: src/app/globals.css
Full: .impeccable/design-full.md (read a section when you need its detail)
