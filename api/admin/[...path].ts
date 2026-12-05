// Vercel Function: /api/admin/* (login, logout, tree, file, upload). Web-standard Request and Response;
// all logic lives in server/admin/handler.ts. The environment variables are Production-only, so a
// preview deployment answers 503 and can never commit to the repository.
import { handleAdmin } from "../../server/admin/handler.ts";
import { clientIp, jsonResponse } from "../../server/http.ts";
import { createLimiter, LOGIN_LIMIT } from "../../server/ratelimit.ts";

async function handler(request: Request): Promise<Response> {
  const limiter = createLimiter(process.env, LOGIN_LIMIT);
  const response = await handleAdmin(request, process.env, {
    limitLogin: (req) => limiter(clientIp(req)),
  });
  return response ?? jsonResponse({ error: "Not found" }, 404);
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
