// The /admin routes as one web-standard handler, used by the Vercel Functions (api/admin/*). It owns
// no secrets: the caller passes `env`. The hosted admin answers in the Production environment only.
import { handleApi, MAX_BODY } from "../../scripts/admin/core.mjs";
import { loginHtml, messagePage, panelHtml } from "../../scripts/admin/pages.mjs";
import { baseHeaders, boundedText, htmlResponse, jsonResponse, sameOrigin } from "../http.ts";
import type { LimitResult } from "../ratelimit.ts";
import {
  COOKIE,
  checkPassword,
  clearCookie,
  makeSession,
  readCookie,
  sessionCookie,
  sessionValid,
} from "./auth.ts";
import { createGithubStore } from "./github.ts";

export type AdminEnv = {
  ADMIN_PASSWORD_HASH?: string;
  SESSION_SECRET?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
  /** Set by Vercel at run time: "production", "preview" or "development". Unset off Vercel. */
  VERCEL_ENV?: string;
};
export type AdminDeps = {
  fetchImpl?: typeof fetch;
  /** Login limiter; the caller decides the IP source and the backing store. */
  limitLogin?: (request: Request) => Promise<LimitResult>;
};

const LOGIN_MAX = 4096;

/**
 * The hosted admin commits to the repository, so it answers only in the Production environment. On
 * Vercel, VERCEL_ENV is always set, and any value but "production" (a preview, `vercel dev`) counts
 * as "not set up" even if the secrets were copied there. Off Vercel it is unset (scripts/dev-api.mjs,
 * the tests), and the secrets alone decide.
 */
const productionOnly = (env: AdminEnv) =>
  env.VERCEL_ENV === undefined || env.VERCEL_ENV === "production";

const configured = (env: AdminEnv) =>
  productionOnly(env) &&
  Boolean(env.ADMIN_PASSWORD_HASH && env.GITHUB_TOKEN) &&
  typeof env.SESSION_SECRET === "string" &&
  env.SESSION_SECRET.length >= 32 &&
  /^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPO ?? "") &&
  /^[\w./-]+$/.test(env.GITHUB_BRANCH ?? "main");

/** True for a path `handleAdmin` serves. `/api/admin/ui` is where Vercel rewrites `/admin`. */
const isAdminPath = (pathname: string) => {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === "/admin" || path.startsWith("/api/admin/");
};
const isPagePath = (path: string) => path === "/admin" || path === "/api/admin/ui";

async function login(request: Request, env: AdminEnv, deps: AdminDeps) {
  const verdict = (await deps.limitLogin?.(request)) ?? "ok";
  if (verdict === "unconfigured")
    return jsonResponse({ error: "Sign-in is unavailable: rate limiting is not configured" }, 503);
  if (verdict === "limited")
    return htmlResponse(loginHtml("Too many attempts. Wait a minute and try again."), 429);
  const text = await boundedText(request, LOGIN_MAX);
  if (text === null) return htmlResponse(loginHtml("Request too large."), 413);
  const password = new URLSearchParams(text).get("password");
  if (typeof password !== "string" || !(await checkPassword(password, env.ADMIN_PASSWORD_HASH)))
    return htmlResponse(loginHtml("Wrong password."), 401);
  return new Response(null, {
    status: 303,
    headers: {
      ...baseHeaders,
      Location: "/admin",
      "Set-Cookie": sessionCookie(await makeSession(env.SESSION_SECRET as string)),
    },
  });
}

/** Returns null for a path that is not an admin route, so a caller can fall through to static files. */
export async function handleAdmin(
  request: Request,
  env: AdminEnv,
  deps: AdminDeps = {},
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (!isAdminPath(path)) return null;
  const isPage = isPagePath(path);

  if (!configured(env)) {
    return isPage
      ? htmlResponse(
          messagePage(
            "Admin is not set up",
            "The password, session secret and GitHub token have not been added to this deployment yet, or this is not the Production deployment. See docs/ADMIN.md.",
          ),
          503,
        )
      : jsonResponse({ error: "Admin is not set up yet" }, 503);
  }
  const authed = await sessionValid(
    env.SESSION_SECRET as string,
    readCookie(request.headers.get("cookie"), COOKIE),
  );

  if (isPage) {
    if (request.method !== "GET" && request.method !== "HEAD")
      return jsonResponse({ error: "Method not allowed" }, 405);
    return authed ? htmlResponse(panelHtml()) : htmlResponse(loginHtml());
  }

  if (path === "/api/admin/login") {
    if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
    if (!sameOrigin(request)) return jsonResponse({ error: "Bad origin" }, 403);
    return login(request, env, deps);
  }
  if (!authed) return jsonResponse({ error: "Not signed in" }, 401);
  if (request.method !== "GET" && !sameOrigin(request))
    return jsonResponse({ error: "Bad origin" }, 403);

  if (path === "/api/admin/logout") {
    if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
    return new Response(null, {
      status: 204,
      headers: { ...baseHeaders, "Set-Cookie": clearCookie },
    });
  }

  let bodyText = "";
  if (request.method === "PUT" || request.method === "POST") {
    const text = await boundedText(request, MAX_BODY);
    if (text === null) return jsonResponse({ error: "Request too large" }, 413);
    bodyText = text;
  }
  const [status, body] = await handleApi({
    method: request.method,
    route: path.slice("/api/admin".length),
    query: url.searchParams,
    bodyText,
    store: createGithubStore(env, deps.fetchImpl),
    hosted: true,
  });
  if (path === "/api/admin/tree" && status === 200) body.mode = "hosted";
  return jsonResponse(body, status);
}
