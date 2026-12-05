// The admin tools shared by the local dashboard and the hosted Vercel Functions: validation, formatting,
// the path allowlist, and the local server (token, host, origin, writes, backups).
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatJson } from "../scripts/admin/format.mjs";
import { classify, imageProblem } from "../scripts/admin/policy.mjs";
import { createAdminServer } from "../scripts/admin/server.mjs";
import { fileNames, validate } from "../scripts/admin/validate.mjs";

const load = (f: string) => JSON.parse(readFileSync(join("src/data", f), "utf8"));

describe("validate", () => {
  it.each(fileNames as string[])("accepts the committed %s", (f) => {
    expect(validate(f, load(f))).toEqual([]);
  });

  it("reports wrong types, missing and unknown fields with their path", () => {
    const profile = load("profile.json");
    delete profile.headline;
    profile.email = 5;
    profile.surprise = 1;
    const errors: string[] = validate("profile.json", profile);
    expect(errors).toContain("profile.headline: required");
    expect(errors).toContain("profile.email: expected string, got number");
    expect(errors).toContain("profile.surprise: unknown field");
  });

  it("keeps the site rules: Dr. title, DOI shape, unique ids, a granted patent", () => {
    const profile = load("profile.json");
    profile.name = "Anudeep";
    expect(validate("profile.json", profile)).toContain('profile.name: keep the "Dr." title');

    const pubs = load("publications.json");
    pubs[0].doi = "not-a-doi";
    pubs[1].id = pubs[0].id;
    const pubErrors: string[] = validate("publications.json", pubs);
    expect(pubErrors.some((e) => e.includes("not a DOI"))).toBe(true);
    expect(pubErrors.some((e) => e.includes("duplicate"))).toBe(true);

    const patents = load("patents.json").map((p: { status: string }) => ({
      ...p,
      status: "filed",
    }));
    expect(
      validate("patents.json", patents).some((e: string) => e.includes("granted patent")),
    ).toBe(true);
  });

  it("refuses files that are not on the list", () => {
    expect(validate("../../package.json", {})).toEqual([
      "../../package.json: not an editable file",
    ]);
  });
});

describe("formatJson", () => {
  it.each(fileNames as string[])("matches Biome's output for %s", (f) => {
    const biome = join(process.cwd(), "node_modules/.bin/biome");
    const ours = formatJson(load(f));
    const theirs = execFileSync(biome, ["format", `--stdin-file-path=src/data/${f}`], {
      input: ours,
    }).toString();
    expect(theirs).toBe(ours);
  });

  it("keeps short lists on one line and expands long ones and objects", () => {
    const out = formatJson({
      a: ["x", "y"],
      b: { c: 1 },
      d: [],
      long: Array.from({ length: 30 }, (_, i) => `item number ${i}`),
    });
    expect(out).toContain('"a": ["x", "y"]');
    expect(out).toContain('"d": []');
    expect(out).toContain('"b": {\n    "c": 1\n  }');
    expect(out).toContain('"long": [\n    "item number 0"');
    expect(JSON.parse(out).long).toHaveLength(30);
  });
});

describe("classify (the allowlist)", () => {
  it("allows data files, pages, styles, site text and images", () => {
    expect(classify("src/data/profile.json")).toBe("data");
    expect(classify("src/pages/about.astro")).toBe("source");
    expect(classify("src/pages/research/[slug].astro")).toBe("source");
    expect(classify("src/components/diagrams/Arrow.astro")).toBe("source");
    expect(classify("src/styles/tables.css")).toBe("source");
    expect(classify("src/lib/site.ts")).toBe("source");
    expect(classify("public/robots.txt")).toBe("source");
    expect(classify("public/img/headshot.webp")).toBe("image");
  });

  it("refuses server code, CI, deploy config, dependencies, tests, scripts and traversal", () => {
    for (const p of [
      "worker/index.mjs",
      "worker/auth.mjs",
      "wrangler.jsonc",
      "api/admin/ui.ts",
      "api/admin/[...path].ts",
      "server/admin/handler.ts",
      "server/ratelimit.ts",
      "vercel.json",
      ".github/workflows/ci.yml",
      "package.json",
      "package-lock.json",
      "scripts/admin/policy.mjs",
      "tests/admin.test.ts",
      "astro.config.mjs",
      "public/_headers",
      "public/_redirects",
      "public/_admin/app.js",
      "src/lib/jsonld.ts",
      "src/pages/llms.txt.ts",
      "src/data/unknown.json",
      "src/pages/../../wrangler.jsonc",
      "src/pages//x.astro",
      "src/pages/.hidden.astro",
      "/src/pages/x.astro",
      "src\\pages\\x.astro",
      "public/img/x.svg",
      "public/img/../x.png",
      "",
      null,
    ])
      expect(classify(p as string), String(p)).toBeNull();
  });

  it("hosted mode admits content only: data, styles, robots.txt and images", () => {
    const hosted = { hosted: true };
    expect(classify("src/data/profile.json", hosted)).toBe("data");
    expect(classify("src/styles/tables.css", hosted)).toBe("source");
    expect(classify("public/robots.txt", hosted)).toBe("source");
    expect(classify("public/img/headshot.webp", hosted)).toBe("image");
    for (const p of [
      "src/pages/about.astro",
      "src/layouts/BaseLayout.astro",
      "src/components/WorkGraph.astro",
      "src/lib/site.ts",
      "src/pages/notes.md",
    ])
      expect(classify(p, hosted), p).toBeNull();
  });

  it("local mode still admits templates and site.ts", () => {
    expect(classify("src/pages/about.astro", { hosted: false })).toBe("source");
    expect(classify("src/lib/site.ts", { hosted: false })).toBe("source");
  });

  it("checks that image bytes match the file type", () => {
    const png = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0));
    expect(imageProblem("public/img/a.png", png)).toBe("");
    expect(imageProblem("public/img/a.jpg", png)).toMatch(/not a real/);
    expect(imageProblem("public/img/a.png", btoa("<svg onload=alert(1)>"))).toMatch(/not a real/);
    expect(imageProblem("public/img/a.png", "not base64!!")).toMatch(/base64/);
  });
});

describe("local admin server", () => {
  const root = mkdtempSync(join(tmpdir(), "admin-root-"));
  const backupDir = mkdtempSync(join(tmpdir(), "admin-bak-"));
  const { server, token } = createAdminServer({ root, backupDir });
  let base = "";
  const h = (extra: Record<string, string> = {}) => ({
    "x-admin-token": token,
    "content-type": "application/json",
    origin: base,
    ...extra,
  });
  const put = (body: unknown, headers = h()) =>
    fetch(`${base}/api/admin/file`, { method: "PUT", headers, body: JSON.stringify(body) });

  beforeAll(async () => {
    cpSync("src/data", join(root, "src/data"), { recursive: true });
    cpSync("public/_admin", join(root, "public/_admin"), { recursive: true });
    mkdirSync(join(root, "src/pages"), { recursive: true });
    writeFileSync(join(root, "src/pages/about.astro"), "<p>Hello</p>\n");
    writeFileSync(join(root, "package.json"), "{}");
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("serves the page and assets without a token but the API only with one", async () => {
    expect((await fetch(`${base}/`)).status).toBe(200);
    expect((await fetch(`${base}/_admin/app.js`)).status).toBe(200);
    expect((await fetch(`${base}/api/admin/tree`)).status).toBe(401);
    expect(
      (await fetch(`${base}/api/admin/tree`, { headers: { "x-admin-token": "wrong" } })).status,
    ).toBe(401);
    const ok = await fetch(`${base}/api/admin/tree`, { headers: h() });
    const files: { path: string }[] = (await ok.json()).files;
    expect(files.map((f) => f.path)).toContain("src/pages/about.astro");
    expect(files.map((f) => f.path)).not.toContain("package.json");
  });

  it("rejects an unexpected Host header and a foreign Origin on writes", async () => {
    const status = await new Promise<number>((ok) => {
      const { port } = new URL(base);
      request(
        {
          host: "127.0.0.1",
          port,
          path: "/api/admin/tree",
          headers: { host: "evil.example", "x-admin-token": token },
        },
        (res) => {
          res.resume();
          ok(res.statusCode ?? 0);
        },
      ).end();
    });
    expect(status).toBe(403);
    expect(
      (
        await put(
          { path: "src/pages/about.astro", text: "x" },
          h({ origin: "https://evil.example" }),
        )
      ).status,
    ).toBe(403);
  });

  it("will not read, write or delete files outside the allowlist", async () => {
    expect((await fetch(`${base}/api/admin/file?path=package.json`, { headers: h() })).status).toBe(
      404,
    );
    expect(
      (await fetch(`${base}/api/admin/file?path=../../etc/passwd`, { headers: h() })).status,
    ).toBe(404);
    expect((await put({ path: "package.json", text: "{}" })).status).toBe(404);
    const del = await fetch(`${base}/api/admin/file?path=package.json`, {
      method: "DELETE",
      headers: h(),
    });
    expect(del.status).toBe(422);
    const mk = await fetch(`${base}/api/admin/file`, {
      method: "POST",
      headers: h(),
      body: JSON.stringify({ path: "worker/x.mjs", text: "" }),
    });
    expect(mk.status).toBe(422);
  });

  it("returns errors for bad data and leaves the file alone", async () => {
    const before = readFileSync(join(root, "src/data/profile.json"), "utf8");
    const r = await put({
      path: "src/data/profile.json",
      data: { ...load("profile.json"), email: "nope" },
    });
    expect(r.status).toBe(422);
    expect((await r.json()).errors).toContain("profile.email: not an email address");
    expect(readFileSync(join(root, "src/data/profile.json"), "utf8")).toBe(before);
  });

  it("saves data in Biome format, keeps a backup, and honours dryRun", async () => {
    const edited = { ...load("profile.json"), headline: "A new headline." };
    const dry = await put({ path: "src/data/profile.json", data: edited, dryRun: true });
    expect((await dry.json()).dryRun).toBe(true);
    expect(JSON.parse(readFileSync(join(root, "src/data/profile.json"), "utf8")).headline).not.toBe(
      "A new headline.",
    );

    const read = await (
      await fetch(`${base}/api/admin/file?path=src/data/profile.json`, { headers: h() })
    ).json();
    const r = await put({ path: "src/data/profile.json", data: edited, version: read.version });
    expect(r.status).toBe(200);
    const saved = readFileSync(join(root, "src/data/profile.json"), "utf8");
    expect(saved).toBe(formatJson(edited));
    expect(readdirSync(backupDir).some((f) => f.startsWith("src__data__profile.json."))).toBe(true);
  });

  it("edits, creates and deletes a page, and refuses a stale version", async () => {
    const read = await (
      await fetch(`${base}/api/admin/file?path=src/pages/about.astro`, { headers: h() })
    ).json();
    expect(read.text).toBe("<p>Hello</p>\n");
    expect(
      (await put({ path: "src/pages/about.astro", text: "<p>Edited</p>\n", version: read.version }))
        .status,
    ).toBe(200);
    expect(
      (await put({ path: "src/pages/about.astro", text: "<p>Again</p>\n", version: read.version }))
        .status,
    ).toBe(409);

    const mk = (path: string) =>
      fetch(`${base}/api/admin/file`, {
        method: "POST",
        headers: h(),
        body: JSON.stringify({ path, text: "<p>New</p>\n" }),
      });
    expect((await mk("src/pages/news.astro")).status).toBe(200);
    expect((await mk("src/pages/news.astro")).status).toBe(409);
    const made = await (
      await fetch(`${base}/api/admin/file?path=src/pages/news.astro`, { headers: h() })
    ).json();
    const del = await fetch(
      `${base}/api/admin/file?path=src/pages/news.astro&version=${made.version}`,
      { method: "DELETE", headers: h() },
    );
    expect(del.status).toBe(200);
  });

  it("uploads a real image and rejects a fake one", async () => {
    const png = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0));
    const up = (path: string, base64: string) =>
      fetch(`${base}/api/admin/upload`, {
        method: "POST",
        headers: h(),
        body: JSON.stringify({ path, base64 }),
      });
    expect((await up("public/img/headshot.png", png)).status).toBe(200);
    expect(readFileSync(join(root, "public/img/headshot.png"))[1]).toBe(0x50);
    expect((await up("public/img/fake.png", btoa("<script>alert(1)</script>"))).status).toBe(422);
    expect((await up("public/img/x.svg", png)).status).toBe(422);
  });
});

describe("validate: PII, types and enums", () => {
  const profile = () => structuredClone(load("profile.json"));
  const pubs = () => structuredClone(load("publications.json"));
  it.each([
    ["PAN", "ABCDE1234F"],
    ["IFSC", "SBIN0001234"],
    ["12-digit ID", "2345 6789 0123"],
    ["mobile", "+91 98765 43210"],
    ["mobile plain", "9876543210"],
  ])("refuses %s anywhere in a saved file", (_n, value) => {
    const p = profile();
    p.biography = `Contact ${value} for details.`;
    expect(validate("profile.json", p).join()).toMatch(/personal|PII|identifier/i);
  });
  it("does not mistake an ORCID, DOI or patent number for PII", () => {
    const p = profile();
    p.biography += " ORCID 0000-0002-1825-0097.";
    expect(validate("profile.json", p)).toEqual([]);
    const list = pubs();
    list[0].doi = "10.1109/5.771073";
    expect(validate("publications.json", list)).toEqual([]);
  });
  it("types the optional fields instead of accepting anything", () => {
    const e = structuredClone(load("experience.json"));
    e[0].featured = "yes";
    e[0].people = "me";
    expect(validate("experience.json", e).length).toBeGreaterThanOrEqual(2);
    const p = profile();
    p.recognition[0].amount = 5;
    expect(validate("profile.json", p).join()).toContain("amount");
    const list = pubs();
    list[0].award = 7;
    expect(validate("publications.json", list).join()).toContain("award");
  });
  it("accepts only a site path or an https URL for experience.href", () => {
    const withHref = (href: string) => {
      const e = structuredClone(load("experience.json"));
      e[0].href = href;
      return validate("experience.json", e).join();
    };
    expect(withHref("/research/hess-protection")).toBe("");
    expect(withHref("https://example.org/page")).toBe("");
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      "http://example.org",
      "//evil.example/x",
      "/\\evil.example",
      "mailto:a@b.c",
      "research/x",
      "",
      "/ with space",
    ])
      expect(withHref(bad), bad).toContain("href");
  });
  it("checks enums", () => {
    const list = pubs();
    list[0].type = "blog";
    list[1].status = "maybe";
    expect(validate("publications.json", list).join()).toMatch(/type[\s\S]*status/);
    const pat = structuredClone(load("patents.json"));
    pat[0].status = "pending";
    expect(validate("patents.json", pat).join()).toContain("status");
    const e = structuredClone(load("experience.json"));
    e[0].category = "hobby";
    expect(validate("experience.json", e).join()).toContain("category");
    const p = profile();
    p.recognition[0].kind = "medal";
    expect(validate("profile.json", p).join()).toContain("kind");
  });
  it("needs rows where the site draws a chart or list", () => {
    const r = structuredClone(load("results.json"));
    for (const k of ["efficiencyProgression", "regression", "charging", "modeEfficiency"]) {
      const c = structuredClone(r);
      c[k] = [];
      expect(validate("results.json", c).join(), k).toContain(k);
    }
    expect(validate("patents.json", []).join()).toContain("patents");
  });
});

describe("local store", () => {
  const root = mkdtempSync(join(tmpdir(), "admin-store-"));
  const backupDir = mkdtempSync(join(tmpdir(), "admin-store-bak-"));
  const { server, token } = createAdminServer({ root, backupDir });
  let base = "";
  const h = (extra: Record<string, string> = {}) => ({
    "x-admin-token": token,
    "content-type": "application/json",
    origin: base,
    ...extra,
  });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
  beforeAll(async () => {
    cpSync("src/data", join(root, "src/data"), { recursive: true });
    mkdirSync(join(root, "public/img"), { recursive: true });
    writeFileSync(join(root, "public/img/me.png"), png);
    writeFileSync(join(root, "public/robots.txt"), "User-agent: *\n");
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("lists each file once, with a version", async () => {
    const files: { path: string; version?: string }[] = (
      await (await fetch(`${base}/api/admin/tree`, { headers: h() })).json()
    ).files;
    expect(files.filter((f) => f.path === "public/robots.txt")).toHaveLength(1);
    expect(files.find((f) => f.path === "public/img/me.png")?.version).toMatch(/^[0-9a-f]{40}$/);
  });
  it("deletes an image using the listed version", async () => {
    const files: { path: string; version?: string }[] = (
      await (await fetch(`${base}/api/admin/tree`, { headers: h() })).json()
    ).files;
    const v = files.find((f) => f.path === "public/img/me.png")?.version;
    const res = await fetch(`${base}/api/admin/file?path=public/img/me.png&version=${v}`, {
      method: "DELETE",
      headers: h(),
    });
    expect(res.status).toBe(200);
    writeFileSync(join(root, "public/img/me.png"), png);
  });
  it("serves allowlisted images for the preview, and nothing else under /img", async () => {
    const ok = await fetch(`${base}/img/me.png`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await fetch(`${base}/img/missing.png`)).status).toBe(404);
    expect((await fetch(`${base}/img/..%2f..%2fpackage.json`)).status).toBe(404);
    expect((await fetch(`${base}/img/me.svg`)).status).toBe(404);
  });
  it("writes through a temporary file and leaves none behind", async () => {
    const r = await fetch(`${base}/api/admin/upload`, {
      method: "POST",
      headers: h(),
      body: JSON.stringify({ path: "public/img/new.png", base64: png.toString("base64") }),
    });
    expect(r.status).toBe(200);
    expect(readdirSync(join(root, "public/img")).filter((n) => n.includes(".tmp"))).toEqual([]);
  });
});

describe("deploy files", () => {
  it("keeps the admin assets private and out of search", () => {
    const rules: { source: string; headers: { key: string; value: string }[] }[] = JSON.parse(
      readFileSync("vercel.json", "utf8"),
    ).headers;
    const admin = rules.find((r) => r.source === "/_admin/(.*)")?.headers ?? [];
    expect(admin).toContainEqual({ key: "Cache-Control", value: "no-store" });
    expect(admin).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots).toContain("Disallow: /admin");
    expect(robots).toContain("Disallow: /_admin/");
  });
});
