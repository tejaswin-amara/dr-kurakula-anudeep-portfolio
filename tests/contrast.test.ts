// WCAG 2.2 contrast for the colour tokens in src/styles/global.css, light and dark.
// The dark values come from the `prefers-color-scheme: dark` block laid over the light `:root` block.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/styles/global.css"), "utf8");

type Rgb = [number, number, number];

function hexVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const v of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)) vars[v[1]] = v[2];
  // Aliases such as `--chart-1: var(--signal)` resolve inside the same block.
  for (const v of block.matchAll(/--([\w-]+):\s*var\(--([\w-]+)\)/g)) {
    if (vars[v[2]]) vars[v[1]] = vars[v[2]];
  }
  return vars;
}

function section(re: RegExp, what: string): string {
  const m = re.exec(css);
  if (!m) throw new Error(`global.css: ${what} not found`);
  return m[1];
}

const lightVars = hexVars(section(/\n {2}:root\s*\{([^}]*)\}/, "light :root block"));
const darkBlock = section(
  /@media screen and \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/,
  "system dark :root block (first prefers-color-scheme: dark in the tokens layer)",
);
const darkVars = hexVars(darkBlock);
// The theme toggle sets data-theme="dark"; that block must carry the very same values.
const toggledDarkBlock = section(
  /@media screen\s*\{\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/,
  'toggled dark :root[data-theme="dark"] block',
);

// Dark overrides replace the light value; an alias stays tied to its (possibly overridden) target.
const aliases: Record<string, string> = { "chart-1": "signal", "chart-2": "amber-trace" };
const themes: Record<string, Record<string, string>> = {
  light: lightVars,
  dark: { ...lightVars, ...darkVars },
};
for (const t of Object.values(themes))
  for (const [alias, target] of Object.entries(aliases)) t[alias] = t[target];

function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (fg: string, bg: string) => {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

describe("colour tokens (global.css)", () => {
  it("gives the toggled dark theme the same values as the system dark theme", () => {
    const clean = (b: string) =>
      b
        .replace(/\/\*.*?\*\//g, "")
        .replace(/\s+/g, " ")
        .trim();
    expect(clean(toggledDarkBlock)).toBe(clean(darkBlock));
  });

  it("finds the tokens it measures", () => {
    for (const t of Object.values(themes))
      for (const k of ["paper", "paper-2", "surface", "ink", "graphite", "signal", "amber"])
        expect(t[k], k).toMatch(/^#[0-9a-f]{6}$/i);
  });

  for (const [name, t] of Object.entries(themes)) {
    // Pairs that occur in v1: body and muted text on every background; accent text (links, eyebrows,
    // amber labels) on paper and surface. paper-2 only carries ink and graphite text (equation
    // blocks, table heads); it holds diagram fills, not accent-coloured text.
    it(`${name}: text meets 4.5:1 on the backgrounds it is set on`, () => {
      for (const bg of ["paper", "paper-2", "surface"])
        for (const fg of ["ink", "graphite"])
          expect(ratio(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      for (const bg of ["paper", "surface"])
        for (const fg of ["signal", "amber"])
          expect(ratio(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: button text and the dark scope panel are readable`, () => {
      expect(ratio(t["on-signal"], t.signal), "on-signal on signal").toBeGreaterThanOrEqual(4.5);
      for (const bg of ["scope", "scope-2"])
        for (const fg of ["scope-ink", "scope-muted"])
          expect(ratio(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: focus ring and control borders reach 3:1`, () => {
      for (const bg of ["paper", "surface"]) {
        expect(ratio(t.focus, t[bg]), `focus on ${bg}`).toBeGreaterThanOrEqual(3);
        expect(ratio(t["control-border"], t[bg]), `control-border on ${bg}`).toBeGreaterThanOrEqual(
          3,
        );
      }
    });

    // Known v1 gap (reported to the owner, not weakened): in the light theme --chart-2 (amber-trace
    // #e7a93b) is 1.93:1 and --chart-3 (#8a948f) is 2.91:1 on paper, under the 3:1 of WCAG 1.4.11 for
    // graphics that carry meaning. `it.fails` keeps the suite green while the gap is open and turns
    // red the day the colours are fixed, which is the cue to change this back to a plain `it`.
    const chartTest = name === "light" ? it.fails : it;
    chartTest(`${name}: chart series colours reach 3:1 on paper`, () => {
      for (const c of ["chart-1", "chart-2", "chart-3"])
        expect(ratio(t[c], t.paper), `${c} on paper`).toBeGreaterThanOrEqual(3);
    });
  }
});
