// The light/dark theme toggle: one header button that flips the theme, remembers the choice, and
// shows no flash of the wrong theme. The palette itself is covered by contrast.test.ts.
import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";

const LIGHT_BG = "rgb(245, 247, 246)";
const DARK_BG = "rgb(14, 22, 23)";

const toggle = (page: Page) => page.getByRole("button", { name: "Dark mode" });
const htmlBg = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
const dataTheme = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset.theme ?? null);
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("theme"));
// The theme-color meta tag a browser would use right now.
const themeColor = (page: Page) =>
  page.evaluate(() => {
    const active = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find(
      (m) => matchMedia(m.media || "all").matches,
    );
    return active?.content ?? null;
  });

test.describe("default and one press", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`follows the system when nothing is stored (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      expect(await dataTheme(page)).toBeNull();
      expect(await htmlBg(page)).toBe(scheme === "dark" ? DARK_BG : LIGHT_BG);
      await expect(toggle(page)).toHaveAttribute("aria-pressed", String(scheme === "dark"));
      expect(await themeColor(page)).toBe(scheme === "dark" ? "#0e1617" : "#f5f7f6");
      expect(await stored(page)).toBeNull();
    });

    test(`one press flips relative to the effective theme (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      const next = scheme === "dark" ? "light" : "dark";
      await toggle(page).click();
      expect(await dataTheme(page)).toBe(next);
      expect(await stored(page)).toBe(next);
      expect(await htmlBg(page)).toBe(next === "dark" ? DARK_BG : LIGHT_BG);
      await expect(toggle(page)).toHaveAttribute("aria-pressed", String(next === "dark"));
      expect(await themeColor(page)).toBe(next === "dark" ? "#0e1617" : "#f5f7f6");
      // a second press goes back
      await toggle(page).click();
      expect(await dataTheme(page)).toBe(scheme);
      await expect(toggle(page)).toHaveAttribute("aria-pressed", String(scheme === "dark"));
    });
  }

  test("an explicit choice beats a later change of the system setting", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await toggle(page).click();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.emulateMedia({ colorScheme: "light" });
    expect(await htmlBg(page)).toBe(DARK_BG);
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  });

  test("without a choice the button state follows a change of the system setting", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("persistence", () => {
  test("the choice survives a reload and navigation to other pages", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await toggle(page).click();
    await page.reload();
    expect(await dataTheme(page)).toBe("dark");
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
    await page.goto("/research");
    expect(await dataTheme(page)).toBe("dark");
    expect(await htmlBg(page)).toBe(DARK_BG);
    await page.getByRole("link", { name: "Publications", exact: true }).first().click();
    await page.waitForURL("**/publications");
    expect(await dataTheme(page)).toBe("dark");
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
    // and back to light, remembered the same way
    await toggle(page).click();
    await page.goto("/about");
    expect(await dataTheme(page)).toBe("light");
    expect(await htmlBg(page)).toBe(LIGHT_BG);
  });

  test("an invalid stored value is ignored", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript(() => localStorage.setItem("theme", "sepia"));
    await page.goto("/");
    expect(await dataTheme(page)).toBeNull();
    expect(await htmlBg(page)).toBe(DARK_BG);
  });

  test("with storage blocked the button still works on the open page", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const fail = () => {
        throw new DOMException("blocked", "SecurityError");
      };
      for (const m of ["getItem", "setItem", "removeItem"] as const)
        Object.defineProperty(Storage.prototype, m, { value: fail });
    });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(toggle(page)).toBeVisible();
    await toggle(page).click();
    expect(await dataTheme(page)).toBe("dark");
    expect(await htmlBg(page)).toBe(DARK_BG);
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
    await toggle(page).click();
    expect(await dataTheme(page)).toBe("light");
    expect(errors).toEqual([]);
  });
});

test.describe("no flash of the wrong theme", () => {
  test("the stored theme is on <html> and painted before DOMContentLoaded and the first frame", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => {
      localStorage.setItem("theme", "dark");
      const w = window as unknown as { __seen: Record<string, string | null> };
      w.__seen = {};
      const note = (k: string) => {
        w.__seen[k] =
          `${document.documentElement.dataset.theme ?? "none"}|${getComputedStyle(document.documentElement).backgroundColor}`;
      };
      document.addEventListener("DOMContentLoaded", () => note("dcl"));
      requestAnimationFrame(() => note("raf"));
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const seen = await page.evaluate(() => (window as unknown as { __seen: object }).__seen);
    expect(seen).toEqual({ dcl: `dark|${DARK_BG}`, raf: `dark|${DARK_BG}` });
  });

  test("the inline script alone applies the theme: it works with every bundled script blocked", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.route("**/_astro/*.js", (r) => r.abort());
    await page.goto("/");
    expect(await dataTheme(page)).toBe("dark");
    expect(await htmlBg(page)).toBe(DARK_BG);
    // the icon is CSS-driven, so it is right as well: the moon shows, the sun is hidden
    await expect(page.locator(".theme-moon")).toBeVisible();
    await expect(page.locator(".theme-sun")).toBeHidden();
  });

  test("a light choice on a dark system paints light from the start", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript(() => localStorage.setItem("theme", "light"));
    await page.route("**/_astro/*.js", (r) => r.abort());
    await page.goto("/");
    expect(await htmlBg(page)).toBe(LIGHT_BG);
    expect(await themeColor(page)).toBe("#f5f7f6");
  });

  test("with no JavaScript the site follows the system and the button is not offered", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: "dark" });
    const page = await context.newPage();
    await page.goto("/");
    expect(await htmlBg(page)).toBe(DARK_BG);
    await expect(page.locator(".theme-toggle")).toBeHidden();
    await context.close();
  });
});

test.describe("the button", () => {
  test("is a real button with a stable name, a 44 px target and a visible focus ring", async ({
    page,
  }) => {
    await page.goto("/");
    const button = toggle(page);
    await expect(page.locator("button[data-theme-toggle]")).toHaveCount(1);
    await expect(button).toHaveAttribute("type", "button");
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await toggle(page).click();
    // the accessible name does not change with state, and nothing is announced (no live region)
    await expect(page.getByRole("button", { name: "Dark mode" })).toHaveCount(1);
    await expect(page.locator("[aria-live], [role=status], [role=alert]")).toHaveCount(0);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(button).toBeFocused();
    const ring = await button.evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: Number.parseFloat(s.outlineWidth) };
    });
    expect(ring.style).toBe("solid");
    expect(ring.width).toBeGreaterThanOrEqual(2);
  });

  test("works from the keyboard: Enter and Space", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await toggle(page).focus();
    await page.keyboard.press("Enter");
    expect(await dataTheme(page)).toBe("dark");
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Space");
    expect(await dataTheme(page)).toBe("light");
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
    expect(await stored(page)).toBe("light");
  });

  test("the icon changes with the theme: sun in light, moon in dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(page.locator(".theme-sun")).toBeVisible();
    await expect(page.locator(".theme-moon")).toBeHidden();
    await toggle(page).click();
    await expect(page.locator(".theme-moon")).toBeVisible();
    await expect(page.locator(".theme-sun")).toBeHidden();
  });

  test("sits on the first header row without overflowing at 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/");
    const [t, cv, brand] = await Promise.all(
      [".theme-toggle", ".header-cv", ".brand"].map((s) =>
        page.locator(s).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, left: r.left, right: r.right };
        }),
      ),
    );
    expect(t.top).toBe(brand.top);
    expect(cv.top).toBe(brand.top);
    expect(t.right).toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test("has no horizontal overflow in the header from 320 to 1440 px", async ({ page }) => {
    await page.goto("/");
    for (const w of [320, 360, 390, 600, 767, 768, 800, 960, 1024, 1440]) {
      await page.setViewportSize({ width: w, height: 800 });
      const o = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        toggleRight: document.querySelector(".theme-toggle")?.getBoundingClientRect().right ?? 0,
        navTop: document.querySelector(".site-nav")?.getBoundingClientRect().top ?? 0,
        toggleTop: document.querySelector(".theme-toggle")?.getBoundingClientRect().top ?? 0,
      }));
      expect(o.sw, `scrollWidth at ${w}`).toBeLessThanOrEqual(w);
      expect(o.toggleRight, `toggle right edge at ${w}`).toBeLessThanOrEqual(w);
      // wide: one header row (nav and toggle level); phones: the toggle is on the first row, above the nav
      if (w >= 768) expect(Math.abs(o.toggleTop - o.navTop), `one row at ${w}`).toBeLessThan(8);
    }
  });
});

test.describe("CSP", () => {
  test("the inline theme script is allowed by the page's hash, with no violations", async ({
    page,
  }) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (/content security policy|refused to/i.test(m.text())) problems.push(m.text());
    });
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) =>
        console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`),
      );
      localStorage.setItem("theme", "dark");
    });
    await page.goto("/");
    expect(await dataTheme(page)).toBe("dark");
    const { csp, script } = await page.evaluate(() => ({
      csp:
        document.querySelector<HTMLMetaElement>('meta[http-equiv="content-security-policy"]')
          ?.content ?? "",
      script: document.querySelector("head script:not([src]):not([type])")?.textContent ?? "",
    }));
    const hash = `'sha256-${createHash("sha256").update(script).digest("base64")}'`;
    expect(script).toContain("theme");
    expect(csp).toContain(hash);
    expect(csp).not.toContain("unsafe-inline");
    expect(problems).toEqual([]);
  });
});

test.describe("the whole page follows the toggle, not just the system", () => {
  // The same page, painted two ways, must look identical: dark by system setting, and dark by a press
  // on a light system. That covers the work graph, diagrams and charts, which read the palette.
  const shoot = async (
    browser: Browser,
    route: string,
    system: "light" | "dark",
    press: boolean,
  ) => {
    const context = await browser.newContext({
      colorScheme: system,
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(route, { waitUntil: "networkidle" });
    if (press) {
      await toggle(page).click();
      // leave no hover or focus state on the button, which the other capture does not have
      await page.mouse.move(2, 600);
      await toggle(page).evaluate((el) => (el as HTMLElement).blur());
    }
    const png = await page.screenshot({ animations: "disabled", fullPage: true });
    await context.close();
    return png;
  };
  for (const route of ["/", "/research", "/research/hess-protection", "/publications"]) {
    test(`${route}: pressed dark on a light system equals a dark system`, async ({ browser }) => {
      const bySystem = await shoot(browser, route, "dark", false);
      const byPress = await shoot(browser, route, "light", true);
      expect(byPress.equals(bySystem)).toBe(true);
    });

    test(`${route}: pressed light on a dark system equals a light system`, async ({ browser }) => {
      const byPress = await shoot(browser, route, "dark", true);
      const bySystem = await shoot(browser, route, "light", false);
      expect(byPress.equals(bySystem)).toBe(true);
    });
  }

  test("print is always light, whatever the theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/cv");
    await toggle(page).click();
    await page.emulateMedia({ colorScheme: "dark", media: "print" });
    const v = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return {
        paper: s.getPropertyValue("--paper").trim(),
        surface: s.getPropertyValue("--surface").trim(),
        rule: s.getPropertyValue("--rule").trim(),
        scheme: s.colorScheme,
      };
    });
    expect(v).toEqual({ paper: "#fff", surface: "#fff", rule: "#d3dcdb", scheme: "light" });
  });
});

test.describe("axe, with the theme chosen by the toggle", () => {
  for (const route of ["/", "/research", "/publications"]) {
    for (const system of ["light", "dark"] as const) {
      test(`WCAG 2.2 AA passes for ${route}, ${system} system, theme flipped by a press`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: system });
        await page.goto(route, { waitUntil: "networkidle" });
        await toggle(page).click();
        expect(await htmlBg(page)).toBe(system === "light" ? DARK_BG : LIGHT_BG);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
      });
    }
  }
});
