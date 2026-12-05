// The built site shows the true paper counts and never names a hidden (listed: false) paper.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

type Paper = { id: string; title: string; status: string; listed?: boolean };
const publications: Paper[] = JSON.parse(
  readFileSync(join(process.cwd(), "src/data/publications.json"), "utf8"),
);

const published = publications.filter((p) => p.status === "published" && p.listed !== false);
const accepted = publications.filter((p) => p.status === "accepted");
const underReview = publications.filter((p) => p.status === "under-review");
const hidden = publications.filter((p) => p.listed === false);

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
  "/llms.txt",
  "/sitemap.xml",
];

test("home stat counts published papers only, with accepted and under review in the detail", async ({
  page,
}) => {
  await page.goto("/");
  const tile = page.locator(".stat", { has: page.getByText("Published papers", { exact: true }) });
  await expect(tile).toBeVisible();
  await expect(tile).toContainText(String(published.length));
  await expect(tile).toContainText(`${accepted.length} more accepted`);
  await expect(tile).toContainText(`${underReview.length} under review`);
  expect(published.length).toBe(8);
});

test("home credential line names the JRF post and DRDO-CARS, not a Research Associate", async ({
  page,
}) => {
  await page.goto("/");
  const line = page.locator(".hero-former");
  await expect(line).toContainText("Junior Research Fellow");
  await expect(line).toContainText("DRDO‑CARS");
  await expect(line).not.toContainText(/Research Associate|DRDO CAS/);
});

test.describe("hidden papers never leak", () => {
  for (const path of routes) {
    test(`${path} does not name a hidden paper`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.ok(), path).toBe(true);
      const body = await res.text();
      for (const p of hidden) {
        expect(body, `${p.id} title`).not.toContain(p.title);
        expect(body, `${p.id} id`).not.toContain(p.id);
      }
    });
  }
});
