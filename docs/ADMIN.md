# Admin: edit the site from /admin

Two ways to use the same editor.

|         | Hosted `/admin`                                                   | Local `npm run admin`                    |
| ------- | ----------------------------------------------------------------- | ---------------------------------------- |
| Where   | https://dr-kurakula-anudeep.vercel.app/admin                      | `http://127.0.0.1:4322` on your computer |
| Sign-in | Password                                                          | One-time token in the link it prints     |
| Save    | One commit on `main` per save; CI then deploys (about 10 minutes) | Writes the file on disk; you commit      |

## What you can edit

- **Data (forms):** `profile`, `experience`, `patents`, `publications`, `results`, `paper-facts`. Add, edit, reorder and delete items. A raw JSON view is also there. Every save is checked first (types, required fields, unique ids, DOI and ORCID shape, the "Dr." title, at least one granted patent) and written in the repo's Biome format.
- **Styles and robots (hosted and local):** any `.css` file under `src/styles` and `public/robots.txt`. Edit as text; **Delete** removes a stylesheet.
- **Pages, layouts, components and `src/lib/site.ts` (local dashboard only):** `.astro` and `.md` files under `src/pages`, `src/layouts` and `src/components`, plus `src/lib/site.ts`. `.astro` files and `site.ts` run as code when the site is built, and Markdown pages are kept local with them, so the hosted `/admin` refuses all of these (HTTP 403) and does not list them. **New page** creates a file (for example `src/pages/news.astro` becomes `/news`) and shows only in the local dashboard.
- **Images:** upload `.png`, `.jpg` or `.webp` (max 1.5 MB, checked to be a real image) to `public/img/`. Use one in a page as `/img/name.webp`.

## What it cannot touch

The admin code itself (`api/`, `server/`), `scripts/`, `tests/`, CI (`.github/`), `vercel.json`, `package.json`, the lockfile, Astro config and the security headers. This is a fixed allowlist in `scripts/admin/policy.mjs`. The hosted `/admin` also cannot write anything that executes at build time (`.astro` files, `src/lib/site.ts`), so a stolen password cannot change the login, the deploy or the dependencies.

## One-time setup for hosted /admin

The complete owner list (Vercel project, Upstash, CI secrets) is in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md). The admin needs these **Production-only** environment variables in the Vercel project (Settings > Environment Variables; untick Preview and Development):

| Variable                                                | Value                                                                                  | Sensitive |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------- |
| `ADMIN_PASSWORD_HASH`                                   | printed by `npm run admin:hash`                                                        | yes       |
| `SESSION_SECRET`                                        | printed by `npm run admin:hash` (at least 32 characters)                               | yes       |
| `GITHUB_TOKEN`                                          | fine-grained token, this repository only, **Contents: Read and write**, with an expiry | yes       |
| `GITHUB_REPO`                                           | `tejaswin-amara/dr-kurakula-anudeep-portfolio`                                         | no        |
| `GITHUB_BRANCH`                                         | `main`                                                                                 | no        |
| `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` | from the Upstash Redis integration (Vercel Marketplace), connected to Production       | yes       |

The Marketplace's own names `KV_REST_API_URL` and `KV_REST_API_TOKEN` work as well. Until all of this is set, `/admin` shows "Admin is not set up" and the API answers 503. Without Upstash, sign-in answers 503 on purpose (the login limiter fails closed).

1. Make the password hash and session secret (the password is typed hidden, at least 14 characters; it needs Node 22.18 or later):

   ```bash
   npm run admin:hash
   ```

2. Add `ADMIN_PASSWORD_HASH` and `SESSION_SECRET` in Vercel as above, then the GitHub token, repository and branch.
3. Redeploy Production (push to `main` with `VERCEL_CI_DEPLOY` on), open `/admin` and sign in. Sessions last 8 hours.

To change the password, repeat steps 1 and 2 and redeploy. Changing `SESSION_SECRET` signs everyone out. When the GitHub token expires, saving shows "GitHub refused the access token"; make a new one and update `GITHUB_TOKEN`. Vercel applies changed variables to new deployments only.

## Safety, and what to know

- **Login:** the password is stored only as a salted PBKDF2 hash. The session is a signed `HttpOnly`, `Secure`, `SameSite=Strict` cookie. Login attempts are limited to 5 a minute per IP address by an Upstash Redis sliding window, and refused (503) when Upstash is not configured or unreachable. Writes also require a matching `Origin`.
- **Saves go straight to `main`** with no pull request and without the CI checks. The deploy job runs after the checks: a page edit that breaks the build or a test means the new version is not deployed and the old site stays up (and only while `VERCEL_CI_DEPLOY` is on does anything deploy at all). A change that builds but reads wrongly goes live, so check the site after saving. To undo a save, revert the commit on GitHub; every save is one commit named "Edit <path> via admin".
- **Page files contain code, so they are local-only.** An `.astro` file can run code at build time, so the hosted editor does not accept it. Use `npm run admin` on your own computer for pages, then commit. Keep the password long and the GitHub token limited as in step 4. If you ever lose control of the password, rotate all three secrets and review recent commits.
- **`SESSION_SECRET` must be at least 32 characters** (the `npm run admin:hash` helper makes one). A shorter value makes the admin answer 503 "Admin is not set up".
- **Production only.** The variables above exist only in the Production environment, and the handler also answers 503 when Vercel reports any other `VERCEL_ENV`. A preview deployment of a pull request can therefore never sign in or commit. Keep "Automatically expose System Environment Variables" on (the default), which is what provides `VERCEL_ENV`.
- **Run it locally** with `npm run dev:api` (the functions on `127.0.0.1:4322`, secrets from your shell). `api/` and `server/` use `.ts` imports; the fallback if Vercel's runtime rejects them is in the README.
- **If `main` has a ruleset** that requires pull requests or status checks, give the fine-grained token's identity bypass permission on it, or hosted saves are refused with an error from GitHub.
- If someone else (or you, locally) commits to the same file between loading and saving, the save is refused with "changed on GitHub since you opened it". Reload and apply the edit again.
- Local mode listens on `127.0.0.1` only, checks Host and Origin, and keeps backups of changed files in `.admin-backups/` (git-ignored).

## Adding a field the validator does not know

The data validator rejects unknown fields on purpose, so a typo does not slip in. To add a new field, add it to `scripts/admin/validate.mjs` and to the page that shows it. That is a code change, not something /admin can do.
