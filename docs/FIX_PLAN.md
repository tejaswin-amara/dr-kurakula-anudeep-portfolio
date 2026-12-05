# Audit fix plan and outcome (2 December 2026)

Source list: the "Portfolio audit: improvements and fixes" sheet (37 items).

## Method

- **ECC** (github.com/affaan-m/ecc, MIT): plan, test, implement, review, verify. Every fix started as a failing test (`tests/audit.test.ts`, `tests/quality.spec.ts`, dark-mode and moderate checks in `tests/a11y.spec.ts`), committed before the fix.
- **Ponytail** (github.com/DietrichGebert/ponytail, MIT): use what exists first (platform CSS for motion and view transitions, Astro's built-in CSP, the existing Playwright install for the PDF), write the minimum, never cut security or accessibility, and list what was skipped.
- **Karpathy guidelines** (github.com/multica-ai/andrej-karpathy-skills, MIT): each item has a pass/fail check; changes stay inside the item's scope.

## Outcome

| #   | Item                             | Result                                                                                                                  |
| --- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1   | Astro advisories                 | Astro 7.4.14. `npm audit`: 0 vulnerabilities                                                                            |
| 2   | Dev-tool advisories              | Vitest 5, wrangler 4.170 (since removed, ADR 0007), `ws` pinned >= 8.23 and linkinator's `glob` >= 14.0.7 via overrides |
| 3   | Dark-mode button contrast        | `--on-accent` token; axe now runs in light and dark                                                                     |
| 6   | No git or CI                     | Git initialised; workflow in `.github/workflows/ci.yml` with audit, e2e, Lighthouse and links                           |
| 7   | Tall phone header                | Single scrolling nav row; header not sticky below 40rem                                                                 |
| 8   | iOS zoom on search               | Input at 16 px minimum                                                                                                  |
| 9   | Filter announcements and URL     | `aria-live` status, copy confirmation, `?type=&q=`                                                                      |
| 10  | Experience order                 | Sorted newest first on the page (`byStartDesc`); tested on the rendered page                                            |
| 11  | Title Case, separators           | Sentence case; no middle dots, spaced em dashes or arrows; lint test                                                    |
| 12  | Inline styles, duplicated awards | Classes only; `profile.recognition` is the single source; home figures derived from data                                |
| 13  | CV PDF                           | Built by `npm run build`, linked from /cv                                                                               |
| 14  | 404 indexing                     | `noindex`, no canonical                                                                                                 |
| 15  | Generic home title               | Topic-led title                                                                                                         |
| 16  | Weak a11y gate                   | Fails on any WCAG violation, light and dark, includes 404                                                               |
| 17  | Lighthouse                       | `@lhci/cli` with budgets, run in CI                                                                                     |
| 18  | Link check                       | `linkinator` in CI (replaces the never-run lychee config)                                                               |
| 19  | Orphaned content                 | Projects collection removed                                                                                             |
| 20  | Font payload                     | Latin and Latin Extended subsets only; Geist Mono removed                                                               |
| 21  | Key figures wording              | "8 published papers, plus 4 accepted and 1 under review"; "2 Indian patents"                                            |
| 22  | Card padding                     | Last child margin removed                                                                                               |
| 23  | New tabs, print tip              | Links open in place; tip removed                                                                                        |
| 24  | Charts on phones                 | Narrow build-time variant of every chart                                                                                |
| 25  | Figure 2 gap, 100% bar           | Two panels on linear axes; bar labelled "(ideal)"                                                                       |
| 26  | Placeholder, DOI buttons         | "…"; buttons read "DOI" with the full DOI as label                                                                      |
| 27  | CSP and headers                  | Astro hash-based CSP (no `unsafe-inline` effective), HSTS, COOP; chart inline styles moved to CSS                       |
| 35  | TypeScript 7, knip 6             | knip 6. TypeScript stays on 6: `astro check` does not support 7 yet                                                     |
| 36  | Licence, Node pin                | MIT for code, content all rights reserved; `.nvmrc` and `engines` at Node 22.23.4 (Astro 7 minimum)                     |
| 37  | Hard-coded review date           | Won't do: a data field would go stale the same way                                                                      |

Items 4, 5, 28–34 need the author (see `docs/OPEN_ITEMS.md`).

## Round 2 follow-up

Numbers below refer to the round 2 audit list, not the table above.

- **CI audit:** the two moderate advisories came from linkinator's nested `glob` and `minimatch`. An override moves linkinator to `glob` 14, so `npm audit --audit-level=moderate` runs as a blocking step with no advisories.
- **Trailing slashes:** the host drops them (then `wrangler.jsonc` `drop-trailing-slash`, now `vercel.json` `trailingSlash: false`), so canonical URLs without a slash serve 200.
- **Inline JS budget:** the old size-limit config pointed at `dist/_astro/*.js`, which no longer exists. `npm run size` (`scripts/check-inline-js.mjs`) replaces it and runs in CI after the build.
- **Pre-commit:** lefthook runs Biome on staged files, Vitest and gitleaks. The gitleaks job also runs in CI.
- **Fonts:** Geist Mono is removed. The Fraunces Latin Extended subset is currently pulled only by the rupee sign on the home page.
- **CI hardening:** Node version read from `.nvmrc`, npm and Playwright caches, a concurrency group, job timeout, and retries on the link check.

## Found during verification

- Plot injects inline styles that a strict CSP blocks; caught by the CSP test.
- The content loader reorders experience entries; caught by a screenshot, now tested on the rendered page.
- Equation number overlapping long equations, a clipped chart label, and stray spaces before commas; each now has a test.
- Home Lighthouse performance 89 from the hero text fade-in; removed.
