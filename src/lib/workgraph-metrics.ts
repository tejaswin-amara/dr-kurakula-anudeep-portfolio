// Measures a laid-out work map the way the eye does: spacing between dots and labels, wires that cross or
// cut through a label, and how much of the frame the drawing fills. The layout tests assert these numbers and
// the offline annealer (scripts/anneal-workgraph.ts) minimises them, so both use this one definition.

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface MeasuredNode {
  id: string;
  kind: string;
  x: number;
  y: number;
  r: number;
  labelBox: Rect;
}
export interface MeasuredEdge {
  source: string;
  target: string;
  /** "M x y Q cx cy x y": the wire as drawn. */
  d: string;
}
interface Pt {
  x: number;
  y: number;
}

/** The glow ring round a thread adds to its footprint. */
export const THREAD_HALO = 8;
/** A wire passing closer than this to a dot it does not join counts as touching it. */
const WIRE_CLEARANCE = 4;

/** The wire as points along its curve. */
export function wirePoints(d: string, steps = 16): Pt[] {
  const m = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  return Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    const u = 1 - t;
    return {
      x: u * u * m[0] + 2 * u * t * m[2] + t * t * m[4],
      y: u * u * m[1] + 2 * u * t * m[3] + t * t * m[5],
    };
  });
}

/** Distance between two rectangles (0 when they touch, negative when they overlap). */
export function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(a.x0 - b.x1, b.x0 - a.x1);
  const dy = Math.max(a.y0 - b.y1, b.y0 - a.y1);
  return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
}
/** Distance from a rectangle to the edge of a disc (negative when they overlap). */
export function discGap(a: Rect, x: number, y: number, r: number): number {
  const dx = Math.max(a.x0 - x, x - a.x1, 0);
  const dy = Math.max(a.y0 - y, y - a.y1, 0);
  return dx === 0 && dy === 0 ? -r : Math.hypot(dx, dy) - r;
}

const turn = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const segmentsCross = (p: Pt, q: Pt, r: Pt, s: Pt) =>
  turn(p, q, r) * turn(p, q, s) < 0 && turn(r, s, p) * turn(r, s, q) < 0;

export interface Metrics {
  /** Smallest edge-to-edge distance between two dots (thread glow rings included). */
  nodeGap: number;
  /** Smallest distance between two labels. */
  labelGap: number;
  /** Smallest distance from a label to a dot that is not its own. */
  labelDotGap: number;
  /** Pairs of wires (not sharing a dot) that cross. */
  crossings: number;
  /** Wires passing over a dot they do not join. */
  wiresOverDots: number;
  /** Wire-and-label pairs where the wire runs through the label (a wire to its own dot counts too). */
  wiresThroughLabels: number;
  /** Gap between the drawing (dots and labels) and each frame edge. */
  margin: { left: number; top: number; right: number; bottom: number };
  /** Share of the frame the drawing's bounding box covers. */
  fill: number;
}

/** All the numbers the layout tests assert, for one laid-out map. */
export function measureLayout(
  nodes: MeasuredNode[],
  edges: MeasuredEdge[],
  frame: { w: number; h: number },
): Metrics {
  const reach = (n: MeasuredNode) => n.r + (n.kind === "thread" ? THREAD_HALO : 0);
  let nodeGap = Number.POSITIVE_INFINITY;
  let labelGap = Number.POSITIVE_INFINITY;
  let labelDotGap = Number.POSITIVE_INFINITY;
  for (const a of nodes)
    for (const b of nodes) {
      if (a.id === b.id) continue;
      if (a.id < b.id) {
        nodeGap = Math.min(nodeGap, Math.hypot(a.x - b.x, a.y - b.y) - reach(a) - reach(b));
        labelGap = Math.min(labelGap, rectGap(a.labelBox, b.labelBox));
      }
      labelDotGap = Math.min(labelDotGap, discGap(a.labelBox, b.x, b.y, reach(b)));
    }

  const pts = edges.map((e) => wirePoints(e.d));
  const fine = edges.map((e) => wirePoints(e.d, 64));
  let crossings = 0;
  let wiresOverDots = 0;
  let wiresThroughLabels = 0;
  edges.forEach((a, i) => {
    for (let j = i + 1; j < edges.length; j++) {
      const b = edges[j];
      if (a.source === b.source || a.source === b.target) continue;
      if (a.target === b.source || a.target === b.target) continue;
      let hit = false;
      for (let p = 0; p < 16 && !hit; p++)
        for (let q = 0; q < 16 && !hit; q++)
          hit = segmentsCross(pts[i][p], pts[i][p + 1], pts[j][q], pts[j][q + 1]);
      if (hit) crossings++;
    }
    for (const n of nodes) {
      if (n.id !== a.source && n.id !== a.target)
        if (pts[i].some((q) => Math.hypot(q.x - n.x, q.y - n.y) < n.r + WIRE_CLEARANCE))
          wiresOverDots++;
      const b = n.labelBox;
      // finer than the 16 steps the eye needs, so a short label cannot slip between two samples
      if (fine[i].some((q) => q.x > b.x0 && q.x < b.x1 && q.y > b.y0 && q.y < b.y1))
        wiresThroughLabels++;
    }
  });

  const left = Math.min(...nodes.flatMap((n) => [n.x - n.r, n.labelBox.x0]));
  const top = Math.min(...nodes.flatMap((n) => [n.y - n.r, n.labelBox.y0]));
  const right = frame.w - Math.max(...nodes.flatMap((n) => [n.x + n.r, n.labelBox.x1]));
  const bottom = frame.h - Math.max(...nodes.flatMap((n) => [n.y + n.r, n.labelBox.y1]));
  return {
    nodeGap,
    labelGap,
    labelDotGap,
    crossings,
    wiresOverDots,
    wiresThroughLabels,
    margin: { left, top, right, bottom },
    fill: ((frame.w - left - right) * (frame.h - top - bottom)) / (frame.w * frame.h),
  };
}
