# ADR 0002: Deploy via Cloudflare Workers Static Assets

- **Status:** Superseded by [ADR 0007](0007-hosting-on-vercel-only.md) (6 Dec 2026). Kept as the record of the Cloudflare setup; `wrangler.jsonc`, `worker/` and `public/_headers` no longer exist.
- **Date:** 2026-12-02

> **Update (2 Dec 2026):** `assets.html_handling` is `drop-trailing-slash`. `/about` serves `about/index.html` directly and `/about/` redirects to `/about`, which matches the canonical URLs, the sitemap and the navigation.

## Context

The site compiles to static HTML, CSS, SVG, and minimal JS inside `./dist`. It requires HTTPS, global edge caching, preview deployments, and strict HTTP security headers at zero base infrastructure cost.

## Decision

Deploy `./dist` directly with **Cloudflare Workers Static Assets** via `wrangler.jsonc` (`assets.directory: "./dist"`, `not_found_handling: "404-page"`), without an SSR adapter. Serve security headers through `public/_headers`.

## Consequences

- Single command deployment (`npx astro build && npx wrangler deploy`) and native Git integration.
- No server runtime attack surface or cold-start latency.
- Upgrading to dynamic routes later only requires adding a `main` Worker entrypoint in `wrangler.jsonc`.
