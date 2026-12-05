# Launch checklist: Vercel only

Hosting decision: [ADR 0007](adr/0007-hosting-on-vercel-only.md). Production origin: `https://dr-kurakula-anudeep.vercel.app`. Items marked **owner** need the author's Vercel, Upstash, GitHub or Cloudflare accounts. Nothing here asks for a secret to be pasted into a chat, an issue or a pull request; every secret goes into the Vercel or GitHub settings page named below.

## Automated (CI and local)

- [ ] `npm run verify`, `npm run knip` and `npm run size` pass.
- [ ] Playwright passes (axe light and dark, responsive, quality, admin login page).
- [ ] `npm run lhci` meets the budgets in `lighthouserc.json` (CI only; Chrome is needed).
- [ ] `npm run links` passes in CI (own `vercel.app` links are skipped, since they only resolve after the first deploy).

## Owner steps, in this order

### 1. Vercel project

- [ ] Vercel dashboard > Add New > Project > import `tejaswin-amara/dr-kurakula-anudeep-portfolio`. Plan: Hobby. Project name: `dr-kurakula-anudeep` (this name gives `dr-kurakula-anudeep.vercel.app`; if Vercel says it is taken, stop and tell the maintainer, because `site` and the other files would need a different host).
- [ ] Framework preset Astro; leave Build Command, Output Directory and Install Command on their defaults: `vercel.json` sets them (`npm run vercel-build`, `dist`).
- [ ] Settings > General > Node.js Version: 22.x.
- [ ] Settings > Environment Variables: leave "Automatically expose System Environment Variables" on (it provides `VERCEL_ENV`, which keeps the admin Production-only).
- [ ] Settings > Deployment Protection: leave Production public (the portfolio must be readable by everyone). Preview protection may stay on.
- [ ] Do not add a Git-triggered production deploy: `vercel.json` already sets `git.deploymentEnabled.main` to `false`.

### 2. Upstash Redis (login rate limit)

- [ ] Project > Storage > Marketplace > Upstash Redis (free plan is enough), create the database in a region near Mumbai, and connect it to this project for the **Production** environment. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`); the code accepts either pair.
- [ ] Without it the admin sign-in answers 503. That is intended (the limiter fails closed).

### 3. Production-only environment variables (admin)

Settings > Environment Variables; for each, tick **Production only** (untick Preview and Development). Mark the first three **Sensitive**, so `vercel pull` in CI does not download them.

- [ ] `ADMIN_PASSWORD_HASH`: run `npm run admin:hash` on your computer (Node 22.18 or later) and paste the hash it prints.
- [ ] `SESSION_SECRET`: the second value `npm run admin:hash` prints (at least 32 characters).
- [ ] `GITHUB_TOKEN`: GitHub > Settings > Developer settings > Fine-grained tokens: this repository only, permission **Contents: Read and write** and nothing else, with an expiry date. If `main` has a ruleset requiring pull requests or status checks, the token's identity needs bypass permission (see `docs/ADMIN.md`).
- [ ] `GITHUB_REPO` = `tejaswin-amara/dr-kurakula-anudeep-portfolio`
- [ ] `GITHUB_BRANCH` = `main`

### 4. GitHub: CI deploy secrets and switch

- [ ] Vercel > Account Settings > Tokens: create a token for CI (scope: this team; set an expiry).
- [ ] Repository > Settings > Secrets and variables > Actions > **Secrets**: `VERCEL_TOKEN` (that token), `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` (Vercel project Settings > General, or `.vercel/project.json` after `npx vercel link` on your computer).
- [ ] Merge the pull request first. CI stays green and deploys nothing while the variable below is unset.
- [ ] Repository > Settings > Secrets and variables > Actions > **Variables**: `VERCEL_CI_DEPLOY` = `true`. Then push any commit to `main` or re-run the latest CI run on `main`. The `deploy-vercel` job runs only after `verify` passes.

### 5. Retire Cloudflare

- [ ] Cloudflare dashboard > Workers & Pages > `dr-kurakula-anudeep` > Settings: disconnect the Git repository (Workers Builds), delete the Worker, and delete its secrets (`ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `GITHUB_TOKEN`) and the rate-limit binding with it. The `workers.dev` address then stops answering; links already shared will break (the maintainer's call: a redirect Worker can be left there instead).
- [ ] GitHub: delete the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` and the variable `CF_CI_DEPLOY` if they exist; revoke the Cloudflare API token in Cloudflare.
- [ ] Rotate the GitHub token that the old Worker held (create the new one in step 3; revoke the old one).

## After the first production deploy (owner, in a browser or with `curl -I`)

- [ ] `https://dr-kurakula-anudeep.vercel.app/` loads; `/about/` redirects to `/about`; `/mentorship`, `/group` go to `/teaching` and `/experience` to `/about` (301).
- [ ] Response headers on `/` include the `vercel.json` set (`Content-Security-Policy` with `frame-ancestors 'none'`, `X-Frame-Options`, `Strict-Transport-Security`, `Permissions-Policy`); a file under `/_astro/` has `Cache-Control: public, max-age=31536000, immutable`; the page source carries the meta CSP with hashes; the browser console shows no CSP violations.
- [ ] `/admin` shows the login form with `no-store` and `noindex`; `/api/admin/tree` answers 401 without a session.
- [ ] Sign in, change nothing, sign out. Then make one trivial data edit (for example reorder nothing and save) only if you want to confirm that a save commits to `main` and that CI deploys it.
- [ ] Open a pull request preview: its `/admin` page says "Admin is not set up" (503), and its `/api/admin/login` answers 503.
- [ ] If `/api/admin/*` answers 500 and the function log says `ERR_MODULE_NOT_FOUND` or "unknown file extension": switch the `.ts` import specifiers in `api/` and `server/` to `.js` (README, "Known fallback").
- [ ] Open `https://dr-kurakula-anudeep.vercel.app/sitemap.xml`, `/robots.txt` and `/.well-known/security.txt`; all use the `vercel.app` origin.

## Front-end checklist (pre-launch audit)

- [ ] One `h1` per page, unique `title` and meta description, canonical URL, Open Graph image (`npm run og`).
- [ ] Sitemap, `robots.txt`, JSON-LD and `security.txt` use the production origin (`tests/audit.test.ts` checks the files).
- [ ] Keyboard-only pass; screen-reader smoke test on Home, Publications and CV.
- [ ] 320 px, 200% zoom, forced colours, reduced motion.
- [ ] Approve outstanding copy decisions in `docs/OPEN_ITEMS.md`.
