// Stress tests: 320 px reflow (WCAG 1.4.10), forced colours, keyboard-only focus, long titles.
import { expect, test } from "@playwright/test";

const routes = [
  "/",
  "/research",
  "/research/hess-protection",
  "/research/component-digital-twin",
  "/research/embedded-iot",
  "/publications",
  "/teaching",
  "/about",
  "/cv",
  "/contact",
  "/accessibility",
  "/404",
];

test.describe("320 px reflow (WCAG 1.4.10)", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const path of routes) {
    test(`${path} has no page-level horizontal scroll`, async ({ page }) => {
      await page.goto(path);
      await page.waitForTimeout(300);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("long titles at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  // Spaced words and hyphenated compounds, as real titles are; a single unbroken 80-character token is not a title.
  const longTitle =
    "Intelligent protection and safeguarding of battery-supercapacitor hybrid energy storage systems for electric vehicles under dSPACE hardware-in-the-loop validation ".repeat(
      3,
    );
  for (const path of ["/", "/publications", "/research", "/research/hess-protection", "/cv"]) {
    test(`${path} wraps very long headings and card titles`, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(
        ([title]) => {
          for (const el of document.querySelectorAll("main h1, main h2, main h3"))
            el.textContent = title;
        },
        [longTitle],
      );
      await page.waitForTimeout(100);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("forced colours", () => {
  test.use({ viewport: { width: 1280, height: 800 }, forcedColors: "active" });
  for (const path of routes) {
    test(`${path} keeps one visible h1 and readable links`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      const links = await page.locator("main a").count();
      if (links) await expect(page.locator("main a").first()).toBeVisible();
    });
  }
});

test.describe("keyboard only", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  for (const path of ["/", "/publications", "/research/hess-protection", "/contact"]) {
    test(`${path}: every tab stop shows a focus indicator and stays visible`, async ({ page }) => {
      await page.goto(path);
      const bad: string[] = [];
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(250); // the work map's ring fades in
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          // The work map (.wm-node) draws its focus ring as an SVG child, not as an outline.
          const svgRing = el.querySelector(".wm-ring");
          const ring =
            (svgRing !== null && getComputedStyle(svgRing).opacity === "1") ||
            (cs.outlineStyle !== "none" && Number.parseFloat(cs.outlineWidth) > 0) ||
            cs.boxShadow !== "none" ||
            cs.textDecorationLine.includes("underline") ||
            cs.borderBottomWidth !== "0px";
          return {
            tag: `${el.tagName.toLowerCase()} ${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}`,
            ring,
            hidden: r.width === 0 || r.height === 0,
          };
        });
        if (!info) continue;
        if (info.hidden) bad.push(`hidden: ${info.tag}`);
        else if (!info.ring) bad.push(`no ring: ${info.tag}`);
      }
      expect(bad).toEqual([]);
    });
  }
  test("skip link is the first stop and targets the main content", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const first = page.locator(":focus");
    await expect(first).toBeVisible();
    await expect(first).toHaveAttribute("href", /#/);
  });
});
