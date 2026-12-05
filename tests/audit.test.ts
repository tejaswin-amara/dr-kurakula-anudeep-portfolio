// Regression tests for the December 2026 audit (docs/FIX_PLAN.md). One block per sheet item.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import experience from "../src/data/experience.json";
import profile from "../src/data/profile.json";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((f) => {
    const rel = `${dir}/${f}`;
    return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });
const uiFiles = [...walk("src/pages"), ...walk("src/components"), ...walk("src/layouts")].filter(
  (f) => f.endsWith(".astro"),
);

const months: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};
const start = (period: string) => {
  const [m, y] = period.split(" ");
  return Number(y) * 12 + months[m];
};

describe("#10 experience order", () => {
  it("lists roles newest first", () => {
    const starts = experience.map((e) => start(e.period));
    expect(starts).toEqual([...starts].sort((a, b) => b - a));
  });
});

describe("#11 copy style (DESIGN.md rule 1)", () => {
  it("uses no middle-dot or spaced em-dash separators", () => {
    for (const f of uiFiles) {
      const src = read(f);
      expect(src, f).not.toMatch(/&middot;|·|&mdash;| — /);
    }
  });
  it("uses sentence-case headings and buttons", () => {
    const titleCaseWord =
      /\b(And|Of|For|The|To|In|On|With|Not|Found|Page|Publications|Patents|Experience|Channels|Students|Collaborators|Recognition|Grants|Awards|Affiliation|Conference|Home|Return|Browse|Group|Mentorship|Vitae|Statement)\b/;
    for (const f of uiFiles) {
      for (const m of read(f).matchAll(/<(h[1-3]|button)[^>]*>([^<{]+)</g)) {
        const rest = m[2].trim().split(/\s+/).slice(1).join(" ");
        expect(rest, `${f}: ${m[2].trim()}`).not.toMatch(titleCaseWord);
      }
      for (const m of read(f).matchAll(/title="([^"]+)"/g)) {
        const rest = m[1].split(/\s+/).slice(1).join(" ");
        expect(rest, `${f} title: ${m[1]}`).not.toMatch(titleCaseWord);
      }
    }
  });
});

describe("#12 no inline styles, one source for awards and grants", () => {
  it("has no style attributes in templates", () => {
    for (const f of uiFiles) expect(read(f), f).not.toMatch(/\sstyle="/);
  });
  it("keeps recognition in profile.json only", () => {
    expect(profile).toHaveProperty("recognition");
    for (const f of [
      "src/pages/cv.astro",
      "src/pages/teaching.astro",
      "src/pages/about.astro",
      "src/pages/index.astro",
    ]) {
      expect(read(f), f).not.toMatch(/ICEFEET|1,00,000|First Prize/);
    }
  });
});

describe("#15 home title", () => {
  it("is not a generic label", () => {
    expect(read("src/pages/index.astro")).not.toContain('title="Academic Portfolio"');
  });
});

describe("#19 no orphaned content", () => {
  it("has no unused projects collection", () => {
    expect(existsSync(join(root, "src/content/projects"))).toBe(false);
    expect(read("src/content.config.ts")).not.toContain("projects");
  });
});

describe("#20 font payload", () => {
  it("loads only Latin subsets and no web monospace font", () => {
    const layout = read("src/layouts/BaseLayout.astro");
    expect(layout).not.toMatch(/ibm-plex-mono\/500/);
    expect(layout).not.toMatch(/"@fontsource-variable\/source-serif-4";/);
    expect(read("src/styles/fonts.css")).not.toMatch(/cyrillic|greek|vietnamese/);
    expect(layout).toContain("styles/fonts.css");
  });
});

describe("#21 key figures read clearly", () => {
  it("do not use slash or ambiguous wording", () => {
    const home = read("src/pages/index.astro");
    expect(home).not.toMatch(/Granted \/ |Published; /);
    expect(JSON.stringify(profile)).not.toMatch(/Granted \/ |Published; /);
  });
});

describe("#23 links", () => {
  it("opens no links in new tabs", () => {
    for (const f of uiFiles) expect(read(f), f).not.toMatch(/target=["{]/);
  });
  it("contact page has no print tip", () => {
    expect(read("src/pages/contact.astro")).not.toMatch(/Print function/);
  });
});

describe("citation details", () => {
  it("formats volume, issue and pages", async () => {
    const { citationDetail } = await import("../src/lib/publications");
    expect(citationDetail({ volume: "51", issue: "8", pages: "11689–11707" })).toBe(
      "vol. 51, no. 8, pp. 11689–11707",
    );
    expect(citationDetail({ volume: "8", issue: "5", pages: "e70436" })).toBe(
      "vol. 8, no. 5, e70436",
    );
    expect(citationDetail({})).toBe("");
  });
});

describe("deploy credentials are scoped to the deploy steps", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const start = ci.indexOf("\n  deploy-vercel:");
  const job = ci.slice(start);
  // Every step of the job, by name. Only these two may see Vercel credentials.
  const steps = job.split(/\n {6}- name: /).slice(1);
  const allowed = ["Pull Vercel project settings", "Deploy to Vercel"];
  it("has a deploy-vercel job that waits for verify and stays off until VERCEL_CI_DEPLOY is set", () => {
    expect(start).toBeGreaterThan(0);
    expect(job).toMatch(/needs:\s*\[verify\]/);
    expect(job).toContain("github.ref == 'refs/heads/main'");
    expect(job).toContain("github.event_name == 'push'");
    expect(job).toContain("vars.VERCEL_CI_DEPLOY == 'true'");
    expect(job).toContain("deploy --prebuilt --prod");
  });
  it("keeps every Vercel secret out of every step except pull and deploy", () => {
    expect(steps.map((x) => x.split("\n")[0]).filter((n) => allowed.includes(n))).toEqual(allowed);
    for (const step of steps) {
      const name = step.split("\n")[0];
      if (allowed.includes(name)) expect(step, name).toContain("secrets.VERCEL_TOKEN");
      else expect(step, name).not.toMatch(/VERCEL_(TOKEN|ORG_ID|PROJECT_ID)/);
    }
    // Nothing above the first step (job-level env, for example) carries them either.
    expect(job.slice(0, job.indexOf("\n      - name:"))).not.toMatch(
      /VERCEL_(TOKEN|ORG_ID|PROJECT_ID)/,
    );
  });
  it("never prints a secret and leaves no Cloudflare deploy behind", () => {
    expect(ci).not.toMatch(/echo[^\n]*secrets\./);
    expect(ci).not.toMatch(/wrangler|CLOUDFLARE_|CF_CI_DEPLOY/i);
    expect(ci).not.toMatch(/\n {2}deploy:/);
  });
});

describe("canonical deployment URL (Vercel only, ADR 0007)", () => {
  const site = /site:\s*"([^"]+)"/.exec(read("astro.config.mjs"))?.[1] ?? "";
  const files = [
    "README.md",
    "SECURITY.md",
    "astro.config.mjs",
    "vercel.json",
    ...["docs", "src", "public", "scripts", "api", "server", ".github"].flatMap(walk),
  ].filter((f) => /\.(md|mjs|ts|tsx|astro|json|txt|yml|css|js)$/.test(f));

  it("reads the site from astro.config.mjs and it is the one vercel.app origin", () => {
    expect(site).toMatch(/^https:\/\/[\w-]+\.vercel\.app$/);
  });
  it("uses no other vercel.app host anywhere (README, docs, source, scripts, CI)", () => {
    const host = new URL(site).host;
    const stray = files.flatMap((f) =>
      (read(f).match(/[\w-]+\.vercel\.app/gi) ?? [])
        .filter((h) => h.toLowerCase() !== host)
        .map((h) => `${f}: ${h}`),
    );
    expect(stray).toEqual([]);
  });
  it("has no workers.dev address left", () => {
    const left = files.filter((f) => /https?:\/\/[\w.-]*workers\.dev/i.test(read(f)));
    expect(left).toEqual([]);
  });
  it("points robots.txt, security.txt and the README at that origin", () => {
    expect(read("public/robots.txt")).toContain(`Sitemap: ${site}/sitemap.xml`);
    expect(read("public/.well-known/security.txt")).toContain(
      `Canonical: ${site}/.well-known/security.txt`,
    );
    for (const f of ["README.md", "SECURITY.md"]) expect(read(f), f).toContain(site);
  });
  it("configures vercel.json for dist and noindex admin headers", () => {
    const v = JSON.parse(read("vercel.json"));
    expect(v.outputDirectory).toBe("dist");
    for (const source of ["/admin(.*)", "/_admin/(.*)"]) {
      const h = v.headers.find((x: { source: string }) => x.source === source)?.headers ?? [];
      const get = (k: string) => h.find((x: { key: string }) => x.key === k)?.value;
      expect(get("X-Robots-Tag")).toContain("noindex");
      expect(get("Cache-Control")).toBe("no-store");
    }
  });
});
