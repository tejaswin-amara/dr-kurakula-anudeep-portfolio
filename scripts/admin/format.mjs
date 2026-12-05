// Writes JSON the way Biome formats this repo's data files (2 spaces, 100 columns): objects are
// always expanded, and an array of plain values stays on one line when it fits. Used by both the
// local dashboard and the hosted /admin Functions, so a save never leaves the files "unformatted" for CI.
const WIDTH = 100;
const isPlain = (v) => v === null || typeof v !== "object";
const pad = (n) => " ".repeat(n);

// `start` is the column where this value begins; `trail` is 1 when a comma follows it.
function fmt(v, indent, start, trail) {
  if (isPlain(v)) return JSON.stringify(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    if (v.every(isPlain)) {
      const flat = `[${v.map((x) => JSON.stringify(x)).join(", ")}]`;
      if (start + flat.length + trail <= WIDTH) return flat;
    }
    const inner = indent + 2;
    const items = v.map((x, i) => pad(inner) + fmt(x, inner, inner, i < v.length - 1 ? 1 : 0));
    return `[\n${items.join(",\n")}\n${pad(indent)}]`;
  }
  const keys = Object.keys(v);
  if (keys.length === 0) return "{}";
  const inner = indent + 2;
  const lines = keys.map((k, i) => {
    const head = `${JSON.stringify(k)}: `;
    return pad(inner) + head + fmt(v[k], inner, inner + head.length, i < keys.length - 1 ? 1 : 0);
  });
  return `{\n${lines.join(",\n")}\n${pad(indent)}}`;
}

export const formatJson = (value) => `${fmt(value, 0, 0, 0)}\n`;
