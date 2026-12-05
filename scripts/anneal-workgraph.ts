// Offline search for the work map's dot places (the PLACES tables in src/lib/workgraph.ts).
// Simulated annealing over integer places; the energy counts crossing wires, wires over dots or through
// labels, dots and labels closer than they should be, and a drawing that does not reach the frame edges.
// It lays out with the real layoutWorkGraph, so what it minimises is what the page draws.
//
//   npx esbuild scripts/anneal-workgraph.ts --bundle --platform=node --format=esm --outfile=/tmp/anneal.mjs
//   node /tmp/anneal.mjs wide 3        # variant (wide | narrow) and number of restarts
//
// Prints the best table to paste into workgraph.ts, with its measurements. The result depends on the
// start (random, or a JSON file of places such as the current table) and the seed; refine a table by
// passing it as the sixth argument: node /tmp/anneal.mjs wide 1 40000 <seed> places.json
import { readFileSync } from "node:fs";
import {
  buildWorkGraph,
  FRAME_NARROW,
  FRAME_WIDE,
  layoutWorkGraph,
  narrowGraph,
} from "../src/lib/workgraph";
import { discGap, measureLayout, rectGap, THREAD_HALO } from "../src/lib/workgraph-metrics";

const variant = process.argv[2] === "narrow" ? "narrow" : "wide";
const restarts = Number(process.argv[3] ?? 2);
const iterations = Number(process.argv[4] ?? 40000);
const startSeed = Number(process.argv[5] ?? 12345);
/** Optional start: a JSON file of places to refine at a lower temperature, instead of random places. */
const startFile = process.argv[6];
const narrow = variant === "narrow";
const frame = narrow ? FRAME_NARROW : FRAME_WIDE;
const graph = narrow ? narrowGraph(buildWorkGraph()) : buildWorkGraph();
const ids = graph.nodes.map((n) => n.id);

// Targets sit a little above what the tests require, so the committed tables keep some slack.
const NODE_T = narrow ? 36 : 30;
const LABEL_T = narrow ? 15 : 13;
const DOT_T = narrow ? 13 : 11;
const MARGIN_LO = 2.5;
const MARGIN_HI = 6;

let seed = startSeed;
const rand = () => {
  seed = (1664525 * seed + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

type Places = Record<string, [number, number]>;

function energy(places: Places): { e: number; ok: boolean } {
  const { nodes, edges } = layoutWorkGraph(graph, frame.w, frame.h, { narrow, places });
  const m = measureLayout(nodes, edges, frame);
  let e = 0;
  const reach = (n: (typeof nodes)[0]) => n.r + (n.kind === "thread" ? THREAD_HALO : 0);
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    // the label must be nearest to its own dot
    const own = discGap(a.labelBox, a.x, a.y, reach(a));
    for (let j = 0; j < nodes.length; j++) {
      if (i === j) continue;
      const b = nodes[j];
      const ld = discGap(a.labelBox, b.x, b.y, reach(b));
      if (ld < DOT_T) e += (DOT_T - ld) ** 2 * 2;
      if (ld < own + 3) e += 50;
      if (j > i) {
        const gap = Math.hypot(a.x - b.x, a.y - b.y) - reach(a) - reach(b);
        if (gap < NODE_T) e += (NODE_T - gap) ** 2 * 3;
        const lg = rectGap(a.labelBox, b.labelBox);
        if (lg < LABEL_T) e += (LABEL_T - lg) ** 2 * 4;
      }
    }
  }
  e += m.crossings * 1500 + m.wiresOverDots * 1500 + m.wiresThroughLabels * 2500;
  for (const v of Object.values(m.margin)) {
    if (v < MARGIN_LO) e += (MARGIN_LO - v) ** 2 * 80;
    if (v > MARGIN_HI) e += (v - MARGIN_HI) ** 2 * 3;
  }
  // calm: short wires, and the three threads well apart
  for (const w of edges) {
    const a = nodes.find((n) => n.id === w.source);
    const b = nodes.find((n) => n.id === w.target);
    if (a && b) {
      const len = Math.hypot(a.x - b.x, a.y - b.y);
      const spine = a.kind === "thread" && b.kind === "thread";
      // calm: short wires, so each thread's methods and papers gather round it
      e += len * 0.3;
      if (!spine && len > 170) e += (len - 170) ** 2 * 0.05;
    }
  }
  const t = nodes.filter((n) => n.kind === "thread");
  for (let i = 0; i < t.length; i++)
    for (let j = i + 1; j < t.length; j++) {
      const d = Math.hypot(t[i].x - t[j].x, t[i].y - t[j].y);
      if (d < (narrow ? 130 : 210)) e += ((narrow ? 130 : 210) - d) ** 2 * 0.2;
    }
  const ok =
    m.nodeGap >= NODE_T - 4 &&
    m.labelGap >= LABEL_T - 3 &&
    m.labelDotGap >= DOT_T - 3 &&
    m.crossings === 0 &&
    m.wiresOverDots === 0 &&
    m.wiresThroughLabels <= 0 &&
    m.margin.left >= 2 &&
    m.margin.top >= 2 &&
    m.margin.right >= 2 &&
    m.margin.bottom >= 2;
  return { e, ok };
}

const radiusOf = (id: string) => {
  const n = graph.nodes.find((m) => m.id === id);
  return n?.kind === "thread" ? 24 : 12;
};
const clamp = (id: string, x: number, y: number): [number, number] => {
  const r = radiusOf(id) + 4;
  return [
    Math.round(Math.min(frame.w - r, Math.max(r, x))),
    Math.round(Math.min(frame.h - r, Math.max(r, y))),
  ];
};

let best: { places: Places; e: number; ok: boolean } | null = null;
for (let run = 0; run < restarts; run++) {
  let places: Places = {};
  for (const id of ids) places[id] = clamp(id, rand() * frame.w, rand() * frame.h);
  if (startFile) {
    const given = JSON.parse(readFileSync(startFile, "utf8")) as Places;
    for (const id of ids) if (given[id]) places[id] = clamp(id, given[id][0], given[id][1]);
  }
  let cur = energy(places);
  const t0 = startFile ? 60 : 400;
  const t1 = 0.3;
  for (let it = 0; it < iterations; it++) {
    const temp = t0 * (t1 / t0) ** (it / iterations);
    const sigma = 4 + 60 * (1 - it / iterations) ** 2;
    const next: Places = { ...places };
    const roll = rand();
    if (roll < 0.08) {
      const [a, b] = [ids[Math.floor(rand() * ids.length)], ids[Math.floor(rand() * ids.length)]];
      if (a === b) continue;
      next[a] = clamp(a, places[b][0], places[b][1]);
      next[b] = clamp(b, places[a][0], places[a][1]);
    } else if (roll < 0.11) {
      const a = ids[Math.floor(rand() * ids.length)];
      next[a] = clamp(a, rand() * frame.w, rand() * frame.h);
    } else {
      const a = ids[Math.floor(rand() * ids.length)];
      next[a] = clamp(a, places[a][0] + gauss() * sigma, places[a][1] + gauss() * sigma);
    }
    const c = energy(next);
    if (c.e < cur.e || rand() < Math.exp((cur.e - c.e) / temp)) {
      places = next;
      cur = c;
      if (!best || cur.e < best.e) best = { places, e: cur.e, ok: cur.ok };
    }
    if (it % 5000 === 0)
      console.error(
        `run ${run} it ${it} T ${temp.toFixed(1)} e ${cur.e.toFixed(0)} best ${best?.e.toFixed(0)}`,
      );
  }
}

if (best) {
  const { nodes, edges } = layoutWorkGraph(graph, frame.w, frame.h, {
    narrow,
    places: best.places,
  });
  console.log(JSON.stringify(measureLayout(nodes, edges, frame)));
  console.log(`energy ${best.e.toFixed(1)} ok ${best.ok}`);
  console.log(
    Object.entries(best.places)
      .map(([id, [x, y]]) => `  "${id}": [${x}, ${y}],`)
      .join("\n"),
  );
}
