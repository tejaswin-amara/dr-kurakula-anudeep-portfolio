// Local admin dashboard. Run: npm run admin. Listens on 127.0.0.1 only and needs the one-time token
// printed at start-up. Edits files on disk; it never runs git. The hosted version is api/admin/ (Vercel Functions).
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { handleApi, MAX_BODY } from "./core.mjs";
import { panelHtml } from "./pages.mjs";
import { classify } from "./policy.mjs";
import { createFsStore } from "./store-fs.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const csp =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const assets = {
  "/_admin/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/_admin/app.css": ["app.css", "text/css; charset=utf-8"],
};

const imageTypes = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

const sameToken = (a, b) => {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(Object.assign(new Error("Request too large"), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => ok(Buffer.concat(chunks).toString("utf8")));
    req.on("error", fail);
  });
}

export function createAdminServer({
  root = resolve(here, "../.."),
  backupDir = resolve(here, "../../.admin-backups"),
  token = randomBytes(24).toString("hex"),
} = {}) {
  const store = createFsStore(root, backupDir);
  const send = (res, status, body, type) => {
    res.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": csp,
      "Referrer-Policy": "no-referrer",
    });
    res.end(body);
  };
  const json = (res, status, obj) =>
    send(res, status, JSON.stringify(obj), "application/json; charset=utf-8");

  const server = createServer(async (req, res) => {
    try {
      const { port } = server.address();
      const host = req.headers.host;
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`)
        return json(res, 403, { error: "Bad host" });
      const url = new URL(req.url ?? "/", `http://${host}`);

      if (req.method === "GET" && url.pathname === "/")
        return send(res, 200, panelHtml(), "text/html; charset=utf-8");
      if (req.method === "GET" && assets[url.pathname]) {
        const [file, type] = assets[url.pathname];
        return send(res, 200, readFileSync(join(root, "public/_admin", file)), type);
      }
      if (req.method === "GET" && classify(`public${url.pathname}`) === "image") {
        const file = join(root, "public", url.pathname);
        if (!existsSync(file)) return json(res, 404, { error: "Not found" });
        return send(res, 200, readFileSync(file), imageTypes[url.pathname.split(".").pop()]);
      }
      if (!url.pathname.startsWith("/api/admin/")) return json(res, 404, { error: "Not found" });

      if (!sameToken(req.headers["x-admin-token"], token))
        return json(res, 401, { error: "Missing or wrong token" });
      if (req.method !== "GET" && req.headers.origin !== `http://${host}`)
        return json(res, 403, { error: "Bad origin" });

      let bodyText = "";
      try {
        if (req.method === "PUT" || req.method === "POST") bodyText = await readBody(req);
      } catch (e) {
        return json(res, e.status ?? 400, { error: e.message });
      }
      const [status, body] = await handleApi({
        method: req.method,
        route: url.pathname.slice("/api/admin".length),
        query: url.searchParams,
        bodyText,
        store,
      });
      if (url.pathname === "/api/admin/tree" && status === 200) body.mode = "local";
      return json(res, status, body);
    } catch (e) {
      console.error(e);
      return json(res, 500, { error: "Server error" });
    }
  });
  return { server, token };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server, token } = createAdminServer();
  server.listen(Number(process.env.ADMIN_PORT ?? 4322), "127.0.0.1", () => {
    const { port } = server.address();
    console.log(`Admin dashboard: http://127.0.0.1:${port}/#token=${token}`);
    console.log("Local only. Edits write to files on disk; review with git diff, then commit.");
  });
}
