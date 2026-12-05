# ADR 0006: Motion, Scroll and Interactive-Chart Libraries

- **Status:** Superseded by ADR 0008 (GSAP, Anime.js, motion, React and bklit-ui removed; Lenis kept). Was: Accepted on 2026-12-04. The owner approved GSAP's Standard "no charge" licence for this non-commercial academic portfolio (see Consequences).
- **Date:** 2026-12-03
- **Supersedes:** part of ADR 0004, decision 1 ("No chart code reaches the browser")

## Context

The owner asked for four libraries on the site: Anime.js, Lenis, GSAP and bklit-ui. Each does a different job here. The site has a strict CSP, a 15 KB inline-JS budget, WCAG 2.2.2 and 2.3.3 tests, and a rule that the static page is the default.

## Decision drivers

| Driver                                     | Target / measured                                                                                                                                                                                                     |
| :----------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WCAG 2.2.2 (pause), 2.3.3 (reduced motion) | Nothing loops: the figure flow plays once (about 3 s) and again on hover or focus; reduced motion gets the final state. Tested in `quality.spec.ts`, `diagrams-mini.spec.ts`, `scroll.spec.ts`, `live-chart.spec.ts`. |
| Strict CSP (no `style=` attributes)        | React islands are never server-rendered. Test: built page has no `style="`.                                                                                                                                           |
| First load                                 | Inline JS under 15 KB per page (`npm run size`). Heavy code loads on approach (bklit) or only for visitors who use it (scroll, Anime.js).                                                                             |
| Licence                                    | MIT, ISC or an explicit decision.                                                                                                                                                                                     |

## Considered options

| Option                          | Pros                                                                                                                                                                                                                                                                | Cons                                                                                                                                                                                                                                                           | Reversal cost                  |
| :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------- |
| Do nothing (CSS only)           | Zero JS, nothing to audit                                                                                                                                                                                                                                           | No sequenced figure flow, no cross-browser trace, no hover chart                                                                                                                                                                                               | none                           |
| One engine only (Anime.js)      | Smaller                                                                                                                                                                                                                                                             | Owner asked for all four; Anime has no ScrollTrigger or smooth scroll                                                                                                                                                                                          | low                            |
| **All four, each with one job** | Anime.js plays the figure flow once and on hover; Lenis smooths the wheel; GSAP drives Lenis's frame and scrubs the trace where CSS timelines are missing (the count-up is a native `requestAnimationFrame` ease, no library); bklit-ui gives one interactive chart | About 136 KB min of GSAP, ScrollTrigger and Lenis, fetched only by a fine pointer without reduced motion (or a browser lacking CSS scroll timelines), 47 KB of Anime.js for visitors who see the figures, and 450 KB on the HESS page only (React, motion, d3) | low: each is behind one module |

## Decision outcome

Chosen: **all four, each with one job**, because the owner asked for them and each is isolated:

- `src/lib/miniflow.ts` (Anime.js, figures) and `src/lib/scroll.ts` (Lenis and GSAP, with the libraries in `scroll-motion.ts`) are single entry points. Both load their library with a dynamic `import()` after the reduced-motion, automation and pointer checks, so reduced-motion visitors download no motion library (7 KB of page JS against 183 KB before) and touch screens download only Anime.js (53 KB).
- `src/lib/live-charts.ts` loads React and the vendored bklit-ui `BarChart` (`src/components/bklit/`, MIT, copied with import paths changed and the tooltip dot, indicator and date pill made to snap under reduced motion) only when the figure nears the viewport. The static SVG, legend and data table stay as the default and the fallback.
- Tailwind is scoped to the vendored folder (`src/styles/bklit.css`, `source(none)` plus one `@source`), with no preflight.
- `MotionConfig reducedMotion="user"` wraps the chart. Lenis runs only for a fine pointer without reduced motion; GSAP work sits in `gsap.matchMedia`.

## Consequences

- Positive: nothing loops, so no pause control is needed; trace works in Firefox; interactive tooltip chart.
- Negative / debt: JS weight rose for visitors who get the motion (about 186 KB on a desktop home page against 183 KB before, because it now splits into chunks; 450 KB on one page when its chart loads); vendored bklit files must be re-synced by hand; `scan_motion.py` flags them under A001 because it checks per file, not per tree.
- **GSAP licence: accepted.** GSAP ships under GreenSock's "Standard no charge" licence, not an OSI licence. It is free for a non-commercial academic site like this one, but it forbids building products that compete with GreenSock's visual-animation tools. The owner approved it on 2026-12-04; the pipeline policy's REVIEW rating for it is resolved by this ADR. Swap path if that ever changes: Anime.js can replace the trace (with a small scroll handler), and Lenis would then use its own `autoRaf`. The count-up already needs no library.
- `CaseStudy.astro` keeps a window `scroll` listener (active-section links). Lenis scrolls the real page, so the listener still fires, and `scan_motion.py` A004 is a heuristic miss. Re-check if Lenis ever moves to a wrapper element.
- The deploy job in `ci.yml` now runs `harden-runner` in audit mode, with the same pinned SHA as the other workflows.

## Reversal plan

1. `npm uninstall gsap lenis`, delete `src/lib/scroll.ts`, `src/lib/scroll-motion.ts` and the `initScroll` import in `BaseLayout.astro`. The count-up is already native, so nothing to restore. To keep the trace in browsers without CSS timelines, drive `--fill` from a small scroll handler or Anime.js.
2. Delete `src/components/bklit/`, `EfficiencyBars.tsx`, `live-charts.ts`, `bklit.css`, the `live` slot in `Figure.astro`, then `npm uninstall react react-dom motion d3-scale d3-shape clsx tailwind-merge tailwindcss @tailwindcss/vite`.
3. Estimated cost: about an hour.

## Verification

`npm run verify`, `npm run knip`, `npm run size`, and the full Playwright suite. Re-check this ADR when GSAP's licence changes or at the next dependency review.
