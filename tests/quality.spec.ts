// Browser regression tests for the December 2026 audit (docs/FIX_PLAN.md).
import { expect, test } from "@playwright/test";

test("#7 phone header stays compact", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const header = page.locator("header.site-header");
  const height = await header.evaluate((e) => e.getBoundingClientRect().height);
  const sticky = await header.evaluate((e) => getComputedStyle(e).position === "sticky");
  expect(!sticky || height <= 80, `height ${height}, sticky ${sticky}`).toBe(true);
});

test("#8 search input does not trigger iOS zoom", async ({ page }) => {
  await page.goto("/publications");
  const size = await page.$eval("#pub-search", (e) =>
    Number.parseFloat(getComputedStyle(e).fontSize),
  );
  expect(size).toBeGreaterThanOrEqual(16);
});

test("#9 filter is announced and kept in the URL", async ({ page }) => {
  await page.goto("/publications?type=journal");
  const status = page.locator("#pub-status");
  await expect(status).toHaveAttribute("aria-live", "polite");
  await expect(page.locator('[data-filter="journal"]')).toHaveAttribute("aria-pressed", "true");
  await expect(status).toContainText(/\d+ of \d+/);
  await page.fill("#pub-search", "digital twin");
  await expect(page).toHaveURL(/q=digital\+twin|q=digital%20twin/);
  await page.locator('[data-filter="all"]').click();
  await expect(page).not.toHaveURL(/type=/);
});

test("#2 links to a paper or the patents keep their hash and scroll into view", async ({
  page,
}) => {
  for (const hash of ["pub-ieee-icefeet-2024-pcc", "patents"]) {
    await page.goto(`/publications#${hash}`);
    await page.waitForLoadState("load");
    await expect(page).toHaveURL(new RegExp(`#${hash}$`));
    await expect(page.locator(`#${hash}`)).toBeInViewport();
  }
});

test("#6 filtering leaves no empty year headings", async ({ page }) => {
  await page.goto("/publications");
  await page.locator('[data-filter="award"]').click();
  const empty = await page.$$eval(
    ".ref-year",
    (ys) =>
      ys.filter(
        (y) => y.getBoundingClientRect().height > 0 && !y.querySelector(".pub-card:not([hidden])"),
      ).length,
  );
  expect(empty).toBe(0);
});

test("#9 copy confirmation is announced", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/publications");
  await page.locator(".copy-bibtex-btn").first().click();
  await expect(page.locator("#pub-status")).toContainText(/BibTeX copied/);
  await expect(page.locator(".copy-bibtex-btn").first()).toHaveClass(/is-copied/);
});

test("schematic-page motion hooks leave nothing hidden under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/research/hess-protection");
  expect(await page.locator(".rv-wait, .rv-in").count()).toBe(0);
  const sym = await page.$eval(
    ".case-head .symbol .wire",
    (e) => getComputedStyle(e).animationName,
  );
  expect(sym).toBe("none");
  const marks = await page.$$eval(".chart .grow-x rect", (rs) =>
    rs.map((r) => getComputedStyle(r).transform),
  );
  expect(marks.every((t) => t === "none")).toBe(true);
  await page.goto("/404");
  const arm = await page.$eval(".oc-arm", (e) => getComputedStyle(e).animationName);
  expect(arm).toBe("none");
});

test("#13 CV print button opens the print dialog and no page links a missing PDF", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await page.goto("/cv");
  await page.getByRole("button", { name: /print or save as pdf/i }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  // A normal build links no PDF; a CI build made with INCLUDE_CV_PDF=1 links exactly the one on /cv.
  const withPdf = process.env.INCLUDE_CV_PDF === "1";
  for (const path of ["/cv", "/about"]) {
    await page.goto(path);
    await expect(page.locator('a[href$=".pdf"]')).toHaveCount(withPdf && path === "/cv" ? 1 : 0);
  }
});

test("#14 404 page is not indexed", async ({ page }) => {
  await page.goto("/404");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

test("#24 charts fit a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const r of ["/research/hess-protection", "/research/component-digital-twin"]) {
    await page.goto(r);
    const overflow = await page.$$eval(
      ".chart",
      (cs) =>
        cs.filter((c) => c.getBoundingClientRect().height > 0 && c.scrollWidth > c.clientWidth + 1)
          .length,
    );
    expect(overflow, r).toBe(0);
  }
});

test("#26 copy details", async ({ page }) => {
  await page.goto("/publications");
  expect(await page.getAttribute("#pub-search", "placeholder")).toContain("…");
  const doi = page.locator(".pub-card a.ref-link").first();
  await expect(doi).toHaveText("DOI");
});

test("#27 strict CSP with no violations", async ({ page }) => {
  for (const r of ["/", "/publications", "/cv", "/research/hess-protection"]) {
    const violations: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    await page.goto(r);
    const csp = await page
      .locator('meta[http-equiv="content-security-policy"]')
      .getAttribute("content");
    expect(csp, r).toMatch(/script-src[^;]*'sha256-/);
    expect(csp, r).not.toContain("unsafe-inline");
    await page.waitForLoadState("networkidle");
    expect(violations, r).toEqual([]);
    page.removeAllListeners("console");
  }
});

test("skip link is readable when focused (dark)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await page.keyboard.press("Tab");
  const colors = await page.$eval(".skip-link", (e) => [
    getComputedStyle(e).color,
    getComputedStyle(e).backgroundColor,
  ]);
  expect(colors[0]).not.toBe("rgb(255, 255, 255)");
});

test("equation number never overlaps the equation on phones", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/research/hess-protection");
  for (const eq of await page.locator(".equation").all()) {
    const body = await eq.locator(".eq-body").boundingBox();
    const label = await eq.locator(".eq-label").boundingBox();
    expect(body && label && body.x + body.width <= label.x + 1).toBe(true);
  }
});

test("chart labels are not clipped on phones", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const r of ["/research/hess-protection", "/research/component-digital-twin"]) {
    await page.goto(r);
    const clipped = await page.$$eval(".chart-narrow svg", (svgs) =>
      svgs.flatMap((svg) => {
        const box = svg.getBoundingClientRect();
        return [...svg.querySelectorAll("text")]
          .filter((t) => t.getBoundingClientRect().left < box.left - 0.5)
          .map((t) => t.textContent);
      }),
    );
    expect(clipped, r).toEqual([]);
  }
});

test("patent details have no stray spacing", async ({ page }) => {
  await page.goto("/publications");
  // biome-ignore lint/performance/useDomNodeTextContent: Playwright innerText is rendered text, which this test needs
  const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  expect(text).not.toMatch(/ ,/);
});

test("experience and CV list roles newest first", async ({ page }) => {
  for (const r of ["/about", "/cv"]) {
    await page.goto(r);
    // biome-ignore lint/performance/useDomNodeTextContent: Playwright innerText is rendered text, which this test needs
    const text = await page.locator("main").innerText();
    expect(text.indexOf("KL University"), r).toBeLessThan(text.indexOf("Junior Research Fellow"));
    expect(text.indexOf("Junior Research Fellow"), r).toBeLessThan(
      text.indexOf("Ph.D. Research Scholar"),
    );
  }
});

test("work map: every node is a named link", async ({ page }) => {
  await page.goto("/");
  const nodes = page.locator(".workmap .wm-wide a.wm-node");
  expect(await nodes.count()).toBeGreaterThanOrEqual(20);
  for (const n of await nodes.all()) {
    expect((await n.getAttribute("aria-label"))?.length ?? 0).toBeGreaterThan(8);
    expect(await n.getAttribute("href")).toMatch(/^\//);
  }
});

test("work map: pointing at a thread lights its connections", async ({ page }) => {
  await page.goto("/");
  const wide = page.locator(".workmap .wm-wide");
  await wide.locator('.wm-node[data-id="thread:hess"] .wm-dot').hover();
  await expect(wide).toHaveAttribute("data-focus", "thread:hess");
  expect(await wide.locator(".wm-edge.on").count()).toBeGreaterThanOrEqual(5);
  await page.mouse.move(0, 0);
  await wide.locator('.wm-node[data-id="thread:hess"]').focus();
  await page.keyboard.press("Tab");
  await expect(wide).not.toHaveAttribute("data-focus", "thread:hess");
});

test("work map: one tab stop, arrow keys move, Escape clears, pointer leave restores", async ({
  page,
}) => {
  await page.goto("/");
  const wide = page.locator(".workmap .wm-wide");
  const stops = await wide
    .locator("a.wm-node")
    .evaluateAll((els) => els.filter((e) => (e as unknown as SVGAElement).tabIndex === 0).length);
  expect(stops).toBe(1);
  // start from the middle thread: the map's right-hand thread has no node further right to move to
  const twin = wide.locator('.wm-node[data-id="thread:twin"]');
  await twin.focus();
  await page.keyboard.press("ArrowRight");
  const moved = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.id);
  expect(moved).not.toBe("thread:twin");
  await expect(wide).toHaveAttribute("data-focus", moved as string);
  await page.keyboard.press("Escape");
  await expect(wide).not.toHaveAttribute("data-focus", /.+/);
  await page.keyboard.press("ArrowLeft");
  await expect(wide).toHaveAttribute("data-focus", /.+/);
  const kept = await wide.getAttribute("data-focus");
  await wide.locator('.wm-node[data-id="thread:iot"] .wm-dot').hover();
  await page.mouse.move(2, 2);
  await expect(wide).toHaveAttribute("data-focus", kept as string);
});

test("work map: the figure has a short name and no pause control", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("figure.workmap")).toHaveAttribute("aria-label", "Map of work");
  await expect(page.locator("#wm-pause")).toHaveCount(0);
});

test("work map: pulses stay invisible until their run starts", async ({ page }) => {
  await page.goto("/");
  const early = await page.$$eval(".wm-wide .wm-pulse", (els) =>
    els.map((e) => Number.parseFloat(getComputedStyle(e).opacity)),
  );
  expect(Math.max(...early)).toBe(0);
});

test("work map: on a phone the simple map shows, with legible labels and a two-tap open", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 320, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.locator(".workmap .wm-wide")).toBeHidden();
  const narrow = page.locator(".workmap .wm-narrow");
  await expect(narrow).toBeVisible();
  const sizes = await narrow.locator(".wm-label").evaluateAll((els) =>
    els.map((e) => {
      const svg = (e as SVGElement).ownerSVGElement as SVGSVGElement;
      return (
        (Number.parseFloat(getComputedStyle(e).fontSize) * svg.getBoundingClientRect().width) /
        svg.viewBox.baseVal.width
      );
    }),
  );
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  for (const h of await narrow.locator(".wm-hit").all()) {
    const box = await h.boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(24);
  }
  const node = narrow.locator('.wm-node[data-id="method:sensing"] .wm-hit');
  await node.tap();
  await expect(narrow).toHaveAttribute("data-focus", "method:sensing");
  expect(new URL(page.url()).pathname).toBe("/");
  await node.tap();
  await expect(page).toHaveURL(/\/research\/embedded-iot/);
  await ctx.close();
});

test("no animation that starts by itself loops or runs past 5 s (WCAG 2.2.2)", async ({ page }) => {
  for (const route of ["/", "/research", "/about", "/contact"]) {
    await page.goto(route);
    const long = await page.evaluate(() =>
      document
        .getAnimations()
        .map((a) => {
          const t = a.effect?.getComputedTiming();
          return {
            name: (a as CSSAnimation).animationName ?? a.id,
            iterations: t?.iterations,
            end: Number(t?.endTime),
          };
        })
        .filter((a) => a.iterations === Number.POSITIVE_INFINITY || a.end > 5000),
    );
    expect(long, route).toEqual([]);
  }
  await expect(page.locator("#wm-pause")).toHaveCount(0);
});

test("figure flow plays once and finishes inside 5 s, so it needs no pause control (WCAG 2.2.2)", async ({
  page,
}) => {
  // webdriver disables the flow; hide that so the figures actually run
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await page.goto("/research");
  await expect(page.locator("[data-loop-toggle]")).toHaveCount(0);
  const items = page.locator(".circuit-item");
  for (let i = 0; i < (await items.count()); i++) await items.nth(i).scrollIntoViewIfNeeded();
  await page.waitForTimeout(5800); // 1 s lead-in plus the flow
  const snap = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll(".mini-pulse, .mini .md-block"), (e) => {
        const cs = getComputedStyle(e);
        return `${cs.opacity}|${cs.getPropertyValue("--lit")}`;
      }).join(","),
    );
  const a = await snap();
  await page.waitForTimeout(3000);
  expect(await snap()).toBe(a); // finished, and no second pass
  // No CSS animation or transition anywhere on the page may repeat forever or run past 5 s.
  const strays = await page.evaluate(() =>
    document
      .getAnimations()
      .map((x) => {
        const t = x.effect?.getComputedTiming();
        return {
          name: (x as CSSAnimation).animationName ?? x.id,
          iterations: t?.iterations,
          end: Number(t?.endTime),
        };
      })
      .filter((x) => x.iterations === Number.POSITIVE_INFINITY || x.end > 5000),
  );
  expect(strays).toEqual([]);
  // and the old one-shot flow keyframes are gone from the figures
  const names = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".mini *"), (e) => getComputedStyle(e).animationName)
      .filter((n) => /^mv-(stage|travel|needle)/.test(n))
      .join(","),
  );
  expect(names).toBe("");
});

test("motion stops when reduced motion is requested", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const pulse = await page.$eval(".wm-pulse", (e) => getComputedStyle(e).animationName);
  expect(pulse).toBe("none");
  const edge = await page.$eval(".wm-edge", (e) => getComputedStyle(e).strokeDashoffset);
  expect(Number.parseFloat(edge)).toBe(0);
  // nothing new moves either: node switch-on, thread glow, circuit sweep and figures, contact ping
  const names = await page.evaluate(() => {
    const name = (sel: string, pseudo?: string) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el, pseudo).animationName : "missing";
    };
    return [
      name(".wm-node"),
      name(".wm-dot"),
      name(".k-thread .wm-halo"),
      name(".circuit-item", "::before"),
      name(".circuit-item .symbol .plate"),
      name(".circuit-item .mini-bar"),
      name(".ct-ping"),
    ];
  });
  expect(names).toEqual(names.map(() => "none"));
  // and the entrance (Web Animations) does not even start
  expect(
    await page.evaluate(
      () => document.querySelector(".workmap")?.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0);
});

test("work map: nodes switch on in rings from the threads", async ({ page }) => {
  await page.goto("/");
  const wide = page.locator(".workmap .wm-wide");
  const rings = await wide
    .locator("a.wm-node")
    .evaluateAll((els) => els.map((e) => [e.getAttribute("data-id"), e.getAttribute("data-ring")]));
  for (const [id, ring] of rings) {
    expect(ring, String(id)).toMatch(/^\d$/);
    if (id?.startsWith("thread:")) expect(ring, String(id)).toBe("0");
    else expect(ring, String(id)).not.toBe("0");
  }
  expect(await wide.locator(".wm-edge[data-ring]").count()).toBeGreaterThanOrEqual(20);
});

test("screen-reader structure: figures, lists and buttons", async ({ page }) => {
  await page.goto("/research/hess-protection");
  // each chart is announced once, by its description, not tick by tick
  for (const svg of await page.locator(".chart svg").all()) {
    await expect(svg).toHaveAttribute("aria-hidden", "true");
  }
  await expect(page.locator("ul.stat-list > li")).toHaveCount(4);
  await page.goto("/publications");
  const described = await page.$$eval(".copy-bibtex-btn", (bs) =>
    bs.map((b) => b.getAttribute("aria-label")?.replace("Copy BibTeX for ", "")),
  );
  expect(described.every(Boolean)).toBe(true);
  expect(new Set(described).size).toBe(described.length);
});

test("student papers stay off the site until consent (listed: false)", async ({ page }) => {
  const hidden = [
    "Integrated Smart Railway Ticketing",
    "ResQHub",
    "Real-Time Sleep Monitoring",
    "Footstep and Solar",
  ];
  for (const r of ["/", "/publications", "/cv", "/teaching", "/research/embedded-iot"]) {
    await page.goto(r);
    const html = await page.content();
    for (const t of hidden) expect(html, `${r}: ${t}`).not.toContain(t);
  }
});

test("primary buttons keep readable text in light and dark (layer order survives inlined CSS)", async ({
  browser,
}) => {
  for (const scheme of ["light", "dark"] as const) {
    const ctx = await browser.newContext({ colorScheme: scheme });
    const page = await ctx.newPage();
    for (const route of ["/", "/about"]) {
      await page.goto(route);
      const pairs = await page.$$eval(".btn-primary", (els) =>
        els.map((e) => {
          const c = getComputedStyle(e);
          return { text: c.color, bg: c.backgroundColor };
        }),
      );
      expect(pairs.length, `${route} has a primary button`).toBeGreaterThan(0);
      for (const p of pairs) expect(p.text, `${scheme} ${route}`).not.toBe(p.bg);
    }
    await ctx.close();
  }
});

// Strict CSP: the built HTML has no style="" attribute (the policy allows no inline style), and no page
// logs a CSP violation when it runs. Runtime element.style writes from the motion libraries are
// allowed, so this reads the served HTML and not the live DOM.
const BUILT_ROUTES = [
  "/",
  "/research/",
  "/research/hess-protection",
  "/research/component-digital-twin",
  "/research/embedded-iot",
  "/about",
  "/teaching",
  "/publications",
  "/cv",
  "/contact",
  "/accessibility",
  "/no-such-page",
];
for (const route of BUILT_ROUTES) {
  test(`strict CSP: ${route} has no style attributes and no CSP violations`, async ({
    page,
    request,
  }) => {
    expect(await (await request.get(route)).text()).not.toMatch(/\sstyle="/);
    const violations: string[] = [];
    page.on("console", (m) => {
      if (/content security policy/i.test(m.text())) violations.push(m.text().slice(0, 140));
    });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "webdriver", { get: () => false }),
    );
    await page.goto(route, { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    expect(violations).toEqual([]);
  });
}

test("a malformed %-sequence in the URL hash does not throw on /publications", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/publications#%E0%A4%A");
  await expect(page.locator("#pub-status")).toContainText(/\d+ of \d+/);
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});
