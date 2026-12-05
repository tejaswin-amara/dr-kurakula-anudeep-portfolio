// The inline script in <head> that applies a stored theme before first paint (src/lib/theme-init.ts).
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { themeInitHash, themeInitScript } from "../src/lib/theme-init";

type Meta = { dataset: { scheme: string }; media: string };

function run(storage: "light" | "dark" | "other" | null | "throws") {
  const root = { dataset: {} as Record<string, string> };
  const metas: Meta[] = [
    { dataset: { scheme: "light" }, media: "(prefers-color-scheme: light)" },
    { dataset: { scheme: "dark" }, media: "(prefers-color-scheme: dark)" },
  ];
  const localStorage = {
    getItem: (k: string) => {
      if (storage === "throws") throw new Error("SecurityError");
      return k === "theme" ? storage : null;
    },
  };
  const document = { documentElement: root, querySelectorAll: () => metas };
  runInNewContext(themeInitScript, { document, localStorage });
  return { root, metas };
}

describe("theme init script", () => {
  it("applies a stored dark choice and activates only the dark theme-color", () => {
    const { root, metas } = run("dark");
    expect(root.dataset.theme).toBe("dark");
    expect(metas.map((m) => m.media)).toEqual(["not all", "all"]);
  });
  it("applies a stored light choice and activates only the light theme-color", () => {
    const { root, metas } = run("light");
    expect(root.dataset.theme).toBe("light");
    expect(metas.map((m) => m.media)).toEqual(["all", "not all"]);
  });
  it("leaves the system default alone when nothing valid is stored", () => {
    for (const stored of [null, "other"] as const) {
      const { root, metas } = run(stored);
      expect(root.dataset.theme).toBeUndefined();
      expect(metas.map((m) => m.media)).toEqual([
        "(prefers-color-scheme: light)",
        "(prefers-color-scheme: dark)",
      ]);
    }
  });
  it("survives blocked storage and still marks the page as scripted", () => {
    const { root } = run("throws");
    expect(root.dataset.theme).toBeUndefined();
    expect(root.dataset.js).toBe("");
  });
  it("exports the SHA-256 the CSP needs", () => {
    expect(themeInitHash).toMatch(/^sha256-[A-Za-z0-9+/]{43}=$/);
  });
});
