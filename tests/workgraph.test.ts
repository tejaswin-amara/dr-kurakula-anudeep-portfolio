import { describe, expect, it } from "vitest";
import patents from "../src/data/patents.json";
import publications from "../src/data/publications.json";
import {
  buildWorkGraph,
  connectionsOf,
  DOT_GAP,
  FRAME_NARROW,
  FRAME_WIDE,
  LABEL_GAP,
  LOOK_NARROW,
  LOOK_WIDE,
  layoutWorkGraph,
  narrowGraph,
  signalRings,
  textWidth,
} from "../src/lib/workgraph";
import {
  discGap,
  measureLayout,
  rectGap,
  THREAD_HALO,
  wirePoints,
} from "../src/lib/workgraph-metrics";

const graph = buildWorkGraph();
const ids = new Set(graph.nodes.map((n) => n.id));

describe("work map: content is truthful", () => {
  it("includes every listed publication and every patent", () => {
    for (const p of publications.filter((p) => (p as { listed?: boolean }).listed !== false)) {
      expect(ids.has(`pub:${p.id}`), p.id).toBe(true);
    }
    for (const p of patents) expect(ids.has(`patent:${p.id}`), p.id).toBe(true);
  });
  it("never shows student papers awaiting consent", () => {
    for (const p of publications.filter((p) => (p as { listed?: boolean }).listed === false)) {
      expect(ids.has(`pub:${p.id}`), p.id).toBe(false);
    }
  });
  it("has only edges between existing nodes, no duplicates, and no orphans", () => {
    const seen = new Set<string>();
    const degree = new Map<string, number>();
    for (const e of graph.edges) {
      expect(ids.has(e.source), e.source).toBe(true);
      expect(ids.has(e.target), e.target).toBe(true);
      const key = [e.source, e.target].sort().join("|");
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
      for (const k of [e.source, e.target]) degree.set(k, (degree.get(k) ?? 0) + 1);
    }
    for (const n of graph.nodes) expect(degree.get(n.id) ?? 0, n.id).toBeGreaterThan(0);
  });
  it("gives every node a link and a readable name", () => {
    for (const n of graph.nodes) {
      expect(n.href, n.id).toMatch(/^\/(research|publications|about|teaching)/);
      expect(n.name.length, n.id).toBeGreaterThan(8);
      expect(n.label.length, n.id).toBeLessThanOrEqual(26);
    }
  });
});

describe("work map: legibility", () => {
  it("draws labels at 13 px or more when the wide map is about 630 px wide (desktop hero)", () => {
    expect(LOOK_WIDE.textSize * (630 / FRAME_WIDE.w)).toBeGreaterThanOrEqual(13);
  });
  it("draws phone labels at 12 px or more when the narrow map is 280 px wide", () => {
    expect(LOOK_NARROW.textSize * (280 / FRAME_NARROW.w)).toBeGreaterThanOrEqual(12);
  });
});

/** What the committed place tables must keep (frame units). A change that loosens any of it fails here. */
const SPACING = {
  wide: { nodeGap: 26, labelGap: 11, labelDotGap: 9, crossings: 0, throughLabels: 1, fill: 0.88 },
  narrow: { nodeGap: 26, labelGap: 11, labelDotGap: 9, crossings: 0, throughLabels: 0, fill: 0.8 },
};
const variants = [
  { name: "wide", frame: FRAME_WIDE, g: graph, narrow: false },
  { name: "narrow", frame: FRAME_NARROW, g: narrowGraph(graph), narrow: true },
] as const;

describe.each(variants)("work map layout ($name)", ({ name, frame, g, narrow }) => {
  const want = SPACING[name];
  const placed = layoutWorkGraph(g, frame.w, frame.h, { narrow });
  const m = measureLayout(placed.nodes, placed.edges, frame);

  it("is deterministic and places every node and wire of the source graph", () => {
    expect(JSON.stringify(layoutWorkGraph(g, frame.w, frame.h, { narrow }))).toBe(
      JSON.stringify(placed),
    );
    expect(placed.nodes.map((n) => n.id)).toEqual(g.nodes.map((n) => n.id));
    expect(placed.edges).toHaveLength(g.edges.length);
  });
  it("keeps dots and labels inside the frame", () => {
    for (const n of placed.nodes) {
      expect(n.x - n.r, n.id).toBeGreaterThanOrEqual(0);
      expect(n.x + n.r, n.id).toBeLessThanOrEqual(frame.w);
      expect(n.y - n.r, n.id).toBeGreaterThanOrEqual(0);
      expect(n.y + n.r, n.id).toBeLessThanOrEqual(frame.h);
      expect(n.labelBox.x0, `${n.id} label`).toBeGreaterThanOrEqual(0);
      expect(n.labelBox.x1, `${n.id} label`).toBeLessThanOrEqual(frame.w);
      expect(n.labelBox.y0, `${n.id} label`).toBeGreaterThanOrEqual(0);
      expect(n.labelBox.y1, `${n.id} label`).toBeLessThanOrEqual(frame.h);
    }
  });
  it(`keeps dots at least ${want.nodeGap} units apart (edge to edge, glow rings included)`, () => {
    expect(m.nodeGap).toBeGreaterThanOrEqual(want.nodeGap);
  });
  it(`keeps labels at least ${want.labelGap} units apart and ${want.labelDotGap} from other dots`, () => {
    expect(m.labelGap).toBeGreaterThanOrEqual(want.labelGap);
    expect(m.labelDotGap).toBeGreaterThanOrEqual(want.labelDotGap);
  });
  it("puts each label closer to its own dot than to any other", () => {
    const reach = (n: (typeof placed.nodes)[0]) => n.r + (n.kind === "thread" ? THREAD_HALO : 0);
    for (const a of placed.nodes) {
      const own = discGap(a.labelBox, a.x, a.y, reach(a));
      for (const o of placed.nodes)
        if (o.id !== a.id)
          expect(own, `${a.id} vs ${o.id}`).toBeLessThan(discGap(a.labelBox, o.x, o.y, reach(o)));
    }
  });
  it("fills the frame: the drawing reaches within a small margin of every edge", () => {
    for (const side of Object.values(m.margin)) {
      expect(side).toBeGreaterThanOrEqual(2);
      expect(side).toBeLessThanOrEqual(10);
    }
    expect(m.fill).toBeGreaterThan(want.fill);
  });
  it("draws no wire across another, over a dot it does not join, or through a label", () => {
    expect(m.crossings).toBeLessThanOrEqual(want.crossings);
    expect(m.wiresOverDots).toBe(0);
    expect(m.wiresThroughLabels).toBeLessThanOrEqual(want.throughLabels);
  });
  it("draws every wire from a dot centre to a dot centre", () => {
    const at = new Map(placed.nodes.map((n) => [n.id, n]));
    for (const e of placed.edges) {
      const pts = wirePoints(e.d);
      const [a, b] = [at.get(e.source), at.get(e.target)];
      expect([pts[0].x, pts[0].y]).toEqual([a?.x, a?.y]);
      expect([pts[16].x, pts[16].y]).toEqual([b?.x, b?.y]);
    }
  });
});

describe("work map layout: label placement", () => {
  it("is asked to keep 11 units between labels and 9 between a label and another dot", () => {
    expect(LABEL_GAP).toBeGreaterThanOrEqual(11);
    expect(DOT_GAP).toBeGreaterThanOrEqual(9);
  });
  it("measures the gap between boxes, and between a box and a dot, edge to edge", () => {
    const a = { x0: 0, y0: 0, x1: 10, y1: 10 };
    expect(rectGap(a, { x0: 15, y0: 0, x1: 20, y1: 10 })).toBe(5);
    expect(rectGap(a, { x0: 13, y0: 14, x1: 20, y1: 20 })).toBe(5);
    expect(rectGap(a, { x0: 5, y0: 5, x1: 20, y1: 20 })).toBeLessThan(0);
    expect(discGap(a, 20, 5, 4)).toBe(6);
    expect(discGap(a, 5, 5, 4)).toBe(-4);
  });
});

describe("work map layout: the three threads", () => {
  it("spreads the threads across the wide frame", () => {
    const { nodes } = layoutWorkGraph(graph, FRAME_WIDE.w, FRAME_WIDE.h);
    const t = nodes.filter((n) => n.kind === "thread");
    for (let i = 0; i < t.length; i++)
      for (let j = i + 1; j < t.length; j++)
        expect(Math.hypot(t[i].x - t[j].x, t[i].y - t[j].y)).toBeGreaterThan(180);
    expect(Math.max(...t.map((n) => n.x)) - Math.min(...t.map((n) => n.x))).toBeGreaterThan(
      FRAME_WIDE.w * 0.3,
    );
  });
  it("puts a node with no place yet on a free spot inside the frame, so new content still builds", () => {
    const extra = {
      nodes: [
        ...graph.nodes,
        {
          id: "pub:new",
          kind: "paper" as const,
          label: "New paper 2027",
          name: "Paper: a new paper added later",
          href: "/publications#pub-new",
        },
      ],
      edges: [...graph.edges, { source: "thread:hess", target: "pub:new" }],
    };
    const { nodes } = layoutWorkGraph(extra, FRAME_WIDE.w, FRAME_WIDE.h);
    const n = nodes.find((m) => m.id === "pub:new");
    expect(n).toBeDefined();
    expect(n?.x).toBeGreaterThan(0);
    expect(n?.x).toBeLessThan(FRAME_WIDE.w);
    expect(n?.y).toBeGreaterThan(0);
    expect(n?.y).toBeLessThan(FRAME_WIDE.h);
  });
});

describe("work map: label measurement", () => {
  it("makes each label box at least as wide as the measured text", () => {
    for (const [look, narrow] of [
      [LOOK_WIDE, false],
      [LOOK_NARROW, true],
    ] as const) {
      const g = narrow ? narrowGraph(graph) : graph;
      const { nodes } = layoutWorkGraph(
        g,
        narrow ? FRAME_NARROW.w : FRAME_WIDE.w,
        narrow ? FRAME_NARROW.h : FRAME_WIDE.h,
        { narrow },
      );
      for (const n of nodes) {
        const display = n.kind === "thread";
        const size = display ? look.threadSize : look.textSize;
        for (const line of n.lines) {
          expect(n.labelBox.x1 - n.labelBox.x0, n.id).toBeGreaterThanOrEqual(
            textWidth(line, size, display),
          );
        }
      }
    }
  });
  it("measures Fraunces thread labels wider than the old 8.6 px per character guess", () => {
    expect(textWidth("HESS protection", 16, true)).toBeGreaterThan(15 * 8.6);
  });
});

describe("work map: phone layout and text version", () => {
  const small = narrowGraph(graph);
  it("keeps threads and methods only", () => {
    for (const n of small.nodes) expect(["thread", "method"]).toContain(n.kind);
    expect(small.nodes.length).toBe(7);
  });
  it("lists what every node connects to, as text", () => {
    const c = connectionsOf(graph);
    for (const n of graph.nodes) expect(c.get(n.id)?.length, n.id).toBeGreaterThan(0);
    expect(c.get("thread:hess")).toContain("Fuzzy-RL control");
  });
});

describe("work map: data from the collections", () => {
  it("accepts collection data, excludes hidden papers and says when a patent was granted", () => {
    const g = buildWorkGraph({
      publications: [
        ...publications,
        { id: "x", title: "Hidden", venue: "V", year: 2026, status: "published", listed: false },
      ],
      patents,
    });
    expect(g.nodes.some((n) => n.id === "pub:x")).toBe(false);
    const granted = g.nodes.find((n) => n.id === "patent:patent-digital-twin-2022");
    expect(granted?.label).toBe("Patent granted 2026");
    expect(granted?.name).toContain("filed 2022");
  });
});

describe("work map: signal rings", () => {
  it("puts the threads in ring 0 and every other node one step past a neighbour", () => {
    const rings = signalRings(graph);
    for (const n of graph.nodes) {
      const r = rings.get(n.id) as number;
      if (n.kind === "thread") expect(r, n.id).toBe(0);
      else {
        expect(r, n.id).toBeGreaterThan(0);
        const near = graph.edges.flatMap((e) =>
          e.source === n.id ? [e.target] : e.target === n.id ? [e.source] : [],
        );
        expect(Math.min(...near.map((m) => rings.get(m) as number)), n.id).toBe(r - 1);
      }
    }
  });
  it("keeps the sequence short enough to finish in about two seconds", () => {
    expect(Math.max(...signalRings(graph).values())).toBeLessThanOrEqual(3);
  });
  it("orients every wire outward and keeps the layout identical", () => {
    for (const narrow of [false, true]) {
      const g = narrow ? narrowGraph(graph) : graph;
      const w = narrow ? FRAME_NARROW.w : FRAME_WIDE.w;
      const h = narrow ? FRAME_NARROW.h : FRAME_WIDE.h;
      const a = layoutWorkGraph(g, w, h, { narrow });
      const b = layoutWorkGraph(g, w, h, { narrow });
      expect(a.edges).toEqual(b.edges);
      const at = new Map(a.nodes.map((n) => [n.id, n]));
      for (const e of a.edges) {
        expect(e.from).toBeLessThanOrEqual(e.to);
        expect(at.get(e.source)?.ring).toBe(e.from);
        expect(at.get(e.target)?.ring).toBe(e.to);
        const [sx, sy] = e.d.slice(1).split("Q")[0].split(" ").map(Number);
        expect([sx, sy]).toEqual([at.get(e.source)?.x, at.get(e.source)?.y]);
      }
    }
  });
});
