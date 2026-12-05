# ADR 0001: Use Astro Static Site Generation with Zod Content Collections

- **Status:** Accepted
- **Date:** 2026-12-02

> **Update (2 Dec 2026):** The site now runs Astro 7.4.x. The decision to use static generation is unchanged. The "< 2 KB" figure below is superseded: the budget is 15 KB of inline JavaScript per built page, enforced by `npm run size` (`scripts/check-inline-js.mjs`) in CI.

## Context

The portfolio presents verified academic credentials, publications, patents, teaching history, and doctoral research metrics. Content updates infrequently (new publications, grants, courses) and does not require user accounts or server-side sessions.

## Decision

Use **Astro (`output: 'static'`)** with typed JSON/Markdown content collections validated at build time via `src/content.config.ts` and `astro/zod`. Keep interactivity limited to < 2 KB of vanilla JavaScript (publication filtering and BibTeX copy).

## Consequences

- Zero runtime framework JS overhead and fast global caching.
- Schema errors (missing titles, invalid years, malformed DOIs) fail CI at build time.
- If server-side forms or interactive ML inference are ever needed, add a Vercel Function (`api/`) or an external Hugging Face Space without re-architecting the site.
