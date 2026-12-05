# ADR 0007: Hosting on Vercel only

- **Status:** Accepted (owner decision, 6 Dec 2026); code and configuration landed, first production deploy pending the owner steps in `docs/LAUNCH_CHECKLIST.md`
- **Date:** 2026-12-06
- **Supersedes:** [ADR 0002](0002-cloudflare-workers-static-assets.md) (Cloudflare Workers Static Assets)

## Context

The site was hosted on Cloudflare Workers Static Assets, with the admin as a Worker, and `vercel.json` described an optional mirror. Two hosts meant two sets of headers (`public/_headers` and `vercel.json`), two canonical-URL rules and two deploy paths. The owner decided on one host: Vercel, production origin `https://dr-kurakula-anudeep.vercel.app`. The v2 rebuild (commit `1da2a9c`, ADR 0009 there) had already worked out the Vercel shape; this ADR adapts it to the current site and leaves out v2's other features.

## Decision

- Vercel Hobby, one project, canonical origin `https://dr-kurakula-anudeep.vercel.app` (`site` in `astro.config.mjs` is the single source; `tests/audit.test.ts` rejects any other host).
- No Astro adapter. Astro writes static `dist/`. The only server code is the admin, as Vercel Functions: `api/admin/[...path].ts` (`/api/admin/*`) and `api/admin/ui.ts` (`/admin`, through a `vercel.json` rewrite). Logic lives in `server/` (`handler.ts`, `auth.ts`, `github.ts`, `http.ts`, `ratelimit.ts`) and in the existing `scripts/admin/` (policy, validation, formatting), which the local dashboard shares.
- **Headers.** The hash-based script and style CSP stays in each page's `<meta>` tag (Astro `security.csp`). Vercel ignores `_headers`, so `vercel.json` sends the other security headers, including a header CSP with every directive of the old `_headers` CSP except the script and style ones (`img-src`, `font-src`, `connect-src`, `object-src`, `frame-ancestors`, `base-uri`, `form-action`, `upgrade-insecure-requests`). There is no `default-src` in the header on purpose: it would also cover scripts and styles and block the hashed inline ones, which the meta tag allows. Browsers apply both policies, so the result matches the old header CSP, apart from the `default-src` fallback for resource types the site does not use (media, frames, workers, manifests). `/_astro/*` is immutable-cached for a year; `/admin`, `/_admin/*` and `/api/*` are `no-store` and `noindex`. `scripts/csp-headers.mjs` (which wrote hashes into `dist/_headers`) is removed.
- **URLs.** `cleanUrls: true`, `trailingSlash: false` (matches the old `drop-trailing-slash`). The three redirects keep their 301s: `/mentorship` and `/group` to `/teaching`, `/experience` to `/about`.
- **Admin.** Same behaviour and allowlist as the Worker: hosted saves may only touch `src/data/*.json` (named files), `src/styles/*.css`, `public/robots.txt` and `public/img/*`; templates and `src/lib/site.ts` stay local-only, and `api/`, `server/`, `vercel.json`, CI, scripts and `package.json` are out of reach. The hosted admin is **Production-only**: its variables are set for Production only, and the handler also answers 503 when `VERCEL_ENV` is anything but `production`, so a preview deployment can never sign in or commit.
- **Rate limiting.** The login allows 5 attempts a minute per IP, through Upstash Redis (Vercel Marketplace). It fails closed: with no Upstash settings, or Redis unreachable, sign-in answers 503. (The Worker used a Cloudflare rate-limit binding.)
- **Deploys.** `vercel.json` sets `git.deploymentEnabled.main` to `false`; production changes only through the `deploy-vercel` job in `.github/workflows/ci.yml`, after all checks pass: `vercel pull`, `vercel build --prod` (with Chromium for the CV PDF), `vercel deploy --prebuilt --prod`. The job is **off** until the repository variable `VERCEL_CI_DEPLOY` is `true`. The Vercel token and IDs are set on the pull and deploy steps only (`tests/audit.test.ts`). Pull requests still get Vercel preview builds.
- **Cloudflare is removed:** `worker/`, `wrangler.jsonc`, `public/_headers`, `public/_redirects`, `scripts/csp-headers.mjs`, the `wrangler` dependency, the `deploy` script, the `CF_CI_DEPLOY` job and the `workers.dev` address in all files. The old `workers.dev` Worker itself is not touched by this repository; the owner deletes it in Cloudflare (launch checklist).
- **`.ts` import extensions** in `api/` and `server/` are kept, because `npm run dev:api` and `npm run admin:hash` load them with Node's native type stripping (Node 22.18 or later), which needs the extension. Fallback if Vercel's runtime rejects them: README, "Known fallback".

## Consequences

- One host, one header file, one canonical origin; the Ask assistant and the v2 redesign are not part of this change.
- Admin saves go live after CI (about 10 minutes: checks, then the deploy job) instead of a direct Cloudflare build in about a minute, and only when `VERCEL_CI_DEPLOY` is on.
- `vercel pull` fetches the Production variables onto the CI runner, where `vercel build` runs. Mark `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` and `GITHUB_TOKEN` as **Sensitive** in Vercel so they are not pulled (they stay available to the functions at run time); `docs/LAUNCH_CHECKLIST.md` says so.
- The production origin is a `vercel.app` address. A custom domain later means changing `site` and the few files that repeat the origin together.
- Not verified from the repository: `.ts` specifiers on Vercel's runtime, `vercel.json` headers on function responses, the Upstash connection and the CI deploy itself. They need the first real deploy.
