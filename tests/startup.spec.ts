import { statSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

// Startup: one render-blocking stylesheet, a trimmed display font with a metric-matched fallback, and
// no Content Security Policy violation from any of it (inline styles and scripts are hashed by Astro).

const PAGES = [
  "/",
  "/research",
  "/research/hess-protection",
  "/research/component-digital-twin",
  "/research/embedded-iot",
  "/about",
  "/teaching",
  "/publications",
  "/cv",
  "/contact",
  "/accessibility",
];

const realBrowser = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));

test.describe("stylesheets and the CSP", () => {
  for (const path of PAGES) {
    test(`${path}: one stylesheet request, hashed inline styles, no CSP violation`, async ({
      page,
    }) => {
      const violations: string[] = [];
      const consoleErrors: string[] = [];
      await realBrowser(page);
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (e) => {
          const w = window as unknown as { __csp: string[] };
          w.__csp = w.__csp ?? [];
          w.__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}`);
        });
      });
      page.on("console", (m) => {
        if (m.type() === "error" || /content security policy/i.test(m.text()))
          consoleErrors.push(m.text());
      });
      page.on("pageerror", (e) => consoleErrors.push(e.message));
      await page.goto(path, { waitUntil: "networkidle" });
      // a scroll and a hover run the deferred code, which must not trip the policy either
      await page.mouse.wheel(0, 1200);
      await page.waitForTimeout(3200); // past the idle start of smooth scrolling
      violations.push(
        ...((await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp)) ?? []),
      );
      expect(violations).toEqual([]);
      expect(consoleErrors).toEqual([]);
      // the small sheets are inlined: a single external stylesheet, and every inline <style> is hashed
      const info = await page.evaluate(() => {
        const csp =
          document
            .querySelector('meta[http-equiv="content-security-policy"]')
            ?.getAttribute("content") ?? "";
        return {
          links: document.querySelectorAll('link[rel="stylesheet"]').length,
          styles: document.querySelectorAll("style").length,
          csp,
        };
      });
      expect(info.links).toBe(1);
      expect(info.csp).toContain("style-src");
      if (info.styles > 0) expect(info.csp).toMatch(/style-src[^;]*'sha256-/);
    });
  }
});

test.describe("fonts", () => {
  test("the Fraunces subset is under 45 KB and is what the page loads", async ({ page }) => {
    const fonts: { url: string; bytes: number }[] = [];
    page.on("response", async (r) => {
      if (/\.woff2$/.test(r.url())) fonts.push({ url: r.url(), bytes: (await r.body()).length });
    });
    await page.goto("/", { waitUntil: "networkidle" });
    const fraunces = fonts.filter((f) => /fraunces/.test(f.url));
    expect(fraunces.map((f) => f.url.split("/").pop())).toEqual([
      expect.stringMatching(/^fraunces-latin-soft-subset\./),
    ]);
    expect(fraunces[0].bytes).toBeLessThan(45_000);
    // the preload hint points at the same file, so it is used and not fetched twice
    const preloads = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="font"]'),
        (l) => l.href.split("/").pop(),
      ),
    );
    expect(preloads.some((p) => /^fraunces-latin-soft-subset\./.test(p ?? ""))).toBe(true);
    expect(fonts.filter((f) => /fraunces-latin-soft-subset/.test(f.url))).toHaveLength(1);
    // the source file in the repository is the trimmed one too
    expect(
      statSync(join(process.cwd(), "src/fonts/fraunces-latin-soft-subset.woff2")).size,
    ).toBeLessThan(45_000);
  });

  test("the display font is used, with the SOFT axis, and a metric-matched fallback is declared", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const state = await page.evaluate(async () => {
      await document.fonts.ready;
      const h1 = document.querySelector("h1") as HTMLElement;
      const faces = Array.from(document.fonts)
        .filter((f) => f.family.includes("Fraunces"))
        .map((f) => `${f.family}:${f.status}`);
      const rules: string[] = [];
      for (const sheet of Array.from(document.styleSheets)) {
        for (const rule of Array.from(sheet.cssRules)) {
          if (rule instanceof CSSFontFaceRule && rule.style.fontFamily.includes("Fallback"))
            rules.push(rule.cssText);
        }
      }
      return {
        family: getComputedStyle(h1).fontFamily,
        faces,
        used: document.fonts.check('560 32px "Fraunces Variable"', "Hero"),
        soft: getComputedStyle(h1).fontVariationSettings,
        rules,
      };
    });
    expect(state.family).toMatch(/^"Fraunces Variable", "Fraunces Fallback"/);
    expect(state.faces.some((f) => f.endsWith(":loaded"))).toBe(true);
    expect(state.used).toBe(true);
    expect(state.soft).toContain("SOFT");
    expect(state.rules).toHaveLength(1);
    expect(state.rules[0]).toMatch(/size-adjust/);
    expect(state.rules[0]).toMatch(/ascent-override/);
    expect(state.rules[0]).toMatch(/descent-override/);
    // font-display stays swap on every face
    const display = await page.evaluate(() =>
      Array.from(document.fonts, (f) => f.display).filter((d) => d !== "swap"),
    );
    expect(display).toEqual([]);
  });
});
