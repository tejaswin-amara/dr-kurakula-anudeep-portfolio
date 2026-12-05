# Improvement plan: build on v1, take the good parts of v2

Status: proposal for the owner (6 Dec 2026). Base: `main` = PR #33 (v1). v2 is kept in git history (`1da2a9c`, PRs #35, #39 to #41) and is used as a parts bin, not as the target.

Evidence came from four read-only audits of v1 (startup, motion, alignment and responsive, what to port). Everything below was measured or read in the code; items that were not measured are marked.

## 1. Where v1 stands

| Area                | Finding                                                                                                                                                                                                                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lab speed           | Lighthouse performance 100 on all pages, CLS 0, mobile LCP 0.8 to 1.9 s. No flash of unstyled or hidden content in the first 2 s.                                                                                                                                                                                                                        |
| Real-browser weight | Lighthouse hides it (it sets `webdriver`, so the scroll libraries never load). A real desktop loads `scroll-motion` (GSAP + Lenis, 136 KB raw, 45 KB transferred) on every page, `anime-lite` (18.5 KB gz) on `/` and `/research` even on phones, and about 147 KB gz of React chart code on `/research/hess-protection`. Built JS is roughly 228 KB gz. |
| Motion              | Mature and safe: the default is the finished state; reduced motion, print and no-JS never hide content. Native view transitions, the scroll-driven trace and the nav pip are better than v2's. The cost is the libraries and five scattered inline scripts.                                                                                              |
| Layout              | No horizontal overflow on 84 route and viewport pairs. Remaining problems are rhythm and consistency (below).                                                                                                                                                                                                                                            |
| Content truth       | Home shows "Former Research Associate ... DRDO CAS" (v2 review: wrong title, project is DRDO-CARS) and "13 Published papers", which counts 4 hidden student papers and 1 under review (true: 8 published, 4 accepted, 1 under review).                                                                                                                   |

Keep as is: the 1200 px wrap and gutter, the Fraunces and Geist pairing, dark and light palettes, the teaching table to cards on phones, the case-study table scrollers, StatTile, the mini diagrams, the trace line and view transitions, the `rv-wait` and `beforeprint` handling.

## 2. Phases (each ships alone, each ends with the full gate)

Gate for every phase: `npm run verify`, `npm run knip`, `npm run size`, the full Playwright suite, plus a Lighthouse pass and screenshots at 320, 390, 768, 1280 and 1440 in light and dark before merge.

### P0. Content truth (hours, low risk)

1. Replace the home line "Former Research Associate ... DRDO CAS" with text derived from `experience.json` (Junior Research Fellow, DRDO-CARS).
2. Add `src/lib/facts.ts` paper counts from v2 (`paperCounts`), change the stat to 8 published, and show 4 accepted and 1 under review in the detail line. Port `tests/counts.test.ts` and `tests/facts.test.ts`.
3. Add `docs/THESIS_ERRATA.md` and `docs/OPEN_ITEMS.md` (docs only). Unresolved CV and certificate differences (CGPA 8.29 against 8.24, GCET end date) stay with the owner.

### P1. Safety net first (low risk)

Port `tests/stress.spec.ts` (320 px overflow, forced colours, keyboard walk) and a contrast test adapted to v1's colour variables. Later phases then change things with a net underneath.

### P2. Startup (measured gains; mostly low risk)

| #   | Change                                                                                                                            | Gain                                                                   | Risk                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | Stop loading GSAP and Lenis everywhere: load `scroll-motion` only where CSS `animation-timeline` is missing, then remove it in P3 | about 45 KB transferred and parse time per desktop page                | medium (smooth-scroll feel changes; owner decision, section 4) |
| 2   | Load `EfficiencyBars` (React, motion, d3) only when the figure nears the viewport, then replace it with static SVG in P3          | up to about 147 KB gz on `/research/hess-protection`                   | low to medium                                                  |
| 3   | Load `anime-lite` on first intersection and never on touch                                                                        | about 18 KB gz and one request on `/`                                  | low                                                            |
| 4   | Fold `MiniIcon.css` (4.3 KB) and `pages.css` (5.3 KB) into one bundle or inline them; regenerate CSP hashes                       | two fewer render-blocking requests, about 100 to 300 ms on slow mobile | low                                                            |
| 5   | Subset Fraunces latin (62 KB); keep `SOFT` only if the hero `settle` needs it                                                     | 25 to 35 KB                                                            | medium (hero animation uses the axis)                          |
| 6   | Metric-matched fallback (`size-adjust`) for Fraunces; keep `font-display: swap`                                                   | LCP render delay about 290 ms on throttled mobile                      | low to medium                                                  |
| 7   | Cache headers: HTML `Cache-Control`, mirror the immutable `_astro` rule in `vercel.json` if Vercel is used                        | repeat visits                                                          | low                                                            |

Not measured: the real-user effect of items 1 to 3 on a laptop (Lighthouse cannot show it). Measure before and after with a Playwright run that does not spoof `webdriver`.

### P3. Motion (the main port from v2)

1. Port v2's `src/lib/motion.ts` (`canMove()`, one `initMotion`, `data-rv` reveals) and fold the inline scripts in `BaseLayout.astro` and `index.astro` into it. Keep v1's `rv-wait` and `beforeprint` behaviour.
2. Remove `gsap`, `lenis`, `animejs` and `motion` from `package.json`; delete `scroll.ts`, `scroll-motion.ts`, `anime-lite.ts` and the `.gs-trace` fallback. Replace the mini-flow sequence with CSS and the Web Animations API.
3. Replace the live bklit chart with the static SVG already used, plus a CSS hover read-out. This removes about 450 KB raw.
4. Port v2's `graph-entrance.ts` (4 KB, WAAPI) for the work graph and cut the 2 to 5 s tail of looping signal and halo animations to a single settle of about 1.2 s.
5. Count-up: reserve a fixed-width `tabular-nums` box instead of swapping DOM (removes the 0.0075 mobile layout shift on hess-protection).
6. Hover states animate only opacity and transform (buttons and nav currently transition `box-shadow` and `filter`).
7. Investigate the 1 to 3 `.rv-wait` elements left after a fast jump-scroll (observed once, cause not found); add a jump-scroll test.
8. Tests: delete the Lenis and GSAP cases in `scroll.spec.ts` (keep the anchor-offset test), delete `live-chart.spec.ts`, update `diagrams-mini.spec.ts`, extend `motion.spec.ts` (reduced motion, no-JS, print, CLS under 0.01), keep `inline-js.test.ts`.

### P4. Alignment and rhythm (CSS and small components)

Ranked by visual impact. File references are in `global.css` unless noted.

1. **Page heads and sections:** one `PageHead` pattern (port v2's `PageHeader` idea: eyebrow slot always reserved, fixed padding) and one `--section-y` token (64 px desktop, 48 px phone) used by `.node`, `.case-section` and `.contact-band`. Today page-head heights range from 274 to 684 px and section padding is 24, 48, 64 or 96 px.
2. **Heading scale:** h2 at most `--step-3`, case-study h1 at `--step-4` (today it is 42 px, equal to its own h2s), threads on `/research` get an h3 token.
3. **One left edge:** hero and page heads sit at the wrap edge, trace pages indent to the trace gutter, the footer has a third edge. Align trace content and footer to one edge (`.traced`, `--trace-pad`, `--trace-x`, `.footer-grid`).
4. **Hero at 768 to 1100 px:** the graph leaves a dead strip and about 90 px of empty space; fill the width or trim `.hero` bottom padding. On `/research` rows use `align-items: start`.
5. **Case-study head:** cap `.case-head .lead` at body size (12 lines at 320 px today) and drop the repeated subtitle.
6. **Header at 320 px:** five nav items fit one row (smaller gap and size at 360 px and below); "Contact" is orphaned today.
7. **Tap targets:** 44 px minimum for the CV button (36 px), "On this page" links (34), the diagram summaries (24) and the DOI and BibTeX links (26 wide).
8. **Equal card heights** for patents on `/publications`.
9. **Work-graph labels:** `paint-order: stroke` halo so wires do not cut labels; equation 4.11 gets a visible scroll cue on phones.
10. **Measure:** apply `--measure: 64ch` to `.measure`, `.cv-entry` and `.pub-card` text (lines run 85 to 105 characters).

### P5. Optional, owner decides first

| Item                                                               | Note                                                                                                                                           |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Work graph v2 (Graphify clusters, roomier layout, no region fills) | About 900 lines plus a build-time Python step (`uv`). v1's map is acceptable; choose whether to port it and whether it stays on the home page. |
| Theme toggle (system, light, dark)                                 | v1 follows the system only. Needs a hashed inline script and CSP check.                                                                        |
| Source Serif 4 in place of Fraunces                                | Changes the look and needs the owner's taste call.                                                                                             |
| `/news` page                                                       | v1 has none (404). Content in v2 awaits approval.                                                                                              |
| Ask assistant, Vercel functions, admin rework                      | Large and tied to a hosting decision. Do not port by default.                                                                                  |

## 3. Not to port

The v2 Tailwind token rewrite (`tokens.css`, `site.css`, `SiteLayout`, `recipes.ts`): it re-skins every page. Take ideas only (the OKLCH values, the PageHeader and Section structure, type ratios h1 52 px over h2 32 px). Also not: the Vercel and `api/admin` rework that deletes the working Cloudflare worker, the `.figma/` files, and any v2 copy marked "awaiting the author's approval".

## 4. Decisions needed from the owner

1. Lenis smooth scroll: remove it (native scroll, less JS, no wheel takeover; recommended) or keep it.
2. Fraunces: keep with subsetting, or switch fonts.
3. Port the v2 work graph, or keep v1's map?
4. Add a theme toggle?
5. Does Ask or Vercel come back? If not, the P0 to P4 plan needs nothing from them.

## 5. Suggested order and size

P0 (hours), P1 (half a day), P2 (one day), P3 (two to three days, largest and most valuable), P4 (one to two days), then P5 as chosen. One PR per phase, each with before and after Lighthouse and screenshots.
