# PR Verification Evidence

- **Project:** Dr. Kurakula Anudeep — Academic & Research Portfolio
- **Linear Project:** `P-CAM-4` (`CAM-44`–`CAM-49`)
- **Live Edge Deployment:** https://dr-kurakula-anudeep.vercel.app (Vercel only, ADR 0007)

## Completed Gates & Verified Metadata

- **Architecture:** `docs/adr/0001-astro-ssg.md`, `0002-cloudflare-workers-static-assets.md` (superseded), `0003-pii-redaction-and-public-cv.md`, `0007-hosting-on-vercel-only.md`, `docs/STRIDE.md`, `docs/slo.yml`.
- **Verified External DOIs (5/5 Live):**
  - `10.1007/s13369-026-11127-y` — _Arabian Journal for Science and Engineering_ (Springer Nature, 2026)
  - `10.1002/est2.70436` — _Energy Storage_, Vol. 8, Issue 5 (Wiley, 2026; co-authored with Muzaffar Naveed)
  - `10.1002/ente.70569` — _Energy Technology_, Vol. 14 (Wiley, 2026)
  - `10.1007/978-3-032-10753-4_30` — _Data Science and Applications_ / ICDSA (Springer Nature Switzerland, 2026 — Best Paper Award)
  - `10.1109/IC363308.2025.10956600` — IEEE IC3 2025
- **Content & PII Hygiene:** Reconciled against official JNTUA/JNTUH/BITS/DRDO certificates and revised Ph.D. thesis; `.gitignore`, `.gitleaks.toml`, and `tests/bibtex.test.ts` block sensitive identifiers.
- **Sanitized Public CV Export:** Printable `/cv` route (`src/pages/cv.astro`) + automated Playwright PDF export script (`scripts/export-cv-pdf.mjs`, run by `npm run build:pdf` in CI).
- **Supply Chain:** every `uses:` in `.github/workflows/ci.yml` is pinned to a 40-character commit SHA (`actions/checkout` v7.0.1, `actions/setup-node` v7.2.0, `actions/cache` v5.1.0, `actions/upload-artifact` v4.6.2, `gitleaks/gitleaks-action` v2.3.9). `renovate.json` keeps npm packages and those digests current. CI runs `npm audit --omit=dev --audit-level=moderate` and `npm audit --audit-level=high`, then `npm run knip`.
- **Vercel deployment:** project `dr-kurakula-anudeep`, static `dist/` plus the admin Vercel Functions; security headers in `vercel.json`. CI deploys after the checks pass (`deploy-vercel` job, off until `VERCEL_CI_DEPLOY=true`; see README and `docs/LAUNCH_CHECKLIST.md`).
- **Hosted admin hardening:** password hash floor of 100,000 PBKDF2 iterations, login rate limit, streamed body caps, `Sec-Fetch-Site` check, PII and enum validation, `no-store` and `noindex` on `/admin` and `/_admin/*`, Production-only. Threat model: `docs/STRIDE.md`.

## Verification (current `main`, `a00ad12`, includes `28fa2f9`)

| Check                                                                                       | Result                                             |
| :------------------------------------------------------------------------------------------ | :------------------------------------------------- |
| `npm run verify` (Biome, `astro check`, Vitest, build)                                      | 0 errors; 142 Vitest tests passed; 12 pages built  |
| `npm run knip`                                                                              | no unused files or exports                         |
| `npm run size`                                                                              | 12 pages within the 15 KB inline JavaScript budget |
| Playwright (axe light and dark, admin axe, placement, motion, quality, responsive, figures) | 261 passed                                         |

## Architecture notes (ADR 0006, Accepted)

- **Motion loads on demand.** `scroll.ts` loads GSAP, ScrollTrigger and Lenis (`scroll-motion.ts`) and `miniflow.ts` loads Anime.js (`anime-lite.ts`) only for visitors who get the motion. JavaScript downloaded on `/`: 183.1 KB before, 7.0 KB under reduced motion, 52.6 KB on a touch screen (Anime.js only), 185.8 KB on a desktop with a fine pointer. Tests: `tests/scroll.spec.ts`.
- **Figure flow.** `miniflow.ts` plays once (about 3 s, inside WCAG 2.2.2's 5 s) and again on hover or focus. It never loops, so it has no pause control.
- **Interactive chart.** `EfficiencyBars.tsx` (bklit-ui) is client-only on `/research/hess-protection`, with the static SVG and data table as fallback. Under reduced motion its tooltip, date pill, indicator and dot snap to the hovered bar (WCAG 2.3.3, `tests/live-chart.spec.ts`).
- **Strict CSP.** No built page carries a `style=""` attribute; `tests/quality.spec.ts` checks all 12 routes.
- **Hosted admin lockdown.** The hosted `/admin` edits only non-executable content: `src/data/*.json`, `src/styles/*.css`, `public/robots.txt` and `public/img/*`. `.astro`, `src/lib/site.ts` and Markdown pages answer 403 and are not listed. Local `npm run admin` keeps the wider allowlist. `experience[].href` must be a site path or HTTPS, and `SESSION_SECRET` must be at least 32 characters. Image replace now checks the current blob version.
- **Deploy secrets.** `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are set on the `Pull Vercel project settings` and `Deploy to Vercel` steps only, not the whole job (`tests/audit.test.ts`).
- **Hash decoding.** `publications.astro` wraps `decodeURIComponent(location.hash)` in try/catch, so a malformed hash no longer throws (`tests/quality.spec.ts`).
- **CI hardening.** All four workflows run `harden-runner` (egress audit) and check out with `persist-credentials: false`; the `deploy-vercel` job included.

## Build output

`dist/` holds 39 files (868 KB) and 12 HTML pages. CSS is scoped to the routes that use it. Bytes of CSS a page loads, linked and inlined, before and after the split:

| Route                       | Before |  After |
| :-------------------------- | -----: | -----: |
| `/`                         | 63,677 | 55,243 |
| `/contact`                  | 63,677 | 43,938 |
| `/publications`             | 63,677 | 43,938 |
| `/cv`                       | 63,677 | 46,191 |
| `/teaching`                 | 63,677 | 46,120 |
| `/research/hess-protection` | 63,677 | 54,271 |
