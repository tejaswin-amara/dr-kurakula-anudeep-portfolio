import { expect, type Page, test } from "@playwright/test";

// The work map in a real browser: what the layout tests cannot see (rendered text, focus, entrance).
const wide = (page: Page) => page.locator(".workmap .wm-wide");

/** Opacity of every node and wire, by id, read from the computed style. */
const opacities = (page: Page, sel: string): Promise<Record<string, number>> =>
  page.$$eval(`${sel} a.wm-node`, (els) =>
    Object.fromEntries(
      els.map((e) => [
        e.getAttribute("data-id") ?? "",
        Number.parseFloat(getComputedStyle(e).opacity),
      ]),
    ),
  );
const neighboursOf = (page: Page, sel: string, id: string) =>
  page.$$eval(
    `${sel} .wm-edge`,
    (els, id) =>
      els.flatMap((e) => {
        const { a, b } = (e as unknown as SVGElement).dataset;
        return a === id ? [b] : b === id ? [a] : [];
      }),
    id,
  );

async function expectFocusLook(page: Page, sel: string, id: string) {
  const near = new Set(await neighboursOf(page, sel, id));
  expect(near.size).toBeGreaterThanOrEqual(1);
  // the transition is 180 ms; wait for it to settle
  await expect
    .poll(async () => {
      const o = await opacities(page, sel);
      return Object.entries(o).every(([k, v]) =>
        k === id || near.has(k) ? v === 1 : Math.abs(v - 0.18) < 0.02,
      );
    })
    .toBe(true);
  const wires = await page.$$eval(`${sel} .wm-edge`, (els) =>
    els.map((e) => {
      const { a, b } = (e as unknown as SVGElement).dataset;
      return {
        lit: a === undefined ? false : [a, b],
        o: Number.parseFloat(getComputedStyle(e).opacity),
      };
    }),
  );
  for (const w of wires) {
    const mine = Array.isArray(w.lit) && w.lit.includes(id);
    if (mine) expect(w.o).toBe(1);
    else expect(w.o).toBeCloseTo(0.18, 1);
  }
}

test("hover keeps the node, its neighbours and their wires; the rest recedes to 0.18", async ({
  page,
}) => {
  await page.goto("/");
  await wide(page).locator('.wm-node[data-id="thread:iot"] .wm-dot').hover();
  await expectFocusLook(page, ".wm-wide", "thread:iot");
  await page.mouse.move(2, 2);
  await expect(wide(page)).not.toHaveAttribute("data-focus", /.+/);
  await expect
    .poll(async () => Object.values(await opacities(page, ".wm-wide")).every((v) => v === 1))
    .toBe(true);
});

test("keyboard focus lights the same neighbourhood, and the arrow keys move it", async ({
  page,
}) => {
  await page.goto("/");
  await wide(page).locator('.wm-node[data-id="thread:hess"]').focus();
  await expectFocusLook(page, ".wm-wide", "thread:hess");
  // the first arrow that has a node in its direction
  let id = "thread:hess";
  for (const key of ["ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"]) {
    await page.keyboard.press(key);
    id = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.id ?? "");
    if (id !== "thread:hess") break;
  }
  expect(id).not.toBe("thread:hess");
  await expectFocusLook(page, ".wm-wide", id);
  await page.keyboard.press("Escape");
  await expect(wide(page)).not.toHaveAttribute("data-focus", /.+/);
});

test("touch: one tap traces a node's neighbourhood, a tap on the empty map clears it", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  await page.goto("/");
  const narrow = page.locator(".workmap .wm-narrow");
  await narrow.locator('.wm-node[data-id="method:ml"] .wm-hit').tap();
  await expect(narrow).toHaveAttribute("data-focus", "method:ml");
  await expectFocusLook(page, ".wm-narrow", "method:ml");
  const box = await narrow.boundingBox();
  await page.touchscreen.tap((box?.x ?? 0) + 4, (box?.y ?? 0) + (box?.height ?? 0) - 4);
  await expect(narrow).not.toHaveAttribute("data-focus", /.+/);
  await ctx.close();
});

test("the entrance settles in about a second, once, and ends in the static map", async ({
  browser,
}) => {
  const fingerprint = (page: Page) =>
    page.$$eval(
      ".workmap .wm-wide :is(.wm-node, .wm-edge, .wm-dot, .wm-halo, .wm-core, .wm-label)",
      (els) =>
        els
          .map((e) => {
            const cs = getComputedStyle(e);
            return [cs.opacity, cs.transform, cs.strokeDasharray, cs.strokeDashoffset].join("|");
          })
          .join(";"),
    );
  // the reference: reduced motion draws the static map and plays nothing
  const still = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const ref = await still.newPage();
  await ref.goto("/");
  const staticMap = await fingerprint(ref);
  await still.close();

  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "no-preference",
  });
  const page = await ctx.newPage();
  // automation switches the entrance off; undo that so it really plays
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await page.goto("/");
  const started = await page.evaluate(() => {
    const anims = document.querySelector(".workmap")?.getAnimations({ subtree: true }) ?? [];
    const timing = anims.map((a) => a.effect?.getComputedTiming());
    return {
      count: anims.length,
      longest: Math.max(...timing.map((t) => Number(t?.endTime ?? 0))),
      looping: timing.some((t) => t?.iterations === Number.POSITIVE_INFINITY),
    };
  });
  expect(started.count).toBeGreaterThan(20);
  expect(started.looping).toBe(false);
  expect(started.longest).toBeLessThanOrEqual(1300);
  await expect(page.locator("figure.workmap")).toHaveAttribute("data-wm-run", "");
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.querySelector(".workmap")?.getAnimations({ subtree: true }).length,
        ),
      { timeout: 3000 },
    )
    .toBe(0);
  expect(await fingerprint(page)).toBe(staticMap);
  // once: nothing starts again
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(
      () => document.querySelector(".workmap")?.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0);
  await ctx.close();
});

test("nothing is hidden without script, and a pointer or the keyboard finishes the entrance at once", async ({
  browser,
}) => {
  const noJs = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    javaScriptEnabled: false,
  });
  const bare = await noJs.newPage();
  await bare.goto("/");
  await expect(bare.locator(".workmap .wm-wide")).toBeVisible();
  expect(await bare.$eval(".workmap .wm-wide", (e) => getComputedStyle(e).opacity)).toBe("1");
  expect(await bare.$$eval(".workmap .wm-wide .wm-label", (l) => l.length)).toBeGreaterThanOrEqual(
    20,
  );
  await noJs.close();

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "webdriver", { get: () => false }),
  );
  await page.goto("/");
  await page.locator(".workmap .wm-wide").hover();
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document
              .querySelector(".workmap")
              ?.getAnimations({ subtree: true })
              .filter((a) => (a as CSSAnimation).animationName === undefined).length,
        ),
      { timeout: 600 },
    )
    .toBe(0);
  await ctx.close();
});

for (const width of [375, 1440]) {
  test(`rendered labels at ${width}px are legible, apart, and not cut by wires`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const m = await page.evaluate(() => {
      const svg = [...document.querySelectorAll<SVGSVGElement>("svg.wm-svg")].find(
        (s) => s.getBoundingClientRect().width > 0,
      ) as SVGSVGElement;
      const ctm = svg.getScreenCTM() as DOMMatrix;
      const scale = ctm.a;
      const pt = (x: number, y: number) => ({ x: ctm.a * x + ctm.e, y: ctm.d * y + ctm.f });
      const labels = [...svg.querySelectorAll<SVGTextElement>(".wm-label")].map((t) => {
        const r = t.getBoundingClientRect();
        // the text's em box is taller than its ink: capitals start about a fifth of the box down
        return {
          x0: r.left,
          y0: r.top + r.height * 0.22,
          x1: r.right,
          y1: r.bottom - r.height * 0.05,
          size: Number.parseFloat(getComputedStyle(t).fontSize) * scale,
        };
      });
      let overlaps = 0;
      for (let i = 0; i < labels.length; i++)
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i];
          const b = labels[j];
          if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) overlaps++;
        }
      // wires: sampled along the real paths, then tested against the rendered text boxes
      let through = 0;
      for (const u of svg.querySelectorAll<SVGUseElement>(".wm-edge")) {
        const path = svg.querySelector<SVGPathElement>(u.getAttribute("href") as string);
        if (!path) continue;
        const len = path.getTotalLength();
        const pts = Array.from({ length: 80 }, (_, k) => {
          const p = path.getPointAtLength((len * k) / 79);
          return pt(p.x, p.y);
        });
        for (const l of labels)
          if (pts.some((p) => p.x > l.x0 && p.x < l.x1 && p.y > l.y0 && p.y < l.y1)) through++;
      }
      return { sizes: labels.map((l) => l.size), overlaps, through, count: labels.length };
    });
    expect(m.count).toBeGreaterThanOrEqual(7);
    expect(Math.min(...m.sizes)).toBeGreaterThanOrEqual(width >= 1024 ? 13 : 12);
    expect(m.overlaps).toBe(0);
    expect(m.through).toBeLessThanOrEqual(1);
  });
}
