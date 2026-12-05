import * as Plot from "@observablehq/plot";
import { parseHTML } from "linkedom";
import results from "../data/results.json";

// Charts are rendered to static SVG at build time. No chart code ships to the browser.
const { document } = parseHTML("<!doctype html><html><body></body></html>");

// Each chart has a wide (desktop) and a narrow (phone) version; CSS shows one.
const WIDE = 640;
const NARROW = 340;
// Colours and fonts come from global.css (.chart svg), not inline styles, so the strict CSP holds.
const base = (narrow: boolean) => ({ document, width: narrow ? NARROW : WIDE }) as const;

const C1 = "var(--chart-1)";
const C2 = "var(--chart-2)";
const C3 = "var(--chart-3)";

function out(el: Element | SVGElement | HTMLElement): string {
  // Plot labels inner <g> groups with aria-label, which axe rejects on role-less elements.
  // The figure is exposed once, as role="img" with its own label, plus a data table.
  // Plot also injects a <style> block, which a hash-based CSP would block; global.css replaces it.
  return (
    (el as HTMLElement).outerHTML
      .replace(/ aria-(label|hidden)="[^"]*"/g, "")
      .replace(/<style>[\s\S]*?<\/style>/g, "")
      // The figure wrapper (role="img") carries the description; hide the raw ticks from screen readers.
      .replace(/^<svg /, '<svg aria-hidden="true" focusable="false" ')
  );
}

// Motion hooks: number the marks of each animated group (class i-0, i-1, ... in document order)
// so CSS can stagger them with a custom property per class (no inline styles under the strict CSP).
// Stems and links also get pathLength="1" so CSS can draw them with stroke-dashoffset.
const MAX_INDEX = 11;
function stagger(html: string, group: string, offset = 0): string {
  let n = offset;
  const draw = group === "draw";
  return html.replace(
    new RegExp(`(<g [^>]*class="${group}"[^>]*>)([\\s\\S]*?)(</g>)`, "g"),
    (_m, open: string, body: string, close: string) =>
      open +
      body.replace(
        /<(rect|circle|line|path|text)\b/g,
        (_t, tag: string) =>
          `<${tag} class="i-${Math.min(n++, MAX_INDEX)}"${draw ? ' pathLength="1"' : ""}`,
      ) +
      close,
  );
}
function animated(html: string, groups: string[], offset = 0): string {
  return groups.reduce((acc, g) => stagger(acc, g, offset), html);
}

export function efficiencyChart(narrow = false): string {
  const data = results.efficiencyProgression.map((d) => ({
    ...d,
    name: d.platform === "Simulation" ? `${d.label} (sim.)` : `${d.label} (HIL)`,
  }));
  return animated(
    out(
      Plot.plot({
        ...base(narrow),
        height: 250,
        marginBottom: 50,
        marginLeft: narrow ? 162 : 200,
        marginRight: narrow ? 80 : 90,
        x: {
          domain: [0, 100],
          ticks: narrow ? [0, 50, 100] : undefined,
          label: "Energy-management efficiency (%)",
          labelAnchor: "center",
          labelArrow: "none",
          grid: true,
        },
        y: { label: null, domain: data.map((d) => d.name) },
        color: { domain: ["Simulation", "HIL (dSPACE)"], range: [C1, C2] },
        marks: [
          Plot.barX(data, { x: "value", y: "name", fill: "platform", className: "grow-x" }),
          Plot.text(data, {
            x: "value",
            y: "name",
            text: (d: { value: number; ideal?: boolean }) =>
              `${d.value}%${d.ideal ? " (ideal)" : ""}`,
            dx: 6,
            textAnchor: "start",
            fill: "currentColor",
            className: "lbl",
          }),
          Plot.ruleX([0]),
        ],
      }),
    ).replace(/class="(plot-[^"]*)"/, 'class="readout $1"'),
    ["grow-x", "lbl"],
  );
}

export function modeChart(narrow = false): string {
  const rows = results.modeEfficiency.flatMap((d) => [
    { mode: d.mode, series: "Baseline before RL control", value: d.baseline },
    { mode: d.mode, series: "Proposed RL controller", value: d.proposed },
  ]);
  return animated(
    out(
      Plot.plot({
        ...base(narrow),
        height: 320,
        marginTop: 36,
        marginBottom: 40,
        marginLeft: 44,
        fx: { label: null, domain: results.modeEfficiency.map((d) => d.mode) },
        x: { axis: null, domain: ["Baseline before RL control", "Proposed RL controller"] },
        y: { domain: [0, 100], grid: true, label: "Efficiency (%)" },
        color: {
          domain: ["Baseline before RL control", "Proposed RL controller"],
          range: [C3, C1],
        },
        marks: [
          Plot.barY(rows, {
            fx: "mode",
            x: "series",
            y: "value",
            fill: "series",
            className: "grow-y",
          }),
          Plot.text(rows, {
            fx: "mode",
            x: "series",
            y: "value",
            text: (d: { value: number }) => `${d.value}`,
            dy: -8,
            fill: "currentColor",
            className: "lbl",
          }),
          Plot.ruleY([0]),
        ],
      }),
    ),
    ["grow-y", "lbl"],
  );
}

export function chargingChart(narrow = false): string {
  // One panel per component, each on its own linear axis (audit #25: no empty log gap).
  return results.charging
    .map((d, panel) =>
      animated(
        out(
          Plot.plot({
            ...base(narrow),
            height: 110,
            marginTop: 30,
            marginBottom: 40,
            marginLeft: narrow ? 100 : 110,
            marginRight: 30,
            x: {
              domain: [0, d.before * 1.1],
              ticks: 4,
              tickFormat: (t: number) => `${t} s`,
              label: null,
              grid: true,
            },
            y: { label: null },
            marks: [
              Plot.link([d], {
                x1: "before",
                x2: "after",
                y: "component",
                stroke: "currentColor",
                strokeOpacity: 0.4,
                className: "draw",
              }),
              Plot.dot([d], { x: "before", y: "component", fill: C3, r: 6 }),
              Plot.dot([d], { x: "after", y: "component", fill: C1, r: 6, className: "pop" }),
              Plot.text([d], {
                x: "before",
                y: "component",
                text: () => `${d.before} s`,
                dy: -14,
                className: "lbl",
              }),
              Plot.text([d], {
                x: "after",
                y: "component",
                text: () => `${d.after} s`,
                dy: -14,
                className: "lbl",
              }),
            ],
          }),
        ),
        ["draw", "pop", "lbl"],
        panel,
      ),
    )
    .join("");
}

export function regressionChart(narrow = false): string {
  const d = results.regression.map((r) => ({ ...r, selected: r.model.includes("selected") }));
  return animated(
    out(
      Plot.plot({
        ...base(narrow),
        height: 360,
        marginBottom: 50,
        marginLeft: narrow ? 178 : 170,
        marginRight: narrow ? 50 : 60,
        x: {
          type: "log",
          domain: [0.01, 2000],
          ticks: narrow ? [0.01, 1, 100] : [0.01, 0.1, 1, 10, 100, 1000],
          tickFormat: (d: number) => String(d),
          label: narrow
            ? "MAE (log scale, lower is better)"
            : "Mean absolute error (log scale, lower is better)",
          labelAnchor: "center",
          labelArrow: "none",
          grid: true,
        },
        y: { label: null, domain: d.map((r) => r.model) },
        marks: [
          Plot.ruleY(d, {
            y: "model",
            x1: 0.01,
            x2: "mae",
            stroke: "currentColor",
            strokeOpacity: 0.3,
            className: "draw",
          }),
          Plot.dot(d, {
            className: "pop",
            x: "mae",
            y: "model",
            r: 6,
            fill: (r: { selected: boolean }) => (r.selected ? C1 : C3),
          }),
          Plot.text(d, {
            x: "mae",
            y: "model",
            text: (r: { mae: number }) => String(r.mae),
            dx: 12,
            textAnchor: "start",
            className: "lbl",
          }),
        ],
      }),
    ),
    ["draw", "pop", "lbl"],
  );
}
