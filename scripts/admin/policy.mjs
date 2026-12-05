// Which repository paths the admin may touch. Everything not matched here is off-limits, which keeps
// the server code (api/, server/), CI, vercel.json, dependencies and tests out of reach of anyone who has
// the password.
import { fileNames } from "./validate.mjs";

export const MAX_TEXT = 400 * 1024;
export const MAX_IMAGE = 1.5 * 1024 * 1024;

const safeShape = (p) =>
  typeof p === "string" &&
  p.length > 0 &&
  p.length <= 120 &&
  !p.includes("\\") &&
  !p.includes("//") &&
  !p.startsWith("/") &&
  p.split("/").every((s) => s !== "" && !s.startsWith(".") && /^[\w\-.[\]]+$/.test(s));

const SOURCE_DIR = /^src\/(pages|layouts|components|styles)\/.+\.(astro|css|md)$/;
const SOURCE_FILE = new Set(["src/lib/site.ts", "public/robots.txt"]);
const IMAGE = /^public\/img\/[\w-]+\.(png|jpg|webp)$/;

// The hosted /admin edits content only. Templates and src/lib/site.ts run as code when the site is built,
// so editing them from a password-protected function would let that password reach the build, the
// functions and the deploy. They stay editable in the local dashboard (npm run admin), where the owner reviews the diff.
const HOSTED_SOURCE = /^src\/styles\/.+\.css$/;

/**
 * "data" (form + JSON), "source" (text), "image" (upload only) or null (not allowed).
 * With `hosted: true`, only non-executable content is allowed.
 */
export function classify(path, { hosted = false } = {}) {
  if (!safeShape(path)) return null;
  if (path.startsWith("src/data/")) {
    const name = path.slice("src/data/".length);
    return fileNames.includes(name) ? "data" : null;
  }
  if (SOURCE_FILE.has(path) || SOURCE_DIR.test(path)) {
    if (hosted && path !== "public/robots.txt" && !HOSTED_SOURCE.test(path)) return null;
    return "source";
  }
  if (IMAGE.test(path)) return "image";
  return null;
}

/** Checks the bytes of a new or changed text file. Returns an error string or "". */
export function textProblem(text) {
  if (typeof text !== "string") return "text must be a string";
  if (text.length > MAX_TEXT) return "file is too large (limit 400 KB)";
  if (text.includes("\0")) return "file contains a NUL character";
  return "";
}

const MAGIC = {
  png: [0x89, 0x50, 0x4e, 0x47],
  jpg: [0xff, 0xd8, 0xff],
  webp: [0x52, 0x49, 0x46, 0x46],
};

/** Checks that base64 data is an image of the type the file name claims. */
export function imageProblem(path, base64) {
  if (typeof base64 !== "string" || !/^[A-Za-z0-9+/]+=*$/.test(base64))
    return "image data is not base64";
  if (base64.length > Math.ceil((MAX_IMAGE * 4) / 3) + 4)
    return "image is too large (limit 1.5 MB)";
  const ext = path.slice(path.lastIndexOf(".") + 1);
  const head = Uint8Array.from(atob(base64.slice(0, 16)), (c) => c.charCodeAt(0));
  const magic = MAGIC[ext];
  if (!magic.every((b, i) => head[i] === b)) return `file is not a real .${ext} image`;
  if (ext === "webp" && String.fromCharCode(...head.slice(8, 12)) !== "WEBP")
    return "file is not a real .webp image";
  return "";
}
