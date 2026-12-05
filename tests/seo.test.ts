import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import patents from "../src/data/patents.json";
import profile from "../src/data/profile.json";
import publications from "../src/data/publications.json";
import { patentsLd, personLd, publicationsLd, thesisLd } from "../src/lib/jsonld";

const site = "https://example.com";
// biome-ignore lint/suspicious/noExplicitAny: test helper over loosely typed JSON-LD
type Item = Record<string, any>;
const items = (publicationsLd(publications as never).itemListElement as Item[]).map((i) => i.item);

describe("Person JSON-LD", () => {
  const p = personLd(profile, site) as Item;
  it("has url, image, ORCID, employer and alma maters", () => {
    expect(p.url).toBe("https://example.com/");
    expect(p.image).toBe("https://example.com/og.png");
    expect(p.identifier).toMatchObject({ propertyID: "ORCID", value: profile.orcid });
    expect(p.sameAs).toContain(profile.orcidUrl);
    expect(p.worksFor.name).toContain("KL University");
    expect(p.alumniOf.map((a: Item) => a.name)).toContain("BITS Pilani, Hyderabad Campus");
  });
});

describe("publication JSON-LD", () => {
  const listed = publications.filter((x: Item) => x.listed !== false);
  it("covers every listed paper and none that are unlisted", () => {
    expect(items).toHaveLength(listed.length);
    const text = JSON.stringify(items);
    for (const x of publications.filter((y: Item) => y.listed === false)) {
      expect(text).not.toContain(x.title);
    }
  });
  it("uses headline, DOI identifier and doi.org sameAs", () => {
    for (const [i, x] of listed.entries()) {
      expect(items[i].headline).toBe(x.title);
      expect(items[i].name).toBeUndefined();
      if (x.doi) {
        expect(items[i].identifier).toMatchObject({ propertyID: "DOI", value: x.doi });
        expect(items[i].sameAs).toBe(`https://doi.org/${x.doi}`);
      }
    }
  });
  it("marks conferences with a publication event and omits absent authors", () => {
    const conf = items.find((i) => i.publication);
    expect(conf["@type"]).toBe("ScholarlyArticle");
    expect(conf.publication["@type"]).toBe("PublicationEvent");
    const review = items.find((i) => i.creativeWorkStatus === "Under review");
    expect(review.author).toBeUndefined();
  });
});

describe("thesis and patent JSON-LD", () => {
  it("describes the thesis", () => {
    const t = thesisLd(profile, site) as Item;
    expect(t["@type"]).toBe("Thesis");
    expect(t.inSupportOf).toBe("Ph.D.");
    expect(t.sourceOrganization.name).toBe("BITS Pilani, Hyderabad Campus");
  });
  it("lists patents with numbers, filing year and grant year", () => {
    const list = (patentsLd(patents as never) as Item).itemListElement.map((i: Item) => i.item);
    expect(list).toHaveLength(patents.length);
    const granted = list.find((x: Item) => x.creativeWorkStatus === "Granted");
    expect(granted.dateCreated).toBe("2022");
    expect(granted.datePublished).toBe("2026");
    expect(JSON.stringify(granted.identifier)).toContain("582152");
  });
});

describe("vercel.json security headers", () => {
  // Astro's meta CSP carries script-src and style-src (with hashes); this header adds what a meta tag cannot.
  const rules: { source: string; headers: { key: string; value: string }[] }[] = JSON.parse(
    readFileSync("vercel.json", "utf8"),
  ).headers;
  const all = rules.find((r) => r.source === "/(.*)")?.headers ?? [];
  const get = (key: string) => all.find((h) => h.key === key)?.value ?? "";
  const csp = get("Content-Security-Policy");
  it("has a strict CSP without unsafe-inline", () => {
    expect(csp).not.toContain("unsafe-inline");
    for (const d of [
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ]) {
      expect(csp).toContain(d);
    }
  });
  it("sets the other security headers", () => {
    expect(get("X-Content-Type-Options")).toBe("nosniff");
    expect(get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(get("Strict-Transport-Security")).toContain("max-age=");
    expect(get("Referrer-Policy")).not.toBe("");
    expect(get("Permissions-Policy")).not.toBe("");
  });
});
