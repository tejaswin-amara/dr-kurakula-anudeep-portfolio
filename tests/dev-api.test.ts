// The local function server (`npm run dev:api`) serves the api/ handlers without a Vercel login.
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDevServer } from "../scripts/dev-api.mjs";

let base = "";
let server: ReturnType<typeof createDevServer>;
beforeAll(async () => {
  server = createDevServer({});
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

describe("dev api server", () => {
  it("answers unknown routes with 404 JSON", async () => {
    const res = await fetch(`${base}/api/nope`);
    expect(res.status).toBe(404);
  });
  it("answers a method the function does not export with 405", async () => {
    const res = await fetch(`${base}/api/admin/tree`, { method: "PATCH" });
    expect(res.status).toBe(405);
  });
  it("routes /api/admin/* to the admin handler (503 when not configured)", async () => {
    const res = await fetch(`${base}/api/admin/tree`);
    expect([401, 503]).toContain(res.status);
  });
});
