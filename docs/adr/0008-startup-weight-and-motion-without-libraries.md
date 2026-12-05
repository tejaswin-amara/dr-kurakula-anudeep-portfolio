# ADR 0008: Startup weight, and motion without an engine

- **Status:** Accepted
- **Date:** 2026-12-05
- **Supersedes:** ADR 0006 (motion, scroll and interactive-chart libraries)

## Context

ADR 0006 added four libraries at the owner's request. Lighthouse never showed their cost, because it sets
`navigator.webdriver` and so the scroll libraries never load. A real desktop browser downloaded GSAP,
ScrollTrigger and Lenis (136 KB raw) on every page, Anime.js (47 KB raw) on the home page and `/research`
even on phones, and React, `motion`, d3 and bklit-ui (about 450 KB raw) on `/research/hess-protection`.
The improvement plan (P2 and P3) measured this on a Playwright run that does not hide `webdriver`.

## Decision

1. **Keep Lenis smooth scroll** (owner decision, the feel is wanted) and make it cheap. It is requested
   only for a fine pointer without reduced motion, after the page has loaded and gone idle or at the first
   wheel or key press, and it runs on its own frame with no GSAP. The anchor offset and the wheel
   exceptions for tables and equation scrollers are unchanged.
2. **Remove `gsap`, `animejs`, `motion`, React, bklit-ui and their helpers** (`react-dom`, `clsx`,
   `tailwind-merge`, `tailwindcss`, `@tailwindcss/vite`, `d3-scale`, `d3-shape` and the type packages).
   The ScrollTrigger trace fallback goes: a browser without CSS `animation-timeline` shows the finished
   wire. The figure flow is CSS plus the Web Animations API and plays once. The efficiency chart is the
   static SVG with a CSS `:hover` read-out.
3. **One motion module.** `src/lib/motion.ts` has `initMotion()` and a `canMove()` guard (not
   `webdriver`, not reduced motion) and replaces the scattered inline scripts. `rv-wait`, `rv-in` and the
   `beforeprint` handling stay. A scroll sweep reveals elements a jump scrolled past (see below).
4. **Startup.** Small stylesheets (under 8 KB) are inlined by Astro (`assetsInlineLimit`), which hashes
   inline styles for the CSP, so a page has one external stylesheet. Fraunces Latin is subset (62 KB to
   44 KB, both axes kept: the hero settle needs SOFT, and narrowing wght changed glyph edges, so it is
   not pixel-identical) and has a metric-matched fallback (`size-adjust`).

## Consequences

- Positive: JavaScript transferred on a desktop home page falls from 71 KB to about 10 KB, and the page
  makes about half the requests (measured, see the pull request).
- Positive: `rv-wait` elements left hidden after a jump scroll are fixed. The cause was
  `IntersectionObserver`, which reports only changes: an element carried from below the trigger line to
  above the viewport between two callbacks never changes state. The sweep in `inview.ts` reveals every
  waiting element whose top has passed the viewport edge.
- Negative: a visitor on a laptop still gets Lenis (14 KB, late). Accented capital letters are not in
  the Fraunces subset and fall back until it is rebuilt (command in `fonts.css`).
- Raising `assetsInlineLimit` also inlines any hoisted script under 8 KB that has no imports. Those count
  toward the 15 KB inline-JS budget (`npm run size`).

## Reversal

Put the removed packages back and restore `scroll.ts`, `scroll-motion.ts`, `miniflow.ts` and the live
chart from the git history before this change. The plan is in ADR 0006.
