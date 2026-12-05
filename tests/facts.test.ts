// Derived home-page facts (src/lib/facts.ts) stay equal to the data, and the two errors found in the
// December 2026 review (a "Research Associate" post that never existed, and a paper count that included
// hidden and unpublished papers) cannot come back.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import publications from "../src/data/publications.json";
import { credentialLine, paperCounts } from "../src/lib/facts";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("paper counts", () => {
  it("counts only listed, published papers as published", () => {
    const expected = publications.filter(
      (p) => p.status === "published" && p.listed !== false,
    ).length;
    expect(paperCounts.published).toBe(expected);
    expect(paperCounts.published).toBeLessThan(publications.length);
  });
  it("keeps accepted and under-review papers separate", () => {
    expect(paperCounts.accepted).toBe(publications.filter((p) => p.status === "accepted").length);
    expect(paperCounts.underReview).toBe(
      publications.filter((p) => p.status === "under-review").length,
    );
  });
  it("matches the verified figures: 8 published, 4 accepted, 1 under review", () => {
    expect(paperCounts).toMatchObject({ published: 8, accepted: 4, underReview: 1 });
  });
  it("splits published papers into journals and conferences", () => {
    expect(paperCounts.journals).toBeGreaterThan(0);
    expect(paperCounts.journals).toBeLessThanOrEqual(paperCounts.published);
  });
});

describe("credential line", () => {
  it("is derived from the data and never claims a Research Associate post", () => {
    expect(credentialLine).toContain("BITS Pilani");
    expect(credentialLine).toContain("Junior Research Fellow");
    expect(credentialLine).toContain("DRDO‑CARS");
    expect(credentialLine).not.toMatch(/Research Associate|DRDO CAS/);
    expect(read("src/pages/index.astro")).not.toMatch(/Research Associate|DRDO CAS/);
  });
});

describe("home page source", () => {
  const home = read("src/pages/index.astro");
  it("takes the published-papers stat from paperCounts, not from the collection length", () => {
    expect(home).toContain("paperCounts.published");
    expect(home).not.toMatch(/getCollection\("publications"\)/);
  });
});
