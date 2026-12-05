# Dr. Kurakula Anudeep — Academic & Research Portfolio

Static academic portfolio built with **Astro** and hosted on **Vercel** (the only host; [ADR 0007](docs/adr/0007-hosting-on-vercel-only.md)).

- **Live URL:** https://dr-kurakula-anudeep.vercel.app

## Quick Start

```bash
npm install
npm run dev
```

## Quality Gates

```bash
npm run verify      # Biome lint/format + Astro typecheck + Vitest unit/PII tests + production build
npm run test:e2e    # Playwright: axe WCAG 2.2 AA (light + dark), responsive, quality checks
npm run knip        # Dead file and unused export check
npm run size        # Inline JavaScript budget: 15 KB per built HTML page (run after build)
npm run og          # Regenerate public/og.png (needs Playwright Chromium)
npm run admin       # Local admin editor (127.0.0.1 only). Hosted version at /admin: see docs/ADMIN.md
npm run admin:hash  # Make the password hash and session secret for the hosted /admin
npm run dev:api     # Run the /api/admin functions locally on 127.0.0.1:4322 (Node 22.18 or later)
```

Node 22 or later is required (`.nvmrc` says 22; `engines` says `>=22`). `npm install` also installs lefthook, whose pre-commit hook runs Biome on staged files, Vitest and gitleaks.

## Deployment (Vercel only)

Astro writes static `dist/` (no adapter). The only server code is the admin: Vercel Functions in `api/admin/` (`/api/admin/*`, and `/admin` through a rewrite to `api/admin/ui`), with their logic in `server/`. `vercel.json` holds the build command, the clean-URL and redirect rules (`/mentorship` and `/group` to `/teaching`, `/experience` to `/about`), the security headers (the header CSP carries `img-src`, `font-src`, `connect-src`, `object-src`, `frame-ancestors`, `base-uri` and `form-action`; the hash-based script and style CSP stays in each page's meta tag), the immutable cache for `/_astro/*`, function limits and `git.deploymentEnabled.main: false`, so **production changes only through the `deploy-vercel` CI job**. Pull requests still get Vercel preview builds, which never run the admin (it answers 503 outside Production). `npm run vercel-build` is `npm run build`, plus the CV PDF when `INCLUDE_CV_PDF=1` (Vercel's own build image has no Chromium, so only CI makes the PDF; the CV page offers "Print or save as PDF" otherwise). `tests/vercel-config.test.ts` checks the file.

The owner steps (create the Vercel project and Upstash, set the Production variables and the GitHub secrets, turn the deploy on) are listed once, in full, in [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md); the admin-specific variables are in [docs/ADMIN.md](docs/ADMIN.md). The `deploy-vercel` job in `.github/workflows/ci.yml` stays **off** until the repository variable `VERCEL_CI_DEPLOY` is `true`; then, after the checks pass on `main`, it runs `vercel pull`, `vercel build --prod` (with Chromium for the CV PDF) and `vercel deploy --prebuilt --prod`. The Vercel token and IDs are set on the pull and deploy steps only.

The canonical origin `https://dr-kurakula-anudeep.vercel.app` is set once, as `site` in `astro.config.mjs`, and repeated only in `README.md`, `SECURITY.md`, `public/robots.txt`, `public/.well-known/security.txt` and `docs/`; `tests/audit.test.ts` fails on any other host. To move to a custom domain later, change all of these together.

Local checks that do not need Vercel: `npm run verify`, `npm run test:e2e`, and `npm run dev:api` (the functions run through plain Node). The functions also run in Vitest as web-standard `Request` and `Response` handlers. Nothing in the repository holds a key.

**Known fallback: `.ts` import extensions.** `api/` and `server/` import each other with `.ts` extensions on purpose, because `npm run dev:api` and `npm run admin:hash` load them with Node's native type stripping, which needs the extension. Vercel's Node runtime may not resolve `.ts` specifiers (community reports, not Vercel documentation). If the first production deploy answers `/api/admin/*` with 500 and `ERR_MODULE_NOT_FOUND` or "unknown file extension" in the function logs, rewrite the specifiers in `api/` and `server/` from `.ts` to `.js` (TypeScript, Vitest and Vercel resolve them to the `.ts` files) and run the two scripts through a loader such as `tsx`.

## Content switches

- Student papers awaiting consent: `"listed": false` in `src/data/publications.json`. Set it to `true` (or delete the line) once the students agree; the group section on the Teaching page, which mentions the four 2026 papers, can then become a list again.

## Architecture & Governance

- [ADR 0001: Astro SSG & Typed Content Collections](docs/adr/0001-astro-ssg.md)
- [ADR 0002: Cloudflare Workers Static Assets](docs/adr/0002-cloudflare-workers-static-assets.md) (superseded)
- [ADR 0007: Hosting on Vercel only](docs/adr/0007-hosting-on-vercel-only.md)
- [Launch checklist and owner steps](docs/LAUNCH_CHECKLIST.md)
- [ADR 0004: Build-Time Charts and MathML Equations](docs/adr/0004-build-time-figures-and-mathml.md)
- [Open items needing author decisions](docs/OPEN_ITEMS.md)
- [ADR 0003: Zero-PII Public Data Policy](docs/adr/0003-pii-redaction-and-public-cv.md)
- [STRIDE Threat Model](docs/STRIDE.md)
- [SLO Specification](docs/slo.yml)
- [PR Verification Evidence](docs/PR_EVIDENCE.md)
- [SHA-pinned CI workflow](.github/workflows/ci.yml)
