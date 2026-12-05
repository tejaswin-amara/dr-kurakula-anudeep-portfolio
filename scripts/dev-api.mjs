// Local function server for `npm run dev:api`: serves the api/ handlers on 127.0.0.1:4322 with plain
// Node (native type stripping, Node 22.18 or later; no Vercel login). Settings come from the shell
// environment, for example `ADMIN_PASSWORD_HASH=... npm run dev:api`. The pages are not served here.
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const routes = [
  [/^\/api\/admin\/ui$/, () => import("../api/admin/ui.ts")],
  [/^\/api\/admin\/.+/, () => import("../api/admin/[...path].ts")],
];

export function createDevServer(env = process.env) {
  // The handlers read process.env, so merge any explicit values into it once.
  for (const [k, v] of Object.entries(env)) if (v !== undefined) process.env[k] = String(v);
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const hit = routes.find(([re]) => re.test(url.pathname));
      const json = (status, body) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      if (!hit) return json(404, { error: "Not found" });
      const mod = await hit[1]();
      const fn = mod[req.method ?? "GET"];
      if (!fn) return json(405, { error: "Method not allowed" });
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v) headers.set(k, String(v));
      const request = new Request(url, {
        method: req.method,
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
      });
      const response = await fn(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) {
        for await (const chunk of response.body) res.write(chunk);
      }
      res.end();
    } catch (error) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Server error" }));
      console.error(error);
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.DEV_API_PORT ?? 4322);
  createDevServer().listen(port, "127.0.0.1", () =>
    console.log(`dev api on http://127.0.0.1:${port}`),
  );
}
