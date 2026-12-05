// The hosted /admin routes as Vercel Functions (api/admin/*), run in Node with a fake GitHub, a fake
// Upstash limiter and the environment variables a deployment would hold.
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as catchAll from "../api/admin/[...path]";
import * as ui from "../api/admin/ui";
import { formatJson } from "../scripts/admin/format.mjs";
import {
  checkPassword,
  hashPassword,
  makeSession,
  readCookie,
  sessionValid,
} from "../server/admin/auth";

// Upstash is mocked: `limiterVerdict` decides what the fake sliding window answers.
let limiterVerdict: "ok" | "limited" | "throw" = "ok";
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static slidingWindow = () => ({});
    limit = async () => {
      if (limiterVerdict === "throw") throw new Error("redis down");
      return { success: limiterVerdict === "ok" };
    };
  }
  return { Ratelimit };
});

const ORIGIN = "https://site.example";
const PASSWORD = "correct horse battery staple";
const profileText = readFileSync("src/data/profile.json", "utf8");
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

type Call = { method: string; url: string; body?: Record<string, unknown> };
const calls: Call[] = [];
const blobSha = "sha-1";
let conflict = false;
let truncated = false;

// A tiny GitHub: one repo with a tree, contents read, and contents write/delete.
const fakeGithub = (async (input: string, init: RequestInit = {}) => {
  const url = String(input);
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  calls.push({ method: init.method ?? "GET", url, body });
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer gh-token");
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  if (url.includes("/git/trees/")) {
    return json({
      tree: [
        "src/data/profile.json",
        "src/pages/about.astro",
        "src/pages/index.astro",
        "src/layouts/BaseLayout.astro",
        "src/components/WorkGraph.astro",
        "src/lib/site.ts",
        "src/styles/tables.css",
        "public/robots.txt",
        "worker/index.mjs",
        "server/admin/handler.ts",
        "api/admin/ui.ts",
        "vercel.json",
        "package.json",
        "public/img/me.png",
      ].map((path) => ({ path, type: "blob", sha: `sha-of-${path}` })),
      truncated,
    });
  }
  if (init.method === "PUT" || init.method === "DELETE") {
    if (conflict) return json({ message: "does not match" }, 409);
    return json({
      content: { sha: "sha-2" },
      commit: { html_url: "https://github.com/o/r/commit/abc" },
    });
  }
  if (url.includes("contents/src/data/profile.json"))
    return json({ content: b64(profileText), sha: blobSha });
  if (url.includes("contents/src/styles/tables.css"))
    return json({ content: b64("a { color: red; }\n"), sha: "css-sha" });
  if (url.includes("contents/public/robots.txt"))
    return json({ content: b64("User-agent: *\n"), sha: "robots-sha" });
  if (url.includes("contents/src/pages/about.astro"))
    return json({ content: b64("<p>Hi</p>\n"), sha: "page-sha" });
  return json({ message: "Not Found" }, 404);
}) as unknown as typeof fetch;

let env: Record<string, string | undefined>;
beforeAll(async () => {
  env = {
    ADMIN_PASSWORD_HASH: await hashPassword(PASSWORD),
    SESSION_SECRET: "s3cret-for-tests-0123456789abcdef-ok",
    GITHUB_TOKEN: "gh-token",
    GITHUB_REPO: "owner/repo",
    GITHUB_BRANCH: "main",
    UPSTASH_REDIS_REST_URL: "https://redis.example",
    UPSTASH_REDIS_REST_TOKEN: "redis-token",
  };
});
beforeEach(() => {
  limiterVerdict = "ok";
  vi.stubGlobal("fetch", fakeGithub);
});

const req = (path: string, init: RequestInit = {}) => new Request(`${ORIGIN}${path}`, init);
const KEYS = [
  "VERCEL_ENV",
  "ADMIN_PASSWORD_HASH",
  "SESSION_SECRET",
  "GITHUB_TOKEN",
  "GITHUB_REPO",
  "GITHUB_BRANCH",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
];
type Handler = (r: Request) => Promise<Response> | Response;
/** Runs the request through the module Vercel would pick: `/admin` is rewritten to ui. */
async function run(r: Request, e = env) {
  for (const k of KEYS) vi.stubEnv(k, e[k]);
  const path = new URL(r.url).pathname;
  const mod = path === "/admin" || path === "/api/admin/ui" ? ui : catchAll;
  const fn = (mod as unknown as Record<string, Handler | undefined>)[r.method];
  return fn ? fn(r) : new Response("Method Not Allowed", { status: 405 });
}
async function signIn() {
  const res = await run(
    req("/api/admin/login", {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
      body: `password=${encodeURIComponent(PASSWORD)}`,
    }),
  );
  return { res, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] };
}
const authed = (cookie: string, extra: Record<string, string> = {}) => ({
  cookie,
  origin: ORIGIN,
  "content-type": "application/json",
  ...extra,
});

describe("password and session", () => {
  it("accepts the right password and rejects wrong, empty and malformed hashes", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(await checkPassword(PASSWORD, stored)).toBe(true);
    expect(await checkPassword("wrong", stored)).toBe(false);
    expect(await checkPassword("", stored)).toBe(false);
    expect(await checkPassword(PASSWORD, "plain-text")).toBe(false);
    expect(await checkPassword(PASSWORD, "pbkdf2-sha256$999999999$AAAA$AAAA")).toBe(false);
  });

  it("signs sessions, expires them and detects tampering", async () => {
    const now = Date.now();
    const s = await makeSession("k", now);
    expect(await sessionValid("k", s, now + 1000)).toBe(true);
    expect(await sessionValid("k", s, now + 9 * 3600 * 1000)).toBe(false);
    expect(await sessionValid("other", s, now + 1000)).toBe(false);
    expect(await sessionValid("k", `${Number(s.split(".")[0]) + 1}.${s.split(".")[1]}`, now)).toBe(
      false,
    );
    expect(await sessionValid("k", undefined)).toBe(false);
  });
});

describe("routing and access", () => {
  it("answers 405 to unsupported methods on the page", async () => {
    expect((await run(req("/admin", { method: "PATCH" }))).status).toBe(405);
    expect((await run(req("/admin", { method: "POST" }))).status).toBe(405);
  });

  it("serves the same page for the /admin rewrite and /api/admin/ui", async () => {
    const a = await (await run(req("/admin"))).text();
    const b = await (await run(req("/api/admin/ui"))).text();
    expect(a).toBe(b);
  });

  it("shows a login form, not the editor, to a visitor", async () => {
    const res = await run(req("/admin"));
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('name="password"');
    expect(html).not.toContain('id="editor"');
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(res.headers.get("cache-control")).toBe("no-store");
    // "no-referrer" makes browsers send "Origin: null" on the login form POST, which would be refused.
    expect(res.headers.get("referrer-policy")).toBe("same-origin");
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
  });

  it("answers 503 on every admin route until the secrets are set", async () => {
    const bare = { ...env, GITHUB_TOKEN: undefined };
    expect((await run(req("/admin"), bare)).status).toBe(503);
    expect((await run(req("/api/admin/tree"), bare)).status).toBe(503);
  });

  it("answers 503 outside the Production environment, even with every secret set", async () => {
    for (const VERCEL_ENV of ["preview", "development", ""]) {
      const e = { ...env, VERCEL_ENV };
      expect((await run(req("/admin"), e)).status, VERCEL_ENV).toBe(503);
      expect((await run(req("/api/admin/tree"), e)).status, VERCEL_ENV).toBe(503);
      const login = await run(
        req("/api/admin/login", {
          method: "POST",
          headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
          body: `password=${encodeURIComponent(PASSWORD)}`,
        }),
        e,
      );
      expect(login.status, VERCEL_ENV).toBe(503);
      expect(login.headers.get("set-cookie")).toBeNull();
    }
    // Production answers, and so does a host that does not set VERCEL_ENV (the local dev server).
    expect((await run(req("/admin"), { ...env, VERCEL_ENV: "production" })).status).toBe(200);
    expect((await run(req("/admin"))).status).toBe(200);
  });

  it("blocks the API without a session", async () => {
    for (const path of ["/api/admin/tree", "/api/admin/file?path=src/data/profile.json"]) {
      expect((await run(req(path))).status).toBe(401);
    }
    const forged = authed("__Host-admin=9999999999999.forged");
    expect((await run(req("/api/admin/tree", { headers: forged }))).status).toBe(401);
  });
});

describe("login", () => {
  it("rejects a wrong password and a foreign origin, and rate limits", async () => {
    const post = (origin: string, body: string) =>
      run(
        req("/api/admin/login", {
          method: "POST",
          headers: { origin, "content-type": "application/x-www-form-urlencoded" },
          body,
        }),
      );
    expect((await post(ORIGIN, "password=nope")).status).toBe(401);
    expect((await post("https://evil.example", `password=${PASSWORD}`)).status).toBe(403);
    limiterVerdict = "limited";
    expect((await post(ORIGIN, `password=${PASSWORD}`)).status).toBe(429);
  });

  it("fails closed (503) when the rate limiter is not configured or unreachable", async () => {
    const post = (e = env) =>
      run(
        req("/api/admin/login", {
          method: "POST",
          headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
          body: `password=${PASSWORD}`,
        }),
        e,
      );
    const bare = {
      ...env,
      UPSTASH_REDIS_REST_URL: undefined,
      UPSTASH_REDIS_REST_TOKEN: undefined,
    };
    expect((await post(bare)).status).toBe(503);
    // The Marketplace's own variable names count as configured.
    const kv = { ...bare, KV_REST_API_URL: "https://kv.example", KV_REST_API_TOKEN: "t" };
    expect((await post(kv)).status).toBe(303);
    limiterVerdict = "throw";
    expect((await post()).status).toBe(503);
  });

  it("sets a hardened cookie and shows the editor after the right password", async () => {
    const { res, cookie } = await signIn();
    expect(res.status).toBe(303);
    const setCookie = res.headers.get("set-cookie") ?? "";
    for (const part of ["__Host-admin=", "HttpOnly", "Secure", "SameSite=Strict", "Path=/"])
      expect(setCookie).toContain(part);
    const page = await run(req("/admin", { headers: { cookie } }));
    expect(await page.text()).toContain('id="editor"');
  });

  it("signs out by clearing the cookie", async () => {
    const { cookie } = await signIn();
    const out = await run(req("/api/admin/logout", { method: "POST", headers: authed(cookie) }));
    expect(out.status).toBe(204);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("editing through GitHub", () => {
  it("lists only allowed files, never the server code or package.json", async () => {
    const { cookie } = await signIn();
    const res = await run(req("/api/admin/tree", { headers: authed(cookie) }));
    const body = await res.json();
    expect(body.mode).toBe("hosted");
    expect(body.files.map((f: { path: string }) => f.path)).toEqual([
      "public/img/me.png",
      "public/robots.txt",
      "src/data/profile.json",
      "src/styles/tables.css",
    ]);
  });

  it("reads a data file, validates, and commits formatted JSON with the file's sha", async () => {
    const { cookie } = await signIn();
    const read = await (
      await run(req("/api/admin/file?path=src/data/profile.json", { headers: authed(cookie) }))
    ).json();
    expect(read.version).toBe("sha-1");
    const edited = { ...read.data, headline: "Edited from the hosted admin." };
    calls.length = 0;
    const res = await run(
      req("/api/admin/file", {
        method: "PUT",
        headers: authed(cookie),
        body: JSON.stringify({
          path: "src/data/profile.json",
          data: edited,
          version: read.version,
        }),
      }),
    );
    expect(res.status).toBe(200);
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.url).toContain("/repos/owner/repo/contents/src/data/profile.json");
    expect(put?.body?.branch).toBe("main");
    expect(put?.body?.sha).toBe("sha-1");
    expect(Buffer.from(String(put?.body?.content), "base64").toString("utf8")).toBe(
      formatJson(edited),
    );
    expect((await res.json()).commit).toContain("github.com");
  });

  it("does not call GitHub when validation fails", async () => {
    const { cookie } = await signIn();
    calls.length = 0;
    const res = await run(
      req("/api/admin/file", {
        method: "PUT",
        headers: authed(cookie),
        body: JSON.stringify({
          path: "src/data/profile.json",
          data: { name: "x" },
          version: "sha-1",
        }),
      }),
    );
    expect(res.status).toBe(422);
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("reports a changed-on-GitHub conflict as 409", async () => {
    const { cookie } = await signIn();
    conflict = true;
    const res = await run(
      req("/api/admin/file", {
        method: "PUT",
        headers: authed(cookie),
        body: JSON.stringify({ path: "src/styles/tables.css", text: "a{}", version: "old" }),
      }),
    );
    conflict = false;
    expect(res.status).toBe(409);
  });

  it("requires a version for edits and refuses paths outside the allowlist", async () => {
    const { cookie } = await signIn();
    const noVersion = await run(
      req("/api/admin/file", {
        method: "PUT",
        headers: authed(cookie),
        body: JSON.stringify({ path: "src/styles/tables.css", text: "a{}" }),
      }),
    );
    expect(noVersion.status).toBe(400);
    calls.length = 0;
    for (const path of [
      "worker/index.mjs",
      "wrangler.jsonc",
      ".github/workflows/ci.yml",
      "package.json",
    ]) {
      const res = await run(
        req("/api/admin/file", {
          method: "PUT",
          headers: authed(cookie),
          body: JSON.stringify({ path, text: "x", version: "v" }),
        }),
      );
      expect(res.status, path).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });

  it("creates a stylesheet, uploads an image and deletes the stylesheet", async () => {
    const { cookie } = await signIn();
    calls.length = 0;
    const mk = await run(
      req("/api/admin/file", {
        method: "POST",
        headers: authed(cookie),
        body: JSON.stringify({ path: "src/styles/news.css", text: "a{}\n" }),
      }),
    );
    expect(mk.status).toBe(200);
    expect(calls.find((c) => c.method === "PUT")?.body).not.toHaveProperty("sha");
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0]).toString("base64");
    const up = await run(
      req("/api/admin/upload", {
        method: "POST",
        headers: authed(cookie),
        body: JSON.stringify({ path: "public/img/me.png", base64: png }),
      }),
    );
    expect(up.status).toBe(200);
    expect(calls.filter((c) => c.method === "PUT").at(-1)?.body?.content).toBe(png);
    const del = await run(
      req("/api/admin/file?path=src/styles/news.css&version=abc", {
        method: "DELETE",
        headers: authed(cookie),
      }),
    );
    expect(del.status).toBe(200);
    const delData = await run(
      req("/api/admin/file?path=src/data/profile.json&version=abc", {
        method: "DELETE",
        headers: authed(cookie),
      }),
    );
    expect(delData.status).toBe(422);
  });

  it("refuses writes from another origin even with a valid cookie", async () => {
    const { cookie } = await signIn();
    const res = await run(
      req("/api/admin/file", {
        method: "PUT",
        headers: authed(cookie, { origin: "https://evil.example" }),
        body: "{}",
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("hosted mode is content only (no build-time code)", () => {
  const CODE = [
    "src/pages/index.astro",
    "src/layouts/BaseLayout.astro",
    "src/components/WorkGraph.astro",
    "src/lib/site.ts",
  ];
  const send = (cookie: string, method: string, path: string, extra: object = {}) =>
    run(
      req(
        method === "GET" || method === "DELETE"
          ? `/api/admin/file?path=${path}&version=v`
          : "/api/admin/file",
        {
          method,
          headers: authed(cookie),
          ...(method === "GET" || method === "DELETE"
            ? {}
            : { body: JSON.stringify({ path, text: "x", version: "v", ...extra }) }),
        },
      ),
    );

  it("answers 403 to reading, writing, creating and deleting templates and site.ts", async () => {
    const { cookie } = await signIn();
    calls.length = 0;
    for (const path of CODE)
      for (const method of ["GET", "PUT", "POST", "DELETE"])
        expect((await send(cookie, method, path)).status, `${method} ${path}`).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("does not list them in the tree", async () => {
    const { cookie } = await signIn();
    const tree = await (await run(req("/api/admin/tree", { headers: authed(cookie) }))).json();
    const paths = tree.files.map((f: { path: string }) => f.path);
    for (const path of CODE) expect(paths).not.toContain(path);
  });

  it("still reads and writes data, styles, robots.txt and images", async () => {
    const { cookie } = await signIn();
    for (const path of ["src/data/profile.json", "src/styles/tables.css", "public/robots.txt"])
      expect((await send(cookie, "GET", path)).status, path).toBe(200);
    calls.length = 0;
    expect((await send(cookie, "PUT", "src/styles/tables.css", { text: "a{}\n" })).status).toBe(
      200,
    );
    expect(
      (await send(cookie, "PUT", "public/robots.txt", { text: "User-agent: *\n" })).status,
    ).toBe(200);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(2);
  });
});

describe("image upload and replace", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0]).toString("base64");
  const upload = (cookie: string, path: string, extra: object = {}) =>
    run(
      req("/api/admin/upload", {
        method: "POST",
        headers: authed(cookie),
        body: JSON.stringify({ path, base64: png, ...extra }),
      }),
    );

  it("creates a new image without a sha", async () => {
    const { cookie } = await signIn();
    calls.length = 0;
    expect((await upload(cookie, "public/img/new.png")).status).toBe(200);
    expect(calls.find((c) => c.method === "PUT")?.body).not.toHaveProperty("sha");
  });

  it("replaces an existing image using its current blob sha", async () => {
    const { cookie } = await signIn();
    calls.length = 0;
    const res = await upload(cookie, "public/img/me.png", { replace: true });
    expect(res.status).toBe(200);
    expect(calls.find((c) => c.method === "PUT")?.body?.sha).toBe("sha-of-public/img/me.png");
  });

  it("refuses to replace an image that does not exist", async () => {
    const { cookie } = await signIn();
    expect((await upload(cookie, "public/img/none.png", { replace: true })).status).toBe(404);
  });
});

describe("SESSION_SECRET floor", () => {
  it("answers 503 when the secret is shorter than 32 characters", async () => {
    const weak = { ...env, SESSION_SECRET: "x".repeat(31) };
    expect((await run(req("/admin"), weak)).status).toBe(503);
    expect((await run(req("/api/admin/tree"), weak)).status).toBe(503);
    expect((await run(req("/admin"), { ...env, SESSION_SECRET: "x".repeat(32) })).status).toBe(200);
  });
});

describe("hardening", () => {
  it("refuses a hash with too few iterations unless the caller lowers the floor", async () => {
    const weak = await hashPassword(PASSWORD, 1000);
    expect(await checkPassword(PASSWORD, weak)).toBe(false);
    expect(await checkPassword(PASSWORD, weak, { minIterations: 1000 })).toBe(true);
    expect(await checkPassword(PASSWORD, "pbkdf2-sha256$100001$AAAA$AAAA")).toBe(false);
  });

  it("keeps cookie values that contain =", () => {
    expect(readCookie("a=1; __Host-admin=abc==.def=; b=2", "__Host-admin")).toBe("abc==.def=");
    expect(readCookie("a=1", "__Host-admin")).toBeUndefined();
  });

  it("sends Permissions-Policy and cross-origin headers on function responses", async () => {
    const res = await run(req("/admin"));
    expect(res.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=(), payment=()",
    );
    expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    const api = await run(req("/api/admin/tree"));
    expect(api.headers.get("cross-origin-opener-policy")).toBe("same-origin");
  });

  it("caps the login body even without a Content-Length header", async () => {
    const big = `password=${"x".repeat(5000)}`;
    const res = await run(
      req("/api/admin/login", {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
        body: new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode(big));
            c.close();
          },
        }),
        // @ts-expect-error Node needs duplex for a streamed body
        duplex: "half",
      }),
    );
    expect(res.status).toBe(413);
  });

  it("rejects a cross-site Sec-Fetch-Site on writes and on login, allows same-origin", async () => {
    const { cookie } = await signIn();
    const put = (site: string) =>
      run(
        req("/api/admin/file", {
          method: "PUT",
          headers: authed(cookie, { "sec-fetch-site": site }),
          body: "{}",
        }),
      );
    expect((await put("cross-site")).status).toBe(403);
    expect((await put("same-site")).status).toBe(403);
    expect((await put("same-origin")).status).not.toBe(403);
    const login = await run(
      req("/api/admin/login", {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "sec-fetch-site": "cross-site",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: `password=${PASSWORD}`,
      }),
    );
    expect(login.status).toBe(403);
  });

  it("caps a streamed API body without Content-Length", async () => {
    const { cookie } = await signIn();
    const big = new TextEncoder().encode(`{"x":"${"a".repeat(2.6 * 1024 * 1024)}"}`);
    const res = await run(
      req("/api/admin/file", {
        method: "PUT",
        headers: authed(cookie),
        body: new ReadableStream({
          start(c) {
            c.enqueue(big);
            c.close();
          },
        }),
        // @ts-expect-error Node needs duplex for a streamed body
        duplex: "half",
      }),
    );
    expect(res.status).toBe(413);
  });

  it("lists a version for every file, so an image can be deleted on the hosted site", async () => {
    const { cookie } = await signIn();
    const tree = await run(req("/api/admin/tree", { headers: { cookie } }));
    const files: { path: string; version?: string }[] = (await tree.json()).files;
    const img = files.find((f) => f.path === "public/img/me.png");
    expect(img?.version).toBe("sha-of-public/img/me.png");
    calls.length = 0;
    const del = await run(
      req(`/api/admin/file?path=public/img/me.png&version=${img?.version}`, {
        method: "DELETE",
        headers: authed(cookie),
      }),
    );
    expect(del.status).toBe(200);
    expect(calls.find((c) => c.method === "DELETE")?.body?.sha).toBe("sha-of-public/img/me.png");
  });

  it("fails cleanly when GitHub truncates the tree", async () => {
    const { cookie } = await signIn();
    truncated = true;
    const res = await run(req("/api/admin/tree", { headers: { cookie } }));
    truncated = false;
    expect(res.status).toBe(502);
  });

  it("names the configured branch in the commit note", async () => {
    const { cookie } = await signIn();
    const res = await run(
      req("/api/admin/file", {
        method: "POST",
        headers: authed(cookie),
        body: JSON.stringify({ path: "src/styles/note.css", text: "a{}\n" }),
      }),
      { ...env, GITHUB_BRANCH: "domain-main" },
    );
    expect((await res.json()).message).toBe(
      "Committed to domain-main. The site rebuilds in about a minute.",
    );
  });
});
