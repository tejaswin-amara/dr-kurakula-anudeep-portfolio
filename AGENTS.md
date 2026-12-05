# AGENTS.md

## Project Scope

Static academic and research portfolio for Dr. Kurakula Anudeep, built with Astro SSG and hosted on Vercel (static output, ADR 0007).

## Engineering Guardrails

1. **YAGNI First**: Do not introduce client frameworks (React/Vue), headless CMSs, databases, or runtime APIs unless explicitly requested. The one exception is the admin (docs/ADMIN.md): the local dashboard (`npm run admin`) and the password-protected Vercel Functions for `/admin` and `/api/admin/*` (`api/`, `server/`). The functions handle only those routes; every other URL stays static. Their allowlist (`scripts/admin/policy.mjs`) must never include `api/`, `server/`, `scripts/`, CI, `vercel.json` or `package.json`. `api/` and `server/` keep `.ts` import extensions on purpose (README, "Known fallback").
2. **Strict PII Boundary**: Never commit government IDs, bank details, home addresses, dates of birth, phone numbers, or unredacted transcripts/certificates. Only public academic contact details (email, ORCID, LinkedIn, institutional affiliation) belong in this repository.
3. **Verified Facts Only**: Keep all dates, grades, DOIs, patent numbers, and experimental metrics strictly aligned with official certificates and the revised doctoral thesis.
4. **Plain Academic Voice**: Avoid promotional buzzwords, inflated claims, and AI writing clichés.
5. **Verification Gate**: Before opening or merging any PR, run `npm run lint`, `npm run check`, `npm test`, and `npm run build`.
6. **Build-Time Figures Only**: Charts (Observable Plot) and equations (KaTeX MathML) render at build time as static SVG and MathML, and stay the default and the fallback. Do not add client chart or math libraries (ADR 0008 removed the one earlier exception, the React and bklit-ui chart; the efficiency figure is the static SVG with a CSS hover read-out). Every plotted number lives in `src/data/results.json` and must match the thesis.
7. **Motion Tests Hide `navigator.webdriver`**: Automated browsers render the static, finished state on purpose (no reveal, Lenis, count-up or figure flow: `canMove()` in `src/lib/motion.ts`). A Playwright test that exercises scroll, reveal, the figure flow or the count-up must set `navigator.webdriver` to `false` with `addInitScript`, as `tests/scroll.spec.ts` does.
