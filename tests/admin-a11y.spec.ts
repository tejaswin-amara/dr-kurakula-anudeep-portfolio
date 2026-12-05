// Accessibility audit of the admin pages: the hosted sign-in form and the editor panel.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { loginHtml } from "../scripts/admin/pages.mjs";
import { createAdminServer } from "../scripts/admin/server.mjs";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// The admin login page, served with the real stylesheet.
const loginServer = createServer((req, res) => {
  if (req.url === "/_admin/app.css") {
    res.writeHead(200, { "Content-Type": "text/css" });
    return res.end(readFileSync("public/_admin/app.css"));
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(loginHtml("Wrong password."));
});
const panel = createAdminServer();

test.beforeAll(async () => {
  await new Promise<void>((ok) => loginServer.listen(0, "127.0.0.1", ok));
  await new Promise<void>((ok) => panel.server.listen(0, "127.0.0.1", ok));
});
test.afterAll(() => {
  loginServer.close();
  panel.server.close();
});

for (const scheme of ["light", "dark"] as const) {
  test(`admin sign-in form passes axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`http://127.0.0.1:${(loginServer.address() as AddressInfo).port}/admin`);
    await expect(page.getByLabel("Password")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });

  test(`admin editor panel passes axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const port = (panel.server.address() as AddressInfo).port;
    await page.goto(`http://127.0.0.1:${port}/#token=${panel.token}`);
    await expect(page.locator("#file option").first()).toBeAttached();
    const results = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}
