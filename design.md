# Design — Tech Memo

A locked design system for `techmemo.cc` (Vietnamese translation of Ruan Yifeng's weekly technology newsletter). Every page redesign reads this file before emitting code. Do not regenerate per page — extend or amend this file when the system needs to grow.

## Genre
editorial

## Macrostructure family
- Home / Discovery pages: `Index-First` with a 2-column broadsheet Lead Story (latest issue + cover image) above a hairline-ruled editorial index with topic filters.
- Content / Reader pages: `Long Document` (`65ch` measure) paired with a sticky left Table of Contents rail on desktop and a collapsible `<details>` TOC on mobile.
- Archive / Info pages: `Index-First` (Archive) and `Long Document` (About).

## Theme — Newsprint Broadsheet (Default: Light)
Light mode is the default surface; dark mode is warm charcoal (never pure black or pure white).

### Light (Default)
- `--color-paper`:       `oklch(96.5% 0.011 82)`
- `--color-paper-2`:     `oklch(93.5% 0.014 80)`
- `--color-ink`:         `oklch(18% 0.012 65)`
- `--color-ink-2`:       `oklch(38% 0.011 68)`
- `--color-muted`:       `oklch(52% 0.010 70)`
- `--color-rule`:        `oklch(83% 0.012 78)`
- `--color-rule-strong`: `oklch(24% 0.012 65)`
- `--color-accent`:      `oklch(50% 0.19 28)`
- `--color-accent-ink`:  `oklch(97% 0.008 82)`
- `--color-focus`:       `oklch(50% 0.19 28)`

### Dark
- `--color-paper`:       `oklch(15% 0.010 65)`
- `--color-paper-2`:     `oklch(19% 0.011 65)`
- `--color-ink`:         `oklch(93% 0.009 80)`
- `--color-ink-2`:       `oklch(75% 0.009 78)`
- `--color-muted`:       `oklch(60% 0.008 75)`
- `--color-rule`:        `oklch(30% 0.010 68)`
- `--color-rule-strong`: `oklch(86% 0.009 80)`
- `--color-accent`:      `oklch(65% 0.17 30)`
- `--color-accent-ink`:  `oklch(14% 0.010 65)`
- `--color-focus`:       `oklch(68% 0.17 30)`

## Typography
All faces support full Vietnamese diacritics via Google Fonts.
- Display: `Newsreader`, weight 500–700, style `normal` (italic headers forbidden globally)
- Body:    `IBM Plex Sans`, weight 400 (light) / 400 (dark, antialiased)
- Outlier: `IBM Plex Mono`, weight 400–600 (issue numbers, dates, reading time, metadata, code, kbd shortcuts)
- Display tracking: `-0.02em` to `-0.03em`
- Type scale anchor: `--text-display: clamp(2.05rem, 4.5vw, 3.5rem)`

## Spacing
4-point named scale in `src/styles/tokens.css`. Pages use named tokens (`var(--space-md)`), never ad-hoc magic numbers.

## Motion
- Easings: `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`, `--ease-in: cubic-bezier(0.7, 0, 0.84, 0)`, `--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1)`
- Reveal pattern: quiet instant reveal (no fake loading delays, no scroll-jacking).
- Reduced-motion fallback: `@media (prefers-reduced-motion: reduce)` collapses motion to `<= 150ms` opacity-only.

## Microinteractions stance
- Silent success on copy-link (`#` -> `Đã chép` inline, no toast spam).
- Instant `:focus-visible` ring (`2px solid var(--color-focus)`), never animated.
- Hover effects gated behind `@media (hover: hover) and (pointer: fine)` where spatial transform is used; touch targets `>= 44px` on `pointer: coarse`.

## Navigation & Footer
- Nav archetype: `N6` Newspaper Masthead (meta strip, wordmark + tagline, double-hairline nav bar with Home, Archive, About, `⌘K` Search, and Theme toggle).
- Footer archetype: `Ft4` Dense Colophon (wordmark, original/translator attribution, Archive / About / RSS / GitHub links).

## CTA voice
- Primary CTA: solid `--color-ink` fill, `--color-paper` text, `2px` radius, hover shifts to `--color-accent`.
- Secondary / filter CTA: `1px solid var(--color-rule)` hairline button, `2px` radius, active state highlights with `--color-accent`.

## What pages MUST share
- The `Tech Memo` N6 masthead and Ft4 colophon footer.
- The Newsprint OKLCH palette and vermilion accent (`<= 3%` per viewport).
- `Newsreader` + `IBM Plex Sans` + `IBM Plex Mono` type pairing.
- Mobile-first responsive discipline (`overflow-x: clip`, `minmax(0, 1fr)`, single-line interactive affordances, `overflow-wrap: anywhere` on headings).

## Exports

### tokens.css
```css
:root {
  --color-paper:       oklch(96.5% 0.011 82);
  --color-paper-2:     oklch(93.5% 0.014 80);
  --color-ink:         oklch(18% 0.012 65);
  --color-ink-2:       oklch(38% 0.011 68);
  --color-muted:       oklch(52% 0.010 70);
  --color-rule:        oklch(83% 0.012 78);
  --color-rule-strong: oklch(24% 0.012 65);
  --color-accent:      oklch(50% 0.19 28);
  --color-accent-ink:  oklch(97% 0.008 82);
  --color-focus:       oklch(50% 0.19 28);

  --font-display: "Newsreader", Georgia, serif;
  --font-body:    "IBM Plex Sans", ui-sans-serif, system-ui, sans-serif;
  --font-outlier: "IBM Plex Mono", ui-monospace, monospace;

  --space-3xs: 0.25rem;
  --space-2xs: 0.5rem;
  --space-xs:  0.75rem;
  --space-sm:  1rem;
  --space-md:  1.5rem;
  --space-lg:  2rem;
  --space-xl:  3rem;
  --space-2xl: 4.5rem;
  --space-3xl: 6rem;

  --text-xs:      0.75rem;
  --text-sm:      0.875rem;
  --text-md:      1.0625rem;
  --text-lg:      1.25rem;
  --text-xl:      1.55rem;
  --text-2xl:     clamp(1.75rem, 3vw, 2.5rem);
  --text-display: clamp(2.05rem, 4.5vw, 3.5rem);

  --ease-out:    cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in:     cubic-bezier(0.7, 0, 0.84, 0);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-short:   180ms;
  --dur-med:     260ms;

  --radius-sm:   2px;
  --radius-md:   4px;
}
```

### Tailwind v4 `@theme`
```css
@theme {
  --color-paper:       oklch(96.5% 0.011 82);
  --color-paper-2:     oklch(93.5% 0.014 80);
  --color-ink:         oklch(18% 0.012 65);
  --color-ink-2:       oklch(38% 0.011 68);
  --color-muted:       oklch(52% 0.010 70);
  --color-rule:        oklch(83% 0.012 78);
  --color-accent:      oklch(50% 0.19 28);
  --font-display:      "Newsreader", Georgia, serif;
  --font-sans:         "IBM Plex Sans", ui-sans-serif, system-ui, sans-serif;
  --font-mono:         "IBM Plex Mono", ui-monospace, monospace;
}
```

### DTCG `tokens.json`
```json
{
  "color": {
    "paper":  { "$value": "oklch(96.5% 0.011 82)", "$type": "color" },
    "ink":    { "$value": "oklch(18% 0.012 65)", "$type": "color" },
    "accent": { "$value": "oklch(50% 0.19 28)", "$type": "color" }
  },
  "font": {
    "display": { "$value": "Newsreader", "$type": "fontFamily" },
    "body":    { "$value": "IBM Plex Sans", "$type": "fontFamily" },
    "outlier": { "$value": "IBM Plex Mono", "$type": "fontFamily" }
  },
  "space": {
    "md": { "$value": "1.5rem", "$type": "dimension" }
  }
}
```

### shadcn/ui CSS variables
```css
:root {
  --background:         96.5% 0.011 82;
  --foreground:         18% 0.012 65;
  --primary:            50% 0.19 28;
  --primary-foreground: 97% 0.008 82;
  --muted:              93.5% 0.014 80;
  --muted-foreground:   52% 0.010 70;
  --border:             83% 0.012 78;
  --input:              83% 0.012 78;
  --ring:               50% 0.19 28;
  --radius:             2px;
}
```
