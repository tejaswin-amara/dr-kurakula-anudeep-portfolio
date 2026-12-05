// The work map on the home page: everything Dr. Anudeep has done, as one connected graph.
// Papers and patents come from the data files (hidden papers stay hidden); the rest and the
// connections are curated from the thesis and CV. Dot places are a committed, searched table (see
// PLACES_WIDE) and labels are placed against them at build time, so the page ships a static SVG and no
// layout code.
import patentsJson from "../data/patents.json";
import publicationsJson from "../data/publications.json";
import { THREAD_HALO, wirePoints } from "./workgraph-metrics";

type NodeKind = "thread" | "method" | "paper" | "patent";

export interface WorkNode {
  id: string;
  kind: NodeKind;
  /** Short label drawn on the map (26 characters at most). */
  label: string;
  /** Full accessible name: what this item is. */
  name: string;
  href: string;
  /** Shown on the phone map too. */
  core?: boolean;
}
export interface WorkEdge {
  source: string;
  target: string;
}
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface PlacedNode extends WorkNode {
  x: number;
  y: number;
  r: number;
  /** Label anchor point and alignment, chosen at build time so labels do not collide. */
  lx: number;
  ly: number;
  anchor: "start" | "middle" | "end";
  /** The label split into lines (one line on the wide map; phone labels may wrap). */
  lines: string[];
  labelBox: Box;
  /** Graph distance from the nearest research thread (threads are ring 0): the order nodes switch on. */
  ring: number;
}
export interface PlacedEdge extends WorkEdge {
  /** Drawn from `source` (the end nearer a thread) to `target`, so a wire grows outward. */
  d: string;
  /** Ring of the source end: when the wire starts to draw. */
  from: number;
  /** Ring of the target end: when the node it reaches switches on. */
  to: number;
}

/** What the graph needs from the content collections (the page passes getCollection data). */
export interface PublicationInput {
  id: string;
  title: string;
  venue: string;
  year: number;
  status: string;
  listed?: boolean;
}
export interface PatentInput {
  id: string;
  title: string;
  status: string;
  year: number;
  grantYear?: number;
}

const RADIUS: Record<NodeKind, number> = {
  thread: 22,
  method: 10,
  patent: 10,
  paper: 7,
};
/** The phone map has fewer, larger nodes. */
const RADIUS_NARROW: Partial<Record<NodeKind, number>> = { thread: 24, method: 15 };

/** Short map labels for publications, by id. A listed publication without one fails the tests. */
const PAPER_LABEL: Record<string, string> = {
  "ajse-2026-frl": "AJSE 2026",
  "wiley-est-2026-ddpg": "Energy Storage 2026",
  "wiley-ente-2026-review": "Energy Technology 2026",
  "surrogate-rl-g2v-v2g-2026": "Under review",
  "springer-icdsa-2026-rocasin": "ICDSA 2026, best paper",
  "ieee-ic3-2025-soc": "IEEE IC3 2025",
  "ieee-icefeet-2024-pcc": "ICEFEET 2024, best paper",
  "ijr-2020-irrigation": "IJR 2020",
  "jes-2019-theft": "JES 2019",
};

const HESS = "/research/hess-protection";
const TWIN = "/research/component-digital-twin";
const IOT = "/research/embedded-iot";

const CURATED: WorkNode[] = [
  {
    id: "thread:hess",
    kind: "thread",
    label: "HESS protection",
    name: "Research thread: intelligent protection of battery–supercapacitor storage (Ph.D. thesis)",
    href: HESS,
  },
  {
    id: "thread:twin",
    kind: "thread",
    label: "Component Digital Twin",
    name: "Research thread: a component Digital Twin for a protective casing",
    href: TWIN,
  },
  {
    id: "thread:iot",
    kind: "thread",
    label: "Embedded systems and IoT",
    name: "Research thread: embedded platforms, edge intelligence and energy harvesting",
    href: IOT,
  },
  {
    id: "method:ch3",
    kind: "method",
    label: "Power coordination",
    name: "Thesis Chapter 3: static power coordination",
    href: `${HESS}#ch3`,
  },
  {
    id: "method:ch4",
    kind: "method",
    label: "Fuzzy-RL control",
    name: "Thesis Chapter 4: Fuzzy Reinforcement Learning control",
    href: `${HESS}#ch4`,
  },
  {
    id: "method:ch5",
    kind: "method",
    label: "CC-CV charging",
    name: "Thesis Chapter 5: sequential CC-CV charging",
    href: `${HESS}#ch5`,
  },
  {
    id: "method:ch6",
    kind: "method",
    label: "G2V, V2G and PV",
    name: "Thesis Chapter 6: unified grid, traction and PV control",
    href: `${HESS}#ch6`,
  },
  {
    id: "method:hil",
    kind: "method",
    label: "dSPACE HIL rig",
    name: "Hardware-in-the-loop validation on a dSPACE RTI 1202 MicroLabBox",
    href: `${HESS}#validation`,
    core: true,
  },
  {
    id: "method:dma",
    kind: "method",
    label: "Mechanical analysis (DMA)",
    name: "Dynamic mechanical analysis of ROCASIN rubber from −140 °C to 100 °C",
    href: `${TWIN}#benchmark`,
  },
  {
    id: "method:rl",
    kind: "method",
    label: "Reinforcement learning",
    name: "Reinforcement learning controllers: Fuzzy-RL, DDPG and surrogate RL",
    href: `${HESS}#ch4`,
    core: true,
  },
  {
    id: "method:esp32",
    kind: "method",
    label: "ESP32 and ThingSpeak",
    name: "ESP32 hardware validation with the ThingSpeak cloud platform",
    href: `${HESS}#ch6`,
  },
  {
    id: "method:health",
    kind: "method",
    label: "Health index",
    name: "Safe, Caution and Danger health index with twin synchronisation",
    href: `${TWIN}#health`,
  },
  {
    id: "method:ml",
    kind: "method",
    label: "Regression benchmark",
    name: "Eight regression models compared, from linear regression to Random Forest",
    href: `${TWIN}#benchmark`,
    core: true,
  },
  {
    id: "method:sensing",
    kind: "method",
    label: "Multi-sensor acquisition",
    name: "Multi-sensor acquisition on Raspberry Pi, STM32, Arduino and ESP32 in Embedded C",
    href: `${IOT}#drdo`,
    core: true,
  },
  {
    id: "method:rpi",
    kind: "method",
    label: "Raspberry Pi and GSM",
    name: "Intelligent irrigation monitoring with Raspberry Pi, GSM and Python",
    href: `${IOT}#prototypes`,
  },
];

const CURATED_EDGES: [string, string][] = [
  ["thread:hess", "method:ch3"],
  ["thread:hess", "method:ch4"],
  ["thread:hess", "method:ch5"],
  ["thread:hess", "method:ch6"],
  ["thread:hess", "thread:twin"],
  ["thread:hess", "pub:wiley-ente-2026-review"],
  ["method:ch3", "pub:ieee-icefeet-2024-pcc"],
  ["method:ch3", "method:hil"],
  ["method:ch4", "method:rl"],
  ["method:ch4", "pub:ajse-2026-frl"],
  ["method:ch4", "method:hil"],
  ["method:ch5", "pub:ieee-ic3-2025-soc"],
  ["method:ch5", "method:hil"],
  ["method:ch6", "method:rl"],
  ["method:ch6", "method:esp32"],
  ["method:ch6", "pub:surrogate-rl-g2v-v2g-2026"],
  ["method:ch6", "patent:patent-pv-hess-2026"],
  ["method:rl", "pub:wiley-est-2026-ddpg"],
  ["thread:twin", "method:dma"],
  ["thread:twin", "method:ml"],
  ["thread:twin", "method:health"],
  ["thread:twin", "patent:patent-digital-twin-2022"],
  ["method:dma", "method:ml"],
  ["method:ml", "pub:springer-icdsa-2026-rocasin"],
  ["method:health", "pub:springer-icdsa-2026-rocasin"],
  ["thread:iot", "method:sensing"],
  ["thread:iot", "method:esp32"],
  ["thread:iot", "method:rpi"],
  ["thread:iot", "method:ml"],
  ["method:sensing", "patent:patent-digital-twin-2022"],
  ["method:rpi", "pub:ijr-2020-irrigation"],
  ["thread:iot", "pub:jes-2019-theft"],
];

export function buildWorkGraph(data?: {
  publications: PublicationInput[];
  patents: PatentInput[];
}): {
  nodes: WorkNode[];
  edges: WorkEdge[];
} {
  const publications: PublicationInput[] = data?.publications ?? publicationsJson;
  const patents: PatentInput[] = data?.patents ?? patentsJson;
  const papers: WorkNode[] = publications
    .filter((p) => p.listed !== false)
    .map((p) => {
      const label = PAPER_LABEL[p.id];
      if (!label) throw new Error(`workgraph: add a map label for publication ${p.id}`);
      return {
        id: `pub:${p.id}`,
        kind: "paper" as const,
        label,
        name: `Paper: ${p.title}. ${p.venue}, ${p.year}${p.status === "published" ? "" : `, ${p.status.replace("-", " ")}`}`,
        href: `/publications#pub-${p.id}`,
      };
    });
  const patentNodes: WorkNode[] = patents.map((p) => {
    const granted = p.status === "granted";
    const when = granted && p.grantYear ? `granted ${p.grantYear}` : `filed ${p.year}`;
    return {
      id: `patent:${p.id}`,
      kind: "patent" as const,
      label: `Patent ${when}`,
      name: `Patent, ${when}${granted && p.grantYear ? `, filed ${p.year}` : ""}: ${p.title}`,
      href: "/publications#patents-heading",
    };
  });
  // Sorted by id so the layout does not depend on the order the content collections return entries in
  // (the page and the tests must lay out the same graph).
  const byId = (a: WorkNode, b: WorkNode) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const nodes = [...CURATED, ...papers.sort(byId), ...patentNodes.sort(byId)];
  const ids = new Set(nodes.map((n) => n.id));
  // An edge to a hidden paper simply drops out.
  const edges = CURATED_EDGES.filter(([a, b]) => ids.has(a) && ids.has(b)).map(
    ([source, target]) => ({ source, target }),
  );
  return { nodes, edges };
}

/** The graph reduced to threads and four core methods, for the phone map. */
export function narrowGraph(graph: { nodes: WorkNode[]; edges: WorkEdge[] }): {
  nodes: WorkNode[];
  edges: WorkEdge[];
} {
  const keep = new Set(graph.nodes.filter((n) => n.kind === "thread" || n.core).map((n) => n.id));
  const edges = graph.edges.filter((e) => keep.has(e.source) && keep.has(e.target));
  // A core method reached only through a hidden method is wired straight to that method's thread.
  const near = (id: string) =>
    graph.edges.flatMap((e) => (e.source === id ? [e.target] : e.target === id ? [e.source] : []));
  for (const n of graph.nodes) {
    if (!n.core || edges.some((e) => e.source === n.id || e.target === n.id)) continue;
    const thread = near(n.id)
      .flatMap((m) => [m, ...near(m)])
      .find((id) => id.startsWith("thread:"));
    if (thread) edges.push({ source: thread, target: n.id });
  }
  return { nodes: graph.nodes.filter((n) => keep.has(n.id)), edges };
}

/**
 * Signal rings: graph distance (breadth-first) from the three thread nodes, which are ring 0.
 * The work map switches nodes on ring by ring and draws each wire outward from its nearer end.
 * A node the threads cannot reach (the tests forbid it) goes in the ring after the last.
 */
export function signalRings(graph: { nodes: WorkNode[]; edges: WorkEdge[] }): Map<string, number> {
  const next = new Map<string, string[]>(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) {
    next.get(e.source)?.push(e.target);
    next.get(e.target)?.push(e.source);
  }
  const ring = new Map<string, number>();
  let front = graph.nodes.filter((n) => n.kind === "thread").map((n) => n.id);
  for (const id of front) ring.set(id, 0);
  for (let r = 1; front.length; r++) {
    const out: string[] = [];
    for (const id of front)
      for (const m of next.get(id) ?? []) {
        if (ring.has(m)) continue;
        ring.set(m, r);
        out.push(m);
      }
    front = out;
  }
  const last = Math.max(0, ...ring.values());
  for (const n of graph.nodes) if (!ring.has(n.id)) ring.set(n.id, last + 1);
  return ring;
}

/** For each node, the short labels of what it connects to (a text version of the wires). */
export function connectionsOf(graph: {
  nodes: WorkNode[];
  edges: WorkEdge[];
}): Map<string, string[]> {
  const label = new Map(graph.nodes.map((n) => [n.id, n.label]));
  const out = new Map<string, string[]>(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) {
    out.get(e.source)?.push(label.get(e.target) as string);
    out.get(e.target)?.push(label.get(e.source) as string);
  }
  return out;
}

/** The map frames in SVG units. The wide frame is drawn at about 640 px (scale 0.96 or more), so labels stay at 13 px or more. */
export const FRAME_WIDE = { w: 660, h: 528 } as const;
export const FRAME_NARROW = { w: 280, h: 450 } as const;

export interface Look {
  /** Font sizes in SVG units. */
  textSize: number;
  threadSize: number;
  /** Wrap labels wider than this (SVG units); 0 never wraps. */
  maxWidth: number;
}
export const LOOK_WIDE: Look = { textSize: 14.5, threadSize: 17.5, maxWidth: 0 };
export const LOOK_NARROW: Look = { textSize: 14, threadSize: 17, maxWidth: 118 };

/** Character widths in em for Geist (weight 500) and Fraunces (weight 600). Anything else uses the default. */
const GEIST: Record<string, number> = {
  i: 0.25,
  l: 0.25,
  j: 0.27,
  t: 0.37,
  f: 0.35,
  r: 0.4,
  I: 0.3,
  " ": 0.27,
  ".": 0.27,
  ",": 0.27,
  "-": 0.42,
  "–": 0.58,
  m: 0.9,
  w: 0.8,
  W: 0.96,
  M: 0.88,
  "0": 0.62,
  "1": 0.62,
  "2": 0.62,
  "3": 0.62,
  "4": 0.62,
  "5": 0.62,
  "6": 0.62,
  "7": 0.62,
  "8": 0.62,
  "9": 0.62,
};
const FRAUNCES: Record<string, number> = {
  i: 0.31,
  l: 0.31,
  j: 0.31,
  t: 0.4,
  f: 0.4,
  r: 0.46,
  I: 0.4,
  " ": 0.25,
  ".": 0.28,
  ",": 0.28,
  m: 0.98,
  w: 0.88,
  W: 1.08,
  M: 0.98,
  "0": 0.6,
  "1": 0.6,
  "2": 0.6,
  "3": 0.6,
  "4": 0.6,
  "5": 0.6,
  "6": 0.6,
  "7": 0.6,
  "8": 0.6,
  "9": 0.6,
};
/** A conservative width for a label: table width plus 6 % for kerning and rendering differences. */
export function textWidth(text: string, size: number, display: boolean): number {
  const table = display ? FRAUNCES : GEIST;
  const fallbackUpper = display ? 0.74 : 0.68;
  const fallbackLower = display ? 0.58 : 0.57;
  let em = 0;
  for (const ch of text) {
    em += table[ch] ?? (ch !== ch.toLowerCase() ? fallbackUpper : fallbackLower);
  }
  return em * size * 1.06;
}

function wrap(text: string, size: number, display: boolean, maxWidth: number): string[] {
  if (!maxWidth || textWidth(text, size, display) <= maxWidth) return [text];
  const words = text.split(" ");
  let best = [text];
  let bestW = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const w = Math.max(...lines.map((l) => textWidth(l, size, display)));
    if (w < bestW) {
      best = lines;
      bestW = w;
    }
  }
  return best;
}

/**
 * Where every dot sits, in frame units. These tables are the result of an offline search
 * (scripts/anneal-workgraph.ts) over dot places and label sides for the fewest wire crossings, the most
 * room between dots and labels, and a drawing that fills the frame; tests/workgraph.test.ts holds the
 * numbers they must keep. Edit the content and the tests tell you when to run the search again: a node
 * missing from a table is put on the nearest free spot beside its first neighbour so the page still builds.
 */
const PLACES_WIDE: Record<string, [number, number]> = {
  "thread:hess": [540, 333],
  "thread:twin": [382, 191],
  "thread:iot": [177, 105],
  "method:ch3": [403, 357],
  "method:ch4": [479, 490],
  "method:ch5": [434, 396],
  "method:ch6": [231, 332],
  "method:hil": [444, 445],
  "method:dma": [321, 157],
  "method:rl": [314, 474],
  "method:esp32": [95, 233],
  "method:health": [333, 241],
  "method:ml": [300, 202],
  "method:sensing": [302, 91],
  "method:rpi": [334, 50],
  "pub:ajse-2026-frl": [521, 469],
  "pub:ieee-ic3-2025-soc": [485, 422],
  "pub:ieee-icefeet-2024-pcc": [357, 331],
  "pub:ijr-2020-irrigation": [300, 16],
  "pub:jes-2019-theft": [152, 172],
  "pub:springer-icdsa-2026-rocasin": [284, 271],
  "pub:surrogate-rl-g2v-v2g-2026": [224, 380],
  "pub:wiley-ente-2026-review": [561, 269],
  "pub:wiley-est-2026-ddpg": [270, 456],
  "patent:patent-digital-twin-2022": [446, 127],
  "patent:patent-pv-hess-2026": [150, 302],
};
const PLACES_NARROW: Record<string, [number, number]> = {
  "thread:hess": [138, 120],
  "thread:twin": [113, 265],
  "thread:iot": [200, 422],
  "method:hil": [167, 19],
  "method:rl": [57, 102],
  "method:ml": [117, 359],
  "method:sensing": [260, 360],
};

/** Clear space the layout keeps between two labels, and between a label and another dot (frame units). */
export const LABEL_GAP = 11;
export const DOT_GAP = 9;

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const round1 = (v: number) => Math.round(v * 10) / 10;

type Pt = { x: number; y: number };

/** A gentle curve: the control point sits beside the middle of the segment, like a routed wire. */
function bendOf(a: Pt, b: Pt): [number, number] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = Math.min(18, len * 0.09);
  return [(a.x + b.x) / 2 - (dy / len) * bend, (a.y + b.y) / 2 + (dx / len) * bend];
}

type Bare = Omit<PlacedNode, "lx" | "ly" | "anchor" | "labelBox" | "lines">;

/**
 * Label placement. Every label shows at rest, so each one is kept clear of the other labels, of every
 * other dot and, where it can, of the wires. Candidates sit right, left, below and above the dot, close
 * first; the first that scores best wins. Threads go first, then methods, patents and papers.
 */
function placeLabels(nodes: Bare[], width: number, height: number, look: Look, wires: Pt[][]) {
  const order: NodeKind[] = ["thread", "method", "patent", "paper"];
  const sorted = [...nodes].sort(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.id < b.id ? -1 : 1),
  );
  const reach = (n: Bare) => n.r + (n.kind === "thread" ? THREAD_HALO : 0);
  const taken: Box[] = [];
  const out = new Map<string, PlacedNode>();
  const wireHits = (b: Box) => {
    let hits = 0;
    for (const w of wires)
      if (w.some((q) => q.x > b.x0 - 2 && q.x < b.x1 + 2 && q.y > b.y0 - 2 && q.y < b.y1 + 2))
        hits++;
    return hits;
  };
  for (const n of sorted) {
    const display = n.kind === "thread";
    const size = display ? look.threadSize : look.textSize;
    const lines = wrap(n.label, size, display, look.maxWidth);
    const lineH = size * 1.15;
    const w = Math.max(...lines.map((l) => textWidth(l, size, display))) + 4;
    const h = lines.length * lineH;
    type Cand = {
      box: Box;
      lx: number;
      anchor: PlacedNode["anchor"];
      dist: number;
      pref: number;
    };
    const cands: Cand[] = [];
    for (const dist of [5, 9, 14]) {
      const g = reach(n) + dist;
      const at = (x0: number, y0: number, anchor: PlacedNode["anchor"], pref: number): Cand => ({
        box: { x0, y0, x1: x0 + w, y1: y0 + h },
        lx: anchor === "start" ? x0 : anchor === "end" ? x0 + w : x0 + w / 2,
        anchor,
        dist,
        pref,
      });
      cands.push(
        at(n.x + g, n.y - h / 2, "start", 0),
        at(n.x - g - w, n.y - h / 2, "end", 0.4),
        at(n.x - w / 2, n.y + g, "middle", 0.8),
        at(n.x - w / 2, n.y - g - h, "middle", 1.2),
      );
    }
    const score = (c: Cand) => {
      const b = c.box;
      let s = c.dist * 0.4 + c.pref;
      if (b.x0 < 0 || b.y0 < 0 || b.x1 > width || b.y1 > height) s += 1000;
      for (const t of taken) {
        const gap = Math.max(t.x0 - b.x1, b.x0 - t.x1, t.y0 - b.y1, b.y0 - t.y1);
        const near = overlaps(b, {
          x0: t.x0 - LABEL_GAP,
          y0: t.y0 - LABEL_GAP,
          x1: t.x1 + LABEL_GAP,
          y1: t.y1 + LABEL_GAP,
        });
        if (near) s += 200 + (LABEL_GAP - gap) * 4;
      }
      const own = gapToDisc(b, n.x, n.y, reach(n));
      for (const o of nodes) {
        if (o.id === n.id) continue;
        const gap = gapToDisc(b, o.x, o.y, reach(o));
        if (gap < DOT_GAP) s += 200 + (DOT_GAP - gap) * 4;
        // the label should sit nearest to its own dot
        if (gap < own + 3) s += 60;
      }
      return s + wireHits(b) * 40;
    };
    let pick = cands[0];
    let best = Number.POSITIVE_INFINITY;
    for (const c of cands) {
      const sc = score(c);
      if (sc < best) {
        best = sc;
        pick = c;
      }
    }
    taken.push(pick.box);
    out.set(n.id, {
      ...n,
      lx: round1(pick.lx),
      ly: round1(pick.box.y0 + size * 0.8),
      anchor: pick.anchor,
      lines,
      labelBox: pick.box,
    });
  }
  return nodes.map((n) => out.get(n.id) as PlacedNode);
}

/** Distance from a box to the edge of a disc (negative when they overlap). */
function gapToDisc(b: Box, x: number, y: number, r: number): number {
  const dx = Math.max(b.x0 - x, x - b.x1, 0);
  const dy = Math.max(b.y0 - y, y - b.y1, 0);
  return dx === 0 && dy === 0 ? -r : Math.hypot(dx, dy) - r;
}

export function layoutWorkGraph(
  graph: { nodes: WorkNode[]; edges: WorkEdge[] },
  width: number,
  height: number,
  opts: { narrow?: boolean; places?: Record<string, [number, number]> } = {},
): { nodes: PlacedNode[]; edges: PlacedEdge[] } {
  const narrow = opts.narrow === true;
  const look = narrow ? LOOK_NARROW : LOOK_WIDE;
  const places = opts.places ?? (narrow ? PLACES_NARROW : PLACES_WIDE);
  const radius = (n: WorkNode) => (narrow && RADIUS_NARROW[n.kind]) || RADIUS[n.kind];
  const at = new Map<string, Pt>();
  for (const n of graph.nodes) {
    const p = places[n.id];
    if (p) at.set(n.id, { x: p[0], y: p[1] });
  }
  // New content has no place yet: put it on the nearest free spot beside its first placed neighbour.
  const neighbours = (id: string) =>
    graph.edges.flatMap((e) => (e.source === id ? [e.target] : e.target === id ? [e.source] : []));
  for (const n of graph.nodes) {
    if (at.has(n.id)) continue;
    const base = at.get(neighbours(n.id).find((m) => at.has(m)) ?? "") ?? {
      x: width / 2,
      y: height / 2,
    };
    let spot = base;
    for (let k = 0; k < 96; k++) {
      const rad = 70 + Math.floor(k / 12) * 24;
      const cand = {
        x: Math.min(width - 30, Math.max(30, base.x + Math.cos(k * 2.4) * rad)),
        y: Math.min(height - 30, Math.max(30, base.y + Math.sin(k * 2.4) * rad)),
      };
      spot = cand;
      let clear = true;
      for (const [id, q] of at) {
        const o = graph.nodes.find((m) => m.id === id) as WorkNode;
        if (Math.hypot(q.x - cand.x, q.y - cand.y) < radius(o) + radius(n) + 50) clear = false;
      }
      if (clear) break;
    }
    at.set(n.id, spot);
  }

  const rings = signalRings(graph);
  const bare: Bare[] = graph.nodes.map((n) => {
    const p = at.get(n.id) as Pt;
    return {
      ring: rings.get(n.id) as number,
      id: n.id,
      kind: n.kind,
      label: n.label,
      name: n.name,
      href: n.href,
      r: radius(n),
      x: round1(p.x),
      y: round1(p.y),
    };
  });
  const byId = new Map(bare.map((n) => [n.id, n]));
  const edges: PlacedEdge[] = graph.edges.map((e) => {
    const a = byId.get(e.source) as Bare;
    const b = byId.get(e.target) as Bare;
    const [bx, by] = bendOf(a, b);
    const cx = round1(bx);
    const cy = round1(by);
    // The wire is drawn from the end nearer a thread; the curve is the same either way round.
    const flip = b.ring < a.ring;
    const [p, q] = flip ? [b, a] : [a, b];
    return {
      source: p.id,
      target: q.id,
      d: `M${p.x} ${p.y}Q${cx} ${cy} ${q.x} ${q.y}`,
      from: p.ring,
      to: q.ring,
    };
  });
  const placed = placeLabels(
    bare,
    width,
    height,
    look,
    edges.map((e) => wirePoints(e.d, 32)),
  );
  return { nodes: placed, edges };
}
