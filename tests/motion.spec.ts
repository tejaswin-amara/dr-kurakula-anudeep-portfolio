import { expect, type Page, test } from "@playwright/test";

// Motion robustness: every reveal is triggered once and ends in the finished state, whatever the
// route to it (scrolling, no JavaScript, reduced motion). Layout must not shift.

const PAGES = [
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
];

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

/** Automated browsers skip reveals on purpose (static captures); these tests want the real behaviour. */
async function realBrowser(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
  });
}

async function scrollThrough(page: Page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = await page.evaluate(() => innerHeight);
  for (let y = 0; y <= height; y += Math.round(vh * 0.5)) {
    await page.evaluate((top) => scrollTo(0, top), y);
    await page.waitForTimeout(70);
  }
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1300);
}

/** The finished state of the research circuit: nothing hidden, drawn or scaled away. */
async function circuitIsFinished(page: Page) {
  // the figures rest on their finished picture once the flow has played
  await page.waitForTimeout(5800);
  const bad = await page.evaluate(() => {
    const problems: string[] = [];
    const items = document.querySelectorAll(".circuit-item");
    if (!items.length) problems.push("no circuit items");
    for (const el of document.querySelectorAll(".circuit-item .symbol :is(.wire, .plate, .body)")) {
      const cs = getComputedStyle(el);
      if (cs.strokeDashoffset !== "0px" && cs.strokeDashoffset !== "none")
        problems.push(`symbol dashoffset ${cs.strokeDashoffset}`);
      if (cs.opacity !== "1") problems.push(`symbol opacity ${cs.opacity}`);
    }
    for (const el of document.querySelectorAll(".circuit-item .symbol .pip")) {
      if (getComputedStyle(el).opacity !== "1") problems.push("pip hidden");
    }
    for (const el of document.querySelectorAll(".mini-bar, .mini-dot, .mini-node, .mini-hub")) {
      if (!el.getClientRects().length) continue; // the figures are hidden on narrow screens
      const t = getComputedStyle(el).transform;
      if (t !== "none" && t !== "matrix(1, 0, 0, 1, 0, 0)")
        problems.push(`${el.getAttribute("class")} transform ${t}`);
    }
    for (const el of document.querySelectorAll(".mini-rule, .mini-link")) {
      if (!el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.strokeDashoffset !== "0px" && cs.strokeDashoffset !== "none")
        problems.push(`mini line dashoffset ${cs.strokeDashoffset}`);
    }
    if (document.querySelectorAll(".mini-bar, .mini-dot, .mini-node").length === 0)
      problems.push("no mini marks");
    if (document.querySelectorAll(".rv-wait").length) problems.push(".rv-wait present");
    return problems;
  });
  expect(bad).toEqual([]);
  // Three symbols on the index, all with drawn strokes.
  expect(await page.locator(".circuit-item > .symbol").count()).toBeGreaterThanOrEqual(3);
}

for (const size of SIZES) {
  test.describe(`scroll reveals at ${size.width}`, () => {
    test.use({ viewport: size });
    for (const path of PAGES) {
      test(`${path} ends fully revealed`, async ({ page }) => {
        await realBrowser(page);
        await page.goto(path);
        await page.waitForLoadState("load");
        const waited = await page.evaluate(() => document.querySelectorAll(".rv-wait").length);
        await scrollThrough(page);
        const left = await page.evaluate(() =>
          Array.from(document.querySelectorAll(".rv-wait")).map(
            (el) => `${el.tagName}.${el.className}`,
          ),
        );
        expect(left, `${waited} elements waited, these never revealed`).toEqual([]);
        // every revealed element also carries rv-in, never both
        expect(await page.locator(".rv-wait.rv-in").count()).toBe(0);
        if (path === "/research/") await circuitIsFinished(page);
      });
    }

    test("a figure taller than the viewport still reveals", async ({ page }) => {
      await realBrowser(page);
      await page.goto("/research/component-digital-twin");
      const figures = page.locator(".figure");
      const n = await figures.count();
      expect(n).toBeGreaterThan(0);
      await scrollThrough(page);
      expect(await page.locator(".figure.rv-wait").count()).toBe(0);
      for (let i = 0; i < n; i++) {
        await expect(figures.nth(i)).not.toHaveClass(/rv-wait/);
      }
    });
  });
}

test.describe("default is the finished state", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test.describe("JavaScript disabled", () => {
    test.use({ javaScriptEnabled: false });
    test("research index shows all symbols and mini charts", async ({ page }) => {
      await page.goto("/research/");
      await circuitIsFinished(page);
      expect(await page.locator(".circuit-item .mini").count()).toBe(3);
    });
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });
    test("research index shows all symbols and mini charts", async ({ page }) => {
      await realBrowser(page);
      await page.goto("/research/");
      await page.waitForTimeout(300);
      await circuitIsFinished(page);
      expect(await page.locator(".circuit-item .mini").count()).toBe(3);
      await scrollThrough(page);
      await circuitIsFinished(page);
    });
    for (const path of PAGES) {
      test(`${path} hides nothing`, async ({ page }) => {
        await realBrowser(page);
        await page.goto(path);
        expect(await page.locator(".rv-wait").count()).toBe(0);
      });
    }
  });

  test("automated captures skip the waiting state", async ({ page }) => {
    await page.goto("/research/");
    expect(await page.locator(".rv-wait").count()).toBe(0);
  });
});

test.describe("trace", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  for (const path of ["/research/", "/about", "/teaching"]) {
    test(`${path} trace head is complete at the end of the page`, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(400);
      const progress = await page.evaluate(
        () =>
          document
            .getAnimations()
            .find((a) => (a as CSSAnimation).animationName === "trace-head")
            ?.effect?.getComputedTiming().progress,
      );
      expect(progress).toBe(1);
    });
  }
});

test.describe("layout shift", () => {
  for (const [width, height, path] of [
    [1440, 900, "/"],
    [1440, 900, "/research/hess-protection"],
    [1440, 900, "/about"],
    [1280, 720, "/"],
    // phones: the count-up and the figures must not move anything (hess-protection once shifted 0.0075)
    [390, 844, "/"],
    [390, 844, "/research"],
    [390, 844, "/research/hess-protection"],
    [390, 844, "/about"],
    [390, 844, "/publications"],
  ] as const) {
    test(`${path} shifts less than 0.01 at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await realBrowser(page);
      await page.addInitScript(() => {
        const w = window as unknown as { __cls: number };
        w.__cls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as {
            value: number;
            hadRecentInput: boolean;
          }[]) {
            if (!e.hadRecentInput) w.__cls += e.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(path);
      await page.waitForLoadState("load");
      await page.waitForTimeout(800);
      await scrollThrough(page);
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      expect(cls).toBeLessThan(0.01);
    });
  }
});

// A jump (End key, anchor, scrollbar drag, restored position) can carry an element from below the
// trigger line to above the viewport between two observer callbacks. IntersectionObserver reports only
// changes, so such an element used to keep `rv-wait` (hidden state) with nothing left to reveal it.
// The scroll sweep in inview.ts now reveals everything the viewport has passed.
test.describe("jump scrolls leave nothing hidden behind them", () => {
  const passedWaiting = (page: Page) =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll(".rv-wait"))
        .filter((el) => el.getBoundingClientRect().top < 0)
        .map((el) => `${el.tagName}.${el.className}`),
    );

  for (const size of SIZES) {
    test.describe(`at ${size.width}`, () => {
      test.use({ viewport: size });
      for (const path of PAGES) {
        test(`${path}: jump to the end, then in two leaps`, async ({ page }) => {
          await realBrowser(page);
          await page.goto(path);
          await page.waitForLoadState("load");
          await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
          await page.waitForTimeout(500);
          expect(await passedWaiting(page), "after one jump to the end").toEqual([]);
          await page.evaluate(() => scrollTo(0, 0));
          await page.waitForTimeout(100);
          await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.55));
          await page.waitForTimeout(30);
          await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
          await page.waitForTimeout(500);
          expect(await passedWaiting(page), "after two quick leaps").toEqual([]);
        });
      }
      test("the End key, which the browser handles as one jump", async ({ page }) => {
        await realBrowser(page);
        await page.goto("/research/hess-protection");
        await page.waitForLoadState("load");
        expect(await page.locator(".rv-wait").count()).toBeGreaterThan(0);
        await page.keyboard.press("End");
        await page.waitForTimeout(900);
        expect(await passedWaiting(page)).toEqual([]);
        // and the way back through the page still reveals everything
        await scrollThrough(page);
        expect(await page.locator(".rv-wait").count()).toBe(0);
      });
    });
  }

  test("an in-page anchor reveals what it skips", async ({ page }) => {
    await realBrowser(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/research/component-digital-twin");
    const target = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.rail a[href^="#"]'));
      return links.at(-1)?.getAttribute("href") ?? null;
    });
    test.skip(!target, "no chapter rail");
    await page.evaluate((hash) => {
      location.hash = hash as string;
    }, target);
    await page.waitForTimeout(700);
    expect(await passedWaiting(page)).toEqual([]);
  });
});

// The default is the finished state: reduced motion, no JavaScript and print never leave a number
// mid-count, a bar unscaled, or an element waiting.
test.describe("final state without motion", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const statsFinished = (page: Page) =>
    page.evaluate(() => {
      const bad: string[] = [];
      const stats = document.querySelectorAll(".stat");
      if (!stats.length) bad.push("no stat tiles");
      for (const s of stats) {
        const v = s.querySelector(".stat-value");
        const fin = v?.querySelector(".sv-final");
        const live = v?.querySelector(".sv-live");
        if (!fin?.textContent?.trim()) bad.push("a stat value has no text");
        if (live?.textContent) bad.push(`live copy not empty: ${live.textContent}`);
        if (v?.classList.contains("is-counting")) bad.push("still counting");
        if (fin && getComputedStyle(fin).opacity !== "1") bad.push("final value hidden");
        if (s.classList.contains("is-armed")) bad.push("probe still armed");
        const bar = getComputedStyle(s, "::before").transform;
        if (bar !== "none" && bar !== "matrix(1, 0, 0, 1, 0, 0)") bad.push(`accent bar ${bar}`);
      }
      return bad;
    });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });
    for (const path of ["/", "/research/hess-protection"]) {
      test(`${path}: values, bars and figures are final, and nothing runs`, async ({ page }) => {
        await realBrowser(page);
        await page.goto(path);
        await scrollThrough(page);
        expect(await statsFinished(page)).toEqual([]);
        expect(await page.locator(".rv-wait, .rv-in").count()).toBe(0);
        expect(
          await page.evaluate(
            () => document.getAnimations().filter((a) => a.playState === "running").length,
          ),
        ).toBe(0);
      });
    }
  });

  test.describe("JavaScript disabled", () => {
    test.use({ javaScriptEnabled: false });
    for (const path of ["/", "/research/hess-protection", "/about", "/publications"]) {
      test(`${path}: nothing is hidden or mid-way`, async ({ page }) => {
        await page.goto(path);
        expect(await page.locator(".rv-wait").count()).toBe(0);
        if (path === "/" || path === "/research/hess-protection")
          expect(await statsFinished(page)).toEqual([]);
        // every figure is in the page, drawn
        const figures = page.locator(".figure, .pfig");
        const n = await figures.count();
        for (let i = 0; i < n; i++) expect(await figures.nth(i).isVisible()).toBe(true);
      });
    }
  });

  test("print: whatever is still waiting is revealed, and the flows finish, before the dialog", async ({
    page,
  }) => {
    await realBrowser(page);
    await page.goto("/research/hess-protection");
    await page.waitForLoadState("load");
    expect(await page.locator(".rv-wait").count()).toBeGreaterThan(0);
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    expect(await page.locator(".rv-wait").count()).toBe(0);
    expect(await page.locator(".figure.rv-in").count()).toBeGreaterThan(0);
    await page.goto("/");
    await page.waitForLoadState("load");
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    expect(await page.locator(".rv-wait").count()).toBe(0);
    await page.emulateMedia({ media: "print" });
    // the finished picture: no figure mark is scaled away, dimmed or animating
    const bad = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".mini-bar, .mini-dot, .mini-node, .md-block"))
        .filter((el) => {
          const cs = getComputedStyle(el);
          return (
            (cs.transform !== "none" && cs.transform !== "matrix(1, 0, 0, 1, 0, 0)") ||
            cs.opacity !== "1" ||
            el.getAnimations().length > 0
          );
        })
        .map((el) => el.getAttribute("class")),
    );
    expect(bad).toEqual([]);
  });
});

// The count-up writes into a copy that sits over the real value, in a box the size of the final text. No
// node is added, replaced or removed, so no layout can move. (It used to swap the DOM at the start and
// at the end of the count.)
test("the count-up never changes the DOM or the size of the value", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await realBrowser(page);
  await page.goto("/");
  await page.waitForLoadState("load");
  const watch = await page.evaluate(
    () =>
      new Promise<{ mutations: number; sizes: string[]; counted: boolean; finalText: string[] }>(
        (done) => {
          const values = Array.from(document.querySelectorAll<HTMLElement>(".stat-value"));
          const finalText = values.map((v) => v.querySelector(".sv-final")?.textContent ?? "");
          let mutations = 0;
          for (const v of values) {
            new MutationObserver((records) => {
              for (const r of records) {
                // text written into the live copy is expected; nodes coming or going is not
                if (r.type === "childList" && r.target === v) mutations += 1;
                if (r.type === "characterData" && r.target.parentElement?.className !== "sv-live")
                  mutations += 1;
              }
            }).observe(v, { childList: true, characterData: true, subtree: true });
          }
          const sizes = new Set<string>();
          let counted = false;
          const t0 = performance.now();
          const tick = () => {
            values.forEach((v, i) => {
              const r = v.getBoundingClientRect();
              sizes.add(`${Math.round(r.width)}x${Math.round(r.height)}@${i}`);
              if (v.classList.contains("is-counting")) counted = true;
            });
            if (performance.now() - t0 > 4500)
              done({ mutations, sizes: [...sizes], counted, finalText });
            else requestAnimationFrame(tick);
          };
          window.scrollTo(
            0,
            document.querySelector(".stat-list")?.getBoundingClientRect().top ?? 0,
          );
          tick();
        },
      ),
  );
  expect(watch.counted, "the count-up ran").toBe(true);
  expect(watch.mutations).toBe(0);
  // one size per value, from the first frame to the last
  const perValue = new Map<string, number>();
  for (const s of watch.sizes) {
    const key = s.split("@")[1];
    perValue.set(key, (perValue.get(key) ?? 0) + 1);
  }
  for (const n of perValue.values()) expect(n).toBe(1);
  // the real values are still what a reader gets
  expect(await page.locator(".stat-value .sv-final").allTextContents()).toEqual(watch.finalText);
});

// Hover and press feedback moves only opacity and transform: no box-shadow or filter transitions, and no
// box-shadow or filter appears on hover.
test("buttons and nav links animate only opacity and transform", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    const check = (el: Element, pseudo: string | null, label: string) => {
      const cs = getComputedStyle(el, pseudo);
      const props = cs.transitionProperty.split(",").map((p) => p.trim());
      const times = cs.transitionDuration.split(",").map((t) => Number.parseFloat(t));
      props.forEach((prop, i) => {
        // `all` with a duration of 0 is the browser default: nothing transitions
        const seconds = times[i % times.length];
        if (seconds > 0 && !["opacity", "transform"].includes(prop))
          out.push(`${label}${pseudo ?? ""} transitions ${prop} for ${seconds}s`);
      });
    };
    for (const el of document.querySelectorAll(".btn, .site-nav a, .header-cv")) {
      const label = `${el.tagName}.${el.className}`;
      check(el, null, label);
      check(el, "::before", label);
      check(el, "::after", label);
    }
    return out;
  });
  expect(bad).toEqual([]);

  const primary = page.locator(".hero .btn-primary");
  await primary.hover();
  await page.waitForTimeout(400);
  const hovered = await primary.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      shadow: cs.boxShadow,
      filter: cs.filter,
      ring: getComputedStyle(el, "::after").opacity,
    };
  });
  expect(hovered.shadow).toBe("none");
  expect(hovered.filter).toBe("none");
  expect(hovered.ring).toBe("1");
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400);
  expect(await primary.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("0");
});

// The efficiency chart on /research/hess-protection is the static SVG with a CSS read-out (it was a live
// React and bklit chart of about 450 KB).
test.describe("efficiency chart read-out", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("no chart library, the static bars, and a hover read-out in CSS", async ({ page }) => {
    const scripts: string[] = [];
    page.on("response", (r) => {
      if (r.url().endsWith(".js")) scripts.push(r.url());
    });
    await realBrowser(page);
    await page.goto("/research/hess-protection", { waitUntil: "networkidle" });
    await scrollThrough(page);
    expect(scripts.filter((u) => /EfficiencyBars|react|client\./.test(u))).toEqual([]);
    expect(await page.locator("[data-live], [data-live-chart], .bk-chart").count()).toBe(0);
    const chart = page.locator(".figure svg.readout").first();
    await expect(chart).toBeVisible();
    const bars = chart.locator(".grow-x rect");
    expect(await bars.count()).toBe(4);
    // every value is printed at its bar, without any hover
    const labels = await chart.locator(".lbl text").allTextContents();
    expect(labels.length).toBe(4);
    expect(labels.join(" ")).toContain("97.34%");
    await bars.nth(1).hover();
    await page.waitForTimeout(400);
    expect(await bars.evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity))).toEqual([
      "0.4",
      "1",
      "0.4",
      "0.4",
    ]);
    const weights = await chart
      .locator(".lbl text")
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).fontWeight));
    expect(weights[1]).toBe("700");
    expect(weights[0]).not.toBe("700");
    await page.mouse.move(5, 5);
    await page.waitForTimeout(400);
    expect(await bars.evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity))).toEqual([
      "1",
      "1",
      "1",
      "1",
    ]);
  });
});
