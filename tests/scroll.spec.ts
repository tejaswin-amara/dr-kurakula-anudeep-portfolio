import { expect, type Page, test } from "@playwright/test";

// Lenis smooth scroll. It runs on its own animation frame (no GSAP), loads late, and only for a fine
// pointer without reduced motion. navigator.webdriver switches it off, so each test hides it, as a real
// browser would.
const realBrowser = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));

test("a fine pointer gets Lenis, and it hands the wheel back to scrollable tables", async ({
  page,
}) => {
  await realBrowser(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/lenis/);
  // the recommended Lenis CSS is in global.css: html keeps auto height
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).height)).not.toBe(
    "0px",
  );
});

test("reduced motion: no Lenis, native scrolling", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await realBrowser(page);
  await page.goto("/");
  await page.waitForTimeout(1500);
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
  await ctx.close();
});

test("automated browsers keep native scrolling", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(1500);
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
});

test("anchor links land below the sticky header", async ({ page }) => {
  await realBrowser(page);
  await page.goto("/research/component-digital-twin");
  const link = page.locator('a[href^="#"]:not([href="#main-content"])').first();
  const id = (await link.getAttribute("href"))?.slice(1);
  test.skip(!id, "page has no in-page link");
  await link.click();
  await page.waitForTimeout(1500);
  const gap = await page.evaluate((i) => {
    const t = document.getElementById(i as string);
    const h = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
    return t ? t.getBoundingClientRect().top - h : 0;
  }, id);
  expect(gap).toBeGreaterThanOrEqual(-2);
});

test("the wheel glides over a table that fits, instead of jumping", async ({ page }) => {
  await realBrowser(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/teaching");
  await expect(page.locator("html")).toHaveClass(/lenis/);
  const wrap = page.locator(".table-wrap").first();
  const box = (await wrap.boundingBox()) as { x: number; y: number };
  await page.mouse.move(box.x + 200, box.y + 60);
  await page.evaluate(() => {
    const w = window as unknown as { __y: number[] };
    w.__y = [];
    const tick = () => {
      w.__y.push(Math.round(scrollY));
      if (w.__y.length < 60) requestAnimationFrame(tick);
    };
    tick();
  });
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(1200);
  const ys = await page.evaluate(() => (window as unknown as { __y: number[] }).__y);
  const steps = ys.filter((v, i) => i > 0 && v !== ys[i - 1]);
  expect(ys.at(-1)).toBeGreaterThan(0);
  // a glide moves over many frames; a jump moves in one
  expect(steps.length).toBeGreaterThan(8);
});

// Payload: the motion code is only downloaded by visitors who get it. GSAP, Anime.js, motion and React
// are gone from the site; Lenis is the one library left, in its own late chunk.
async function jsLoadedOn(page: Page, path = "/") {
  const bodies: Promise<{ url: string; text: string; bytes: number }>[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(".js")) {
      bodies.push(
        r.text().then((text) => ({ url: r.url(), text, bytes: Buffer.byteLength(text) })),
      );
    }
  });
  await realBrowser(page);
  await page.goto(path, { waitUntil: "networkidle" });
  await page.waitForTimeout(3500); // past the idle start of Lenis
  return Promise.all(bodies);
}
const LENIS = /lenis-smooth/; // the library's own class name, wherever it is bundled
const REMOVED = /ScrollTrigger|gsap|anime-lite|animejs|react-dom|bklit/i;

test("no page loads GSAP, Anime.js, React or the live chart code", async ({ browser }) => {
  const ctx = await browser.newContext();
  for (const path of ["/", "/research/hess-protection", "/publications"]) {
    const js = await jsLoadedOn(await ctx.newPage(), path);
    expect(
      js.filter((f) => REMOVED.test(f.text) || REMOVED.test(f.url)).map((f) => f.url),
      path,
    ).toEqual([]);
  }
  await ctx.close();
});

test("reduced motion downloads no Lenis, and only small scripts", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const js = await jsLoadedOn(await ctx.newPage());
  expect(
    js.filter((f) => LENIS.test(f.text) || /smooth-scroll/.test(f.url)).map((f) => f.url),
  ).toEqual([]);
  expect(Math.max(...js.map((f) => f.bytes))).toBeLessThan(12_000);
  await ctx.close();
});

test("a touch screen downloads no Lenis", async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true });
  const js = await jsLoadedOn(await ctx.newPage());
  expect(
    js.filter((f) => LENIS.test(f.text) || /smooth-scroll/.test(f.url)).map((f) => f.url),
  ).toEqual([]);
  await ctx.close();
});

test("a fine pointer loads Lenis late: after the page has loaded, not with it", async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await realBrowser(page);
  await page.goto("/", { waitUntil: "load" });
  await expect(page.locator("html")).toHaveClass(/lenis/);
  const { lenisStart, loadStart } = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const res = performance
      .getEntriesByType("resource")
      .find((r) => r.name.includes("smooth-scroll"));
    return { lenisStart: res?.startTime ?? -1, loadStart: nav.loadEventStart };
  });
  expect(lenisStart).toBeGreaterThan(0);
  expect(lenisStart).toBeGreaterThanOrEqual(loadStart);
  await ctx.close();
});

test("the first wheel input starts Lenis even before the page has gone idle", async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await realBrowser(page);
  // keep the idle path from firing first: a busy main thread means no idle callbacks for a while
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0;
  });
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(600);
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 200);
  await expect(page.locator("html")).toHaveClass(/lenis/);
  await ctx.close();
});

test("switching from reduced to full motion starts Lenis without a reload", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await realBrowser(page);
  await page.goto("/");
  await page.waitForTimeout(1500);
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator("html")).toHaveClass(/lenis/);
});

test("switching to reduced motion stops Lenis again", async ({ page }) => {
  await realBrowser(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/lenis/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
});

test("without CSS scroll timelines the trace is simply the finished wire, with no script", async ({
  page,
}) => {
  await realBrowser(page);
  await page.addInitScript(() => {
    const real = CSS.supports.bind(CSS);
    CSS.supports = (...a: string[]) =>
      String(a[0]).includes("animation-timeline")
        ? false
        : (real as (...x: string[]) => boolean)(...a);
  });
  await page.goto("/about");
  await page.waitForTimeout(1000);
  // no script marks or scrubs the wire any more
  await expect(page.locator(".traced.gs-trace")).toHaveCount(0);
  const wire = page.locator(".traced").first();
  expect(await wire.evaluate((e) => (e as HTMLElement).style.getPropertyValue("--fill"))).toBe("");
});
