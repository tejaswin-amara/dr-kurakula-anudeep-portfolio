import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import patents from "../src/data/patents.json" with { type: "json" };
import results from "../src/data/results.json" with { type: "json" };

// The "at a glance" diagrams beside each research thread (home page and /research).

const ROUTES = ["/", "/research/"];
const KINDS = ["efficiency", "twin", "iot"] as const;
const passive = results.efficiencyProgression.find((d) => d.label === "Passive topology");
const hil = results.efficiencyProgression.find((d) => d.platform.startsWith("HIL"));
const best = results.regression.reduce((a, b) => (b.mae < a.mae ? b : a));
const worst = results.regression.reduce((a, b) => (b.mae > a.mae ? b : a));
const granted = patents.find((p) => p.status === "granted");

/** Text drawn in the visible SVG (the <text> marks only, not the title and description). */
const drawn = (page: import("@playwright/test").Page, kind: string) =>
  svgOf(page, kind).evaluate((el) =>
    Array.from(el.querySelectorAll("text"), (t) => t.textContent)
      .join(" ")
      .replace(/\s+/g, " "),
  );

/** The visible SVG of a figure (wide above 40rem, narrow below). */
const svgOf = (page: import("@playwright/test").Page, kind: string) =>
  page.locator(`.mini-${kind} svg.mini-svg:visible`);

for (const route of ROUTES) {
  test.describe(`mini diagrams on ${route}`, () => {
    test("three figures, each with role img, title, description and a text equivalent", async ({
      page,
    }) => {
      await page.goto(route);
      await expect(page.locator(".circuit-item figure.mini")).toHaveCount(3);
      for (const kind of KINDS) {
        const svg = svgOf(page, kind);
        await expect(svg).toHaveCount(1);
        await expect(svg).toHaveAttribute("role", "img");
        const name = await svg.evaluate((el) => {
          const ids = (el.getAttribute("aria-labelledby") ?? "").split(" ");
          return ids.map((id) => document.getElementById(id)?.textContent?.trim() ?? "");
        });
        expect(name[0]).toMatch(/^At a glance:/);
        expect(name[1].length).toBeGreaterThan(60);
        // sr-only text equivalent and the visible caption
        await expect(page.locator(`.mini-${kind} p.sr-only`)).toHaveText(name[1]);
        await expect(page.locator(`.mini-${kind} .mini-caption`)).toBeVisible();
        // real arrows with a marker
        const arrows = await page
          .locator(`.mini-${kind} svg:visible path.md-arrow[marker-end]`)
          .count();
        expect(arrows).toBeGreaterThanOrEqual(2);
      }
    });

    test("numbers shown match results.json and patents.json", async ({ page }) => {
      await page.goto(route);
      if (!passive || !hil || !granted) throw new Error("data rows missing");
      const eff = await drawn(page, "efficiency");
      expect(eff).toContain(`${passive.value}%`);
      expect(eff).toContain(`${hil.value}%`);
      expect(eff).toContain("12.8 V");
      expect(eff).toContain("8 V 10 F");
      // bar widths are proportional to the values
      const widths = await svgOf(page, "efficiency")
        .locator("rect.md-bar")
        .evaluateAll((els) => els.map((e) => Number(e.getAttribute("width"))));
      const track = await svgOf(page, "efficiency")
        .locator("rect.md-track")
        .first()
        .getAttribute("width");
      expect(widths[0] / Number(track)).toBeCloseTo(passive.value / 100, 3);
      expect(widths[1] / Number(track)).toBeCloseTo(hil.value / 100, 3);

      const twin = await drawn(page, "twin");
      expect(twin).toContain(String(best.mae));
      expect(twin).toContain(worst.mae.toFixed(1));
      expect(twin).toContain("Random forest");
      expect(twin).toContain("Linear regression");
      expect(twin).toContain("Error (MAE), lower is better");
      expect(twin).toContain("8 models");
      expect(await svgOf(page, "twin").locator(".mini-dot").count()).toBe(
        results.regression.length,
      );
      // dots are ordered by error: the best is leftmost and the worst rightmost
      const xs = await svgOf(page, "twin")
        .locator(".mini-dot")
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
      const bestX = await svgOf(page, "twin")
        .locator(".md-best")
        .evaluate((e) => e.getBoundingClientRect().x);
      const worstX = await svgOf(page, "twin")
        .locator(".md-worst")
        .evaluate((e) => e.getBoundingClientRect().x);
      expect(bestX).toBe(Math.min(...xs));
      expect(worstX).toBe(Math.max(...xs));

      const iot = await drawn(page, "iot");
      for (const b of ["Raspberry Pi", "STM32 Nucleo-L432KC", "Arduino", "ESP32"])
        expect(iot).toContain(b);
      expect(iot).toContain("8 regression");
      expect(iot).toContain(granted.grantNo);
    });

    test("no horizontal scroll at 375, 768, 1024 and 1440", async ({ page }) => {
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(over, `width ${width}`).toBeLessThanOrEqual(0);
      }
    });

    for (const width of [375, 1440]) {
      test(`SVG text renders at 12 px or more at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        const small = await page.evaluate(() => {
          const out: string[] = [];
          for (const svg of document.querySelectorAll<SVGSVGElement>(".mini svg.mini-svg")) {
            if (!svg.getClientRects().length) continue;
            const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
            for (const t of svg.querySelectorAll("text")) {
              const px = Number.parseFloat(getComputedStyle(t).fontSize) * scale;
              if (px < 12) out.push(`${t.textContent} ${px.toFixed(1)}px`);
            }
          }
          return out;
        });
        expect(small).toEqual([]);
      });

      test(`SVG text stays inside its viewBox at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        const clipped = await page.evaluate(() => {
          const out: string[] = [];
          for (const svg of document.querySelectorAll<SVGSVGElement>(".mini svg.mini-svg")) {
            if (!svg.getClientRects().length) continue;
            const box = svg.viewBox.baseVal;
            for (const t of svg.querySelectorAll<SVGTextElement>("text")) {
              const b = t.getBBox();
              if (
                b.x < -0.5 ||
                b.x + b.width > box.width + 0.5 ||
                b.y + b.height > box.height + 0.5
              )
                out.push(`${t.textContent} ${b.x.toFixed(0)}..${(b.x + b.width).toFixed(0)}`);
            }
          }
          return out;
        });
        expect(clipped).toEqual([]);
      });
    }

    test("phone shows the narrow variant and desktop the wide one", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(route);
      await expect(page.locator(".mini svg.mini-narrow:visible")).toHaveCount(3);
      await expect(page.locator(".mini svg.mini-wide:visible")).toHaveCount(0);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.locator(".mini svg.mini-wide:visible")).toHaveCount(3);
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`axe clean in ${scheme} (desktop and phone)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        for (const width of [1440, 375]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(route, { waitUntil: "networkidle" });
          const r = await new AxeBuilder({ page })
            .include(".circuit-list")
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
        }
      });
    }

    test("reduced motion gives the final state with no animation", async ({ browser }) => {
      const ctx = await browser.newContext({ reducedMotion: "reduce" });
      const page = await ctx.newPage();
      await page.goto(route);
      const bad = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll(
          ".mini .md-block, .mini .mini-bar, .mini .mini-dot, .mini .mini-link, .mini .md-late",
        )) {
          const cs = getComputedStyle(el);
          if (cs.animationName !== "none") out.push(`animating ${el.getAttribute("class")}`);
          if (cs.opacity !== "1") out.push(`opacity ${el.getAttribute("class")}`);
          if (cs.transform !== "none") out.push(`transform ${el.getAttribute("class")}`);
        }
        if (document.querySelectorAll(".rv-wait").length) out.push("rv-wait present");
        return out;
      });
      expect(bad).toEqual([]);
      await ctx.close();
    });
  });
}

test("one-shot reveal: waits below the fold, then plays once and ends finished", async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 700 } });
  const page = await ctx.newPage();
  // navigator.webdriver disables reveal(); hide it as a real browser would
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await page.goto("/");
  const last = page.locator(".circuit-item").last();
  await expect(last).toHaveClass(/rv-wait/);
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveClass(/rv-in/);
  await page.waitForTimeout(5600); // the flow has played and rested
  const state = await last.evaluate((el) => {
    const bar = el.querySelector(".mini-link, .mini-dot, .mini-node");
    if (!bar) return "none";
    const cs = getComputedStyle(bar);
    return `${cs.opacity}|${cs.transform}`;
  });
  expect(state).toMatch(/^1\|(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await ctx.close();
});

// Stage lighting and travelling signals (the flow reads upstream to downstream, once, then rests).
test.describe("mini diagrams: signal flow", () => {
  test("every connector has a pulse that sits inside the viewBox and is invisible at rest", async ({
    page,
  }) => {
    await page.goto("/");
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      for (const svg of document.querySelectorAll<SVGSVGElement>(".mini svg.mini-svg")) {
        const links = svg.querySelectorAll(".mini-link");
        const pulses = svg.querySelectorAll<SVGGeometryElement>(".mini-pulse");
        if (links.length === 0 || links.length !== pulses.length)
          out.push(`${links.length} links, ${pulses.length} pulses`);
        const vb = svg.viewBox.baseVal;
        for (const p of pulses) {
          const b = p.getBBox();
          if (b.x < vb.x - 1 || b.y < vb.y - 1 || b.x + b.width > vb.width + 1)
            out.push(`pulse outside viewBox: ${p.getAttribute("d")}`);
          if (getComputedStyle(p).opacity !== "0") out.push("pulse visible at rest");
        }
      }
      return out;
    });
    expect(bad).toEqual([]);
  });

  test("reduced motion: nothing is driven and the figures stay final", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "webdriver", { get: () => false }),
    );
    await page.goto("/");
    const bad = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".mini .mini-pulse, .mini .md-box, .mini .md-needle"))
        .filter((el) => {
          const cs = getComputedStyle(el);
          return cs.animationName !== "none" || cs.transform !== "none";
        })
        .map((el) => el.getAttribute("class")),
    );
    expect(bad).toEqual([]);
    // no Web Animation was ever started on a figure, however long we wait
    await page.waitForTimeout(2500);
    expect(
      await page.evaluate(
        () => document.querySelectorAll(".mini")[0]?.getAnimations({ subtree: true }).length,
      ),
    ).toBe(0);
    await ctx.close();
  });
});

/** Opens the home page with the loop allowed to run, and scrolls the first figure into view. */
async function loopPage(
  browser: import("@playwright/test").Browser,
  opts: { colorScheme?: "light" | "dark" } = {},
) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await page.goto("/");
  const first = page.locator(".circuit-item").first();
  await first.scrollIntoViewIfNeeded();
  return { ctx, page, first };
}

/** What moves in a figure right now: stage glow, signal opacity, bar and needle transforms. */
const frame = (first: import("@playwright/test").Locator) =>
  first.evaluate((el) => {
    const svg = el.querySelector(".mini-svg:not([hidden])") as SVGSVGElement;
    const shown = Array.from(el.querySelectorAll<SVGSVGElement>(".mini-svg")).find(
      (v) => getComputedStyle(v).display !== "none",
    ) as SVGSVGElement;
    const q = (sel: string, f: (e: Element) => string) =>
      Array.from((shown ?? svg).querySelectorAll(sel), f);
    return {
      lit: q(".md-block", (b) => getComputedStyle(b).getPropertyValue("--lit")),
      pulse: q(".mini-pulse", (p) => getComputedStyle(p).opacity),
      move: q(".mini-bar, .md-needle", (m) => getComputedStyle(m).transform),
    };
  });

/** The highest signal opacity and stage glow seen in a figure over `ms`, sampled every frame. */
const watch = (first: import("@playwright/test").Locator, ms: number) =>
  first.evaluate(
    (el, span) =>
      new Promise<{ pulse: number; lit: number }>((done) => {
        let pulse = 0;
        let lit = 0;
        const t0 = performance.now();
        const tick = () => {
          for (const p of el.querySelectorAll(".mini-pulse"))
            pulse = Math.max(pulse, Number(getComputedStyle(p).opacity));
          for (const b of el.querySelectorAll(".md-block"))
            lit = Math.max(lit, Number(getComputedStyle(b).getPropertyValue("--lit") || 0));
          if (performance.now() - t0 > span) done({ pulse, lit });
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    ms,
  );

// The flow starts ENTRANCE (1 s) after the figure is seen and must end well inside WCAG 2.2.2's 5 s.
const DONE = 5600;

test.describe("mini diagrams: the flow plays once and never loops", () => {
  test("stages light and signals travel along the arrows", async ({ browser }) => {
    const { ctx, first } = await loopPage(browser);
    const peak = await watch(first, 5000);
    expect(peak.pulse).toBeGreaterThan(0.5);
    expect(peak.lit).toBeGreaterThan(0.5);
    await ctx.close();
  });

  test("it ends on the finished picture within 5 s and stays there", async ({ browser }) => {
    const { ctx, page, first } = await loopPage(browser);
    await page.waitForTimeout(DONE);
    const a = await frame(first);
    // finished picture: nothing lit, no signal showing, bars and needle at full size
    expect(a.lit.every((v) => Number(v || 0) === 0)).toBe(true);
    expect(a.pulse.every((o) => Number(o) === 0)).toBe(true);
    expect(a.move.every((t) => t === "none" || t === "matrix(1, 0, 0, 1, 0, 0)")).toBe(true);
    // no second pass: still the same picture, and nothing moved, 4 s later
    const peak = await watch(first, 4000);
    expect(peak.pulse).toBe(0);
    expect(peak.lit).toBe(0);
    expect(await frame(first)).toEqual(a);
    await ctx.close();
  });

  test("pointing at or focusing a figure does not replay the flow", async ({ browser }) => {
    const { ctx, page, first } = await loopPage(browser);
    await page.waitForTimeout(DONE);
    await first.hover();
    await first.locator("a").first().focus();
    const peak = await watch(first, 3000);
    expect(peak.pulse).toBe(0);
    expect(peak.lit).toBe(0);
    await ctx.close();
  });

  test("the flow uses the Web Animations API: one animation per mark, none left running", async ({
    browser,
  }) => {
    const { ctx, page, first } = await loopPage(browser);
    // it starts after the 1 s entrance and runs for under 5 s in all
    await page.waitForTimeout(1500);
    const running = await first.evaluate(
      (el) =>
        el.getAnimations({ subtree: true }).filter((a) => !(a instanceof CSSAnimation)).length,
    );
    expect(running).toBeGreaterThan(5);
    await page.waitForTimeout(DONE);
    const left = await first.evaluate(
      (el) =>
        el.getAnimations({ subtree: true }).filter((a) => !(a instanceof CSSAnimation)).length,
    );
    expect(left).toBe(0);
    await ctx.close();
  });

  test("there is no pause button, because there is nothing to pause", async ({ browser }) => {
    const { ctx, page } = await loopPage(browser);
    await expect(page.locator("[data-loop-toggle]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /pause|play/i })).toHaveCount(0);
    await ctx.close();
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`axe passes once the flow has finished, ${scheme} mode`, async ({ browser }) => {
      const { ctx, page } = await loopPage(browser, { colorScheme: scheme });
      await page.waitForTimeout(DONE);
      const out = await new AxeBuilder({ page }).include(".circuit-list").analyze();
      expect(out.violations.map((v) => v.id)).toEqual([]);
      await ctx.close();
    });
  }
});
