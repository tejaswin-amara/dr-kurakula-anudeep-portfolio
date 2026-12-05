import { expect, test } from "@playwright/test";

// Phase P4: one rhythm, one left edge, comfortable tap targets, no overflow at 320 px.
const routes = [
  "/",
  "/about",
  "/research",
  "/research/hess-protection",
  "/research/component-digital-twin",
  "/research/embedded-iot",
  "/publications",
  "/teaching",
  "/cv",
  "/contact",
  "/accessibility",
  "/this-page-does-not-exist",
];
const caseStudies = routes.filter((r) => r.startsWith("/research/"));
const TAP = 44;

test("no horizontal overflow at 320px on any route", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const route of routes) {
    await page.goto(route);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${route} at 320px`).toBeLessThanOrEqual(0);
  }
});

for (const width of [320, 360, 390]) {
  test(`the five nav items share one row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const boxes = await page.locator(".site-nav a").evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { top: Math.round(r.top), right: r.right };
      }),
    );
    expect(boxes).toHaveLength(5);
    expect(new Set(boxes.map((b) => b.top)).size, JSON.stringify(boxes)).toBe(1);
    expect(Math.max(...boxes.map((b) => b.right))).toBeLessThanOrEqual(width);
  });
}

for (const width of [390, 1280]) {
  test.describe(`tap targets at ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    const sizes = async (page: import("@playwright/test").Page, selector: string) =>
      page.locator(selector).evaluateAll((els) =>
        els
          .filter((e) => e.getClientRects().length > 0)
          .map((e) => {
            const r = e.getBoundingClientRect();
            return {
              w: Math.round(r.width),
              h: Math.round(r.height),
              text: e.textContent?.trim().slice(0, 30),
            };
          }),
      );

    test("header CV button", async ({ page }) => {
      await page.goto("/");
      const [cv] = await sizes(page, ".header-cv");
      expect(cv.h).toBeGreaterThanOrEqual(TAP);
      expect(cv.w).toBeGreaterThanOrEqual(TAP);
    });

    test("On this page links and diagram summaries on the case studies", async ({ page }) => {
      for (const route of caseStudies) {
        await page.goto(route);
        const rail = await sizes(page, ".rail a");
        expect(rail.length, route).toBeGreaterThan(0);
        for (const s of rail) expect(s.h, `${route} rail ${s.text}`).toBeGreaterThanOrEqual(TAP);
        const summaries = await sizes(page, "details > summary");
        expect(summaries.length, route).toBeGreaterThan(0);
        for (const s of summaries)
          expect(s.h, `${route} summary ${s.text}`).toBeGreaterThanOrEqual(TAP);
      }
    });

    test("the home map's list toggle", async ({ page }) => {
      await page.goto("/");
      for (const s of await sizes(page, "details > summary"))
        expect(s.h).toBeGreaterThanOrEqual(TAP);
    });

    test("DOI and BibTeX links on /publications", async ({ page }) => {
      await page.goto("/publications");
      const links = await sizes(page, ".ref-link, .ref-copy");
      expect(links.length).toBeGreaterThan(10);
      for (const s of links) {
        expect(s.h, `${s.text} height`).toBeGreaterThanOrEqual(TAP);
        expect(s.w, `${s.text} width`).toBeGreaterThanOrEqual(TAP);
      }
    });
  });
}

test("page heads use the same padding on every interior page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const seen = new Set<string>();
  for (const route of routes.filter((r) => r !== "/")) {
    await page.goto(route);
    const head = page.locator("main > header.page-head");
    await expect(head, route).toHaveCount(1);
    // the kicker slot is always filled, so the h1 sits at the same offset on every page
    await expect(head.locator(".kicker"), route).toHaveCount(1);
    seen.add(
      await head.evaluate((e) => {
        const cs = getComputedStyle(e);
        return `${cs.paddingTop} ${cs.paddingBottom}`;
      }),
    );
    const offset = await page.evaluate(() => {
      const h = document.querySelector("main > header.page-head") as HTMLElement;
      const k = h.querySelector(".kicker") as HTMLElement;
      return Math.round(k.getBoundingClientRect().top - h.getBoundingClientRect().top);
    });
    expect(offset, `${route} kicker offset`).toBe(64);
  }
  expect([...seen], "one head padding").toHaveLength(1);
});

test("sections share one vertical rhythm (--section-y)", async ({ page }) => {
  for (const [width, expected] of [
    [1280, "64px"],
    [390, "48px"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const pads = await page.evaluate(() =>
      [".node", ".contact-band"].map((sel) => {
        const cs = getComputedStyle(document.querySelector(sel) as Element);
        return [cs.paddingTop, cs.paddingBottom];
      }),
    );
    for (const [top, bottom] of pads) {
      expect(top).toBe(expected);
      expect(bottom).toBe(expected);
    }
    await page.goto("/research/hess-protection");
    const chapter = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelectorAll(".chapter + .chapter")[0]);
      return [cs.paddingTop, cs.paddingBottom];
    });
    expect(chapter).toEqual([expected, expected]);
  }
});

for (const width of [390, 768, 1280]) {
  test(`one left edge at ${width}px: head, content and footer start together`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await page.goto(route);
      const edges = await page.evaluate(() => {
        const left = (sel: string) => {
          const el = document.querySelector(sel);
          return el ? Math.round(el.getBoundingClientRect().left * 10) / 10 : null;
        };
        return {
          head: left("main h1"),
          content: left(
            ".traced .node > .section-head, .traced .circuit-item > div, .page > .two-col > div, .study .rail",
          ),
          footer: left(".footer-id span"),
        };
      });
      expect(edges.content, `${route} content`).not.toBeNull();
      expect(
        Math.abs((edges.head ?? 0) - (edges.content ?? 0)),
        `${route} head vs content`,
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs((edges.footer ?? 0) - (edges.content ?? 0)),
        `${route} footer vs content`,
      ).toBeLessThanOrEqual(1);
    }
  });
}

test("case-study h1 is larger than its h2s, and no h2 is larger than --step-3", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const route of caseStudies) {
    await page.goto(route);
    const sizes = await page.evaluate(() => {
      const px = (e: Element) => Number.parseFloat(getComputedStyle(e).fontSize);
      return {
        h1: px(document.querySelector("main h1") as Element),
        h2: Math.max(...[...document.querySelectorAll("main h2")].map(px)),
      };
    });
    expect(sizes.h1, route).toBeGreaterThan(sizes.h2);
    expect(sizes.h2, route).toBeLessThanOrEqual(42.1);
  }
});

test("the case-study lead is body size and the thesis title is not repeated under the h1", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/research/hess-protection");
  const lead = await page
    .locator(".case-head .lead")
    .evaluate((e) => Number.parseFloat(getComputedStyle(e).fontSize));
  const body = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.body).fontSize),
  );
  expect(lead).toBeLessThanOrEqual(body);
  await expect(page.locator(".case-sub")).toHaveCount(0);
});

test("patent cards on /publications are equal height", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/publications");
  const heights = await page
    .locator(".cert")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(heights.length).toBeGreaterThan(1);
  expect(new Set(heights).size, heights.join(",")).toBe(1);
});

test("running text keeps to the 64ch measure", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [route, sel] of [
    ["/cv", ".cv-entry"],
    ["/publications", ".pub-card"],
    ["/about", "p.measure"],
  ] as const) {
    await page.goto(route);
    const { width, max } = await page
      .locator(sel)
      .first()
      .evaluate((e) => {
        const cs = getComputedStyle(e);
        const probe = document.createElement("span");
        probe.style.cssText = `position:absolute;visibility:hidden;font:${cs.font};width:64ch`;
        document.body.append(probe);
        const max = probe.getBoundingClientRect().width;
        probe.remove();
        return { width: e.getBoundingClientRect().width, max };
      });
    expect(width, `${route} ${sel}`).toBeLessThanOrEqual(max + 1);
  }
});

test("equation 4.11 shows a scroll cue on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/research/hess-protection");
  const body = page.locator(".equation", { hasText: "4.11" }).locator(".eq-body");
  const info = await body.evaluate((e) => ({
    overflows: e.scrollWidth > e.clientWidth + 1,
    bg: getComputedStyle(e).backgroundImage,
  }));
  expect(info.overflows).toBe(true);
  expect(info.bg).toContain("linear-gradient");
});
